import { newId } from "./id";
import { trackKey, uniqueTracks, validateLibrary } from "./library";
import type { Library, Playlist } from "./types";
import type { LyricBinding } from "./lyric-preferences";
import { normalizeLyric } from "./lyric-matching";

export function validateLyricBindings(input: unknown): Record<string, LyricBinding> | undefined {
  if (input === undefined) return undefined; // Legacy files leave existing associations untouched.
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("歌词关联格式不正确");
  const entries = Object.entries(input);
  if (entries.length > 300) throw new Error("歌词关联不能超过 300 首");
  const bindings: Record<string, LyricBinding> = Object.create(null);
  for (const [key, value] of entries) {
    const b = value as LyricBinding;
    if (!key.includes(":") || key.length > 2000 || !b ||
        typeof b.source !== "string" || !b.source || b.source.length > 100 ||
        typeof b.title !== "string" || b.title.length > 200 ||
        typeof b.offset !== "number" || !Number.isFinite(b.offset) || Math.abs(b.offset) > 30 ||
        !normalizeLyric(b.raw)) throw new Error("歌词关联包含无效正文、来源或时间偏移");
    bindings[key] = { raw: normalizeLyric(b.raw), source: b.source, title: b.title, offset: b.offset,
      ...(b.automatic === true && { automatic: true }) };
  }
  return bindings;
}

function selectBindings(playlists: Playlist[], bindings: Record<string, LyricBinding>) {
  const keys = new Set(playlists.flatMap((list) => list.tracks.map(trackKey)));
  return Object.fromEntries(Object.entries(bindings).filter(([key]) => keys.has(key)));
}

export function parsePlaylistBundle(text: string) {
  const playlists = parsePlaylistJson(text);
  const value = JSON.parse(text.replace(/^\uFEFF/, ""));
  const bindings = validateLyricBindings(value.lyricBindings);
  return { playlists, lyricBindings: bindings === undefined ? undefined : selectBindings(playlists, bindings) };
}

export function parseLibraryBackup(text: string) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ""));
  return { library: validateLibrary(value), lyricBindings: validateLyricBindings(value.lyricBindings) };
}

export function serializeLibraryBackup(library: Library, bindings: Record<string, LyricBinding>) {
  return JSON.stringify({ ...library, lyricBindings: validateLyricBindings(bindings) }, null, 2);
}

// Accept our playlist exports, previous full backups, and a single plain playlist.
export function parsePlaylistJson(text: string): Playlist[] {
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("JSON 文件无法解析，请检查文件内容");
  }
  if (!value || typeof value !== "object")
    throw new Error("请选择 Music Web 歌单 JSON 或备份文件");
  if (value.version !== undefined && value.version !== 1)
    throw new Error("不支持此歌单文件版本");
  const lists = value.playlists ?? (Array.isArray(value.tracks) ? [value] : null);
  if (!Array.isArray(lists) || !lists.length || lists.length > 1000)
    throw new Error("文件需包含 1–1000 个歌单");
  const playlists = lists.map((list) => {
    if (!list || typeof list !== "object")
      throw new Error("歌单数据不完整");
    return { ...list, id: list.id ?? newId() };
  });
  const ids = new Set(playlists.map((list) => list.id));
  return validateLibrary({ version: 1, playlists }).playlists.filter((list) =>
    ids.has(list.id),
  );
}

export function serializePlaylists(playlists: Playlist[], bindings: Record<string, LyricBinding> = {}): string {
  return JSON.stringify({ version: 1, playlists, lyricBindings: validateLyricBindings(selectBindings(playlists, bindings)) }, null, 2);
}

// Same IDs merge without deleting songs or changing the existing playlist name.
export function mergePlaylists(existing: Playlist[], incoming: Playlist[]): Playlist[] {
  const merged = existing.map((list) => ({ ...list, tracks: [...list.tracks] }));
  for (const list of incoming) {
    const target = merged.find((item) => item.id === list.id);
    if (target) {
      target.tracks = uniqueTracks([...target.tracks, ...list.tracks]);
      if (!target.cover && list.cover) target.cover = list.cover;
    } else merged.push({ ...list, tracks: [...list.tracks] });
  }
  if (merged.length > 1000) throw new Error("导入后超过 1000 个歌单，请先整理现有歌单");
  return merged;
}
