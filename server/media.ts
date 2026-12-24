import { randomUUID } from "node:crypto";
import { PassThrough, Readable } from "node:stream";
import axios from "axios";
import { parseStream } from "music-metadata";
import { audioFromFormat, metadataOptions, type AudioInfo, type StreamDetails } from "../shared/audio-quality.js";
import { updateStatus } from "./provider-status.js";
import { isSharedAudio, playSharedAudio, sharedFileInfo } from "./playlists.js";
import { safeUpstreamGetStream } from "./ssrf.js";
interface CachedMediaPayload {
  body: Buffer;
  contentType: string;
  expires: number;
}

const MAX_RECENT_PAYLOAD_BYTES = 32 * 1024 * 1024;
const RECENT_PAYLOAD_TTL_MS = 90_000;
const recentPayloads = new Map<string, CachedMediaPayload>();

function pruneRecentPayloads() {
  const now = Date.now();
  for (const [key, entry] of recentPayloads) {
    if (entry.expires <= now) recentPayloads.delete(key);
  }
  while (recentPayloads.size > 2) {
    const oldest = recentPayloads.keys().next().value;
    if (!oldest) break;
    recentPayloads.delete(oldest);
  }
}

function captureFullStream(
  token: string,
  stream: Readable,
  totalBytes: number,
  contentType: string,
) {
  const chunks: Buffer[] = [];
  let received = 0;
  let aborted = false;
  function onData(chunk: Buffer) {
    if (aborted) return;
    received += chunk.length;
    if (received > totalBytes || received > MAX_RECENT_PAYLOAD_BYTES) {
      aborted = true;
      chunks.length = 0;
      cleanup();
      return;
    }
    chunks.push(Buffer.from(chunk));
  }
  function onEnd() {
    cleanup();
    if (!aborted && received === totalBytes && received >= 1024) {
      pruneRecentPayloads();
      recentPayloads.set(token, {
        body: Buffer.concat(chunks, totalBytes),
        contentType,
        expires: Date.now() + RECENT_PAYLOAD_TTL_MS,
      });
    }
    chunks.length = 0;
  }
  function onError() {
    aborted = true;
    chunks.length = 0;
    cleanup();
  }
  function cleanup() {
    stream.off("data", onData);
    stream.off("end", onEnd);
    stream.off("error", onError);
    stream.off("close", onError);
  }
  stream.on("data", onData);
  stream.once("end", onEnd);
  stream.once("error", onError);
  stream.once("close", onError);
}

const media = new Map<
  string,
  {
    url: string;
    headers: Record<string, string>;
    source: string;
    expires: number;
    ssrfSafe?: boolean;
    details?: StreamDetails;
    probe?: Promise<AudioInfo>;
  }
>();
export function registerMedia(source: string, result: any, details?: StreamDetails) {
  const url = new URL(result?.url);
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("不支持的音频地址");
  const headers: Record<string, string> = { "Accept-Encoding": "identity" };
  for (const [key, value] of Object.entries(result.headers || {})) {
    if (
      [
        "referer",
        "origin",
        "user-agent",
        "authorization",
        "cookie",
        "accept",
      ].includes(key.toLowerCase()) &&
      typeof value === "string"
    )
      headers[key] = value;
  }
  if (url.username || url.password) {
    headers.Authorization = `Basic ${Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString("base64")}`;
    url.username = "";
    url.password = "";
  }
  for (const [key, item] of media)
    if (item.expires < Date.now()) media.delete(key);
  if (media.size >= 4096) media.delete(media.keys().next().value!);
  const token = randomUUID();
  media.set(token, {
    url: url.href,
    headers,
    source,
    ssrfSafe: Boolean(result.ssrfSafe),
    details,
    expires: Date.now() + 3600000,
  });
  return `/api/media/${token}`;
}

export async function mediaDetails(token: string) {
  if (isSharedAudio(token)) return sharedFileInfo(token);
  const item = media.get(token);
  if (!item?.details || item.expires < Date.now()) return;
  return { ...item.details, ...await item.probe };
}

// Inspect only a bounded copy of the bytes already being sent to the player.
// Never issue a second upstream request or block the relay on a metadata parser.
function inspectHeader(stream: Readable, headers: Headers) {
  const copy = new PassThrough();
  let remaining = 128 * 1024;
  function capture(chunk: Buffer) {
    copy.write(chunk.subarray(0, remaining));
    remaining -= chunk.length;
    if (remaining <= 0) finish();
  }
  function finish() {
    stream.off("data", capture);
    stream.off("close", finish);
    copy.end();
  }
  stream.on("data", capture);
  stream.once("close", finish);
  const total = headers.get("content-range")?.split("/")[1] ?? headers.get("content-length");
  return parseStream(copy, {
    mimeType: headers.get("content-type") || undefined, size: Number(total) || undefined,
  }, metadataOptions).then(({ format }) => audioFromFormat(format, true)).catch(() => ({})).finally(finish);
}

export async function streamMedia(
  token: string,
  range?: string,
  signal?: AbortSignal,
  preload = false,
) {
  const shared = playSharedAudio(token, range);
  if (shared) return shared;
  const item = media.get(token);
  if (!item || item.expires < Date.now())
    return new Response("播放地址已过期，请重新播放", { status: 410 });
  pruneRecentPayloads();
  const cachedPayload = recentPayloads.get(token);
  if (cachedPayload) {
    const total = cachedPayload.body.length;
    const baseHeaders: Record<string, string> = {
      "Content-Type": cachedPayload.contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    };
    const rangeMatch = range ? /^bytes=(\d*)-(\d*)$/i.exec(range.trim()) : null;
    if (rangeMatch && (rangeMatch[1] || rangeMatch[2])) {
      const start = rangeMatch[1]
        ? Number(rangeMatch[1])
        : Math.max(0, total - Number(rangeMatch[2]));
      const end = rangeMatch[1] && rangeMatch[2]
        ? Math.min(total - 1, Number(rangeMatch[2]))
        : total - 1;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= total || end < start) {
        return new Response(null, {
          status: 416,
          headers: { ...baseHeaders, "Content-Range": `bytes */${total}` },
        });
      }
      const slice = cachedPayload.body.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Length": String(slice.length),
          "Content-Range": `bytes ${start}-${end}/${total}`,
        },
      });
    }
    return new Response(new Uint8Array(cachedPayload.body), {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(total),
      },
    });
  }
  try {
    const reqHeaders = { ...item.headers, ...(range ? { Range: range } : {}) };
    let upstream;
    let resolvedBaseUrl = item.url;
    if (item.ssrfSafe) {
      const safeRes = await safeUpstreamGetStream(item.url, {
        headers: reqHeaders,
        signal,
        timeoutMs: 15000,
        decompress: false,
      });
      upstream = safeRes.response;
      resolvedBaseUrl = safeRes.finalUrl;
    } else {
      upstream = await axios.get(item.url, {
        responseType: "stream",
        signal,
        timeout: 15000,
        decompress: false,
        maxContentLength: Infinity,
        headers: reqHeaders,
        validateStatus: () => true,
      });
      resolvedBaseUrl = upstream.request?.res?.responseUrl || item.url;
    }
    const contentType = String(upstream.headers["content-type"] || "");
    if (
      upstream.status === 200 &&
      (/mpegurl/i.test(contentType) || /\.m3u8(?:$|\?)/i.test(item.url))
    ) {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of upstream.data) {
        size += chunk.length;
        if (size > 1024 * 1024) {
          upstream.data.destroy();
          throw new Error("播放列表过大");
        }
        chunks.push(Buffer.from(chunk));
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trimStart().startsWith("#EXTM3U"))
        throw new Error("无效的HLS播放列表");
      if (
        /#EXT-X-KEY:[^\n]*KEYFORMAT="(?:com\.apple\.streamingkeydelivery|urn:uuid:)/i.test(
          raw,
        )
      ) {
        throw new Error(
          "该资源需要平台授权，原插件未提供授权播放信息，请选择其他资源或音质",
        );
      }
      const baseUrl = resolvedBaseUrl;
      const relay = (uri: string) =>
        uri.startsWith("data:")
          ? uri
          : registerMedia(item.source, {
              url: new URL(uri, baseUrl).href,
              headers: item.headers,
              ssrfSafe: item.ssrfSafe,
            });
      const manifest = raw
        .split(/\r?\n/)
        .map((line) => {
          if (!line.trim()) return line;
          if (line.startsWith("#"))
            return line.replace(
              /URI="([^"]+)"/g,
              (_match, uri) => `URI="${relay(uri)}"`,
            );
          return relay(line.trim());
        })
        .join("\n");
      return new Response(manifest, {
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl",
          "Cache-Control": "no-store",
        },
      });
    }
    const cacheControl =
      upstream.status >= 200 && upstream.status < 300
        ? "private, max-age=3600"
        : "no-store";
    const headers = new Headers({ "Cache-Control": cacheControl });
    for (const key of [
      "content-type",
      "content-length",
      "content-range",
      "accept-ranges",
      "content-encoding",
    ])
      if (upstream.headers[key])
        headers.set(key, String(upstream.headers[key]));
    if (!preload && upstream.status >= 400)
      updateStatus(item.source, "play", {
        state: "error",
        message: `音频服务返回 HTTP ${upstream.status}`,
      });
    const body = Readable.toWeb(upstream.data) as ReadableStream;
    // Safari can request only bytes 0-1 to check range support. Wait for the real header.
    const initialRange = /^bytes 0-(\d+)\/(\d+)$/.exec(headers.get("content-range") || "");
    if (item.details && !item.probe && !(item.details.bitrate && item.details.codec) &&
        (upstream.status === 200 || (upstream.status === 206 && Number(initialRange?.[1]) >= 4095))) {
      item.probe = inspectHeader(upstream.data, headers);
    }
    const fullZeroRangeTotal =
      upstream.status === 206 &&
      initialRange &&
      Number(initialRange[1]) + 1 === Number(initialRange[2])
        ? Number(initialRange[2])
        : 0;
    const fullBodyTotal =
      upstream.status === 200
        ? Number(headers.get("content-length") || 0)
        : fullZeroRangeTotal;
    if (
      Number.isSafeInteger(fullBodyTotal) &&
      fullBodyTotal >= 1024 &&
      fullBodyTotal <= MAX_RECENT_PAYLOAD_BYTES &&
      !headers.has("content-encoding") &&
      !/text\/|json|mpegurl/i.test(contentType)
    ) {
      captureFullStream(token, upstream.data, fullBodyTotal, contentType || "audio/mpeg");
    }
    return new Response(body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    if (!preload && !signal?.aborted)
      updateStatus(item.source, "play", {
        state: "error",
        message:
          error instanceof Error && /平台授权|播放列表/.test(error.message)
            ? error.message
            : "音频连接失败，请重新播放或切换来源",
      });
    throw error;
  }
}

export function isRegisteredMedia(path: string) {
  const token = /^\/api\/media\/([\da-f-]+)$/.exec(path)?.[1];
  return Boolean(token && (isSharedAudio(token) || (media.get(token)?.expires || 0) > Date.now()));
}
