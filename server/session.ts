import { createHash, randomBytes, randomInt, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { Hono, type Context } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { deleteCookie, setCookie } from "hono/cookie";
import { parse } from "hono/utils/cookie";
import { notifyOffline, pushKey, sendActivity, subscription } from "./push.js";
import { httpsHost } from "./access.js";
import { bodyLimit } from "hono/body-limit";

const derive = promisify(scrypt);
const cookie = httpsHost ? "__Secure-music_web_session" : "music_web_session";
const cookieOptions = { path: "/api", secure: Boolean(httpsHost), httpOnly: true, sameSite: "Strict" } as const;
const lifetime = 30 * 24 * 60 * 60;
const profileCookie = cookie + "_profile";
const directory = new URL("../.local/", import.meta.url);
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

interface User { name: string; avatar: number }
interface Profile {
  owner: string;
  listenedMs: number;
  user: User;
  device?: string;
}
export interface Session extends Profile {
  voter: symbol;
  lastVote?: number;
  push?: ReturnType<typeof subscription>;
  lastPush?: number;
  lastPushTest?: number;
  expires: number;
  controller: AbortController;
}

const sessions = new Map<string, Session>();
// Signed-out profiles carry no login credential, push subscription or room state.
// Only a successful login on the same browser with the latest nickname can resume one.
const profiles = new Map<string, Profile>();
function remember({ owner, user, listenedMs, device }: Profile) {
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
    for (const [id, user, expires, push, listenedMs = 0, owner, device] of entries) {
      if (id && expires > Date.now()) sessions.set(id, { user, expires, push: subscription(push), owner: owner || digest(id), device, listenedMs, controller: new AbortController(), voter: Symbol() });
      else if (owner) remember({ user, owner, device, listenedMs });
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
  const user = previous?.user ?? { name, avatar: randomInt(64) };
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
