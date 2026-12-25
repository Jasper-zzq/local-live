import { createHash } from "node:crypto";
import { sniffChatImageMime, type ChatImageMime } from "./room-image.js";

interface StoredWallpaper {
  key: string;
  owner: string;
  bytes: Uint8Array;
  mime: ChatImageMime;
  updatedAt: number;
}

export const maxRoomWallpaperBytes = 20 * 1024 * 1024;
const maxWallpaperPoolBytes = 256 * 1024 * 1024;
const wallpaperTtlMs = 48 * 60 * 60 * 1000;
const rateWindowMs = 60_000;
const maxUploadsPerWindow = 15;

const wallpapersByKey = new Map<string, StoredWallpaper>();
const keyByOwner = new Map<string, string>();
const uploadWindows = new Map<string, { windowAt: number; count: number }>();
let poolBytes = 0;

const WALLPAPER_KEY_RE = /^[a-f0-9]{16}-[a-f0-9]{16}$/;

function shortHash(input: string | Uint8Array): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 16);
}

function removeKey(key: string) {
  const existing = wallpapersByKey.get(key);
  if (!existing) return;
  poolBytes = Math.max(0, poolBytes - existing.bytes.byteLength);
  wallpapersByKey.delete(key);
  if (keyByOwner.get(existing.owner) === key) {
    keyByOwner.delete(existing.owner);
  }
}

function pruneWallpaperPool(neededBytes = 0, now = Date.now()) {
  for (const [key, item] of wallpapersByKey) {
    if (now - item.updatedAt >= wallpaperTtlMs) {
      removeKey(key);
    }
  }
  for (const [key] of wallpapersByKey) {
    if (poolBytes + neededBytes <= maxWallpaperPoolBytes) break;
    removeKey(key);
  }
}

function checkQuota(owner: string, now: number): boolean {
  if (uploadWindows.size >= 512) {
    for (const [k, slot] of uploadWindows) {
      if (now - slot.windowAt >= rateWindowMs) uploadWindows.delete(k);
    }
  }
  const slot = uploadWindows.get(owner);
  if (!slot || now - slot.windowAt >= rateWindowMs) {
    uploadWindows.set(owner, { windowAt: now, count: 1 });
    return true;
  }
  if (slot.count >= maxUploadsPerWindow) return false;
  slot.count++;
  return true;
}

async function readBoundedStream(request: Request, maxBytes: number): Promise<Uint8Array | "too_large" | null> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const len = Number(declared);
    if (!Number.isFinite(len) || len <= 0) return null;
    if (len > maxBytes) return "too_large";
  }
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return "too_large";
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total <= 0) return null;
  if (chunks.length === 1) return chunks[0];
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function uploadRoomWallpaper(request: Request, owner: string): Promise<Response> {
  const now = Date.now();
  if (!checkQuota(owner, now)) {
    return Response.json({ error: "背景图更换太频繁，请稍后再试" }, { status: 429 });
  }
  const bytes = await readBoundedStream(request, maxRoomWallpaperBytes);
  if (bytes === "too_large") {
    return Response.json({ error: "背景图片不能超过 20 MB" }, { status: 413 });
  }
  if (!bytes) {
    return Response.json({ error: "背景图片内容为空" }, { status: 400 });
  }
  const mime = sniffChatImageMime(bytes);
  if (!mime) {
    return Response.json({ error: "仅支持 PNG、JPG、WebP 或 GIF 背景图片" }, { status: 415 });
  }

  const key = `${shortHash(owner)}-${shortHash(bytes)}`;
  const prevKey = keyByOwner.get(owner);
  if (prevKey && prevKey !== key) {
    removeKey(prevKey);
  }
  if (!wallpapersByKey.has(key)) {
    pruneWallpaperPool(bytes.byteLength, now);
    wallpapersByKey.set(key, { key, owner, bytes, mime, updatedAt: now });
    poolBytes += bytes.byteLength;
  } else {
    wallpapersByKey.get(key)!.updatedAt = now;
  }
  keyByOwner.set(owner, key);

  return Response.json({
    key,
    url: `/api/room/wallpaper/${key}`,
    mime,
    size: bytes.byteLength,
  });
}

export function readRoomWallpaper(key: string): Response {
  if (!WALLPAPER_KEY_RE.test(key)) {
    return new Response(null, { status: 404 });
  }
  const item = wallpapersByKey.get(key);
  if (!item) {
    return new Response(null, { status: 404 });
  }
  item.updatedAt = Date.now();
  return new Response(Buffer.from(item.bytes), {
    status: 200,
    headers: {
      "Content-Type": item.mime,
      "Content-Length": String(item.bytes.byteLength),
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

export function isValidRoomWallpaperUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.startsWith("/api/room/wallpaper/")) return false;
  const key = url.slice("/api/room/wallpaper/".length);
  return WALLPAPER_KEY_RE.test(key) && wallpapersByKey.has(key);
}
