import { randomUUID } from "node:crypto";
import { parseBuffer } from "music-metadata";
import { audioFromFormat, metadataOptions, type AudioInfo } from "../shared/audio-quality.js";
import { isSupportedUploadMime, normalizeMediaMime } from "../shared/media-formats.js";
import { maxAudioBytes } from "../shared/room.js";

const pending = new Map<string, (url: string) => void>();
const files = new Map<string, { bytes: ArrayBuffer; mime: string; info?: Promise<AudioInfo> }>();
let reserved = 0;

// A single-use upload credential is sent only to the owner over its WebSocket.
// Changing tracks revokes both pending uploads and the previous read capability.
export function reserveAudio(onReady: (url: string) => void) {
  const token = randomUUID();
  let fileId = "";
  pending.set(token, (id) => {
    fileId = id;
    onReady(`/api/room/audio/${id}`);
  });
  return {
    token,
    release() {
      pending.delete(token);
      const file = files.get(fileId);
      if (file) reserved -= file.bytes.byteLength;
      files.delete(fileId);
    },
  };
}

const uploading = new Set<string>();
export async function uploadAudio(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([\da-f-]+)$/)?.[1] || "";
  const ready = pending.get(token);
  if (!ready || uploading.has(token)) return new Response(null, { status: 403 });
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxAudioBytes || request.headers.has("transfer-encoding"))
    return new Response(null, { status: 413 });
  if (reserved + size > 512 * 1024 * 1024) return new Response(null, { status: 507 });
  const rawMime = request.headers.get("content-type")?.split(";")[0] || "";
  if (!isSupportedUploadMime(rawMime)) return new Response(null, { status: 415 });
  const mime = normalizeMediaMime(rawMime);
  uploading.add(token);
  reserved += size;
  let stored = false;
  try {
    const bytes = await request.arrayBuffer();
    if (pending.get(token) !== ready || bytes.byteLength !== size)
      return new Response(null, { status: 409 });
    const id = randomUUID();
    files.set(id, { bytes, mime });
    stored = true;
    pending.delete(token);
    ready(id);
    return new Response(null, { status: 204 });
  } finally {
    if (!stored) reserved -= size;
    uploading.delete(token);
  }
}

export function sharedAudioInfo(id: string) {
  const file = files.get(id);
  if (!file) return;
  return file.info ??= parseBuffer(new Uint8Array(file.bytes), file.mime,
    { ...metadataOptions, duration: /ogg|opus/i.test(file.mime) })
    .then(({ format }) => audioFromFormat(format)).catch(() => ({}));
}

export function readSharedAudio(id: string, range?: string) {
  const file = files.get(id);
  if (!file) return new Response(null, { status: 410 });
  const size = file.bytes.byteLength;
  let start = 0, end = size - 1;
  const headers = new Headers({
    "Content-Type": file.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else start = Math.max(0, size - Number(match?.[2] || 0));
    if (start > end)
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  return new Response(new Uint8Array(file.bytes, start, end - start + 1), {
    status: range ? 206 : 200, headers,
  });
}
