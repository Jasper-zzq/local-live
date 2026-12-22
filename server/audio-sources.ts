import { audioInfo, type AudioChoice } from "../shared/audio-quality.js";
import { registerMedia } from "./media.js";

interface Variant {
  url?: string;
  bitrate?: number;
  codec?: string;
  rank?: number;
}
interface PluginMedia extends Variant {
  headers?: Record<string, string>;
  variants?: Variant[];
}

// Resolve all available tiers from one provider response. Only the selected URL is streamed.
export function registerChoices(source: string, result: PluginMedia | undefined) {
  const choices: AudioChoice[] = [];
  const seen = new Set<string>();
  const rank = (v: Variant) => Number(v.bitrate) || 0;
  const variants = result?.variants ?? (result ? [result] : []);
  const ordered = [...variants].sort((a, b) => rank(b) - rank(a) || Number(b.rank || 0) - Number(a.rank || 0));
  for (const variant of ordered) {
    if (!variant.url || !URL.canParse(variant.url)) continue;
    const url = new URL(variant.url);
    if (!["http:", "https:"].includes(url.protocol) || seen.has(url.href)) continue;
    seen.add(url.href);
    choices.push({
      url: url.href, format: /\.m3u8$/i.test(url.pathname) ? "hls" : "audio",
      ...audioInfo(variant.bitrate, variant.codec),
    });
    if (choices.length === 8) break;
  }
  if (!choices.length) throw new Error("插件未返回播放地址，接口可能已失效或该资源不可播放");
  // Register from lowest up. A shared URL carries only its lower, proxied alternatives.
  const registered: AudioChoice[] = [];
  for (const choice of choices.reverse()) {
    const { url, format, ...info } = choice;
    const path = registerMedia(source, { url, headers: result?.headers }, { ...info, fallbacks: [...registered] });
    registered.unshift({ ...info, url: path, format });
  }
  const [first, ...fallbacks] = registered;
  return { ...first, fallbacks };
}
