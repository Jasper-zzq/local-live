import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import * as cheerio from "cheerio";
import { parseBuffer } from "music-metadata";
import {
  cleanMimeBase,
  extractMediaExtension,
  isHlsMimeOrUrl,
  isSupportedUploadMime,
  mediaFormatBadge,
  normalizeMediaMime,
  stripMediaExtension,
} from "../shared/media-formats.js";
import { registerMedia } from "./media.js";
import { assertSafeExternalUrl, safeUpstreamGetStream, type DnsLookupFn } from "./ssrf.js";

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MAX_HTML_BYTES = 2.5 * 1024 * 1024;
const PROBE_HEADER_BYTES = 96 * 1024;
const MAX_CANDIDATES_TO_PROBE = 12;
const DOWNLOAD_TOKEN_TTL_MS = 60 * 60 * 1000;
const MAX_DOWNLOAD_Tokens = 2048;

export interface RawMediaCandidate {
  url: string;
  title?: string;
  artist?: string;
  artwork?: string;
  duration?: number;
  mimeHint?: string;
  origin: "audio-tag" | "video-tag" | "meta-og" | "json-ld" | "link" | "script" | "platform" | "direct";
  priority: number;
}

export interface ExtractedMediaItem {
  id: string;
  title: string;
  artist: string;
  artwork?: string;
  formatBadge: string;
  mime: string;
  isVideoContainer: boolean;
  isHls: boolean;
  sizeBytes?: number;
  duration?: number;
  previewUrl: string;
  downloadUrl?: string;
  canDownload: boolean;
  streamUrl: string;
  referer: string;
  originLabel: string;
}

export interface WebExtractionResult {
  pageUrl: string;
  pageTitle: string;
  siteName?: string;
  pageArtwork?: string;
  items: ExtractedMediaItem[];
}

interface StoredDownloadToken {
  url: string;
  headers: Record<string, string>;
  mime: string;
  filename: string;
  expires: number;
}

const downloadTokens = new Map<string, StoredDownloadToken>();

function registerDownloadToken(entry: Omit<StoredDownloadToken, "expires">): string {
  const now = Date.now();
  for (const [k, v] of downloadTokens) {
    if (v.expires < now) downloadTokens.delete(k);
  }
  if (downloadTokens.size >= MAX_DOWNLOAD_Tokens) {
    downloadTokens.delete(downloadTokens.keys().next().value!);
  }
  const token = randomUUID();
  downloadTokens.set(token, { ...entry, expires: now + DOWNLOAD_TOKEN_TTL_MS });
  return `/api/extract-media/stream/${token}`;
}

export function normalizeUserSubmittedUrl(rawInput: string): string {
  if (typeof rawInput !== "string") return "";
  const trimmed = rawInput.trim();
  if (!trimmed) return "";
  const match =
    /https?:\/\/[^\s"'<>`\u3000-\u303f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]+/i.exec(
      trimmed,
    );
  if (match) {
    return match[0].replace(/[),.;!?]+$/, "");
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function detectMagicMediaMime(buf: Buffer): string | undefined {
  if (buf.length < 4) return undefined;
  const asciiStart = buf.subarray(0, 64).toString("utf8").trimStart();
  if (asciiStart.startsWith("#EXTM3U")) return "application/vnd.apple.mpegurl";
  if (
    asciiStart.startsWith("<!DOCTYPE") ||
    asciiStart.startsWith("<!doctype") ||
    asciiStart.startsWith("<html") ||
    asciiStart.startsWith("<HTML")
  ) {
    return "text/html";
  }
  // ID3v2 MP3
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return "audio/mpeg";
  // fLaC
  if (buf[0] === 0x66 && buf[1] === 0x4c && buf[2] === 0x61 && buf[3] === 0x43) return "audio/flac";
  // OggS
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return "audio/ogg";
  // RIFF....WAVE
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "audio/wav";
  }
  // FORM....AIFF / AIFC
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "FORM" &&
    /^AIF[FC]$/.test(buf.subarray(8, 12).toString("ascii"))
  ) {
    return "audio/aiff";
  }
  // ISO BMFF ftyp (MP4 / M4A / MOV / 3GP)
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (brand === "M4A " || brand === "M4B ") return "audio/mp4";
    if (brand === "qt  ") return "video/quicktime";
    return "video/mp4";
  }
  // EBML (WebM / Matroska)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    const headerAscii = buf.subarray(0, Math.min(buf.length, 96)).toString("ascii");
    return headerAscii.includes("webm") ? "video/webm" : "video/x-matroska";
  }
  // MPEG Audio frame sync or ADTS AAC frame sync (0xFFF / 0xFFE)
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    const layer = (buf[1] >> 1) & 0x03;
    return layer === 0 ? "audio/aac" : "audio/mpeg";
  }
  return undefined;
}

function parseIsoDurationSeconds(raw?: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed));
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(trimmed);
  if (iso) {
    const h = Number(iso[1] || 0);
    const m = Number(iso[2] || 0);
    const s = Number(iso[3] || 0);
    const total = Math.round(h * 3600 + m * 60 + s);
    return total > 0 ? total : undefined;
  }
  return undefined;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16) || 0))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10) || 0));
}

function resolveCandidateUrl(raw: unknown, pageUrl: string): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = decodeHtmlEntities(raw.trim());
  if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("blob:") || cleaned.startsWith("javascript:")) {
    return null;
  }
  cleaned = cleaned
    .replace(/\\\//g, "/")
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003[dD]/g, "=");
  try {
    const resolved = new URL(cleaned, pageUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    return resolved.href;
  } catch {
    return null;
  }
}

function looksLikeNonMediaAsset(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return /\.(?:js|mjs|cjs|css|json|xml|html?|php|asp|aspx|jsp|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|pdf|zip|rar|gz|vtt|srt)$/.test(
      pathname,
    );
  } catch {
    return true;
  }
}

export function extractCandidatesFromHtml(
  html: string,
  pageUrl: string,
): {
  pageTitle: string;
  siteName?: string;
  pageArtwork?: string;
  pageArtist?: string;
  candidates: RawMediaCandidate[];
} {
  const $ = cheerio.load(html);

  const ogTitle =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $('meta[name="twitter:title"]').attr("content")?.trim() ||
    $("title").first().text().trim() ||
    "";
  const pageTitle = ogTitle.replace(/\s+/g, " ").trim() || new URL(pageUrl).hostname;
  const siteName = $('meta[property="og:site_name"]').attr("content")?.trim() || undefined;
  const pageArtist =
    $('meta[name="author"]').attr("content")?.trim() ||
    $('meta[property="music:musician"]').attr("content")?.trim() ||
    siteName;
  const rawOgImage =
    $('meta[property="og:image:secure_url"]').attr("content") ||
    $('meta[property="og:image"]').attr("content") ||
    $('meta[name="twitter:image"]').attr("content");
  const pageArtwork = resolveCandidateUrl(rawOgImage, pageUrl) || undefined;

  const byUrl = new Map<string, RawMediaCandidate>();
  const addCandidate = (cand: RawMediaCandidate | null) => {
    if (!cand || !cand.url || looksLikeNonMediaAsset(cand.url)) return;
    const existing = byUrl.get(cand.url);
    if (!existing || cand.priority > existing.priority) {
      byUrl.set(cand.url, {
        ...existing,
        ...cand,
        title: cand.title || existing?.title,
        artist: cand.artist || existing?.artist,
        artwork: cand.artwork || existing?.artwork,
        duration: cand.duration || existing?.duration,
        mimeHint: cand.mimeHint || existing?.mimeHint,
      });
    }
  };

  // 1. <audio> & <video> elements + nested <source>
  $("audio, video").each((_idx, el) => {
    const isAudio = el.tagName?.toLowerCase() === "audio";
    const $el = $(el);
    const elTitle =
      $el.attr("title")?.trim() ||
      $el.attr("aria-label")?.trim() ||
      $el.attr("data-title")?.trim() ||
      undefined;
    const poster = resolveCandidateUrl($el.attr("poster"), pageUrl) || undefined;
    const directSrc = resolveCandidateUrl(
      $el.attr("src") || $el.attr("data-src") || $el.attr("data-audio") || $el.attr("data-video"),
      pageUrl,
    );
    if (directSrc) {
      addCandidate({
        url: directSrc,
        title: elTitle,
        artwork: poster,
        origin: isAudio ? "audio-tag" : "video-tag",
        priority: isAudio ? 100 : 90,
      });
    }
    $el.find("source").each((_sIdx, srcEl) => {
      const $src = $(srcEl);
      const sUrl = resolveCandidateUrl($src.attr("src") || $src.attr("data-src"), pageUrl);
      const sType = $src.attr("type")?.trim();
      if (sUrl) {
        addCandidate({
          url: sUrl,
          title: elTitle,
          artwork: poster,
          mimeHint: sType,
          origin: isAudio ? "audio-tag" : "video-tag",
          priority: isAudio ? 98 : 88,
        });
      }
    });
  });

  // 2. OpenGraph & Twitter media meta tags
  const metaPairs: Array<{ sel: string; typeSel?: string; prio: number }> = [
    { sel: 'meta[property="og:audio:secure_url"]', typeSel: 'meta[property="og:audio:type"]', prio: 96 },
    { sel: 'meta[property="og:audio"]', typeSel: 'meta[property="og:audio:type"]', prio: 95 },
    { sel: 'meta[property="og:audio:url"]', typeSel: 'meta[property="og:audio:type"]', prio: 94 },
    { sel: 'meta[name="twitter:player:stream"]', typeSel: 'meta[name="twitter:player:stream:content_type"]', prio: 92 },
    { sel: 'meta[property="og:video:secure_url"]', typeSel: 'meta[property="og:video:type"]', prio: 85 },
    { sel: 'meta[property="og:video"]', typeSel: 'meta[property="og:video:type"]', prio: 84 },
    { sel: 'meta[property="og:video:url"]', typeSel: 'meta[property="og:video:type"]', prio: 83 },
  ];
  for (const { sel, typeSel, prio } of metaPairs) {
    $(sel).each((_i, el) => {
      const mType = typeSel ? $(typeSel).first().attr("content")?.trim() : undefined;
      if (mType && /^text\/html/i.test(mType)) return;
      const mUrl = resolveCandidateUrl($(el).attr("content"), pageUrl);
      if (mUrl) {
        addCandidate({
          url: mUrl,
          mimeHint: mType,
          origin: "meta-og",
          priority: prio,
        });
      }
    });
  }

  // 3. JSON-LD structured data (AudioObject / MusicRecording / VideoObject / PodcastEpisode)
  $('script[type="application/ld+json"]').each((_i, el) => {
    const rawJson = $(el).html()?.trim();
    if (!rawJson) return;
    try {
      const parsed = JSON.parse(rawJson);
      const visit = (node: unknown) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        const obj = node as Record<string, unknown>;
        const rawType = Array.isArray(obj["@type"]) ? obj["@type"].join(",") : String(obj["@type"] || "");
        const isAudioObj = /AudioObject|MusicRecording|PodcastEpisode|RadioClip/i.test(rawType);
        const isVideoObj = /VideoObject|MediaObject|Clip|Movie|Episode/i.test(rawType);
        if (isAudioObj || isVideoObj || typeof obj.contentUrl === "string") {
          const cUrl =
            resolveCandidateUrl(obj.contentUrl, pageUrl) ||
            (extractMediaExtension(String(obj.embedUrl || ""))
              ? resolveCandidateUrl(obj.embedUrl, pageUrl)
              : null);
          if (cUrl) {
            const name = typeof obj.name === "string" ? obj.name.trim() : undefined;
            const authorNode = obj.byArtist || obj.author || obj.creator;
            const artist =
              typeof authorNode === "string"
                ? authorNode
                : authorNode && typeof authorNode === "object" && "name" in authorNode && typeof (authorNode as any).name === "string"
                  ? (authorNode as any).name
                  : undefined;
            const thumb = Array.isArray(obj.thumbnailUrl)
              ? obj.thumbnailUrl[0]
              : obj.thumbnailUrl || (typeof obj.image === "string" ? obj.image : undefined);
            addCandidate({
              url: cUrl,
              title: name,
              artist,
              artwork: resolveCandidateUrl(thumb, pageUrl) || undefined,
              duration: parseIsoDurationSeconds(obj.duration),
              mimeHint: typeof obj.encodingFormat === "string" ? obj.encodingFormat : undefined,
              origin: "json-ld",
              priority: isAudioObj ? 94 : 86,
            });
          }
        }
        for (const val of Object.values(obj)) {
          if (val && typeof val === "object") visit(val);
        }
      };
      visit(parsed);
    } catch {
      /* Ignore malformed JSON-LD blocks. */
    }
  });

  // 4. <link rel="preload" as="audio|video"> & <a href="...mp3/mp4/..."> & [data-audio/data-mp3/...]
  $('link[rel="preload"][as="audio"], link[rel="preload"][as="video"], link[rel="enclosure"]').each(
    (_i, el) => {
      const $el = $(el);
      const lUrl = resolveCandidateUrl($el.attr("href"), pageUrl);
      if (lUrl) {
        addCandidate({
          url: lUrl,
          mimeHint: $el.attr("type"),
          origin: "link",
          priority: $el.attr("as") === "audio" ? 89 : 80,
        });
      }
    },
  );

  $("a[href]").each((_i, el) => {
    const $a = $(el);
    const href = $a.attr("href");
    const resolved = resolveCandidateUrl(href, pageUrl);
    if (!resolved) return;
    const ext = extractMediaExtension(resolved);
    if (!ext) return;
    const linkText = $a.text().replace(/\s+/g, " ").trim();
    addCandidate({
      url: resolved,
      title: linkText && linkText.length <= 100 && !/^https?:\/\//i.test(linkText) ? linkText : undefined,
      origin: "link",
      priority: ext === "mp3" || ext === "flac" || ext === "m4a" || ext === "wav" ? 87 : 78,
    });
  });

  $("[data-audio], [data-mp3], [data-mp4], [data-media], [data-stream], [data-sound], [data-video]").each(
    (_i, el) => {
      const $el = $(el);
      for (const attr of [
        "data-audio",
        "data-mp3",
        "data-mp4",
        "data-media",
        "data-stream",
        "data-sound",
        "data-video",
      ]) {
        const val = resolveCandidateUrl($el.attr(attr), pageUrl);
        if (val) {
          addCandidate({
            url: val,
            title: $el.attr("data-title")?.trim() || $el.attr("title")?.trim() || undefined,
            origin: "link",
            priority: 82,
          });
        }
      }
    },
  );

  // 5. Inline <script> deep regex sniffing (media URLs + JSON media fields)
  const extPattern =
    /(?:https?:\\?\/\\?\/|\/\/|\/)[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+\.(?:mp3|mp4|m4a|m4b|m4v|aac|flac|wav|ogg|oga|ogv|opus|webm|weba|mkv|mka|mov|aiff|aif|caf|3gp|m3u8)(?:[?#][A-Za-z0-9._~:/?#[\]@!$&()*+,;=%-]*)?/gi;
  const jsonKeyPattern =
    /"(?:audioUrl|audio_url|videoUrl|video_url|playUrl|play_url|mediaUrl|media_url|streamUrl|stream_url|mp3Url|mp4Url|m4aUrl|soundUrl|sound_url|enclosureUrl|musicUrl|songUrl)"\s*:\s*"((?:https?:\\?\/\\?\/|\/)[^"\\\s]{6,1000})"/gi;

  $("script").each((_i, el) => {
    const rawScript = $(el).html();
    if (!rawScript || rawScript.length > 800_000) return;
    const unescaped = rawScript
      .replace(/\\\//g, "/")
      .replace(/\\u002[fF]/g, "/")
      .replace(/\\u0026/g, "&")
      .replace(/\\u003[dD]/g, "=");

    let m: RegExpExecArray | null;
    jsonKeyPattern.lastIndex = 0;
    while ((m = jsonKeyPattern.exec(unescaped)) !== null) {
      const resolved = resolveCandidateUrl(m[1], pageUrl);
      if (resolved) {
        addCandidate({
          url: resolved,
          origin: "script",
          priority: 81,
        });
      }
    }

    extPattern.lastIndex = 0;
    while ((m = extPattern.exec(unescaped)) !== null) {
      const resolved = resolveCandidateUrl(m[0], pageUrl);
      if (resolved) {
        const ext = extractMediaExtension(resolved);
        addCandidate({
          url: resolved,
          origin: "script",
          priority: ext === "mp3" || ext === "m4a" || ext === "flac" ? 76 : 70,
        });
      }
    }
  });

  const candidates = [...byUrl.values()].sort((a, b) => b.priority - a.priority);
  return {
    pageTitle,
    siteName,
    pageArtwork,
    pageArtist,
    candidates,
  };
}

async function readStreamUpTo(
  stream: Readable,
  maxBytes: number,
  abortOnLimit = false,
): Promise<{ buffer: Buffer; truncated: boolean }> {
  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;
  try {
    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const remaining = maxBytes - total;
      if (buf.length >= remaining) {
        if (remaining > 0) chunks.push(buf.subarray(0, remaining));
        total += Math.max(0, remaining);
        truncated = buf.length > remaining;
        stream.destroy();
        if (abortOnLimit && truncated) {
          throw new Error("页面内容过大");
        }
        break;
      }
      chunks.push(buf);
      total += buf.length;
    }
  } catch (err) {
    if (abortOnLimit && err instanceof Error && err.message === "页面内容过大") throw err;
    if (!chunks.length) throw err;
  }
  return { buffer: Buffer.concat(chunks), truncated };
}

function parseTotalSizeFromHeaders(headers: Record<string, unknown>, status: number): number | undefined {
  const contentRange = typeof headers["content-range"] === "string" ? headers["content-range"] : "";
  const rangeTotal = /\/(\d+)$/.exec(contentRange)?.[1];
  if (rangeTotal) {
    const n = Number(rangeTotal);
    if (Number.isFinite(n) && n > 0) return n;
  }
  if (status === 200 && headers["content-length"]) {
    const n = Number(headers["content-length"]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}

async function tryExtractBilibiliVideo(
  finalUrl: string,
  signal?: AbortSignal,
  lookupFn?: DnsLookupFn,
): Promise<WebExtractionResult | null> {
  let parsed: URL;
  try {
    parsed = new URL(finalUrl);
  } catch {
    return null;
  }
  if (!/(^|\.)bilibili\.com$/i.test(parsed.hostname)) return null;
  const bvMatch = /\/video\/(BV[0-9A-Za-z]{10})/i.exec(parsed.pathname);
  const avMatch = /\/video\/av(\d+)/i.exec(parsed.pathname);
  if (!bvMatch && !avMatch) return null;

  const query = bvMatch ? `bvid=${encodeURIComponent(bvMatch[1])}` : `aid=${encodeURIComponent(avMatch![1])}`;
  const pageNum = Math.max(1, Number(parsed.searchParams.get("p") || "1") || 1);
  const biliHeaders = {
    "User-Agent": BROWSER_USER_AGENT,
    Referer: "https://www.bilibili.com/",
    Accept: "application/json, text/plain, */*",
  };

  try {
    const viewRes = await safeUpstreamGetStream(
      `https://api.bilibili.com/x/web-interface/view?${query}`,
      { headers: biliHeaders, signal, timeoutMs: 10000, lookupFn },
    );
    const { buffer: viewBuf } = await readStreamUpTo(viewRes.response.data, 512 * 1024);
    const viewJson = JSON.parse(viewBuf.toString("utf8"));
    const data = viewJson?.data;
    if (!data?.cid) return null;

    const pages: Array<{ page: number; cid: number; part?: string; duration?: number }> = Array.isArray(data.pages)
      ? data.pages
      : [];
    const chosenPage = pages[pageNum - 1] || { page: 1, cid: data.cid, part: "", duration: data.duration };
    const cid = chosenPage.cid || data.cid;
    const baseTitle =
      pages.length > 1 && chosenPage.part
        ? `${data.title} - ${chosenPage.part}`
        : String(data.title || "Bilibili 视频");
    const artist = String(data.owner?.name || "Bilibili");
    const artwork = typeof data.pic === "string" ? data.pic.replace(/^http:\/\//i, "https://") : undefined;
    const duration = Number(chosenPage.duration || data.duration) || undefined;
    const idParam = data.bvid ? `bvid=${encodeURIComponent(data.bvid)}` : query;

    const items: ExtractedMediaItem[] = [];

    // 1. Fetch DASH pure audio stream (M4A)
    const [dashRes, mp4Res] = await Promise.allSettled([
      safeUpstreamGetStream(
        `https://api.bilibili.com/x/player/playurl?${idParam}&cid=${cid}&qn=80&fnval=16&fourk=1`,
        { headers: biliHeaders, signal, timeoutMs: 10000, lookupFn },
      ),
      safeUpstreamGetStream(
        `https://api.bilibili.com/x/player/playurl?${idParam}&cid=${cid}&qn=64&fnval=1&platform=html5&high_quality=1`,
        { headers: biliHeaders, signal, timeoutMs: 10000, lookupFn },
      ),
    ]);

    if (dashRes.status === "fulfilled") {
      const { buffer } = await readStreamUpTo(dashRes.value.response.data, 512 * 1024);
      const playJson = JSON.parse(buffer.toString("utf8"));
      const audios: Array<{ id: number; baseUrl?: string; base_url?: string; bandwidth?: number }> =
        playJson?.data?.dash?.audio || [];
      audios.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
      const bestAudio = audios[0];
      const audioUrl = bestAudio?.baseUrl || bestAudio?.base_url;
      if (audioUrl) {
        const approxBytes =
          duration && bestAudio.bandwidth ? Math.round((duration * bestAudio.bandwidth) / 8) : undefined;
        const previewUrl = registerMedia(
          "local",
          {
            url: audioUrl,
            headers: { "User-Agent": BROWSER_USER_AGENT, Referer: "https://www.bilibili.com/" },
            ssrfSafe: true,
          },
          { codec: "AAC", bitrate: bestAudio.bandwidth, fallbacks: [] },
        );
        const downloadUrl = registerDownloadToken({
          url: audioUrl,
          headers: { "User-Agent": BROWSER_USER_AGENT, Referer: "https://www.bilibili.com/" },
          mime: "audio/mp4",
          filename: `${baseTitle}.m4a`,
        });
        items.push({
          id: randomUUID(),
          title: baseTitle,
          artist,
          artwork,
          formatBadge: "M4A",
          mime: "audio/mp4",
          isVideoContainer: false,
          isHls: false,
          sizeBytes: approxBytes,
          duration,
          previewUrl,
          downloadUrl,
          canDownload: true,
          streamUrl: audioUrl,
          referer: "https://www.bilibili.com/",
          originLabel: "Bilibili 纯净音轨",
        });
      }
    }

    if (mp4Res.status === "fulfilled") {
      const { buffer } = await readStreamUpTo(mp4Res.value.response.data, 512 * 1024);
      const playJson = JSON.parse(buffer.toString("utf8"));
      const durl = playJson?.data?.durl?.[0];
      if (durl?.url) {
        const sizeBytes = Number(durl.size) || undefined;
        const previewUrl = registerMedia(
          "local",
          {
            url: durl.url,
            headers: { "User-Agent": BROWSER_USER_AGENT, Referer: "https://www.bilibili.com/" },
            ssrfSafe: true,
          },
          { fallbacks: [] },
        );
        const canDownload = !sizeBytes || sizeBytes <= 256 * 1024 * 1024;
        const downloadUrl = canDownload
          ? registerDownloadToken({
              url: durl.url,
              headers: { "User-Agent": BROWSER_USER_AGENT, Referer: "https://www.bilibili.com/" },
              mime: "video/mp4",
              filename: `${baseTitle}.mp4`,
            })
          : undefined;
        items.push({
          id: randomUUID(),
          title: `${baseTitle} (MP4)`,
          artist,
          artwork,
          formatBadge: "MP4",
          mime: "video/mp4",
          isVideoContainer: true,
          isHls: false,
          sizeBytes,
          duration,
          previewUrl,
          downloadUrl,
          canDownload,
          streamUrl: durl.url,
          referer: "https://www.bilibili.com/",
          originLabel: "Bilibili MP4 视频流",
        });
      }
    }

    if (!items.length) return null;
    return {
      pageUrl: finalUrl,
      pageTitle: baseTitle,
      siteName: "Bilibili",
      pageArtwork: artwork,
      items,
    };
  } catch {
    return null;
  }
}

function originDisplayLabel(origin: RawMediaCandidate["origin"]): string {
  switch (origin) {
    case "direct":
      return "媒体直链";
    case "audio-tag":
      return "页面 <audio> 音频";
    case "video-tag":
      return "页面 <video> 音视频";
    case "meta-og":
      return "网页媒体摘要 (OpenGraph)";
    case "json-ld":
      return "结构化媒体数据";
    case "link":
      return "网页媒体链接";
    case "script":
      return "页面内嵌媒体流";
    case "platform":
      return "平台媒体流";
  }
}

async function probeMediaCandidate(
  cand: RawMediaCandidate,
  referer: string,
  defaults: { pageTitle: string; pageArtist?: string; pageArtwork?: string },
  signal?: AbortSignal,
  lookupFn?: DnsLookupFn,
): Promise<ExtractedMediaItem | null> {
  const reqHeaders: Record<string, string> = {
    "User-Agent": BROWSER_USER_AGENT,
    Referer: referer,
    Accept: "*/*",
    "Accept-Encoding": "identity",
    Range: `bytes=0-${PROBE_HEADER_BYTES - 1}`,
  };

  try {
    let { response, finalUrl } = await safeUpstreamGetStream(cand.url, {
      headers: reqHeaders,
      signal,
      timeoutMs: 7500,
      lookupFn,
    });

    if (response.status === 416 || response.status === 400) {
      response.data?.destroy?.();
      const retryHeaders = { ...reqHeaders };
      delete retryHeaders.Range;
      ({ response, finalUrl } = await safeUpstreamGetStream(cand.url, {
        headers: retryHeaders,
        signal,
        timeoutMs: 7500,
        lookupFn,
      }));
    }

    if (response.status < 200 || response.status >= 300) {
      response.data?.destroy?.();
      return null;
    }

    const { buffer: headBuf } = await readStreamUpTo(response.data, PROBE_HEADER_BYTES);
    if (!headBuf.length) return null;

    const headerCt = cleanMimeBase(String(response.headers["content-type"] || ""));
    const magicMime = detectMagicMediaMime(headBuf);
    if (magicMime === "text/html" || headerCt === "text/html" || headerCt === "application/xhtml+xml") {
      return null;
    }

    const isHls =
      magicMime === "application/vnd.apple.mpegurl" ||
      isHlsMimeOrUrl(headerCt || cand.mimeHint, finalUrl);
    const ext = extractMediaExtension(finalUrl) || extractMediaExtension(cand.url);

    const hasMediaEvidence =
      isHls ||
      Boolean(magicMime) ||
      isSupportedUploadMime(headerCt) ||
      (Boolean(ext) &&
        (headerCt === "" ||
          headerCt === "application/octet-stream" ||
          headerCt === "binary/octet-stream" ||
          headerCt.startsWith("video/") ||
          headerCt.startsWith("audio/")));

    if (!hasMediaEvidence) return null;

    const mime = isHls
      ? "application/vnd.apple.mpegurl"
      : normalizeMediaMime(magicMime || headerCt || cand.mimeHint, finalUrl);
    const formatBadge = mediaFormatBadge(mime, finalUrl);
    const sizeBytes = isHls ? undefined : parseTotalSizeFromHeaders(response.headers as any, response.status);

    let metaTitle = "";
    let metaArtist = "";
    let metaDuration: number | undefined;
    if (!isHls && headBuf.length >= 16) {
      try {
        const parsed = await parseBuffer(headBuf, { mimeType: mime, size: sizeBytes }, {
          skipCovers: true,
          skipPostHeaders: true,
          maxMemoryAllocation: 2 * 1024 * 1024,
        });
        metaTitle = (parsed.common.title || "").trim();
        metaArtist = (parsed.common.artist || "").trim();
        if (parsed.format.duration && Number.isFinite(parsed.format.duration) && parsed.format.duration > 0) {
          metaDuration = Math.round(parsed.format.duration);
        }
      } catch {
        /* Partial 96KB header may not contain trailing moov atom; client probes full blob after download. */
      }
    }

    let urlFilename = "";
    try {
      const rawSeg = decodeURIComponent(new URL(finalUrl).pathname.split("/").pop() || "").trim();
      if (rawSeg && !/^[0-9a-f-]{20,}(\.[a-z0-9]+)?$/i.test(rawSeg)) {
        urlFilename = stripMediaExtension(rawSeg);
      }
    } catch {
      /* Ignore malformed URI component. */
    }

    const title = (
      cand.title ||
      metaTitle ||
      (cand.origin === "direct" ? urlFilename : "") ||
      defaults.pageTitle ||
      urlFilename ||
      "提取媒体"
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);

    const artist = (
      cand.artist ||
      metaArtist ||
      defaults.pageArtist ||
      new URL(referer).hostname.replace(/^www\./, "")
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100);

    const relayHeaders = {
      "User-Agent": BROWSER_USER_AGENT,
      Referer: referer,
    };

    const previewUrl = registerMedia(
      "local",
      {
        url: finalUrl,
        headers: relayHeaders,
        ssrfSafe: true,
      },
      { fallbacks: [] },
    );

    const canDownload = !isHls && (!sizeBytes || sizeBytes <= 256 * 1024 * 1024);
    const fileExt = ext && ext !== "m3u8" ? ext : formatBadge.toLowerCase();
    const downloadUrl = canDownload
      ? registerDownloadToken({
          url: finalUrl,
          headers: relayHeaders,
          mime,
          filename: `${title}.${fileExt}`,
        })
      : undefined;

    return {
      id: randomUUID(),
      title,
      artist,
      artwork: cand.artwork || defaults.pageArtwork,
      formatBadge,
      mime,
      isVideoContainer: mime.startsWith("video/"),
      isHls,
      ...(sizeBytes ? { sizeBytes } : {}),
      ...(cand.duration || metaDuration ? { duration: cand.duration || metaDuration } : {}),
      previewUrl,
      ...(downloadUrl ? { downloadUrl } : {}),
      canDownload,
      streamUrl: finalUrl,
      referer,
      originLabel: originDisplayLabel(cand.origin),
    };
  } catch {
    return null;
  }
}

export async function extractWebMedia(
  rawInput: string,
  options: { signal?: AbortSignal; lookupFn?: DnsLookupFn } = {},
): Promise<WebExtractionResult> {
  const normalizedUrl = normalizeUserSubmittedUrl(rawInput);
  if (!normalizedUrl) {
    throw new Error("请输入网页地址或音视频直链");
  }
  await assertSafeExternalUrl(normalizedUrl, options.lookupFn);

  // Initial fetch: send Range bytes=0-98303 first so direct 200MB MP4 links never download the whole body!
  const initialHeaders: Record<string, string> = {
    "User-Agent": BROWSER_USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,audio/*,video/*,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    Range: `bytes=0-${PROBE_HEADER_BYTES - 1}`,
  };

  let { response, finalUrl } = await safeUpstreamGetStream(normalizedUrl, {
    headers: initialHeaders,
    signal: options.signal,
    timeoutMs: 12000,
    lookupFn: options.lookupFn,
  });

  if (response.status === 416 || response.status === 400 || response.status === 405) {
    response.data?.destroy?.();
    const noRangeHeaders = { ...initialHeaders };
    delete noRangeHeaders.Range;
    ({ response, finalUrl } = await safeUpstreamGetStream(normalizedUrl, {
      headers: noRangeHeaders,
      signal: options.signal,
      timeoutMs: 12000,
      lookupFn: options.lookupFn,
    }));
  }

  // Check Bilibili specialized video adapter after redirect resolution (supports b23.tv short links!)
  const biliResult = await tryExtractBilibiliVideo(finalUrl, options.signal, options.lookupFn);
  if (biliResult) {
    response.data?.destroy?.();
    return biliResult;
  }

  if (response.status < 200 || response.status >= 400) {
    response.data?.destroy?.();
    throw new Error(`目标网页返回 HTTP ${response.status}，无法读取内容`);
  }

  const headerCt = cleanMimeBase(String(response.headers["content-type"] || ""));
  const isLikelyHtmlByHeader =
    headerCt === "text/html" || headerCt === "application/xhtml+xml";

  // If not clearly HTML, read first 96KB to check if it's a direct media stream!
  if (!isLikelyHtmlByHeader) {
    const { buffer: firstBuf, truncated } = await readStreamUpTo(
      response.data,
      PROBE_HEADER_BYTES,
    );
    const magic = detectMagicMediaMime(firstBuf);
    const isHls =
      magic === "application/vnd.apple.mpegurl" || isHlsMimeOrUrl(headerCt, finalUrl);

    if (
      magic !== "text/html" &&
      (isHls || Boolean(magic) || isSupportedUploadMime(headerCt))
    ) {
      const mime = isHls
        ? "application/vnd.apple.mpegurl"
        : normalizeMediaMime(magic || headerCt, finalUrl);
      const formatBadge = mediaFormatBadge(mime, finalUrl);
      const sizeBytes = isHls
        ? undefined
        : parseTotalSizeFromHeaders(response.headers as any, response.status);
      const referer = new URL(finalUrl).origin + "/";

      let metaTitle = "";
      let metaArtist = "";
      let metaDuration: number | undefined;
      if (!isHls && firstBuf.length >= 16) {
        try {
          const parsed = await parseBuffer(firstBuf, { mimeType: mime, size: sizeBytes }, {
            skipCovers: true,
            skipPostHeaders: true,
            maxMemoryAllocation: 2 * 1024 * 1024,
          });
          metaTitle = (parsed.common.title || "").trim();
          metaArtist = (parsed.common.artist || "").trim();
          if (parsed.format.duration && Number.isFinite(parsed.format.duration) && parsed.format.duration > 0) {
            metaDuration = Math.round(parsed.format.duration);
          }
        } catch {
          /* Ignore partial header parse errors. */
        }
      }

      const rawName = decodeURIComponent(new URL(finalUrl).pathname.split("/").pop() || "").trim();
      const title = (metaTitle || stripMediaExtension(rawName) || "直链音视频").slice(0, 180);
      const artist = (metaArtist || new URL(finalUrl).hostname.replace(/^www\./, "")).slice(0, 100);
      const relayHeaders = { "User-Agent": BROWSER_USER_AGENT, Referer: referer };
      const previewUrl = registerMedia(
        "local",
        { url: finalUrl, headers: relayHeaders, ssrfSafe: true },
        { fallbacks: [] },
      );
      const canDownload = !isHls && (!sizeBytes || sizeBytes <= 256 * 1024 * 1024);
      const ext = extractMediaExtension(finalUrl);
      const downloadUrl = canDownload
        ? registerDownloadToken({
            url: finalUrl,
            headers: relayHeaders,
            mime,
            filename: `${title}.${ext && ext !== "m3u8" ? ext : formatBadge.toLowerCase()}`,
          })
        : undefined;

      return {
        pageUrl: finalUrl,
        pageTitle: title,
        items: [
          {
            id: randomUUID(),
            title,
            artist,
            formatBadge,
            mime,
            isVideoContainer: mime.startsWith("video/"),
            isHls,
            ...(sizeBytes ? { sizeBytes } : {}),
            ...(metaDuration ? { duration: metaDuration } : {}),
            previewUrl,
            ...(downloadUrl ? { downloadUrl } : {}),
            canDownload,
            streamUrl: finalUrl,
            referer,
            originLabel: "媒体直链",
          },
        ],
      };
    }

    // If it turned out to be HTML and was truncated at 96KB due to Range 206, re-fetch full HTML below.
    if (magic === "text/html" && !truncated && response.status === 200) {
      return inspectHtmlDocument(firstBuf.toString("utf8"), finalUrl, options);
    }
  }

  // Read full HTML (up to 2.5 MB). If initial request returned 206 Partial Content, re-issue without Range.
  let htmlText: string;
  if (response.status === 206) {
    response.data?.destroy?.();
    const htmlHeaders = { ...initialHeaders };
    delete htmlHeaders.Range;
    const fullRes = await safeUpstreamGetStream(finalUrl, {
      headers: htmlHeaders,
      signal: options.signal,
      timeoutMs: 12000,
      lookupFn: options.lookupFn,
    });
    finalUrl = fullRes.finalUrl;
    const { buffer } = await readStreamUpTo(fullRes.response.data, MAX_HTML_BYTES);
    htmlText = buffer.toString("utf8");
  } else {
    const { buffer } = await readStreamUpTo(response.data, MAX_HTML_BYTES);
    htmlText = buffer.toString("utf8");
  }

  return inspectHtmlDocument(htmlText, finalUrl, options);
}

async function inspectHtmlDocument(
  htmlText: string,
  finalUrl: string,
  options: { signal?: AbortSignal; lookupFn?: DnsLookupFn },
): Promise<WebExtractionResult> {
  const { pageTitle, siteName, pageArtwork, pageArtist, candidates } = extractCandidatesFromHtml(
    htmlText,
    finalUrl,
  );

  if (!candidates.length) {
    throw new Error(
      "未在该网页中发现可提取的音视频地址（部分加密或动态登录页可尝试直接粘贴 .mp3 / .mp4 / .m4a / .m3u8 媒体直链）",
    );
  }

  const topCandidates = candidates.slice(0, MAX_CANDIDATES_TO_PROBE);
  const verified: ExtractedMediaItem[] = [];
  const concurrency = 4;

  for (let i = 0; i < topCandidates.length; i += concurrency) {
    const slice = topCandidates.slice(i, i + concurrency);
    const results = await Promise.all(
      slice.map((cand) =>
        probeMediaCandidate(
          cand,
          finalUrl,
          { pageTitle, pageArtist, pageArtwork },
          options.signal,
          options.lookupFn,
        ),
      ),
    );
    for (const item of results) {
      if (item && !verified.some((existing) => existing.streamUrl === item.streamUrl)) {
        verified.push(item);
      }
    }
  }

  if (!verified.length) {
    throw new Error("发现了候选媒体链接，但均无法直接访问（可能受防盗链或登录鉴权限制）");
  }

  // Disambiguate duplicate titles when a page has multiple episodes/tracks
  const titleCounts = new Map<string, number>();
  for (const item of verified) {
    titleCounts.set(item.title, (titleCounts.get(item.title) || 0) + 1);
  }
  const seenIdx = new Map<string, number>();
  for (const item of verified) {
    if ((titleCounts.get(item.title) || 0) > 1) {
      const idx = (seenIdx.get(item.title) || 0) + 1;
      seenIdx.set(item.title, idx);
      item.title = `${item.title} (${idx} · ${item.formatBadge})`;
    }
  }

  return {
    pageUrl: finalUrl,
    pageTitle,
    ...(siteName ? { siteName } : {}),
    ...(pageArtwork ? { pageArtwork } : {}),
    items: verified,
  };
}

export async function streamExtractedDownload(
  token: string,
  signal?: AbortSignal,
): Promise<Response> {
  const item = downloadTokens.get(token);
  if (!item || item.expires < Date.now()) {
    return new Response(JSON.stringify({ error: "提取链接已过期，请重新解析网页" }), {
      status: 410,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const { response } = await safeUpstreamGetStream(item.url, {
    headers: { ...item.headers, "Accept-Encoding": "identity" },
    signal,
    timeoutMs: 30000,
    decompress: false,
  });

  if (response.status < 200 || response.status >= 300) {
    response.data?.destroy?.();
    return new Response(
      JSON.stringify({ error: `媒体源返回 HTTP ${response.status}，无法下载` }),
      {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  const headers = new Headers({
    "Content-Type": item.mime,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (response.headers["content-length"]) {
    headers.set("Content-Length", String(response.headers["content-length"]));
  }

  const webStream = Readable.toWeb(response.data) as ReadableStream;
  return new Response(webStream, { status: 200, headers });
}

export async function resolveExtractedStreamPlayback(
  input: { url?: unknown; referer?: unknown; hls?: unknown },
  signal?: AbortSignal,
): Promise<{ url: string; format: "audio" | "hls" }> {
  const rawUrl = typeof input.url === "string" ? input.url.trim() : "";
  if (!rawUrl || rawUrl.length > 2048) {
    throw new Error("流媒体地址无效");
  }
  const { url } = await assertSafeExternalUrl(rawUrl);
  let referer = url.origin + "/";
  if (typeof input.referer === "string" && input.referer.trim()) {
    try {
      const refUrl = new URL(input.referer.trim());
      if (refUrl.protocol === "http:" || refUrl.protocol === "https:") {
        referer = refUrl.href;
      }
    } catch {
      /* Keep fallback origin referer. */
    }
  }

  const isHls = Boolean(input.hls) || isHlsMimeOrUrl(undefined, url.href);
  const proxyUrl = registerMedia(
    "local",
    {
      url: url.href,
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Referer: referer,
      },
      ssrfSafe: true,
    },
    { fallbacks: [] },
  );

  // Quick liveness check if requested via check endpoint
  if (signal?.aborted) throw new Error("请求已取消");
  return {
    url: proxyUrl,
    format: isHls ? "hls" : "audio",
  };
}
