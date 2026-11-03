import { streamMedia } from "./media.js";

// Probe through the same proxy as playback, retaining plugin headers and HLS validation.
// It checks availability now, not whether the whole track will remain available later.
export async function checkMedia(path: string, signal: AbortSignal, depth = 0): Promise<void> {
  if (depth > 4 || !/^\/api\/media\/[\w-]+$/.test(path))
    throw new Error("音频清单层级过多或地址无效");
  const response = await streamMedia(path.split("/").pop()!, undefined, signal);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`音频服务返回 HTTP ${response.status}`);
  }
  const type = response.headers.get("content-type") || "";
  if (/mpegurl/i.test(type)) {
    const manifest = await response.text();
    const firstMedia = manifest.split(/\r?\n/).map((line) => line.trim())
      .find((line) => line && !line.startsWith("#"));
    if (!firstMedia) throw new Error("音频清单没有可读取的分片");
    for (const kind of ["KEY", "MAP"]) {
      const match = manifest.match(new RegExp(`#EXT-X-${kind}:[^\\n]*URI="([^"]+)"`));
      if (match) await checkBytes(match[1], signal);
    }
    await checkMedia(firstMedia, signal, depth + 1);
    return;
  }
  await readFirstBytes(response, true);
}

async function checkBytes(path: string, signal: AbortSignal) {
  if (!/^\/api\/media\/[\w-]+$/.test(path)) throw new Error("无法检查音频密钥或初始化分片");
  const response = await streamMedia(path.split("/").pop()!, undefined, signal);
  if (!response.ok) { await response.body?.cancel(); throw new Error("音频密钥或初始化分片无法读取"); }
  await readFirstBytes(response, false);
}

async function readFirstBytes(response: Response, audio: boolean) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("音频返回为空");
  try {
    let first: Uint8Array | undefined;
    while (!first?.length) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("音频返回为空");
      first = chunk.value;
    }
    const text = new TextDecoder().decode(first.slice(0, 200)).trimStart();
    const type = response.headers.get("content-type") || "";
    if (/^(?:<!doctype|<html|<\?xml|\{)/i.test(text) || /(?:text\/|json|xml)/i.test(type))
      throw new Error("来源返回错误页面，未取得音频数据");
    if (audio && !/^(?:audio\/|video\/|application\/octet-stream)/i.test(type))
      throw new Error("来源未返回可确认的音频格式");
  } finally {
    await reader.cancel().catch(() => {});
  }
}
