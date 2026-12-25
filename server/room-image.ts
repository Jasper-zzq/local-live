import { randomUUID } from "node:crypto";
import { maxChatImageBytes } from "../shared/room.js";

export type ChatImageMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

interface StoredChatImage {
  id: string;
  bytes: Uint8Array;
  mime: ChatImageMime;
  createdAt: number;
}

const maxPoolBytes = 192 * 1024 * 1024;
const imageTtlMs = 24 * 60 * 60 * 1000;
const rateWindowMs = 30_000;
const maxUploadsPerWindow = 16;

const images = new Map<string, StoredChatImage>();
const uploadWindows = new Map<string, { windowAt: number; count: number }>();
let poolBytes = 0;

/**
 * Strictly sniffs binary Magic Bytes. SVG and HTML are intentionally excluded
 * so uploaded images can never carry executable markup.
 */
export function sniffChatImageMime(bytes: Uint8Array): ChatImageMime | null {
  if (bytes.byteLength < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

function prunePool(neededBytes = 0, now = Date.now()) {
  for (const [id, item] of images) {
    if (now - item.createdAt >= imageTtlMs) {
      poolBytes -= item.bytes.byteLength;
      images.delete(id);
    }
  }
  for (const [id, item] of images) {
    if (poolBytes + neededBytes <= maxPoolBytes) break;
    poolBytes -= item.bytes.byteLength;
    images.delete(id);
  }
  if (poolBytes < 0) poolBytes = 0;
}

function checkUploadQuota(owner: string, now = Date.now()): boolean {
  if (uploadWindows.size >= 512) {
    for (const [key, entry] of uploadWindows) {
      if (now - entry.windowAt >= rateWindowMs) uploadWindows.delete(key);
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

async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array | "too_large" | null> {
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

export async function uploadChatImage(request: Request, owner: string): Promise<Response> {
  const now = Date.now();
  if (!checkUploadQuota(owner, now)) {
    return Response.json({ error: "发送图片太频繁，请稍后再试" }, { status: 429 });
  }

  const bytes = await readBoundedBytes(request, maxChatImageBytes);
  if (bytes === "too_large") {
    return Response.json({ error: "单张图片不能超过 8 MB" }, { status: 413 });
  }
  if (!bytes) {
    return Response.json({ error: "图片内容为空" }, { status: 400 });
  }

  const mime = sniffChatImageMime(bytes);
  if (!mime) {
    return Response.json({ error: "仅支持 PNG、JPG、WebP 或 GIF 图片" }, { status: 415 });
  }

  prunePool(bytes.byteLength, now);
  const id = randomUUID();
  images.set(id, { id, bytes, mime, createdAt: now });
  poolBytes += bytes.byteLength;

  return Response.json({
    id,
    url: `/api/room/image/${id}`,
    mime,
    size: bytes.byteLength,
  });
}

export function readChatImage(id: string): Response {
  if (!/^[a-f0-9-]{36}$/.test(id)) {
    return new Response(null, { status: 404 });
  }
  const item = images.get(id);
  if (!item) {
    return new Response(null, { status: 410 });
  }
  return new Response(new Uint8Array(item.bytes), {
    status: 200,
    headers: {
      "Content-Type": item.mime,
      "Content-Length": String(item.bytes.byteLength),
      "Cache-Control": "private, max-age=3600, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
