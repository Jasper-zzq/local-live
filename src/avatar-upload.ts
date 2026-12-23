import { maxAvatarBytes } from "../shared/avatars";
import { maxPlaylistCoverBytes } from "../shared/playlists";

const maxInputFileBytes = 15 * 1024 * 1024;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("无法解析该图片文件，请选择 PNG、JPG 或 WebP 图片"));
    };
    img.src = url;
  });
}

async function encodeSquareImage(file: File, targetSize: number, maxBytes: number): Promise<string> {
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) {
    throw new Error("请选择有效的图片文件");
  }
  if (file.size > maxInputFileBytes) {
    throw new Error("原始图片不能超过 15 MB");
  }

  const img = await loadImageElement(file);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) throw new Error("图片尺寸无效");

  const canvas = document.createElement("canvas");
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持图片裁剪");

  const side = Math.min(width, height);
  const sx = Math.floor((width - side) / 2);
  const sy = Math.floor((height - side) / 2);
  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const candidates: Array<[string, number]> = [
    ["image/webp", 0.86],
    ["image/webp", 0.72],
    ["image/webp", 0.58],
    ["image/jpeg", 0.86],
    ["image/jpeg", 0.72],
    ["image/jpeg", 0.58],
    ["image/png", 0.9],
  ];

  for (const [mime, quality] of candidates) {
    const dataUrl = canvas.toDataURL(mime, quality);
    if (!dataUrl.startsWith(`data:${mime};base64,`)) continue;
    const base64Len = dataUrl.length - dataUrl.indexOf(",") - 1;
    const approxBytes = Math.ceil((base64Len * 3) / 4);
    if (approxBytes > 0 && approxBytes <= maxBytes) return dataUrl;
  }

  throw new Error("图片压缩后仍超过大小限制，请换一张更简洁的图片");
}

/**
 * Center-crops an uploaded local image into a crisp 384x384 square for user avatars
 * (supports clear large-avatar preview while staying under the 96 KB limit).
 */
export function encodeAvatarFile(file: File): Promise<string> {
  return encodeSquareImage(file, 384, maxAvatarBytes);
}

/**
 * Center-crops an uploaded local image into a crisp 320x320 square for playlist covers.
 */
export function encodePlaylistCoverFile(file: File): Promise<string> {
  return encodeSquareImage(file, 320, maxPlaylistCoverBytes);
}
