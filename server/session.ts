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
import type { TodayTopSong } from "../shared/listening-stats.js";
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

const pinPattern = /^\d{4}$/;
const savedPinPattern = /^([a-f0-9]{32}):([a-f0-9]{64})$/;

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

export interface OwnerAccount {
  owner: string;
  user: User;
  listenedMs: number;
  device?: string;
  pinSalt?: Buffer;
  pinVerifier?: Buffer;
  creditedThrough?: number;
  onlineThrough?: number;
  voter: symbol;
}

export interface Session {
  readonly owner: string;
  user: User;
  listenedMs: number;
  device?: string;
  readonly hasPin?: boolean;
  readonly voter: symbol;
  lastVote?: number;
  push?: ReturnType<typeof subscription>;
  lastPush?: number;
  lastPushTest?: number;
  creditedThrough?: number;
  onlineThrough?: number;
  expires: number;
  controller: AbortController;
}

interface InternalSession extends Session {
  account: OwnerAccount;
  readonly hasPin: boolean;
}

function initialPinCredential() {
  // Keep the migration credential out of source, browser assets and error messages.
  config ??= loginConfig();
  if (!config) throw new Error("请先设置房间口令，再迁移旧账号");
  return config;
}

async function hashPin(pin: string, salt = randomBytes(16)) {
  return { salt, verifier: (await derive(pin, salt, 32)) as Buffer };
}

async function verifyPin(pin: string, salt: Buffer, verifier: Buffer): Promise<boolean> {
  if (!pinPattern.test(pin)) return false;
  const derived = (await derive(pin, salt, verifier.length)) as Buffer;
  return timingSafeEqual(derived, verifier);
}

function encodePinCredential(salt?: Buffer, verifier?: Buffer): string | undefined {
  return salt && verifier ? `${salt.toString("hex")}:${verifier.toString("hex")}` : undefined;
}

function decodePinCredential(raw: unknown): { salt: Buffer; verifier: Buffer } | null {
  if (typeof raw !== "string") return null;
  const match = savedPinPattern.exec(raw);
  return match ? { salt: Buffer.from(match[1], "hex"), verifier: Buffer.from(match[2], "hex") } : null;
}

function createSession(
  account: OwnerAccount,
  init: {
    expires: number;
    device?: string;
    push?: ReturnType<typeof subscription>;
  },
): InternalSession {
  let currentAccount = account;
  const controller = new AbortController();
  return {
    get account() {
      return currentAccount;
    },
    set account(next: OwnerAccount) {
      currentAccount = next;
    },
    get owner() {
      return currentAccount.owner;
    },
    get user() {
      return currentAccount.user;
    },
    set user(next: User) {
      currentAccount.user = next;
    },
    get listenedMs() {
      return currentAccount.listenedMs;
    },
    set listenedMs(next: number) {
      currentAccount.listenedMs = next;
    },
    get hasPin() {
      return Boolean(currentAccount.pinSalt && currentAccount.pinVerifier);
    },
    get voter() {
      return currentAccount.voter;
    },
    get creditedThrough() {
      return currentAccount.creditedThrough;
    },
    set creditedThrough(next: number | undefined) {
      currentAccount.creditedThrough = next;
    },
    get onlineThrough() {
      return currentAccount.onlineThrough;
    },
    set onlineThrough(next: number | undefined) {
      currentAccount.onlineThrough = next;
    },
    device: init.device ?? currentAccount.device,
    push: init.push,
    expires: init.expires,
    controller,
  };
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

function nickname(value: unknown) {
  const name = typeof value === "string" ? value.normalize("NFKC").trim() : "";
  return name.length <= 20 && !/[\p{Cc}\p{Zl}\p{Zp}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(name) ? name : "";
}

function sanitizeLoadedUser(raw: User): User {
  const cleanName = nickname(raw?.name) || "听众";
  const clean: User = {
    name: cleanName,
    avatar: normalizeAvatarIndex(raw?.avatar),
  };
  if (typeof raw?.avatarUrl === "string" && /^\/api\/session\/avatar\/[a-f0-9]{16}-[a-f0-9]{20}$/.test(raw.avatarUrl)) {
    const key = raw.avatarUrl.slice("/api/session/avatar/".length);
    if (!persistent || readCustomAvatar(key)) clean.avatarUrl = raw.avatarUrl;
  }
  return clean;
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

const sessions = new Map<string, InternalSession>();
// PIN-protected global accounts indexed by nickname (one canonical owner across all browsers/IPs).
const pinAccountsByName = new Map<string, OwnerAccount>();
// Device-scoped fallback profiles used only when no PIN is supplied (legacy automated tests).
const legacyProfiles = new Map<string, OwnerAccount>();
// Redirect only after a user explicitly joins an account using its PIN.
const mergedOwners = new Map<string, string>();

export function canonicalOwner(owner: string): string {
  let cur = owner;
  const seen = new Set<string>();
  while (mergedOwners.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    cur = mergedOwners.get(cur)!;
  }
  return cur;
}

const mergeListeners = new Set<(fromOwner: string, toOwner: string, user: User) => void>();
export function onOwnerMerge(listener: (fromOwner: string, toOwner: string, user: User) => void) {
  mergeListeners.add(listener);
  return () => mergeListeners.delete(listener);
}

function deviceId(c: Context) {
  const existing = parse(c.req.header("cookie") || "", profileCookie)[profileCookie];
  const key = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString("hex");
  setCookie(c, profileCookie, key, { ...cookieOptions, path: "/api/session", maxAge: 365 * 86400 });
  return digest(key);
}

export type SavedSession = [string | null, User, number, unknown?, number?, string?, string?, string?];

/**
 * Parses and migrates persisted `sessions.json` rows:
 * - For legacy accounts, snapshot the configured credential once, until the user changes their PIN.
 * - A shared nickname does not establish identity. Only rows with the same owner coalesce.
 */
export function parseAndMigrateSavedEntries(entries: SavedSession[], now = Date.now()) {
  interface OwnerBucket {
    owner: string;
    user: User;
    listenedMs: number;
    device?: string;
    pin: { salt: Buffer; verifier: Buffer } | null;
    hasActiveSession: boolean;
  }

  const byOwner = new Map<string, OwnerBucket>();
  const activeRows: Array<{
    id: string;
    owner: string;
    expires: number;
    push: ReturnType<typeof subscription>;
    device?: string;
  }> = [];
  let migrated = false;

  for (const [id, rawUser, expires, rawPush, rawMs = 0, rawOwner, device, rawPin] of entries) {
    const user = sanitizeLoadedUser(rawUser);
    const listenedMs = Number.isFinite(rawMs) && rawMs > 0 ? Math.floor(rawMs) : 0;
    const owner = rawOwner || (id ? digest(id) : "");
    if (!owner) continue;
    const pin = decodePinCredential(rawPin);
    if (!pin) migrated = true;
    const isActive = Boolean(id && expires > now);

    const existing = byOwner.get(owner);
    if (!existing) {
      byOwner.set(owner, {
        owner,
        user,
        listenedMs,
        device,
        pin,
        hasActiveSession: isActive,
      });
    } else {
      if (listenedMs >= existing.listenedMs) {
        existing.listenedMs = listenedMs;
        existing.user = {
          ...user,
          ...(user.avatarUrl || !existing.user.avatarUrl ? {} : { avatarUrl: existing.user.avatarUrl }),
        };
      } else if (!existing.user.avatarUrl && user.avatarUrl) {
        existing.user.avatarUrl = user.avatarUrl;
      }
      if (!existing.pin && pin) existing.pin = pin;
      if (!existing.device && device) existing.device = device;
      if (isActive) existing.hasActiveSession = true;
    }

    if (isActive && id) {
      activeRows.push({
        id,
        owner,
        expires,
        push: subscription(rawPush),
        device,
      });
    }
  }

  const byName = new Map<string, OwnerBucket[]>();
  for (const bucket of byOwner.values()) {
    const list = byName.get(bucket.user.name) || [];
    list.push(bucket);
    byName.set(bucket.user.name, list);
  }

  const migratedAccounts = new Map<string, OwnerAccount>();
  const reservedNames = new Set(byName.keys());

  for (const [name, buckets] of byName) {
    if (buckets.length > 1) migrated = true;
    buckets.sort((a, b) => {
      if (Boolean(a.pin) !== Boolean(b.pin)) return a.pin ? -1 : 1;
      if (b.listenedMs !== a.listenedMs) return b.listenedMs - a.listenedMs;
      if (Boolean(a.user.avatarUrl) !== Boolean(b.user.avatarUrl)) return a.user.avatarUrl ? -1 : 1;
      if (a.hasActiveSession !== b.hasActiveSession) return a.hasActiveSession ? -1 : 1;
      return 0;
    });

    let suffix = 2;
    for (const item of buckets) {
      let assigned = name;
      if (item !== buckets[0]) {
        do {
          const tag = " (" + suffix++ + ")";
          // Keep the login limit without splitting a UTF-16 surrogate pair.
          const prefix = name.slice(0, 20 - tag.length).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
          assigned = prefix + tag;
        } while (reservedNames.has(assigned));
        reservedNames.add(assigned);
      }
      const credential = item.pin ?? initialPinCredential();
      migratedAccounts.set(item.owner, {
        owner: item.owner,
        user: { ...item.user, name: assigned },
        listenedMs: item.listenedMs,
        device: item.device,
        pinSalt: credential.salt,
        pinVerifier: credential.verifier,
        voter: Symbol(),
      });
    }
  }

  return {
    accounts: migratedAccounts,
    activeRows,
    migrated,
  };
}

export function serializeSavedEntries(
  activeSessions: Iterable<[string, InternalSession]>,
  pinAccounts: Iterable<OwnerAccount>,
  unboundProfiles: Iterable<OwnerAccount> = [],
): SavedSession[] {
  const entries: SavedSession[] = [];
  const savedOwners = new Set<string>();

  for (const [id, session] of activeSessions) {
    const pinCred = encodePinCredential(session.account.pinSalt, session.account.pinVerifier);
    entries.push(
      pinCred
        ? [id, session.user, session.expires, session.push, session.listenedMs, session.owner, session.device, pinCred]
        : [id, session.user, session.expires, session.push, session.listenedMs, session.owner, session.device],
    );
    savedOwners.add(session.owner);
  }

  for (const account of pinAccounts) {
    if (savedOwners.has(account.owner)) continue;
    const pinCred = encodePinCredential(account.pinSalt, account.pinVerifier);
    entries.push(
      pinCred
        ? [null, account.user, 0, null, account.listenedMs, account.owner, account.device, pinCred]
        : [null, account.user, 0, null, account.listenedMs, account.owner, account.device],
    );
    savedOwners.add(account.owner);
  }

  for (const account of unboundProfiles) {
    if (savedOwners.has(account.owner)) continue;
    entries.push([null, account.user, 0, null, account.listenedMs, account.owner, account.device]);
    savedOwners.add(account.owner);
  }

  return entries;
}

function save() {
  if (!persistent) return;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = new URL("sessions.tmp", directory);
  const entries = serializeSavedEntries(sessions.entries(), pinAccountsByName.values(), legacyProfiles.values());
  writeFileSync(temp, JSON.stringify(entries), { mode: 0o600 });
  renameSync(temp, file);
}

if (persistent) {
  try {
    const rawEntries: SavedSession[] = JSON.parse(readFileSync(file, "utf8"));
    const loaded = parseAndMigrateSavedEntries(rawEntries);
    for (const account of loaded.accounts.values()) {
      pinAccountsByName.set(account.user.name, account);
    }
    for (const row of loaded.activeRows) {
      const account = loaded.accounts.get(row.owner);
      if (!account) continue;
      sessions.set(row.id, createSession(account, { expires: row.expires, push: row.push, device: row.device }));
    }
    if (loaded.migrated) {
      try {
        save();
      } catch {
        console.warn("旧账号 PIN 迁移暂未落盘");
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

let listeningSave: NodeJS.Timeout | undefined;
export function saveListening() {
  if (!persistent || listeningSave) return;
  listeningSave = setTimeout(() => {
    listeningSave = undefined;
    try {
      save();
    } catch {
      console.warn("听歌时长暂未保存");
    }
  }, 1500).unref();
}
if (persistent) process.once("exit", () => { if (listeningSave) save(); });

function allKnownAccounts(now = Date.now()): Map<string, OwnerAccount> {
  const map = new Map<string, OwnerAccount>();
  for (const account of legacyProfiles.values()) map.set(account.owner, account);
  for (const account of pinAccountsByName.values()) map.set(account.owner, account);
  for (const session of sessions.values()) {
    if (session.expires > now) map.set(session.owner, session.account);
  }
  return map;
}

export function accountName(owner: string) {
  for (const account of pinAccountsByName.values()) {
    if (account.owner === owner) return account.user.name;
  }
}

function absorbUnboundAccount(target: OwnerAccount, source: OwnerAccount) {
  if (target.owner === source.owner || source.pinVerifier) return;
  target.listenedMs += source.listenedMs;
  if (!target.user.avatarUrl && source.user.avatarUrl) {
    target.user.avatarUrl = source.user.avatarUrl;
  }
  mergedOwners.set(source.owner, target.owner);
  for (const [key, entry] of legacyProfiles) {
    if (entry.owner === source.owner) legacyProfiles.delete(key);
  }
  for (const session of sessions.values()) {
    if (session.owner === source.owner) {
      session.account = target;
    }
  }
  for (const listener of mergeListeners) listener(source.owner, target.owner, target.user);
}

function revoke(id: string) {
  const session = sessions.get(id);
  if (!session) return;
  if (!session.hasPin && session.device) {
    legacyProfiles.set(session.device + ":" + session.user.name, session.account);
  }
  session.controller.abort();
  sessions.delete(id);
}

function sessionId(header?: string) {
  const token = parse(header || "", cookie)[cookie];
  return token ? digest(token) : "";
}

export function getSession(header?: string) {
  const session = sessions.get(sessionId(header));
  return session && session.expires > Date.now() ? session : null;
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
  hideTitle?: boolean;
}
export type RoomPresenceMap = Map<string, RoomPresenceInfo>;
let presenceProvider: (() => RoomPresenceMap) | null = null;
export function setRoomPresenceProvider(provider: () => RoomPresenceMap) {
  presenceProvider = provider;
  return () => {
    if (presenceProvider === provider) presenceProvider = null;
  };
}

let todayTopSongProvider: ((owner: string, tzOffset?: unknown) => TodayTopSong | null) | null = null;
export function setTodayTopSongProvider(provider: (owner: string, tzOffset?: unknown) => TodayTopSong | null) {
  todayTopSongProvider = provider;
  return () => {
    if (todayTopSongProvider === provider) todayTopSongProvider = null;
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
 * Grants instant bonus EXP (`1 EXP = 1000 listenedMs`) to the canonical `OwnerAccount`
 * for `owner`, persists to disk, and notifies all active sockets across browsers.
 */
export function grantOwnerExp(
  owner: string,
  exp: number,
  reason: string,
  kind: "bonus" | "crit" = "bonus",
): boolean {
  const amount = Math.floor(exp);
  if (!owner || !Number.isFinite(amount) || amount <= 0) return false;
  const targetOwner = canonicalOwner(owner);
  const account = allKnownAccounts(0).get(targetOwner);
  if (!account) return false;

  const previousMs = account.listenedMs;
  const nextMs = previousMs + amount * 1000;
  account.listenedMs = nextMs;

  saveListening();
  const previousLevel = listeningLevel(previousMs);
  const level = listeningLevel(nextMs);
  const notice: ExpGainNotice = {
    owner: targetOwner,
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

export const maxLeaderboardItems = 10;

export function buildLeaderboardData(currentOwner: string, rawTzOffset?: unknown): {
  items: LeaderboardEntry[];
  total: number;
  myRank: number;
} {
  const resolvedOwner = canonicalOwner(currentOwner);
  const merged = allKnownAccounts();
  const live = presenceProvider ? presenceProvider() : new Map<string, RoomPresenceInfo>();

  const rows = [...merged.values()].map((account) => {
    const state = live.get(account.owner) || {
      online: false,
      listening: false,
      multiplier: 0,
      studioPeers: 0,
    };
    const isMine = account.owner === resolvedOwner;
    const todayTopSong =
      (!isMine && state.hideTitle) || !todayTopSongProvider
        ? null
        : todayTopSongProvider(account.owner, rawTzOffset);
    const level = listeningLevel(account.listenedMs);
    return {
      owner: account.owner,
      name: account.user.name,
      avatar: normalizeAvatarIndex(account.user.avatar),
      ...(account.user.avatarUrl ? { avatarUrl: account.user.avatarUrl } : {}),
      listenedMs: account.listenedMs,
      level,
      title: listeningTitle(level),
      tier: listeningTier(level),
      exp: listeningExp(account.listenedMs),
      progress: Math.min(1, Math.max(0, (account.listenedMs % levelInterval) / levelInterval)),
      online: state.online,
      listening: state.listening,
      multiplier: state.multiplier,
      studioPeers: state.studioPeers,
      mine: isMine,
      ...(todayTopSong ? { todayTopSong } : {}),
    };
  });

  rows.sort((a, b) => {
    if (b.listenedMs !== a.listenedMs) return b.listenedMs - a.listenedMs;
    if (a.listening !== b.listening) return a.listening ? -1 : 1;
    if (a.online !== b.online) return a.online ? -1 : 1;
    return a.name.localeCompare(b.name, "zh-CN");
  });

  const allRanked = rows.map(({ owner: _owner, listenedMs: _ms, ...rest }, idx) => ({
    rank: idx + 1,
    ...rest,
  }));
  const myRank = allRanked.find((entry) => entry.mine)?.rank ?? allRanked.length + 1;
  return {
    items: allRanked.slice(0, maxLeaderboardItems),
    total: allRanked.length,
    myRank,
  };
}

export function buildLeaderboard(currentOwner: string): LeaderboardEntry[] {
  return buildLeaderboardData(currentOwner).items;
}

function consumeRateLimit(c: Context, now = Date.now()) {
  for (const [ip, state] of failures) if (state.until <= now) failures.delete(ip);
  const ip = c.env?.incoming?.socket.remoteAddress || "local";
  const attempts = failures.get(ip) || { count: 0, until: now + 60000 };
  if (attempts.count >= 10) {
    c.header("Retry-After", String(Math.ceil((attempts.until - now) / 1000)));
    return { blocked: true as const, ip };
  }
  attempts.count++;
  failures.set(ip, attempts);
  return { blocked: false as const, ip };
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
  return c.json(buildLeaderboardData(session.owner, c.req.query("tz")));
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
    session.account.device ??= session.device;
    save();
  }
  return c.json({ user: session?.user ?? null, hasPin: Boolean(session?.hasPin) });
});
sessionRoutes.post("/pin", bodyLimit({ maxSize: 1024 }), async (c) => {
  if (!c.req.header("content-type")?.startsWith("application/json"))
    return c.json({ error: "请使用 JSON 格式设置个人 PIN" }, 415);
  const session = getSession(c.req.header("cookie"));
  if (!session) return c.json({ error: "请先登录" }, 401);
  const input = await c.req.json().catch(() => null);
  const newPin = typeof input?.newPin === "string" ? input.newPin.trim() : "";
  if (!pinPattern.test(newPin)) {
    return c.json({ error: "新个人 PIN 需为 4 位数字" }, 400);
  }

  if (session.hasPin) {
    const currentPin = typeof input?.currentPin === "string" ? input.currentPin.trim() : "";
    if (!pinPattern.test(currentPin)) {
      return c.json({ error: "请输入当前 4 位个人 PIN" }, 400);
    }
    const rate = consumeRateLimit(c);
    if (rate.blocked) return c.json({ error: "尝试次数过多，请稍后再试" }, 429);
    const ok = await verifyPin(currentPin, session.account.pinSalt!, session.account.pinVerifier!);
    if (!ok) {
      return c.json({ error: "当前个人 PIN 不正确" }, 401);
    }
    failures.delete(rate.ip);
    const { salt, verifier } = await hashPin(newPin);
    session.account.pinSalt = salt;
    session.account.pinVerifier = verifier;
    pinAccountsByName.set(session.user.name, session.account);
    try {
      save();
    } catch {
      return c.json({ error: "个人 PIN 保存失败，请稍后重试" }, 500);
    }
    return c.json({ ok: true, hasPin: true, user: session.user });
  }

  // Unbound session setting a PIN for the first time: if another browser already bound this
  // nickname with the matching PIN, merge both accounts seamlessly.
  const existing = pinAccountsByName.get(session.user.name);
  if (existing && existing.owner !== session.owner) {
    const rate = consumeRateLimit(c);
    if (rate.blocked) return c.json({ error: "尝试次数过多，请稍后再试" }, 429);
    const matched = await verifyPin(newPin, existing.pinSalt!, existing.pinVerifier!);
    if (!matched) {
      return c.json({ error: "该昵称已被绑定；输入一致的个人 PIN 可合并身份，或先修改昵称" }, 409);
    }
    failures.delete(rate.ip);
    absorbUnboundAccount(existing, session.account);
    try {
      save();
    } catch {
      return c.json({ error: "身份合并保存失败，请稍后重试" }, 500);
    }
    for (const listener of nameListeners) listener(session);
    return c.json({ ok: true, hasPin: true, merged: true, user: session.user });
  }

  const { salt, verifier } = await hashPin(newPin);
  session.account.pinSalt = salt;
  session.account.pinVerifier = verifier;
  pinAccountsByName.set(session.user.name, session.account);
  if (session.device) legacyProfiles.delete(session.device + ":" + session.user.name);
  try {
    save();
  } catch {
    return c.json({ error: "个人 PIN 保存失败，请稍后重试" }, 500);
  }
  return c.json({ ok: true, hasPin: true, user: session.user });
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
    const takenPin = pinAccountsByName.get(name);
    if (takenPin && takenPin.owner !== session.owner) {
      return c.json({ error: "该昵称已被其他用户占用，请换一个昵称" }, 409);
    }
    if (session.device) {
      const legacy = legacyProfiles.get(session.device + ":" + name);
      if (legacy && legacy.owner !== session.owner) {
        return c.json({ error: "此浏览器已保存该昵称的听歌记录，请换一个昵称" }, 409);
      }
    }
    const wasRegisteredPin = session.hasPin && pinAccountsByName.get(previous) === session.account;
    if (wasRegisteredPin) {
      pinAccountsByName.delete(previous);
      pinAccountsByName.set(name, session.account);
    }
    session.user.name = name;
    try {
      save();
    } catch {
      session.user.name = previous;
      if (wasRegisteredPin) {
        pinAccountsByName.delete(name);
        pinAccountsByName.set(previous, session.account);
      }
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

  const rawPin = input?.pin;
  const hasPinInput = rawPin !== undefined && rawPin !== null && rawPin !== "";
  if (hasPinInput && (typeof rawPin !== "string" || !pinPattern.test(rawPin))) {
    return c.json({ error: "个人 PIN 需为 4 位数字" }, 400);
  }

  const now = Date.now();
  const rate = consumeRateLimit(c, now);
  if (rate.blocked) return c.json({ error: "尝试次数过多，请稍后再试" }, 429);

  config ??= loginConfig();
  if (!config) return c.json({ error: "请联系管理员设置音乐室口令" }, 503);
  const { salt, verifier } = config;
  if (typeof input?.passcode !== "string" || !/^\d{4}$/.test(input.passcode) ||
      !timingSafeEqual(await derive(input.passcode, salt, verifier.length) as Buffer, verifier))
    return c.json({ error: "房间口令不正确，请重新输入" }, 401);

  const existingPinAccount = pinAccountsByName.get(name);
  if (existingPinAccount) {
    if (!hasPinInput) {
      return c.json({ error: "该昵称已绑定个人 PIN，请输入 4 位个人 PIN" }, 401);
    }
    const ok = await verifyPin(rawPin, existingPinAccount.pinSalt!, existingPinAccount.pinVerifier!);
    if (!ok) {
      return c.json({ error: "个人 PIN 不正确；若是新用户请换一个昵称" }, 401);
    }
    failures.delete(rate.ip);
    for (const [id, item] of sessions) if (item.expires <= now) revoke(id);
    revoke(sessionId(c.req.header("cookie")));
    const token = randomBytes(32).toString("hex");
    const id = digest(token);
    setCookie(c, cookie, token, { ...cookieOptions, maxAge: lifetime });
    const device = deviceId(c);
    existingPinAccount.device ??= device;
    const legacy = legacyProfiles.get(device + ":" + name);
    if (legacy && legacy.owner !== existingPinAccount.owner && !legacy.pinVerifier) {
      absorbUnboundAccount(existingPinAccount, legacy);
    }
    sessions.set(id, createSession(existingPinAccount, { device, expires: now + lifetime * 1000 }));
    save();
    return c.json({ user: existingPinAccount.user, hasPin: true });
  }

  failures.delete(rate.ip);
  for (const [id, item] of sessions) if (item.expires <= now) revoke(id);
  revoke(sessionId(c.req.header("cookie")));
  const token = randomBytes(32).toString("hex");
  const id = digest(token);
  setCookie(c, cookie, token, { ...cookieOptions, maxAge: lifetime });
  const device = deviceId(c);
  const key = device + ":" + name;
  const previous = legacyProfiles.get(key);
  legacyProfiles.delete(key);

  const account: OwnerAccount = previous
    ? {
        ...previous,
        device,
        user: {
          name: previous.user.name,
          avatar: normalizeAvatarIndex(previous.user.avatar),
          ...(previous.user.avatarUrl ? { avatarUrl: previous.user.avatarUrl } : {}),
        },
      }
    : {
        owner: digest(id),
        device,
        listenedMs: 0,
        user: { name, avatar: randomInt(presetAvatarCount) },
        voter: Symbol(),
      };

  if (hasPinInput) {
    const pinHash = await hashPin(rawPin);
    account.pinSalt = pinHash.salt;
    account.pinVerifier = pinHash.verifier;
    pinAccountsByName.set(name, account);
  }

  sessions.set(id, createSession(account, { device, expires: now + lifetime * 1000 }));
  save();
  return c.json({ user: account.user, hasPin: Boolean(hasPinInput) });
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
