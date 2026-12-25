import type { Track } from "./types";
import { compactSongTitle } from "../shared/title";
import { lyricSources, defaultLyricSources } from "../shared/lyric-sources";
export const lyricSourceNames: Record<string, string> = {
  ...Object.fromEntries(lyricSources.map((s) => [s.id, s.name])),
  room: "演播厅共享",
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
  /^(未知歌手|未知作者|未知艺术家|本地音频|群星|unknown(?: artist)?|various artists)$/i;
const uploaderSources = new Set([
  "bilibili",
  "bili-list",
  "youtube",
  "kuaishou",
  "kugou-mv",
  "fivesing",
  "local",
  "shared-file",
  "room",
  "request",
]);
const versionMarkerRe =
  /[（(【\[][^()（）【\]]*(?:live|现场|演唱会|音乐节|cover|翻唱|dj|remix|慢摇|伴奏|纯音乐|卡拉ok|karaoke|acoustic|不插电|鼓谱|吉他谱|钢琴谱)[^()（）【\]]*[)）】\]]|(?:神级现场|现场版|演唱会版|动态鼓谱|\blive\b|\bcover\b|\bremix\b)/i;
const ostOrNoteBracketRe =
  /\s*[（(【\[][^()（）【\]]*(?:主题曲|推广曲|片头曲|片尾曲|插曲|印象曲|概念曲|宣传曲|角色歌|同名曲|主打曲|主打歌|先行曲|收录曲|原声|OST|OP|ED|原唱|翻自|词曲|特辑|电视剧|电影|网剧|短剧|动画|动漫)[^()（）【\]]*[)）】\]]/gi;

export function lyricArtist(track: Track) {
  const name = typeof track.artist === "string" ? track.artist.trim() : "";
  return genericArtists.test(name) ? "" : name;
}
function cleanTitle(title: string) {
  return title.normalize("NFKC")
    .replace(/\.(mp3|flac|wav|m4a|aac|ogg|opus|mp4|webm|mkv)$/i, "")
    .replace(/^(?:[Pp]\d+[\s.、_-]+|\d{1,3}[.、]\s*)/, "")
    .replace(
      /[【\[（(]\s*(?:官方\s*)?(?:mv|pv|official\s*(?:music\s*)?(?:audio|video|mv|lyric\s*video)?|lyrics?|歌词(?:版)?|纯享(?:版)?|完整版|高清|超清|高音质|无损(?:音质)?|母带(?:级)?|hi-?res(?:[·.\s-]*无损(?:音质)?)?|flac|wav|sq|hq|hr|4k(?:修复)?|顶级\s*4k\s*修复|8k|1080p|60fps|320k|循环歌单|动态歌词)[】\]）)]/gi,
      "",
    )
    .replace(/\s+(?:official\s+(?:music\s+)?(?:video|audio|mv)|官方\s*MV)$/i, "")
    .replace(/^[|\s·•]+|[|\s·•]+$/g, "")
    .trim()
    .slice(0, 150);
}
function stripOstNotes(cleaned: string): string {
  return cleaned.replace(ostOrNoteBracketRe, "").trim() || cleaned;
}
function stripVersionNotes(cleaned: string): string {
  return (
    stripOstNotes(cleaned)
      .replace(/\s*[（(【\[][^()（）【\]]{1,48}[)）】\]]\s*$/g, "")
      .trim() || stripOstNotes(cleaned)
  );
}
function splitArtistTokens(raw: string): string[] {
  if (!raw) return [];
  return raw
    .normalize("NFKC")
    .split(/[,，/&、;；|()（）]+|\s+feat\.?\s+|(?<=[A-Za-z])\.(?=[\s\u4e00-\u9fff])/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !genericArtists.test(part))
    .map(identity)
    .filter(Boolean);
}

interface ParsedCredits {
  title: string;
  coreTitle: string;
  artist: string;
  embeddedArtist: boolean;
  altTitles: string[];
  altArtists: string[];
}

// Video uploaders and local placeholder artists aren't necessarily performers.
// Extract clean song titles and embedded singer names from 《...》, "歌手 - 歌名", and OST subtitles.
function parseCredits(track: Track): ParsedCredits {
  const rawCleaned = cleanTitle(track.title);
  const titleNoOst = stripOstNotes(rawCleaned);
  const artist = lyricArtist(track);
  const isUploader = uploaderSources.has(track.source);

  // 1. Exact "歌手《歌名》" without trailing live/version qualifiers
  const exactBookPair = titleNoOst.match(/^([^《》|｜]{1,60}?)\s*《([^《》]+)》$/);
  if (
    exactBookPair &&
    (!artist || isUploader || identity(artist) === identity(exactBookPair[1]))
  ) {
    const pre = exactBookPair[1].trim();
    const tokens = pre.split(/\s+/).filter(Boolean);
    const singer =
      tokens.length > 1 && tokens.at(-1)!.length <= 24 ? tokens.at(-1)! : pre;
    const songName = exactBookPair[2].trim();
    return {
      title: songName,
      coreTitle: songName,
      artist: singer,
      embeddedArtist: true,
      altTitles: [],
      altArtists: singer !== pre ? [pre] : [],
    };
  }

  // 2. Title contains 《歌名》 with extra prefix/suffix (e.g. "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】" or "《IF YOU》 - BIGBANG -")
  if (titleNoOst.includes("《") && titleNoOst.includes("》")) {
    const extracted = compactSongTitle(titleNoOst);
    const outside = titleNoOst.replace(/《[^《》]+》/g, " ");
    const hasOutsideVersion = versionMarkerRe.test(outside);
    const firstIdx = titleNoOst.indexOf("《");
    const lastIdx = titleNoOst.lastIndexOf("》");
    const before = titleNoOst
      .slice(0, firstIdx)
      .replace(/^[|\s·•—–-]+|[|\s·•—–-]+$/g, "")
      .trim();
    const after = titleNoOst.slice(lastIdx + 1);
    let guessedSinger = "";
    const afterMatch = after.match(
      /^\s*[-–—·]\s*([^-–—|｜“"”'【\[(\s][^-–—|｜“"”'【\[(]{0,30})/,
    );
    if (afterMatch?.[1]) {
      guessedSinger = afterMatch[1].trim();
    } else if (before) {
      const parts = before.split(/\s+/).filter(Boolean);
      const tail = parts.at(-1) || "";
      if (
        tail.length >= 1 &&
        tail.length <= 20 &&
        !/(?:大声听|录音棚|歌单|合集|精选|现场|修复|无损|音质|电影|电视剧|插曲|主题曲)$/.test(tail)
      ) {
        guessedSinger = tail;
      }
    }
    const effectiveArtist =
      guessedSinger && (!artist || isUploader) ? guessedSinger : artist;
    return {
      // Keep raw title when an outside live/version qualifier exists so exactMatch stays conservative without duration
      title: hasOutsideVersion ? titleNoOst : extracted,
      coreTitle: extracted,
      artist: effectiveArtist,
      embeddedArtist: Boolean(guessedSinger),
      altTitles: [],
      altArtists: guessedSinger && effectiveArtist !== guessedSinger ? [guessedSinger] : [],
    };
  }

  // 3. Spaced "歌手 - 歌名" or "歌名 - 歌手"
  const spacedPair = titleNoOst.match(/^(.{1,60}?)\s+[-–—]\s+(.+)$/);
  if (spacedPair) {
    const left = spacedPair[1].trim();
    const right = spacedPair[2].trim();
    if (artist && splitArtistTokens(artist).some((t) => t === identity(right))) {
      return {
        title: left,
        coreTitle: stripVersionNotes(left),
        artist,
        embeddedArtist: true,
        altTitles: [right],
        altArtists: [],
      };
    }
    if (!artist || isUploader || identity(artist) === identity(left)) {
      return {
        title: right,
        coreTitle: stripVersionNotes(right),
        artist: left,
        embeddedArtist: true,
        altTitles: [left],
        altArtists: artist && artist !== left ? [artist] : [],
      };
    }
  }

  // 4. Tight hyphen "歌名-歌手" or "歌手-歌名" on uploader/unknown-artist tracks (e.g. "我不难过-Sun Yan-Zi")
  const tightPair = (!artist || isUploader)
    ? titleNoOst.match(/^([^-–—]{1,48}?)[-–—]([^-–—]{1,48})$/)
    : null;
  if (tightPair) {
    const left = tightPair[1].trim();
    const right = tightPair[2].trim();
    const leftHasCjk = /[\u4e00-\u9fff]/.test(left);
    const rightHasCjk = /[\u4e00-\u9fff]/.test(right);
    const primaryTitle = leftHasCjk && !rightHasCjk ? left : left;
    const secondary = primaryTitle === left ? right : left;
    return {
      title: primaryTitle,
      coreTitle: stripVersionNotes(primaryTitle),
      artist: secondary || artist,
      embeddedArtist: Boolean(secondary),
      altTitles: [right, left],
      altArtists: [right, left, ...(artist ? [artist] : [])],
    };
  }

  return {
    title: titleNoOst,
    coreTitle: stripVersionNotes(titleNoOst),
    artist,
    embeddedArtist: false,
    altTitles: [],
    altArtists: [],
  };
}

function credits(track: Track) {
  const parsed = parseCredits(track);
  return { title: parsed.title, artist: parsed.artist };
}
export function lyricQuery(track: Track) {
  const parsed = parseCredits(track);
  return parsed.coreTitle || parsed.title;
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
function artistsOverlap(aTokens: string[], bTokens: string[]): boolean {
  if (!aTokens.length || !bTokens.length) return false;
  return bTokens.some((b) => aTokens.includes(b));
}
export function scoreCandidate(
  track: Track,
  candidate: Track,
): { score: number; exactMatch: boolean } {
  const song = parseCredits(track);
  const hit = parseCredits(candidate);
  const target = identity(song.title);
  const actual = identity(hit.title);
  const targetCore = identity(song.coreTitle);
  const actualCore = identity(hit.coreTitle);
  const exactTitle = Boolean(target && actual === target);
  const coreTitleMatch = Boolean(
    (targetCore && actualCore === targetCore) ||
      song.altTitles.some((alt) => identity(alt) && identity(alt) === actualCore),
  );
  const relatedTitle = Boolean(
    coreTitleMatch ||
      (targetCore.length >= 2 &&
        actualCore.length >= 2 &&
        (actualCore.includes(targetCore) || targetCore.includes(actualCore))),
  );
  const trackArtistPool = [
    ...splitArtistTokens(song.artist),
    ...song.altArtists.flatMap(splitArtistTokens),
  ];
  const hitArtists = splitArtistTokens(hit.artist);
  const matchesArtist = artistsOverlap(trackArtistPool, hitArtists);
  const gap = durationGap(track, candidate);
  const timeBonus =
    gap === undefined ? 0 : gap <= 2 ? 40 : gap <= 5 ? 25 : gap <= 8 ? 10 : -20;
  return {
    score:
      (exactTitle ? 70 : coreTitleMatch ? 58 : relatedTitle ? 35 : 0) +
      (matchesArtist ? 30 : 0) +
      timeBonus,
    exactMatch: exactTitle && matchesArtist,
  };
}

function bestMatches(track: Track, items: LyricCandidate[]) {
  const song = parseCredits(track);
  const targetClean = identity(song.title);
  const targetCore = identity(song.coreTitle);
  if (!targetCore || track.instrumental || /伴奏|纯音乐|\binstrumental\b/i.test(song.title)) {
    return [];
  }
  const hasTrackDuration = Number(track.duration) > 0;
  const isUploader = uploaderSources.has(track.source) && !song.embeddedArtist;
  const trackHasVersion = versionMarkerRe.test(track.title);
  const trackArtistPool = [
    ...splitArtistTokens(song.artist),
    ...song.altArtists.flatMap(splitArtistTokens),
  ];
  const rawTrackIdentity = identity(track.title);

  const nonInstrumental = items.filter(
    (item) => !item.instrumental && !/伴奏|纯音乐|卡拉ok|\binstrumental\b|\bkaraoke\b/i.test(item.title),
  );
  const sameCore = nonInstrumental.filter((item) => {
    const hit = parseCredits(item);
    const candCore = identity(hit.coreTitle);
    return (
      candCore === targetCore ||
      song.altTitles.some((alt) => identity(alt) && identity(alt) === candCore)
    );
  });
  const sameClean = nonInstrumental.filter(
    (item) => identity(parseCredits(item).title) === targetClean,
  );
  const artistsAcrossSame = new Set(
    sameClean.flatMap((item) => splitArtistTokens(parseCredits(item).artist)),
  );
  const multipleSources =
    new Set(sameClean.filter((item) => parseCredits(item).artist).map((item) => item.source)).size >= 2;

  const ranked = nonInstrumental.flatMap((item) => {
    const hit = parseCredits(item);
    const candClean = identity(hit.title);
    const candCore = identity(hit.coreTitle);
    const exactClean = Boolean(targetClean && candClean === targetClean);
    const exactCore = Boolean(
      exactClean ||
        candCore === targetCore ||
        song.altTitles.some((alt) => identity(alt) && identity(alt) === candCore),
    );
    const containedCore = Boolean(
      !exactCore &&
        targetCore.length >= 2 &&
        candCore.length >= 2 &&
        (candCore.includes(targetCore) || targetCore.includes(candCore)),
    );
    const nameTier = exactClean ? 3 : exactCore ? 2 : containedCore ? 1 : 0;
    if (nameTier === 0) return [];

    const gap = durationGap(track, item);
    // Reject recordings whose duration clearly belongs to a different version/arrangement
    if (gap !== undefined && gap > 8) return [];

    const hitArtists = splitArtistTokens(hit.artist);
    const artistMatched =
      artistsOverlap(trackArtistPool, hitArtists) ||
      hitArtists.some((a) => a.length >= 2 && rawTrackIdentity.includes(a));

    const candHasVersion = versionMarkerRe.test(item.title);
    const isHardVariant = /伴奏|纯音乐|卡拉ok|karaoke|鼓谱|吉他谱|钢琴谱|\bdj\b|慢摇/i.test(item.title);
    const allowTimeLockedLive =
      hasTrackDuration && gap !== undefined && gap <= 3 && artistMatched && !isHardVariant;
    if (!trackHasVersion && candHasVersion && !exactClean && !allowTimeLockedLive) return [];

    // Determine whether this candidate has sufficient evidence to auto-apply:
    let eligible = false;
    if (item.exactMatch || (nameTier >= 2 && artistMatched)) {
      eligible = true;
    } else if (hasTrackDuration && gap !== undefined && gap <= 4) {
      // Time-First Rule: when playback duration matches closely (<= 4s) and song title matches:
      if (track.source === "local" && !song.artist) {
        // Keep local files with no artist tag safe against multi-artist collisions
        eligible = exactClean && artistsAcrossSame.size === 1 && hitArtists.length > 0 && gap <= 2;
      } else if (isUploader || !song.artist || artistMatched) {
        eligible = nameTier >= 2 || (nameTier >= 1 && gap <= 2 && artistMatched);
      }
    } else if (!song.artist && exactClean && artistsAcrossSame.size === 1 && hitArtists.length > 0) {
      eligible = (gap !== undefined && gap <= 2) || (multipleSources && targetClean.length >= 4);
    }

    if (!eligible) return [];

    // Primary sort key: DURATION / TIME alignment first ("优先对时间，然后匹配名字")
    let timeRank = 0;
    if (hasTrackDuration && gap !== undefined) {
      if (gap <= 2) timeRank = 300 - gap * 10;
      else if (gap <= 5) timeRank = 220 - gap * 10;
      else timeRank = 130 - gap * 10;
    }
    const nameRank =
      (nameTier === 3 ? 60 : nameTier === 2 ? 48 : 20) +
      (artistMatched ? 28 : 0) +
      (item.synced ? 15 : 0) +
      (track.album && item.album && identity(track.album) === identity(item.album) ? 4 : 0);

    return [{ item, rank: timeRank + nameRank }];
  });

  // Also ensure exactCore fallback when a playlist track has known artist + known duration
  // and none of the sources reported candidate duration (e.g. geciwang / migu-lyric)
  void sameCore;
  return ranked
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 3)
    .map((entry) => entry.item);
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
  if (options.native !== false && !["local", "room", "request", "shared-file"].includes(track.source)) {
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
        const response = await call(candidate.source, "getLyric", [
          !candidate.duration && track.duration ? { ...candidate, duration: track.duration } : candidate,
        ]);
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
