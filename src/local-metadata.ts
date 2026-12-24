import {
  mediaFormatBadge,
  normalizeMediaMime,
  stripMediaExtension,
} from "../shared/media-formats";

export interface ImportedMediaHints {
  title?: string;
  artist?: string;
  album?: string;
  artwork?: string;
  duration?: number;
}

export interface InspectedLocalMedia {
  blob: Blob;
  mime: string;
  formatBadge: string;
  title: string;
  artist: string;
  album: string;
  duration?: number;
  artwork?: string;
}

const MAX_EMBEDDED_COVER_BYTES = 22 * 1024;

function resizeCoverBlobToDataUrl(coverBlob: Blob, targetSize = 176): Promise<string | undefined> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(coverBlob);
    const img = new Image();
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    }, 3000);

    img.onload = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) return resolve(undefined);
        const canvas = document.createElement("canvas");
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(undefined);
        const side = Math.min(w, h);
        const sx = Math.floor((w - side) / 2);
        const sy = Math.floor((h - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);
        for (const [mime, q] of [
          ["image/webp", 0.78],
          ["image/webp", 0.6],
          ["image/jpeg", 0.74],
          ["image/jpeg", 0.56],
        ] as const) {
          const dataUrl = canvas.toDataURL(mime, q);
          if (!dataUrl.startsWith(`data:${mime};base64,`)) continue;
          const b64Len = dataUrl.length - dataUrl.indexOf(",") - 1;
          const approxBytes = Math.ceil((b64Len * 3) / 4);
          if (approxBytes > 0 && approxBytes <= MAX_EMBEDDED_COVER_BYTES) {
            return resolve(dataUrl);
          }
        }
        resolve(undefined);
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    img.src = url;
  });
}

function probeDurationViaAudioElement(blob: Blob, timeoutMs = 4500): Promise<number | undefined> {
  if (typeof Audio === "undefined" || typeof URL.createObjectURL !== "function") {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const el = new Audio();
    const url = URL.createObjectURL(blob);
    let settled = false;
    const finish = (dur?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      el.onloadedmetadata = null;
      el.onerror = null;
      try {
        el.removeAttribute("src");
        el.load();
      } catch {
        /* Ignore cleanup error in headless environments. */
      }
      URL.revokeObjectURL(url);
      resolve(dur && Number.isFinite(dur) && dur > 0 ? Math.round(dur) : undefined);
    };
    const timer = setTimeout(() => finish(undefined), timeoutMs);
    el.onloadedmetadata = () => finish(el.duration);
    el.onerror = () => finish(undefined);
    el.preload = "metadata";
    el.src = url;
  });
}

export async function inspectImportedMediaBlob(
  rawBlob: Blob,
  filenameOrUrl: string,
  hints: ImportedMediaHints = {},
): Promise<InspectedLocalMedia> {
  const mime = normalizeMediaMime(rawBlob.type, filenameOrUrl);
  const formatBadge = mediaFormatBadge(mime, filenameOrUrl);
  const blob =
    rawBlob.type && rawBlob.type.split(";")[0].trim().toLowerCase() === mime
      ? rawBlob
      : new Blob([rawBlob], { type: mime });

  let parsedTitle = "";
  let parsedArtist = "";
  let parsedAlbum = "";
  let parsedDuration: number | undefined;
  let embeddedCover: string | undefined;

  try {
    const { parseBlob, selectCover } = await import("music-metadata");
    const meta = await Promise.race([
      parseBlob(blob, {
        skipPostHeaders: true,
        maxMemoryAllocation: 4 * 1024 * 1024,
        duration: /ogg|opus/i.test(mime),
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);

    if (meta) {
      parsedTitle = (meta.common.title || "").trim();
      parsedArtist = (meta.common.artist || meta.common.artists?.join(" / ") || "").trim();
      parsedAlbum = (meta.common.album || "").trim();
      if (meta.format.duration && Number.isFinite(meta.format.duration) && meta.format.duration > 0) {
        parsedDuration = Math.round(meta.format.duration);
      }
      if (!hints.artwork && meta.common.picture?.length) {
        const best = selectCover(meta.common.picture);
        if (best?.data?.length) {
          const picBlob = new Blob([new Uint8Array(best.data)], {
            type: best.format || "image/jpeg",
          });
          embeddedCover = await resizeCoverBlobToDataUrl(picBlob);
        }
      }
    }
  } catch {
    /* Fall back to filename / hints and HTMLAudioElement duration probe. */
  }

  let duration = parsedDuration || (hints.duration && hints.duration > 0 ? Math.round(hints.duration) : undefined);
  if (!duration) {
    duration = await probeDurationViaAudioElement(blob);
  }

  const fallbackTitle = stripMediaExtension(filenameOrUrl.split("/").pop() || "本地媒体");
  const title = (hints.title?.trim() || parsedTitle || fallbackTitle || "未命名媒体").slice(0, 200);
  const artist = (
    hints.artist?.trim() ||
    parsedArtist ||
    (mime.startsWith("video/") ? `本地音视频 (${formatBadge})` : "本地音频")
  ).slice(0, 120);
  const album = (hints.album?.trim() || parsedAlbum || "").slice(0, 120);
  const artwork = hints.artwork || embeddedCover;

  return {
    blob,
    mime,
    formatBadge,
    title,
    artist,
    album,
    ...(duration ? { duration } : {}),
    ...(artwork ? { artwork } : {}),
  };
}
