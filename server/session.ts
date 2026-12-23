import { createHash, randomBytes, randomInt, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Hono, type Context } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { deleteCookie, setCookie } from "hono/cookie";
import { parse } from "hono/utils/cookie";
import { notifyOffline, pushKey, sendActivity, subscription } from "./push.js";
import { httpsHost } from "./access.js";
import { bodyLimit } from "hono/body-limit";
import { maxAvatarBytes, normalizeAvatarIndex, presetAvatarCount } from "../shared/avatars.js";
import {
  levelInterval,
  listeningExp,
  listeningLevel,
  listeningTier,
  listeningTitle,
} from "../shared/listening.js";
import type { ExpGainKind, LeaderboardEntry } from "../shared/room.js";

const derive = promisify(scrypt);
const cookie = httpsHost ? "__Secure-music_web_session" : "music_web_session";
const cookieOptions = { path: "/api", secure: Boolean(httpsHost), httpOnly: true, sameSite: "Strict" } as const;
const lifetime = 30 * 24 * 60 * 60;
const profileCookie = cookie + "_profile";
const directory = new URL("../.local/", import.meta.url);
const avatarDir = fileURLToPath(new URL("avatars/", directory));
const file = new URL("sessions.json", directory);
const persistent = process.env.NODE_ENV === "production";
const failures = new Map<string, { count: number; until: number }>();

function loginConfig() {
  const code = process.env.MUSIC_PASSCODE;
  if (code !== undefined) {
    if (!/^\d{4}$/.test(code)) throw new Error("MUSIC_PASSCODE 必须为四位数字");
    const salt = randomBytes(16);
    return { salt, verifier: scryptSync(code, salt, 32) };
  }
  try {
    const stored = JSON.parse(readFileSync(new URL("login.json", directory), "utf8"));
    if (!/^[a-f0-9]{32}$/.test(stored.salt) || !/^[a-f0-9]{64}$/.test(stored.verifier))
      throw new Error("登录配置格式错误");
    return { salt: Buffer.from(stored.salt, "hex"), verifier: Buffer.from(stored.verifier, "hex") };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
let config: ReturnType<typeof loginConfig>;

export interface User {
  name: string;
  avatar: number;
  avatarUrl?: string;
}
interface StoredProfile {
  owner: string;
  listenedMs: number;
  user: User;
  device?: string;
}
export interface Session extends StoredProfile {
  voter: symbol;
  lastVote?: number;
  push?: ReturnType<typeof subscription>;
  lastPush?: number;
  lastPushTest?: number;
  creditedThrough?: number;
  onlineThrough?: number;
  expires: number;
  controller: AbortController;
}

const avatarKeyPattern = /^[a-f0-9]{16}-[a-f0-9]{20}$/;
const mimeToExt: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};
const extToMime: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  png: "image/png",
};
const memoryAvatars = new Map<string, { mime: string; data: Buffer }>();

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

function readCustomAvatar(key: string): { mime: string; data: Buffer } | null {
  if (!avatarKeyPattern.test(key)) return null;
  const cached = memoryAvatars.get(key);
  if (cached) return cached;
  if (!persistent || !existsSync(avatarDir)) return null;
  for (const [ext, mime] of Object.entries(extToMime)) {
    const target = join(avatarDir, `${key}.${ext}`);
    if (existsSync(target)) {
      try {
        const data = readFileSync(target);
        const entry = { mime, data };
        memoryAvatars.set(key, entry);
        return entry;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function removeOwnerAvatars(ownerPrefix: string, keepKey?: string) {
  for (const key of memoryAvatars.keys()) {
    if (key.startsWith(ownerPrefix + "-") && key !== keepKey) memoryAvatars.delete(key);
  }
  if (!persistent || !existsSync(avatarDir)) return;
  try {
    for (const entry of readdirSync(avatarDir)) {
      if (!entry.startsWith(ownerPrefix + "-")) continue;
      if (keepKey && entry.startsWith(keepKey + ".")) continue;
      rmSync(join(avatarDir, entry), { force: true });
    }
  } catch {
    /* Old avatar cleanup is best-effort. */
  }
}

function sanitizeLoadedUser(raw: User): User {
  const clean: User = {
    name: typeof raw?.name === "string" ? raw.name : "听众",
    avatar: normalizeAvatarIndex(raw?.avatar),
  };
  if (typeof raw?.avatarUrl === "string" && /^\/api\/session\/avatar\/[a-f0-9]{16}-[a-f0-9]{20}$/.test(raw.avatarUrl)) {
    const key = raw.avatarUrl.slice("/api/session/avatar/".length);
    if (!persistent || readCustomAvatar(key)) clean.avatarUrl = raw.avatarUrl;
  }
  return clean;
}

const sessions = new Map<string, Session>();
// Signed-out profiles carry no login credential, push subscription or room state.
// Only a successful login on the same browser with the latest nickname can resume one.
const profiles = new Map<string, StoredProfile>();
function remember({ owner, user, listenedMs, device }: StoredProfile) {
  if (device) profiles.set(device + ":" + user.name, { owner, user, listenedMs, device });
}
function deviceId(c: Context) {
  const existing = parse(c.req.header("cookie") || "", profileCookie)[profileCookie];
  const key = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString("hex");
  setCookie(c, profileCookie, key, { ...cookieOptions, path: "/api/session", maxAge: 365 * 86400 });
  return digest(key);
}
type SavedSession = [string | null, User, number, unknown?, number?, string?, string?];
if (persistent) {
  try {
    const entries: SavedSession[] = JSON.parse(readFileSync(file, "utf8"));
    for (const [id, rawUser, expires, push, listenedMs = 0, owner, device] of entries) {
      const user = sanitizeLoadedUser(rawUser);
      if (id && expires > Date.now()) {
        sessions.set(id, {
          user,
          expires,
          push: subscription(push),
          owner: owner || digest(id),
          device,
          listenedMs,
          controller: new AbortController(),
          voter: Symbol(),
        });
      } else if (owner) {
        remember({ user, owner, device, listenedMs });
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function save() {
  if (!persistent) return;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = new URL("sessions.tmp", directory);
  const entries: SavedSession[] = [];
  for (const { user, listenedMs, owner, device } of profiles.values())
    entries.push([null, user, 0, null, listenedMs, owner, device]);
  for (const [id, { user, expires, push, listenedMs, owner, device }] of sessions)
    entries.push([id, user, expires, push, listenedMs, owner, device]);
  writeFileSync(temp, JSON.stringify(entries), { mode: 0o600 });
  renameSync(temp, file);
}

let listeningSave: NodeJS.Timeout | undefined;
export function saveListening() {
  if (!persistent || listeningSave) return;
  listeningSave = setTimeout(() => {
    listeningSave = undefined;
    try { save(); } catch { console.warn("听歌时长暂未保存"); }
  }, 1500).unref();
}
if (persistent) process.once("exit", () => { if (listeningSave) save(); });

function revoke(id: string) {
  const session = sessions.get(id);
  if (!session) return;
  remember(session);
  session.controller.abort();
  sessions.delete(id);
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function sessionId(header?: string) {
  const token = parse(header || "", cookie)[cookie];
  return token ? digest(token) : "";
}

export function getSession(header?: string) {
  const session = sessions.get(sessionId(header));
  return session && session.expires > Date.now() ? session : null;
}

function nickname(value: unknown) {
  const name = typeof value === "string" ? value.normalize("NFKC").trim() : "";
  return name.length <= 20 && !/[\p{Cc}\p{Zl}\p{Zp}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(name) ? name : "";
}

const nameListeners = new Set<(session: Session) => void>();
export function onNicknameChange(listener: (session: Session) => void) {
  nameListeners.add(listener);
  return () => nameListeners.delete(listener);
}

export interface RoomPresenceInfo {
  online: boolean;
  listening: boolean;
  multiplier: number;
  studioPeers: number;
}
export type RoomPresenceMap = Map<string, RoomPresenceInfo>;
let presenceProvider: (() => RoomPresenceMap) | null = null;
export function setRoomPresenceProvider(provider: () => RoomPresenceMap) {
  presenceProvider = provider;
  return () => {
    if (presenceProvider === provider) presenceProvider = null;
  };
}

export interface ExpGainNotice {
  owner: string;
  amount: number;
  reason: string;
  kind: ExpGainKind;
  totalMs: number;
  previousLevel: number;
  level: number;
}
const expListeners = new Set<(notice: ExpGainNotice) => void>();
export function onExpGain(listener: (notice: ExpGainNotice) => void) {
  expListeners.add(listener);
  return () => expListeners.delete(listener);
}

/**
 * Grants instant bonus EXP (`1 EXP = 1000 listenedMs`) to all active sessions and
 * stored profiles belonging to `owner`, persists to disk, and notifies active sockets.
 */
export function grantOwnerExp(
  owner: string,
  exp: number,
  reason: string,
  kind: "bonus" | "crit" = "bonus",
): boolean {
  const amount = Math.floor(exp);
  if (!owner || !Number.isFinite(amount) || amount <= 0) return false;
  const deltaMs = amount * 1000;
  let found = false;
  let previousMs = 0;
  let nextMs = 0;

  for (const session of sessions.values()) {
    if (session.owner !== owner) continue;
    previousMs = Math.max(previousMs, session.listenedMs);
    session.listenedMs += deltaMs;
    nextMs = Math.max(nextMs, session.listenedMs);
    found = true;
  }
  for (const profile of profiles.values()) {
    if (profile.owner !== owner) continue;
    if (!found) previousMs = Math.max(previousMs, profile.listenedMs);
    profile.listenedMs = Math.max(nextMs, profile.listenedMs + deltaMs);
    nextMs = Math.max(nextMs, profile.listenedMs);
    found = true;
  }
  if (!found) return false;

  saveListening();
  const previousLevel = listeningLevel(previousMs);
  const level = listeningLevel(nextMs);
  const notice: ExpGainNotice = {
    owner,
    amount,
    reason,
    kind,
    totalMs: nextMs,
    previousLevel,
    level,
  };
  for (const listener of expListeners) listener(notice);
  return true;
}

export function buildLeaderboard(currentOwner: string): LeaderboardEntry[] {
  const merged = new Map<string, { owner: string; user: User; listenedMs: number; activeSession: boolean }>();
  for (const entry of profiles.values()) {
    const prev = merged.get(entry.owner);
    if (!prev || entry.listenedMs >= prev.listenedMs) {
      merged.set(entry.owner, {
        owner: entry.owner,
        user: entry.user,
        listenedMs: Math.max(prev?.listenedMs ?? 0, entry.listenedMs),
        activeSession: false,
      });
    }
  }
  const now = Date.now();
  for (const entry of sessions.values()) {
    if (entry.expires <= now) continue;
    const prev = merged.get(entry.owner);
    merged.set(entry.owner, {
      owner: entry.owner,
      user: entry.user,
      listenedMs: Math.max(prev?.listenedMs ?? 0, entry.listenedMs),
      activeSession: true,
    });
  }

  const live = presenceProvider ? presenceProvider() : new Map<string, RoomPresenceInfo>();
  const rows = [...merged.values()].map((item) => {
    const state = live.get(item.owner) || {
      online: false,
      listening: false,
      multiplier: 0,
      studioPeers: 0,
    };
    const level = listeningLevel(item.listenedMs);
    return {
      owner: item.owner,
      name: item.user.name,
      avatar: normalizeAvatarIndex(item.user.avatar),
      ...(item.user.avatarUrl ? { avatarUrl: item.user.avatarUrl } : {}),
      listenedMs: item.listenedMs,
      level,
      title: listeningTitle(level),
      tier: listeningTier(level),
      exp: listeningExp(item.listenedMs),
      progress: Math.min(1, Math.max(0, (item.listenedMs % levelInterval) / levelInterval)),
      online: state.online,
      listening: state.listening,
      multiplier: state.multiplier,
      studioPeers: state.studioPeers,
      mine: item.owner === currentOwner,
    };
  });

  rows.sort((a, b) => {
    if (b.listenedMs !== a.listenedMs) return b.listenedMs - a.listenedMs;
    if (a.listening !== b.listening) return a.listening ? -1 : 1;
    if (a.online !== b.online) return a.online ? -1 : 1;
    return a.name.localeCompare(b.name, "zh-CN");
  });

  return rows.map(({ owner: _owner, listenedMs: _ms, ...rest }, idx) => ({
    rank: idx + 1,
    ...rest,
  }));
}

export const sessionRoutes = new Hono<{ Bindings: HttpBindings }>();
export function offlineActivity(online: Set<Session>, kind: "chat" | "song") {
  if (httpsHost) notifyOffline(sessions.values(), online, kind, save);
}
sessionRoutes.get("/push", (c) => {
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  return c.json({ publicKey: pushKey(), enabled: Boolean(session.push) });
});
sessionRoutes.post("/push", bodyLimit({ maxSize: 4096 }), async c => {
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  if (!httpsHost || !c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "离线推送仅支持 HTTPS" }, 400);
  const data = await c.req.json().catch(() => null);
  const target = subscription(data?.subscription);
  if (!target && data?.subscription !== null)
    return c.json({ error: "暂不支持这个浏览器的推送服务" }, 400);
  if (target) {
    for (const entry of sessions.values())
      if (entry.push?.endpoint === target.endpoint) entry.push = undefined;
  }
  session.push = target;
  save();
  return c.json({ enabled: Boolean(target) });
});
sessionRoutes.post("/push/test", bodyLimit({ maxSize: 128 }), async c => {
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  if (!session.push || !httpsHost || !c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "请先开启关页推送" }, 400);
  const now = Date.now();
  if (now - (session.lastPushTest || 0) < 30000) return c.json({ error: "请在 30 秒后再试" }, 429);
  session.lastPushTest = now;
  try {
    await sendActivity(session.push, "test");
    return c.json({ ok: true });
  } catch {
    return c.json({ error: "关页推送暂时无法送达。保持网页打开，后台系统通知仍可用" }, 502);
  }
});
sessionRoutes.get("/leaderboard", (c) => {
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  return c.json({ items: buildLeaderboard(session.owner) });
});
sessionRoutes.get("/avatar/:key", (c) => {
  if (!getSession(c.req.header("cookie"))) return c.json({ error: "请先登录" }, 401);
  const entry = readCustomAvatar(c.req.param("key"));
  if (!entry) return c.json({ error: "头像不存在" }, 404);
  return new Response(new Uint8Array(entry.data), {
    status: 200,
    headers: {
      "Content-Type": entry.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
});
sessionRoutes.post("/avatar", bodyLimit({ maxSize: 160 * 1024 }), async (c) => {
  if (!c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "请使用 JSON 格式设置头像" }, 415);
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  const input = await c.req.json().catch(() => null);
  if (!input || typeof input !== "object") return c.json({ error: "头像参数无效" }, 400);

  const ownerPrefix = session.owner.slice(0, 16);
  if (typeof input.dataUrl === "string") {
    const match = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+=*)$/.exec(input.dataUrl.trim());
    if (!match) return c.json({ error: "仅支持 PNG、JPG 或 WebP 格式头像" }, 400);
    const mime = match[1];
    const buf = Buffer.from(match[2], "base64");
    if (!buf.length || buf.length > maxAvatarBytes || !hasValidImageMagic(mime, buf)) {
      return c.json({ error: "头像图片无效或体积过大（上限 96 KB）" }, 400);
    }
    const hash = createHash("sha256").update(buf).digest("hex").slice(0, 20);
    const key = `${ownerPrefix}-${hash}`;
    try {
      if (persistent) {
        mkdirSync(avatarDir, { recursive: true, mode: 0o700 });
        const ext = mimeToExt[mime];
        const tmp = join(avatarDir, `${key}.tmp`);
        writeFileSync(tmp, buf, { mode: 0o600 });
        renameSync(tmp, join(avatarDir, `${key}.${ext}`));
      }
      memoryAvatars.set(key, { mime, data: buf });
      removeOwnerAvatars(ownerPrefix, key);
      session.user.avatarUrl = `/api/session/avatar/${key}`;
      save();
    } catch {
      return c.json({ error: "头像保存失败，请稍后重试" }, 500);
    }
  } else if (input.random === true) {
    const currentIdx = normalizeAvatarIndex(session.user.avatar);
    const nextIdx = (currentIdx + 1 + randomInt(presetAvatarCount - 1)) % presetAvatarCount;
    session.user.avatar = nextIdx;
    delete session.user.avatarUrl;
    removeOwnerAvatars(ownerPrefix);
    try { save(); } catch { return c.json({ error: "头像保存失败，请稍后重试" }, 500); }
  } else if (typeof input.avatar === "number" && Number.isInteger(input.avatar) && input.avatar >= 0 && input.avatar < presetAvatarCount) {
    session.user.avatar = input.avatar;
    delete session.user.avatarUrl;
    removeOwnerAvatars(ownerPrefix);
    try { save(); } catch { return c.json({ error: "头像保存失败，请稍后重试" }, 500); }
  } else {
    return c.json({ error: "请选择有效的预置头像或上传图片" }, 400);
  }

  for (const listener of nameListeners) listener(session);
  return c.json({ user: session.user });
});
sessionRoutes.get("/", (c) => {
  const session = getSession(c.req.header("cookie"));
  // Upgrade existing logins in place without interrupting playback.
  if (session && !session.device) {
    session.device = deviceId(c);
    save();
  }
  return c.json({ user: session?.user ?? null });
});
sessionRoutes.post("/nickname", bodyLimit({ maxSize: 1024 }), async (c) => {
  if (!c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "请使用 JSON 格式修改昵称" }, 415);
  const input = await c.req.json().catch(() => null);
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  const name = nickname(input?.name);
  if (!name) return c.json({ error: "请输入 1 至 20 个字符的昵称" }, 400);
  const previous = session.user.name;
  if (name !== previous) {
    if (session.device && profiles.has(session.device + ":" + name))
      return c.json({ error: "此浏览器已保存该昵称的听歌记录，请换一个昵称" }, 409);
    session.user.name = name;
    try {
      save();
    } catch {
      session.user.name = previous;
      return c.json({ error: "昵称未能保存，请稍后重试" }, 500);
    }
    for (const listener of nameListeners) listener(session);
  }
  return c.json({ user: session.user });
});
sessionRoutes.post("/", bodyLimit({ maxSize: 1024 }), async (c) => {
  if (!c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "请使用 JSON 格式登录" }, 415);
  const input = await c.req.json().catch(() => null);
  const name = nickname(input?.name);
  if (!name)
    return c.json({ error: "请输入 1 至 20 个字符的昵称" }, 400);

  const now = Date.now();
  for (const [ip, state] of failures) if (state.until <= now) failures.delete(ip);
  const ip = c.env?.incoming?.socket.remoteAddress || "local";
  const attempts = failures.get(ip) || { count: 0, until: now + 60000 };
  if (attempts.count >= 10) {
    c.header("Retry-After", String(Math.ceil((attempts.until - now) / 1000)));
    return c.json({ error: "尝试次数过多，请稍后再试" }, 429);
  }
  attempts.count++;
  failures.set(ip, attempts);
  config ??= loginConfig();
  if (!config) return c.json({ error: "请联系管理员设置音乐室口令" }, 503);
  const { salt, verifier } = config;
  if (typeof input?.passcode !== "string" || !/^\d{4}$/.test(input.passcode) ||
      !timingSafeEqual(await derive(input.passcode, salt, verifier.length) as Buffer, verifier))
    return c.json({ error: "口令不正确，请重新输入" }, 401);
  failures.delete(ip);
  for (const [id, item] of sessions) if (item.expires <= now) revoke(id);
  revoke(sessionId(c.req.header("cookie")));
  const token = randomBytes(32).toString("hex");
  const id = digest(token);
  setCookie(c, cookie, token, { ...cookieOptions, maxAge: lifetime });
  const device = deviceId(c);
  const key = device + ":" + name;
  const previous = profiles.get(key);
  profiles.delete(key);
  const user: User = previous
    ? {
        name: previous.user.name,
        avatar: normalizeAvatarIndex(previous.user.avatar),
        ...(previous.user.avatarUrl ? { avatarUrl: previous.user.avatarUrl } : {}),
      }
    : { name, avatar: randomInt(presetAvatarCount) };
  sessions.set(id, { user, device, owner: previous?.owner ?? digest(id), listenedMs: previous?.listenedMs ?? 0,
    expires: now + lifetime * 1000, controller: new AbortController(), voter: Symbol() });
  save();
  return c.json({ user });
});
sessionRoutes.delete("/", (c) => {
  const id = sessionId(c.req.header("cookie"));
  if (sessions.has(id)) {
    revoke(id);
    save();
  }
  deleteCookie(c, cookie, cookieOptions);
  return c.json({ ok: true });
});
