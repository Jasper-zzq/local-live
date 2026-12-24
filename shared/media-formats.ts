export const SUPPORTED_LOCAL_EXTENSIONS = [
  "mp3",
  "mp4",
  "m4a",
  "m4b",
  "m4v",
  "aac",
  "flac",
  "wav",
  "ogg",
  "oga",
  "ogv",
  "opus",
  "webm",
  "weba",
  "mkv",
  "mka",
  "mov",
  "aiff",
  "aif",
  "caf",
  "3gp",
  "mp2",
] as const;

export const SUPPORTED_STREAM_EXTENSIONS = [
  ...SUPPORTED_LOCAL_EXTENSIONS,
  "m3u8",
] as const;

export type SupportedMediaExtension = (typeof SUPPORTED_STREAM_EXTENSIONS)[number];

const EXTENSION_TO_MIME: Record<SupportedMediaExtension, string> = {
  mp3: "audio/mpeg",
  mp2: "audio/mpeg",
  mp4: "video/mp4",
  m4a: "audio/mp4",
  m4b: "audio/mp4",
  m4v: "video/x-m4v",
  aac: "audio/aac",
  flac: "audio/flac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  ogv: "video/ogg",
  opus: "audio/opus",
  webm: "video/webm",
  weba: "audio/webm",
  mkv: "video/x-matroska",
  mka: "audio/x-matroska",
  mov: "video/quicktime",
  aiff: "audio/aiff",
  aif: "audio/aiff",
  caf: "audio/x-caf",
  "3gp": "audio/3gpp",
  m3u8: "application/vnd.apple.mpegurl",
};

const EXTENSION_TO_BADGE: Record<SupportedMediaExtension, string> = {
  mp3: "MP3",
  mp2: "MP2",
  mp4: "MP4",
  m4a: "M4A",
  m4b: "M4B",
  m4v: "M4V",
  aac: "AAC",
  flac: "FLAC",
  wav: "WAV",
  ogg: "OGG",
  oga: "OGG",
  ogv: "OGV",
  opus: "OPUS",
  webm: "WEBM",
  weba: "WEBA",
  mkv: "MKV",
  mka: "MKA",
  mov: "MOV",
  aiff: "AIFF",
  aif: "AIFF",
  caf: "CAF",
  "3gp": "3GP",
  m3u8: "HLS",
};

export const LOCAL_FILE_ACCEPT = [
  "audio/*",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
  "video/x-m4v",
  "video/x-matroska",
  ...SUPPORTED_LOCAL_EXTENSIONS.map((ext) => `.${ext}`),
].join(",");

export const LOCAL_FORMATS_SUMMARY =
  "MP3 / MP4 / FLAC / WAV / M4A / AAC / OGG / OPUS / WebM / MOV / MKV / AIFF";

const localExtensionSet = new Set<string>(SUPPORTED_LOCAL_EXTENSIONS);
const streamExtensionSet = new Set<string>(SUPPORTED_STREAM_EXTENSIONS);

export function extractMediaExtension(nameOrUrl?: string): SupportedMediaExtension | "" {
  if (!nameOrUrl || typeof nameOrUrl !== "string") return "";
  let clean = nameOrUrl.trim();
  try {
    if (/^https?:\/\//i.test(clean)) {
      clean = new URL(clean).pathname;
    } else {
      clean = clean.split(/[?#]/)[0] || "";
    }
  } catch {
    clean = clean.split(/[?#]/)[0] || "";
  }
  const match = /\.([a-z0-9]{2,5})$/i.exec(clean);
  if (!match) return "";
  const ext = match[1].toLowerCase();
  return streamExtensionSet.has(ext) ? (ext as SupportedMediaExtension) : "";
}

export function cleanMimeBase(rawMime?: string): string {
  if (!rawMime || typeof rawMime !== "string") return "";
  return rawMime.split(";")[0].trim().toLowerCase();
}

export function isHlsMimeOrUrl(rawMime?: string, nameOrUrl?: string): boolean {
  const mime = cleanMimeBase(rawMime);
  if (
    mime === "application/vnd.apple.mpegurl" ||
    mime === "application/x-mpegurl" ||
    mime === "audio/mpegurl" ||
    mime === "audio/x-mpegurl"
  ) {
    return true;
  }
  return extractMediaExtension(nameOrUrl) === "m3u8";
}

export function isSupportedUploadMime(rawMime?: string): boolean {
  const mime = cleanMimeBase(rawMime);
  if (!mime) return false;
  if (isHlsMimeOrUrl(mime)) return false;
  if (/^audio\/[a-z0-9.+-]+$/i.test(mime)) return true;
  if (
    /^video\/(mp4|webm|quicktime|ogg|x-m4v|x-matroska|matroska|3gpp|3gpp2)$/i.test(mime)
  ) {
    return true;
  }
  return mime === "application/ogg";
}

export function normalizeMediaMime(rawMime?: string, nameOrUrl?: string): string {
  const base = cleanMimeBase(rawMime);
  const ext = extractMediaExtension(nameOrUrl);

  if (isHlsMimeOrUrl(base, nameOrUrl)) {
    return "application/vnd.apple.mpegurl";
  }

  const aliasMap: Record<string, string> = {
    "audio/mp3": "audio/mpeg",
    "audio/x-mp3": "audio/mpeg",
    "audio/mpeg3": "audio/mpeg",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/x-flac": "audio/flac",
    "audio/x-aac": "audio/aac",
    "audio/x-aiff": "audio/aiff",
    "application/ogg": "audio/ogg",
    "video/matroska": "video/x-matroska",
    "audio/matroska": "audio/x-matroska",
  };

  const mapped = aliasMap[base] || base;
  if (isSupportedUploadMime(mapped)) {
    // Keep audio/mp4 vs video/mp4 accurate when extension explicitly indicates .m4a vs .mp4
    if (mapped === "video/mp4" && (ext === "m4a" || ext === "m4b")) return "audio/mp4";
    return mapped;
  }

  if (ext && EXTENSION_TO_MIME[ext]) {
    return EXTENSION_TO_MIME[ext];
  }

  return "audio/mpeg";
}

export function isSupportedLocalFile(file: { name?: string; type?: string }): boolean {
  if (!file) return false;
  if (isSupportedUploadMime(file.type)) return true;
  const ext = extractMediaExtension(file.name);
  return Boolean(ext && localExtensionSet.has(ext));
}

export function mediaFormatBadge(rawMime?: string, nameOrUrl?: string): string {
  const ext = extractMediaExtension(nameOrUrl);
  if (ext && EXTENSION_TO_BADGE[ext]) return EXTENSION_TO_BADGE[ext];
  const mime = cleanMimeBase(rawMime);
  if (isHlsMimeOrUrl(mime, nameOrUrl)) return "HLS";
  if (mime.includes("flac")) return "FLAC";
  if (mime.includes("wav") || mime.includes("wave")) return "WAV";
  if (mime.includes("opus")) return "OPUS";
  if (mime.includes("ogg")) return "OGG";
  if (mime.includes("webm")) return "WEBM";
  if (mime.includes("quicktime")) return "MOV";
  if (mime.includes("matroska")) return "MKV";
  if (mime.includes("aiff")) return "AIFF";
  if (mime.includes("caf")) return "CAF";
  if (mime.includes("aac")) return "AAC";
  if (mime === "video/mp4" || mime === "video/x-m4v") return "MP4";
  if (mime === "audio/mp4" || mime.includes("m4a")) return "M4A";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "MP3";
  if (mime.startsWith("video/")) return "VIDEO";
  if (mime.startsWith("audio/")) return "AUDIO";
  return "MEDIA";
}

export function stripMediaExtension(filename: string): string {
  const trimmed = filename.trim();
  const stripped = trimmed.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
  return stripped || trimmed;
}
