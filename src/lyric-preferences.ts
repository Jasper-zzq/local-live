import { ref } from "vue";
import type { Track } from "./types";
import { trackKey } from "./library";
import { normalizeLyric } from "./lyric-matching";
import { lyricSources, defaultLyricSources } from "../shared/lyric-sources";

export interface LyricBinding { raw: string; source: string; title: string; offset: number }
export const lyricPreferencesKey = "music-web:lyric-preferences:v1";
const key = lyricPreferencesKey;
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
          offset: Math.max(-30, Math.min(30, b.offset)) };
    }
    return { sources: Array.isArray(value.sources)
      ? [...new Set<string>(value.sources.filter((id: string) => allowed.has(id)))] : fallback.sources, bindings };
  } catch { return fallback; }
}
let saved;
try { saved = localStorage.getItem(key); } catch { saved = null; }
const initial = readLyricPreferences(saved);
export const selectedLyricSources = ref(initial.sources);
export const lyricBindings = ref(initial.bindings);
function persist(sources: string[], bindings: Record<string, LyricBinding>) {
  try { localStorage.setItem(key, JSON.stringify({ version: 1, sources, bindings })); }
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
}
