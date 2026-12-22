import { ref } from "vue";
import type { Track } from "./types";
import { trackKey } from "./library";
import { normalizeLyric } from "./lyric-matching";
import { lyricSources, defaultLyricSources } from "../shared/lyric-sources";

export interface LyricBinding { raw: string; source: string; title: string; offset: number; automatic?: true }
export const lyricPreferencesKey = "music-web:lyric-preferences:v1";
const key = lyricPreferencesKey;
const legacyDefaults = ["geciwang", "geciqianxun", "lrclib"];
const allowed = new Set<string>(lyricSources.map((source) => source.id));
export function readLyricPreferences(raw: string | null) {
  const fallback = { sources: [...defaultLyricSources], bindings: {} as Record<string, LyricBinding> };
  try {
    const value = JSON.parse(raw || "null");
    if (value?.version !== 1) return fallback;
    const bindings: Record<string, LyricBinding> = Object.create(null);
    for (const [id, item] of Object.entries(value.bindings || {}).slice(0, 300)) {
      const b = item as LyricBinding;
      if (b && typeof b.source === "string" && typeof b.title === "string" &&
          typeof b.offset === "number" && Number.isFinite(b.offset) && normalizeLyric(b.raw))
        bindings[id] = { raw: normalizeLyric(b.raw), source: b.source, title: b.title.slice(0, 200),
          offset: Math.max(-30, Math.min(30, b.offset)), ...(b.automatic === true && { automatic: true }) };
    }
    if (!Array.isArray(value.sources)) return { sources: fallback.sources, bindings };
    const savedSources = [...new Set<string>(value.sources.filter((id: string) => allowed.has(id)))];
    if (Array.isArray(value.knownSources)) {
      const known = new Set(value.knownSources.filter((id: unknown) => typeof id === "string"));
      const added = defaultLyricSources.filter((id) => !known.has(id));
      return { sources: [...new Set([...savedSources, ...added])], bindings };
    }
    if (savedSources.length === legacyDefaults.length && legacyDefaults.every((id) => savedSources.includes(id))) {
      return { sources: [...defaultLyricSources], bindings };
    }
    return { sources: savedSources, bindings };
  } catch { return fallback; }
}
let saved;
try { saved = localStorage.getItem(key); } catch { saved = null; }
const initial = readLyricPreferences(saved);
export const selectedLyricSources = ref(initial.sources);
export const lyricBindings = ref(initial.bindings);
// Respect an explicit unlink on subsequent plays, even when the same candidate ranks first.
const ignoreKey = "music-web:unlinked-lyrics";
const unlinked = new Set<string>();
try {
  const values = JSON.parse(localStorage.getItem(ignoreKey) || "[]");
  if (Array.isArray(values)) for (const value of values.slice(-300)) if (typeof value === "string") unlinked.add(value);
} catch { /* Session only. */ }
export function canAutoLink(track: Track) {
  return !unlinked.has(trackKey(track)) && !["request", "room"].includes(track.source) &&
    !lyricBindings.value[trackKey(track)];
}
function persist(sources: string[], bindings: Record<string, LyricBinding>) {
  try { localStorage.setItem(key, JSON.stringify({ version: 1, sources, knownSources: [...allowed], bindings })); }
  catch { throw new Error("歌词配置保存失败：浏览器存储不足或不可用，请取消部分关联后重试"); }
}
export function setLyricSources(sources: string[]) {
  const next = [...new Set(sources.filter((id) => allowed.has(id)))];
  persist(next, lyricBindings.value);
  selectedLyricSources.value = next;
}
export function saveLyricBinding(track: Track, binding: LyricBinding | null) {
  const next = { ...lyricBindings.value };
  if (binding) {
    if (!next[trackKey(track)] && Object.keys(next).length >= 300)
      throw new Error("已保存 300 首歌词关联，请先取消部分关联");
    next[trackKey(track)] = binding;
  } else delete next[trackKey(track)];
  persist(selectedLyricSources.value, next);
  lyricBindings.value = next;
  if (binding && !unlinked.has(trackKey(track))) return;
  if (binding) unlinked.delete(trackKey(track));
  else unlinked.add(trackKey(track));
  if (unlinked.size > 300) unlinked.delete(unlinked.values().next().value!);
  try { localStorage.setItem(ignoreKey, JSON.stringify([...unlinked])); } catch { /* Session only. */ }
}
