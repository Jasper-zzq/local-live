import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { parseFile } from "music-metadata";
import { audioFromFormat, metadataOptions, type AudioInfo } from "../shared/audio-quality.js";
import { studioArtwork } from "../shared/room-artwork.js";
import { isSupportedUploadMime, normalizeMediaMime } from "../shared/media-formats.js";
import { maxAudioBytes } from "../shared/room.js";
import {
  maxPlaylistCoverBytes,
  maxPlaylistTracks,
  playlistCoverDataUrlPattern,
  sharedFileSource,
  type SharedPlaylist,
} from "../shared/playlists.js";
import { needsMatch, sourceDefinitions } from "../shared/sources.js";
import { accountName, getSession, grantOwnerExp, onNicknameChange, onOwnerMerge, type Session } from "./session.js";

interface Song {
  source: string;
  id: string | number;
  title: string;
  artist: string;
  artwork?: string;
  [key: string]: unknown;
}
interface FileInfo { id: string; mime: string; size: number }
interface RecordData {
  id: string; owner: string; author: string; name: string; createdAt: number;
  cover?: string;
  tracks: Song[]; files: FileInfo[];
}
interface Pending {
  record: RecordData;
  slots: Map<number, number>;
  timer: NodeJS.Timeout;
  bytes: number;
  uploading: boolean;
}
const root = process.env.MUSIC_PLAYLIST_DIR || fileURLToPath(new URL("../.local/playlists/", import.meta.url));
const lists = new Map<string, RecordData>();
const pending = new Map<string, Pending>();
const audio = new Map<string, FileInfo & { path: string; info?: Promise<AudioInfo> }>();
const listeners = new Set<() => void>();
const quota = 4 * 1024 ** 3;
let used = 0;
export function onPlaylistsChanged(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function changed() { for (const listener of listeners) listener(); }
function index(record: RecordData) {
  lists.set(record.id, record);
  for (const file of record.files) audio.set(file.id, { ...file, path: join(root, record.id, file.id) });
}
function save(record: RecordData) {
  const dir = join(root, record.id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, "list.tmp"), JSON.stringify(record), { mode: 0o600 });
  renameSync(join(dir, "list.tmp"), join(dir, "list.json"));
}
if (existsSync(root)) {
  for (const dir of readdirSync(root)) {
    if (!/^[a-f0-9-]{36}$/.test(dir)) continue;
    const path = join(root, dir, "list.json");
    // A draft interrupted by a restart was never visible to other users.
    if (!existsSync(path)) continue;
    try {
      const data: RecordData = JSON.parse(readFileSync(path, "utf8"));
      if (data.id !== dir || !Array.isArray(data.tracks) || !Array.isArray(data.files) ||
          data.files.some(file => !/^[a-f0-9-]{36}$/.test(file.id) || !Number.isSafeInteger(file.size)))
        throw new Error();
      const author = accountName(data.owner);
      if (author && author !== data.author) {
        data.author = author;
        try { save(data); } catch { console.warn("分享者名称暂未写入歌单"); }
      }
      index(data);
      used += data.files.reduce((sum, file) => sum + file.size, 0);
    } catch { console.warn("无法读取共享歌单", dir); }
  }
}
onNicknameChange(session => {
  let updated = false;
  for (const record of lists.values()) if (record.owner === session.owner) {
    record.author = session.user.name;
    try { save(record); } catch { console.warn("分享者名称暂未写入歌单"); }
    updated = true;
  }
  if (updated) changed();
});
onOwnerMerge((fromOwner, toOwner, user) => {
  let updated = false;
  for (const record of lists.values()) if (record.owner === fromOwner) {
    record.owner = toOwner;
    record.author = user.name;
    try { save(record); } catch { console.warn("共享歌单归属合并暂未保存"); }
    updated = true;
  }
  if (updated) changed();
});

function hasValidImageMagic(mime: string, buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (mime === "image/webp") {
    return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mime === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  return false;
}

function sanitizeSharedCover(raw: unknown): string | undefined | null {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return "";
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const dataMatch = playlistCoverDataUrlPattern.exec(trimmed);
  if (dataMatch) {
    const buf = Buffer.from(dataMatch[2], "base64");
    if (!buf.length || buf.length > maxPlaylistCoverBytes || !hasValidImageMagic(dataMatch[1], buf)) {
      return null;
    }
    return trimmed;
  }
  const cdn = studioArtwork({ artwork: trimmed });
  return cdn ?? null;
}

function summary(record: RecordData, user: Session): SharedPlaylist {
  return { id: record.id, author: record.author, name: record.name, createdAt: record.createdAt,
    count: record.tracks.length, cover: record.cover || record.tracks.find(t => t.artwork)?.artwork, mine: record.owner === user.owner };
}
const playable = new Set<string>(sourceDefinitions.filter(s => s.kind === "independent").map(s => s.id));
const text = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
// Share playback identifiers and display metadata only. Never pass browser-local keys,
// request headers, private lyrics or user-supplied media addresses to another listener.
function song(input: any, slots: Map<number, number>, position: number): Song | undefined {
  const source = input?.source;
  const title = text(input?.title, 200);
  if (!title || typeof source !== "string") return;
  const base = { title, artist: text(input.artist, 200), album: text(input.album, 200),
    artwork: studioArtwork(input), duration: Number(input.duration) || 0 };
  if (source === "local") {
    if (!Number.isSafeInteger(input.size) || input.size <= 0 || input.size > maxAudioBytes) return;
    slots.set(position, input.size);
    return { ...base, id: randomUUID(), source: sharedFileSource };
  }
  if (source === sharedFileSource ? !audio.has(input.id) : !playable.has(source) && !needsMatch(source)) return;
  if (!Number.isSafeInteger(input.id) && (typeof input.id !== "string" || !input.id.trim() || input.id.length > 200)) return;
  const result: Song = { ...base, source, id: input.id };
  for (const key of ["songmid", "mediaMid", "vid", "bvid", "aid", "cid", "TSID", "songId", "songType", "mvhash"]) {
    const value = input[key];
    if (typeof value === "string" && value.length <= 200 || Number.isSafeInteger(value)) result[key] = value;
  }
  // These two providers require their CDN variants. Keep only recognised media hosts.
  if (source === "yinyuetai" && Array.isArray(input.urls)) {
    result.urls = input.urls.slice(0, 12).map((v: any) => ({
      streamType: Number(v?.streamType), url: studioArtwork({ artwork: v?.url }),
    })).filter((v: any) => v.url?.includes("yinyuetai.com/"));
  }
  if (source === "kuaishou" && Array.isArray(input.manifest?.adaptationSet)) {
    const adaptationSet = input.manifest.adaptationSet.slice(0, 10).map((v: any) => ({
      contentType: text(v?.contentType, 20), mimeType: text(v?.mimeType, 60),
      representation: Array.isArray(v?.representation) ? v.representation.slice(0, 12).map((r: any) => ({
        url: studioArtwork({ artwork: r?.url }), bandwidth: Number(r?.bandwidth), audioBitrate: Number(r?.audioBitrate),
        audioCodec: text(r?.audioCodec, 60), codecs: text(r?.codecs, 60), mimeType: text(r?.mimeType, 60),
      })).filter((r: any) => r.url) : [],
    })).filter((v: any) => v.representation.length);
    result.manifest = { adaptationSet };
  }
  return result;
}

function discard(id: string) {
  const draft = pending.get(id);
  if (!draft) return;
  clearTimeout(draft.timer);
  pending.delete(id);
  used -= draft.bytes;
  rmSync(join(root, id), { recursive: true, force: true });
}
const shareRewardCooldown = new Map<string, number>();
const listenRewardCooldown = new Map<string, number>();
const dayMs = 24 * 60 * 60 * 1000;

function publish(record: RecordData) {
  save(record);
  const draft = pending.get(record.id);
  if (draft) { clearTimeout(draft.timer); pending.delete(record.id); }
  index(record);
  changed();
  const now = Date.now();
  if (now - (shareRewardCooldown.get(record.owner) || 0) >= dayMs) {
    shareRewardCooldown.set(record.owner, now);
    grantOwnerExp(record.owner, 50, "分享歌单", "crit");
  }
}

export const playlistRoutes = new Hono<{ Variables: { session: Session } }>();
playlistRoutes.use("*", async (c, next) => {
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  c.set("session", session);
  await next();
});
playlistRoutes.get("/", c => c.json([...lists.values()].sort((a, b) => b.createdAt - a.createdAt)
  .map(list => summary(list, c.var.session))));
playlistRoutes.get("/:id", c => {
  const record = lists.get(c.req.param("id"));
  if (!record) return c.json({ error: "这份歌单已取消分享" }, 404);
  const viewer = c.var.session;
  if (viewer.owner !== record.owner) {
    const now = Date.now();
    const pairKey = `${viewer.owner}:${record.owner}`;
    if (now - (listenRewardCooldown.get(pairKey) || 0) >= dayMs) {
      listenRewardCooldown.set(pairKey, now);
      grantOwnerExp(record.owner, 20, "歌单被收听", "bonus");
    }
  }
  return c.json({ ...summary(record, viewer), tracks: record.tracks });
});
playlistRoutes.post("/", bodyLimit({ maxSize: 1024 * 1024 }), async c => {
  if (!c.req.header("content-type")?.startsWith("application/json")) return c.json({ error: "歌单格式错误" }, 415);
  const input = await c.req.json().catch(() => null);
  const name = text(input?.name, 80);
  if (!name || !Array.isArray(input?.tracks) || !input.tracks.length || input.tracks.length > maxPlaylistTracks)
    return c.json({ error: "请填写歌单名称并选择 1 至 1000 首歌曲" }, 400);
  const user = c.var.session;
  const slots = new Map<number, number>();
  const tracks: Song[] = [];
  for (const item of input.tracks) {
    const track = song(item, slots, tracks.length);
    if (!track) return c.json({ error: "第 " + (tracks.length + 1) + " 首歌曲无效或不支持分享" }, 400);
    tracks.push(track);
  }
  const bytes = [...slots.values()].reduce((sum, size) => sum + size, 0);
  if (used + bytes > quota) return c.json({ error: "共享音频空间不足，请先取消不再需要的分享" }, 507);
  const id = randomUUID();
  const parsedCover = sanitizeSharedCover(input?.cover);
  const cover = typeof parsedCover === "string" && parsedCover ? parsedCover : undefined;
  const record: RecordData = {
    id,
    owner: user.owner,
    author: user.user.name,
    name,
    createdAt: Date.now(),
    ...(cover ? { cover } : {}),
    tracks,
    files: [],
  };
  if (slots.size) {
    mkdirSync(join(root, id), { recursive: true, mode: 0o700 });
    used += bytes;
    const timer = setTimeout(() => discard(id), 30 * 60 * 1000).unref();
    pending.set(id, { record, slots, timer, bytes, uploading: false });
  } else publish(record);
  return c.json({ id }, 201);
});
playlistRoutes.put("/:id/audio/:slot", async c => {
  const id = c.req.param("id"), slot = Number(c.req.param("slot"));
  const draft = pending.get(id);
  if (!draft || draft.record.owner !== c.var.session.owner) return c.json({ error: "分享请求已失效" }, 404);
  const size = draft.slots.get(slot);
  if (!size || draft.uploading) return c.json({ error: "音频已上传或顺序错误" }, 409);
  const rawMime = c.req.header("content-type")?.split(";")[0] || "";
  if (!isSupportedUploadMime(rawMime)) return c.json({ error: "仅支持主流音视频格式" }, 415);
  const mime = normalizeMediaMime(rawMime);
  const body = c.req.raw.body;
  if (!body || Number(c.req.header("content-length")) !== size || c.req.header("transfer-encoding"))
    return c.json({ error: "音频大小不符" }, 413);
  const fileId = String(draft.record.tracks[slot].id);
  draft.uploading = true;
  try {
    const file = createWriteStream(join(root, id, fileId), { flags: "wx", mode: 0o600 });
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), file);
    if (pending.get(id) !== draft || file.bytesWritten !== size) throw new Error();
    draft.record.files.push({ id: fileId, mime, size });
    draft.slots.delete(slot);
    if (!draft.slots.size) {
      draft.record.author = c.var.session.user.name;
      publish(draft.record);
    }
    return c.body(null, 204);
  } catch {
    discard(id);
    return c.json({ error: "本地音频上传失败，歌单未发布" }, 500);
  } finally { draft.uploading = false; }
});
playlistRoutes.patch("/:id", bodyLimit({ maxSize: 300 * 1024 }), async c => {
  if (!c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "请使用 JSON 格式修改歌单" }, 415);
  const record = lists.get(c.req.param("id"));
  if (!record) return c.json({ error: "这份歌单已取消分享" }, 404);
  if (record.owner !== c.var.session.owner) return c.json({ error: "只能编辑自己分享的歌单" }, 403);
  const input = await c.req.json().catch(() => null);
  if (!input || typeof input !== "object") return c.json({ error: "歌单参数无效" }, 400);

  let nextName = record.name;
  if (input.name !== undefined) {
    nextName = text(input.name, 80);
    if (!nextName) return c.json({ error: "请输入 1 至 80 个字符的歌单名称" }, 400);
  }
  const nextCover = sanitizeSharedCover(input.cover);
  if (nextCover === null) {
    return c.json({ error: "封面图片无效或超过大小限制（仅支持本地上传图片或歌单内歌曲封面）" }, 400);
  }

  const prevName = record.name;
  const prevCover = record.cover;
  record.name = nextName;
  if (nextCover === "") delete record.cover;
  else if (typeof nextCover === "string") record.cover = nextCover;

  try {
    save(record);
  } catch {
    record.name = prevName;
    if (prevCover) record.cover = prevCover;
    else delete record.cover;
    return c.json({ error: "歌单修改未能保存，请稍后重试" }, 500);
  }
  changed();
  return c.json({ ...summary(record, c.var.session), tracks: record.tracks });
});
playlistRoutes.delete("/:id", c => {
  const id = c.req.param("id");
  const record = lists.get(id) ?? pending.get(id)?.record;
  if (!record || record.owner !== c.var.session.owner) return c.json({ error: "只能取消自己的分享" }, 403);
  if (pending.has(id)) discard(id);
  else {
    rmSync(join(root, id), { recursive: true, force: true });
    lists.delete(id);
    for (const file of record.files) { audio.delete(file.id); used -= file.size; }
    changed();
  }
  return c.json({ ok: true });
});

export function isSharedAudio(id: string) { return audio.has(id); }
export function sharedFileInfo(id: string) {
  const file = audio.get(id);
  if (!file) return;
  return file.info ??= parseFile(file.path, metadataOptions)
    .then(({ format }) => audioFromFormat(format)).catch(() => ({}));
}
export function playSharedAudio(id: string, range?: string) {
  const file = audio.get(id);
  if (!file) return;
  const headers = new Headers({ "Content-Type": file.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff" });
  const size = file.size;
  const parts = range?.match(/^bytes=(\d*)-(\d*)$/);
  const start = parts?.[1] ? Number(parts[1]) : parts ? Math.max(0, size - Number(parts[2])) : 0;
  const end = parts?.[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1;
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  if (parts) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  const stream = Readable.toWeb(createReadStream(file.path, { start, end })) as ReadableStream;
  return new Response(stream, { headers, status: parts ? 206 : 200 });
}
