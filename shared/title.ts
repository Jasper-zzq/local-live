const workPrefixPattern =
  /(?:电影|电视剧|网剧|短剧|动画|动漫|番剧|游戏|手游|端游|综艺|纪录片|音乐剧|舞台剧|话剧|歌剧|舞剧|专辑|唱片|合辑|原声带?|OST)\s*$/i;
const songRelationPattern =
  /^\s*(?:的)?\s*(?:主题曲|片头曲|片尾曲|插曲|推广曲|宣传曲|概念曲|印象曲|角色歌|同名曲|主打歌|先行曲|收录曲|单曲|原声|OST|OP|ED)/i;

const compactCache = new Map<string, string>();
const maxCompactCacheSize = 1024;

/**
 * Extracts a concise song display title when the raw title wraps the song name in `《...》`
 * (e.g. `在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】` -> `够钟`).
 * Preserves non-`《》` titles verbatim (trimmed).
 */
export function compactSongTitle(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.includes("《") || !trimmed.includes("》")) return trimmed;

  const hit = compactCache.get(trimmed);
  if (hit !== undefined) return hit;

  const matches: Array<{ text: string; start: number; end: number }> = [];
  const regex = /《([^《》]+)》/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(trimmed)) !== null) {
    const inner = match[1].trim();
    if (inner) {
      matches.push({
        text: inner,
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }

  if (!matches.length) {
    if (compactCache.size >= maxCompactCacheSize) compactCache.clear();
    compactCache.set(trimmed, trimmed);
    return trimmed;
  }
  if (matches.length === 1) {
    const single = matches[0].text;
    if (compactCache.size >= maxCompactCacheSize) compactCache.clear();
    compactCache.set(trimmed, single);
    return single;
  }

  // When a title mentions both a work and a song, e.g. `电影《头文字D》插曲《一路向北》`,
  // drop the container work title and keep the actual song title(s).
  const songOnly = matches.filter((entry, idx) => {
    if (idx === matches.length - 1) return true;
    const before = trimmed.slice(0, entry.start);
    const after = trimmed.slice(entry.end);
    const isWorkContainer = workPrefixPattern.test(before) || songRelationPattern.test(after);
    return !isWorkContainer;
  });

  const chosen = songOnly.length ? songOnly : matches;
  const unique: string[] = [];
  for (const item of chosen) {
    if (!unique.includes(item.text)) unique.push(item.text);
  }
  const result = unique.join(" / ");
  if (compactCache.size >= maxCompactCacheSize) compactCache.clear();
  compactCache.set(trimmed, result);
  return result;
}
