import { maxChatImageBytes, type ChatImage } from "../shared/room";
import { newId } from "./id";

export interface PendingChatImage {
  id: string;
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  name: string;
}

const MAX_DIMENSION = 1920;
const KEEP_ORIGINAL_BYTES = 480 * 1024;

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法读取图片内容"));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Extracts image File/Blob items from a Paste or Drag-and-Drop DataTransfer.
 */
export function extractClipboardOrDropImages(transfer?: DataTransfer | null): File[] {
  if (!transfer) return [];
  const found: File[] = [];
  if (transfer.items && transfer.items.length > 0) {
    for (const item of Array.from(transfer.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) found.push(file);
      }
    }
  }
  if (!found.length && transfer.files && transfer.files.length > 0) {
    for (const file of Array.from(transfer.files)) {
      if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        found.push(file);
      }
    }
  }
  return found;
}

/**
 * Prepares a screenshot or local image for chat:
 * - Preserves animated GIFs directly without flattening frames
 * - Keeps crisp text readability on screenshots up to 1920px longest edge
 * - Compresses large Retina PNG screenshots into sharp, lightweight WebP/JPEG
 */
export async function prepareChatImage(file: File | Blob): Promise<PendingChatImage> {
  const mime = (file.type || "").toLowerCase();
  const rawName = file instanceof File && file.name ? file.name : "截图.png";
  const tempUrl = URL.createObjectURL(file);

  try {
    const img = await loadHtmlImage(tempUrl);
    const naturalW = Math.max(1, img.naturalWidth || img.width || 1);
    const naturalH = Math.max(1, img.naturalHeight || img.height || 1);

    // Keep GIF untouched so animated GIFs never freeze, and keep small native images lossless.
    const isGif = mime === "image/gif" || /\.gif$/i.test(rawName);
    const isDirectSafeMime =
      mime === "image/png" || mime === "image/jpeg" || mime === "image/webp" || isGif;
    const withinDimension = Math.max(naturalW, naturalH) <= MAX_DIMENSION;

    if (isGif || (isDirectSafeMime && withinDimension && file.size <= KEEP_ORIGINAL_BYTES)) {
      if (file.size > maxChatImageBytes) {
        throw new Error("单张 GIF/图片不能超过 8 MB");
      }
      return {
        id: newId(),
        blob: file,
        previewUrl: tempUrl,
        width: naturalW,
        height: naturalH,
        name: rawName,
      };
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (file.size > maxChatImageBytes) throw new Error("单张图片不能超过 8 MB");
      return {
        id: newId(),
        blob: file,
        previewUrl: tempUrl,
        width: naturalW,
        height: naturalH,
        name: rawName,
      };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let outBlob =
      (await canvasToBlob(canvas, "image/webp", 0.88)) ??
      (await canvasToBlob(canvas, "image/jpeg", 0.9));

    if (!outBlob || (isDirectSafeMime && withinDimension && file.size <= outBlob.size && file.size <= maxChatImageBytes)) {
      outBlob = file;
    }

    if (outBlob.size > maxChatImageBytes) {
      outBlob = (await canvasToBlob(canvas, "image/webp", 0.72)) ?? outBlob;
    }
    if (outBlob.size > maxChatImageBytes) {
      throw new Error("图片体积超过 8 MB 上限，请裁剪后再试");
    }

    URL.revokeObjectURL(tempUrl);
    const previewUrl = URL.createObjectURL(outBlob);
    return {
      id: newId(),
      blob: outBlob,
      previewUrl,
      width: targetW,
      height: targetH,
      name: rawName,
    };
  } catch (err) {
    URL.revokeObjectURL(tempUrl);
    throw err;
  }
}

export function revokePendingChatImage(item: PendingChatImage) {
  try {
    URL.revokeObjectURL(item.previewUrl);
  } catch {
    /* Ignore invalid URL. */
  }
}

export async function uploadPreparedChatImage(
  item: PendingChatImage,
  signal?: AbortSignal,
): Promise<ChatImage> {
  const response = await fetch("/api/room/image", {
    method: "POST",
    body: item.blob,
    signal,
    headers: {
      "Content-Type": item.blob.type || "application/octet-stream",
    },
  });
  const payload = (await response.json().catch(() => null)) as
    | { url?: string; error?: string }
    | null;
  if (!response.ok || !payload?.url) {
    throw new Error(payload?.error || "图片上传失败");
  }
  return {
    url: payload.url,
    width: item.width,
    height: item.height,
  };
}
