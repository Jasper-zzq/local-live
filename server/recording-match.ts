import axios from "axios";
import { registerChoices } from "./audio-sources.js";
import { checkMedia } from "./check-media.js";
import { recommendationContext, runProvider, providers } from "./providers.js";

export interface Recording { title: string; artist: string; duration?: number }
type Candidate = Recording & { id: string | number; [key: string]: any };
type Hit = { source: string; item: Candidate; score: number; alternate: boolean };
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const versions = [
  /翻唱|翻弹|翻录|翻版|翻跳|仿唱|翻自|填词|翻填|男声版|女声版|变声|\bcover(?:ed)?\b|(?:^|\W)ai(?=\W|[\u4e00-\u9fff])/i,
  /混音|变速|加速|慢速|降调|升调|串烧|夜店|[38]D环绕|重低音|remix|(?:^|\W)dj|sped up|slowed/i,
  /演唱会|现场|音乐节|清唱|不插电|\blive\b|acoustic/i,
  /伴奏|无人声|钢琴版|纯音乐|卡拉OK|乐器版|吉他版|instrumental|karaoke/i,
];
const removeExtras = (title: string) => title.normalize("NFKC")
  .replace(/\s*[(【\[][^)】\]]{1,55}[)】\]]\s*$/u, "").trim() || title;
const aliases = (name: string) => name.normalize("NFKC").split(/[()、,;&/|]| feat\.? /i)
  .map(s => s.trim()).filter(s => s.length > 0 && !/^(群星|未知歌手|Various Artists)$/i.test(s));

export function scoreRecording(wanted: Recording, item: Recording) {
  if (!item || typeof item.title !== "string") return null;
  const title = normalize(removeExtras(wanted.title));
  const raw = item.title.normalize("NFKC");
  const candidate = normalize(raw);
  if (!title || !candidate.includes(title) || /教学|教程|教唱|反应视频|乐评|reaction|解说|歌曲盘点|库乐队|乐谱|鼓谱|吉他谱|钢琴谱|跟唱挑战/i.test(raw)) return null;
  const by = typeof item.artist === "string" ? item.artist : "";
  const artists = aliases(wanted.artist).map(normalize).filter(Boolean);
  const credited = normalize(by);
  const evidence = artists.some(a => credited === a || (a.length >= 2 &&
    (candidate.replace(title, "").includes(a) || credited.includes(a))));
  const exact = normalize(removeExtras(raw)) === title || normalize(raw.match(/《([^》]+)》/)?.[1] || "") === title;
  const duration = Number(item.duration) || 0;
  const delta = wanted.duration && duration ? Math.abs(wanted.duration - duration) : undefined;
  if (delta !== undefined && delta > Math.max(35, wanted.duration! * 0.23)) return null;
  if (artists.length && !evidence) return null;
  if (!artists.length && !(exact && delta !== undefined && delta <= 4)) return null;
  if (title.length <= 2 && !exact && !artists.some(a => candidate.includes(a + title) || candidate.includes(title + a)))
    return null;

  let score = 50 + (exact ? 16 : 0) + (artists.includes(credited) ? 14 : 0);
  if (delta !== undefined) score += delta <= 3 ? 24 : delta <= 10 ? 14 : delta <= 20 ? 0 : -16;
  if (/官方|official|原版|原唱|母带/i.test(raw)) score += 7;
  let alternate = false;
  for (const [i, pattern] of versions.entries()) {
    if (pattern.test(raw) === pattern.test(wanted.title)) continue;
    // Avoid silently substituting somebody else's vocal or a backing track.
    if ((i === 0 || i === 3) && pattern.test(raw)) return null;
    alternate = true;
    score -= 32;
  }
  return { score, alternate };
}

const cached = new Map<string, { hit: Hit; until: number }>();
const deadline = (signal: AbortSignal, ms: number) => AbortSignal.any([signal, AbortSignal.timeout(ms)]);
const retryAfter = new Map<string, number>();
const paused = (source: string) => (retryAfter.get(source) ?? 0) > Date.now();
function respectLimit(source: string, error: unknown) {
  if (!axios.isAxiosError(error) || ![412, 429].includes(error.response?.status ?? 0)) return;
  const seconds = Number(error.response?.headers["retry-after"]);
  retryAfter.set(source, Date.now() + 1000 * (Number.isFinite(seconds) && seconds > 0 ? seconds : 60));
}

async function search(source: string, query: string, wanted: Recording, signal: AbortSignal): Promise<Hit[]> {
  if (paused(source)) return [];
  try {
    const result = await recommendationContext.run(deadline(signal, 4200), () =>
      runProvider(source, "search", [query, 1, "music"]));
    return result.data.slice(0, 20).flatMap((item: Candidate) => {
      // Maoer search reports milliseconds, unlike its playlist details.
      const recording = source === "maoerfm" ? { ...item, duration: Number(item.duration) / 1000 } : item;
      const score = scoreRecording(wanted, recording);
      return score ? [{ source, item, ...score }] : [];
    });
  } catch (error) {
    respectLimit(source, error);
    signal.throwIfAborted();
    return [];
  }
}

export const fallbackMatchSources = ["netease", "qianqian", "kugou-mv", "fivesing", "yinyuetai", "maoerfm"] as const;

async function tryRecording(hit: Hit, quality: string, signal: AbortSignal) {
  const { source, item } = hit;
  const tier = quality === "best" ? source === "yinyuetai" ? "high" : ["audiomack", "maoerfm"].includes(source) ? "standard" : "super"
    : quality === "128k" && !["audiomack", "yinyuetai"].includes(source) ? "low" : "standard";
  const media = await recommendationContext.run(deadline(signal, 4800), () =>
    runProvider(source, "getMediaSource", [item, tier]));
  const { fallbacks, ...main } = registerChoices(source, media);
  const choices = [main, ...fallbacks];
  const probe = deadline(signal, 3500);
  for (const [index, choice] of choices.entries()) {
    try {
      await checkMedia(choice.url, probe);
      return { ...choice, fallbacks: choices.slice(index + 1), source, service: providers[source].name,
        matched: { title: item.title, artist: item.artist, alternate: hit.alternate } };
    } catch {
      if (probe.aborted) break;
    }
  }
  throw new Error("匹配版本无法读取");
}

// Store only a verified media identity for a short time. Resolve a fresh URL for each play.
export async function matchRecording(item: Recording, quality: string, parent: AbortSignal) {
  if (typeof item.title !== "string" || !item.title.trim() || item.title.length > 200 ||
      typeof item.artist !== "string" || item.artist.length > 200) throw new Error("歌单曲目信息不完整");
  const wanted = { title: item.title, artist: item.artist, duration: Number(item.duration) || 0 };
  const key = JSON.stringify(wanted);
  const signal = deadline(parent, 19500);
  const tried = new Set<string>();
  const attempt = async (hits: Hit[]) => {
    for (const hit of hits.sort((a, b) => Number(a.alternate) - Number(b.alternate) || b.score - a.score)) {
      signal.throwIfAborted();
      const id = hit.source + ":" + hit.item.id;
      if (paused(hit.source) || tried.has(id) || tried.size >= 4) continue;
      tried.add(id);
      try {
        const stream = await tryRecording(hit, quality, signal);
        if (cached.size >= 256) cached.delete(cached.keys().next().value!);
        cached.set(key, { hit, until: Date.now() + 15 * 60_000 });
        return stream;
      } catch (error) {
        respectLimit(hit.source, error);
        signal.throwIfAborted();
      }
    }
  };
  const previous = cached.get(key);
  if (previous && previous.until > Date.now()) {
    const stream = await attempt([previous.hit]);
    if (stream) return stream;
    cached.delete(key);
  }
  const parts = aliases(wanted.artist);
  const query = [removeExtras(wanted.title), parts[0]].filter(Boolean).join(" ").slice(0, 155);
  const studioIds = ["netease", "qianqian", "kugou-mv"].filter(id => providers[id]);
  const studioHits = (await Promise.all(studioIds.map(id => search(id, query, wanted, signal)))).flat();
  const topStudio = studioHits.filter(h => !h.alternate && h.score >= 72).sort((a, b) => b.score - a.score).slice(0, 2);
  if (topStudio.length) {
    const stream = await attempt(topStudio);
    if (stream) return stream;
  }
  const primary = await search("bilibili", query, wanted, signal);
  const best = primary.filter(h => !h.alternate && h.score >= 72).sort((a,b) => b.score - a.score)[0];
  if (best) {
    const stream = await attempt([best]);
    if (stream) return stream;
  }
  const restIds = fallbackMatchSources.filter(id => providers[id] && !studioIds.includes(id));
  const extra = await Promise.all(restIds.map(id => search(id, query, wanted, signal)));
  const stream = await attempt([...primary, ...studioHits, ...extra.flat()]);
  if (!stream && paused("bilibili")) throw new Error("音源请求过于频繁，请稍后再试");
  if (!stream) throw new Error("没找到歌名和歌手相符的可播放版本");
  return stream;
}
