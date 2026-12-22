import type { Track } from "./types";
import { lyricSources, defaultLyricSources } from "../shared/lyric-sources";
export const lyricSourceNames: Record<string, string> = {
  ...Object.fromEntries(lyricSources.map((s) => [s.id, s.name])),
  manual: "手动导入",
};
export interface LyricCandidate extends Track {
  score: number;
  exactMatch: boolean;
}
export interface LyricResolution {
  raw: string;
  matched?: boolean;
  source: string;
  title: string;
  candidates: LyricCandidate[];
  failures: string[];
}
export type LyricCall = (
  source: string,
  method: string,
  args: any[],
) => Promise<any>;
const genericArtists =
  /^(未知歌手|未知作者|未知艺术家|本地音频|unknown(?: artist)?|various artists)$/i;
export function lyricArtist(track: Track) {
  const name = typeof track.artist === "string" ? track.artist.trim() : "";
  return genericArtists.test(name) ? "" : name;
}
function cleanTitle(title: string) {
  return title.normalize("NFKC")
    .replace(/\.(mp3|flac|wav|m4a|aac|ogg|opus)$/i, "")
    .replace(
      /[【\[(](?:官方\s*)?(?:mv|official\s*(?:music\s*)?(?:audio|video|mv)|lyrics?|歌词|高清|高音质|无损|4k|1080p|320k)[】\])]/gi,
      "",
    )
    .replace(/\s+(?:official\s+(?:music\s+)?(?:video|audio|mv)|官方\s*MV)$/i, "")
    .trim()
    .slice(0, 150);
}
// Video uploaders and local placeholder artists aren't necessarily performers.
// Only split well-formed artist/title pairs. A suffix such as "(Live)" stays part of the title.
function credits(track: Track) {
  const title = cleanTitle(track.title);
  const artist = lyricArtist(track);
  const pair = title.match(/^([^《》]{1,60}?)\s*《([^《》]+)》$/)
    || title.match(/^(.{1,60}?)\s+[-–—]\s+(.+)$/);
  if (pair && (!artist || ["bilibili", "youtube", "kuaishou", "kugou-mv", "fivesing", "local"].includes(track.source)
      || identity(artist) === identity(pair[1]))) {
    return { artist: pair[1].trim(), title: pair[2].trim() };
  }
  return { title, artist };
}
export function lyricQuery(track: Track) {
  const { title } = credits(track);
  return title.match(/《([^》]{1,80})》/)?.[1]?.trim() || title;
}
function identity(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, "");
}
function durationGap(track: Track, candidate: Track) {
  const a = Number(track.duration), b = Number(candidate.duration);
  return a > 0 && b > 0 ? Math.abs(a - b) : undefined;
}
export function scoreCandidate(
  track: Track,
  candidate: Track,
): { score: number; exactMatch: boolean } {
  const song = credits(track), hit = credits(candidate);
  const target = identity(song.title), actual = identity(hit.title);
  const exactTitle = Boolean(target && actual === target);
  const relatedTitle = Boolean(
    target.length >= 2 &&
      actual.length >= 2 &&
      (actual.includes(target) || target.includes(actual)),
  );
  const artists = song.artist
    .split(/[,，/&、;；]+/)
    .map(identity)
    .filter(Boolean);
  const matchesArtist = hit.artist
    .split(/[,，/&、;；]+/)
    .map(identity)
    .some((artist) => artists.includes(artist));
  return {
    score: (exactTitle ? 70 : relatedTitle ? 35 : 0) + (matchesArtist ? 30 : 0),
    exactMatch: exactTitle && matchesArtist,
  };
}

function bestMatches(track: Track, items: LyricCandidate[]) {
  const song = credits(track);
  const title = identity(song.title);
  if (!title || track.instrumental || /伴奏|纯音乐|\binstrumental\b/i.test(song.title)) return [];
  const same = items.filter(item => !item.instrumental && identity(credits(item).title) === title);
  const artists = new Set(same.map(item => identity(credits(item).artist)).filter(Boolean));
  const multipleSources = new Set(same.filter(item => credits(item).artist).map(item => item.source)).size >= 2;
  const ranked = same.flatMap(item => {
    const gap = durationGap(track, item);
    if (gap !== undefined && gap > 6) return [];
    // With no performer, require an unambiguous title and independent corroboration.
    const corroborated = !song.artist && artists.size === 1 && !!credits(item).artist &&
      ((gap !== undefined && gap <= 2) || (multipleSources && title.length >= 4));
    if (!item.exactMatch && !corroborated) return [];
    const rank = item.score + (item.synced ? 12 : 0) + (gap === undefined ? 0 : 10 - gap) +
      (track.album && track.album === item.album ? 4 : 0);
    return [{ item, rank }];
  });
  return ranked.sort((a, b) => b.rank - a.rank).slice(0, 2).map(entry => entry.item);
}
export function normalizeLyric(raw: unknown): string {
  if (
    typeof raw !== "string" ||
    raw.length > 200000 ||
    /^https?:\/\//i.test(raw.trim()) ||
    /<(?:html|body|script|!doctype)\b/i.test(raw)
  )
    return "";
  const text = raw.replace(/\r/g, "").trim();
  const body = text.replace(/\[[^\]]*\]/g, "").replace(/[\s，,。.!！]/g, "");
  if (
    !body ||
    /^(暂无歌词|没有歌词|暂无歌词信息|纯音乐|纯音乐请欣赏|此歌曲为没有填词的纯音乐|no(lyrics|lyric)available|instrumental)$/i.test(body)
  )
    return "";
  // Preserve consecutive timestamps for a repeated line; split concatenated LRC lines.
  return text.replace(/([^\]\n])(?=\[\d{1,3}:\d{1,2}(?:\.\d+)?\])/g, "$1\n");
}
export async function resolveLyrics(
  track: Track,
  call: LyricCall,
  options: {
    sources?: string[];
    native?: boolean;
    query?: string;
    autoChoose?: boolean;
    isCurrent?: () => boolean;
    onPhase?: (phase: string) => void;
    onCandidates?: (candidates: LyricCandidate[]) => void;
  } = {},
): Promise<LyricResolution> {
  const result: LyricResolution = {
    raw: "",
    source: "",
    title: "",
    candidates: [],
    failures: [],
  };
  const isCurrent = options.isCurrent || (() => true);
  if (options.native !== false && track.source !== "local") {
    options.onPhase?.("正在获取原音源歌词");
    try {
      const response = await call(track.source, "getLyric", [track]);
      if (!isCurrent()) return result;
      const raw = normalizeLyric(response.rawLrc);
      if (raw)
        return { ...result, raw, source: track.source, title: track.title };
    } catch {
      /* Missing or failed native lyrics fall through to independent sources. */
    }
  }
  if (!isCurrent()) return result;
  const query = (options.query ?? lyricQuery(track)).trim().slice(0, 200);
  if (!query) return result;
  const sources = lyricSources.filter((source) => (options.sources ?? defaultLyricSources).includes(source.id));
  options.onPhase?.("正在搜索所选歌词源");
  // Append each completed batch so a slower source cannot move a row under the pointer.
  await Promise.all(
    sources.map(async ({ id: source, searchType }) => {
      try {
        const response = await call(source, "search", [query, 1, searchType]);
        if (!isCurrent()) return;
        if (!Array.isArray(response.data)) throw new Error("返回格式不兼容");
        const batch: LyricCandidate[] = response.data
          .slice(0, 30)
          .filter(
            (item: any) =>
              item &&
              (typeof item.id === "string" || typeof item.id === "number") &&
              typeof item.title === "string",
          )
          .map((item: any) => {
            const candidate = { ...item, source } as Track;
            return { ...candidate, ...scoreCandidate(track, candidate) };
          });
        if (!batch.length) return;
        const unique = new Map(batch.map((candidate) => [candidate.id, candidate]));
        result.candidates = result.candidates.concat([...unique.values()].sort(
          (a, b) => b.score - a.score || Number(!!b.synced) - Number(!!a.synced),
        ));
        options.onCandidates?.(result.candidates);
      } catch (error) {
        result.failures.push(
          `${lyricSourceNames[source]}：${error instanceof Error ? error.message : "请求失败"}`,
        );
      }
    }),
  );
  if (!isCurrent()) return result;
  if (options.autoChoose !== false) {
    for (const candidate of bestMatches(track, result.candidates)) {
      if (!isCurrent()) return result;
      options.onPhase?.(`正在读取${lyricSourceNames[candidate.source]}`);
      try {
        const response = await call(candidate.source, "getLyric", [candidate]);
        if (!isCurrent()) return result;
        const raw = normalizeLyric(response.rawLrc);
        if (raw) {
          const stamps = parseLyric(raw).filter(line => line.text && line.time >= 0);
          if (track.duration && stamps.at(-1) && stamps.at(-1)!.time > track.duration + 6) continue;
          return {
            ...result,
            matched: true,
            raw,
            source: candidate.source,
            title: candidate.title,
          };
        }
      } catch {
        /* Try at most one other high-confidence match. */
      }
    }
  }
  return result;
}
export function parseLyric(raw: string) {
  const lines: { time: number; text: string }[] = [];
  for (const line of normalizeLyric(raw).split("\n")) {
    const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{1,2}(?:\.\d+)?)\]/g)];
    const text = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const stamp of stamps)
      lines.push({ time: Number(stamp[1]) * 60 + Number(stamp[2]), text });
    if (!stamps.length && text) lines.push({ time: -1, text });
  }
  return lines.sort((a, b) => a.time - b.time);
}
