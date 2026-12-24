import { computed, reactive, ref, watch } from "vue";
import {
  emptyLibrary,
  validateLibrary,
  trackKey,
  uniqueTracks,
} from "./library";
import type { Track, Library } from "./types";
import { lyricBindings, lyricPreferencesKey, selectedLyricSources, type LyricBinding } from "./lyric-preferences";
import { validateLyricBindings } from "./playlist-json";
import { api } from "./api";
import { readAudio } from "./local-audio";
import { needsMatch, sourceIds } from "../shared/sources";
import { sharedFileSource } from "../shared/playlists";
export const storageKey = "music-web:library:v1";
export const notification = ref("");
let timer: ReturnType<typeof setTimeout>;
export function notify(message: string) {
  notification.value = message;
  clearTimeout(timer);
  timer = setTimeout(() => (notification.value = ""), 6000);
}
let initial = emptyLibrary();
let validInitialData = true;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) initial = validateLibrary(JSON.parse(saved));
} catch {
  validInitialData = false;
  notification.value =
    "本地数据无法读取，已使用空歌单；原数据未覆盖，请先导出备份。";
}
// Migrate the previous default once; later explicit mode choices remain respected.
try {
  const key = "music-web:continuous-playback-default:v1";
  if (validInitialData && !localStorage.getItem(key)) {
    if (initial.mode === "sequence") {
      initial.mode = "list";
      localStorage.setItem(storageKey, JSON.stringify(initial));
    }
    localStorage.setItem(key, "1");
  }
} catch {
  /* Storage failures are handled by the existing save feedback. */
}
export const library = reactive(initial);
// Save both parts before updating reactive state; roll back the first write if the second fails.
export function applyImportedLibrary(nextLibrary: Library, bindings?: Record<string, LyricBinding>) {
  const next = validateLibrary(nextLibrary);
  const nextBindings = validateLyricBindings(bindings);
  let previous: string | null = null;
  let libraryWritten = false;
  try {
    previous = localStorage.getItem(storageKey);
    localStorage.setItem(storageKey, JSON.stringify(next));
    libraryWritten = true;
    if (nextBindings !== undefined) localStorage.setItem(lyricPreferencesKey, JSON.stringify({
      version: 1, sources: selectedLyricSources.value, bindings: nextBindings,
    }));
  } catch {
    if (libraryWritten) {
      try {
        if (previous === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, previous);
      } catch { throw new Error("导入保存失败且无法还原本地存储，请保留当前页面并导出备份"); }
    }
    throw new Error("导入保存失败，浏览器空间不足或存储不可用；当前数据未替换");
  }
  Object.assign(library, next);
  if (nextBindings !== undefined) lyricBindings.value = nextBindings;
}
let volumeSaveTimer: ReturnType<typeof setTimeout> | undefined;
function persistLibrary() {
  if (volumeSaveTimer !== undefined) {
    clearTimeout(volumeSaveTimer);
    volumeSaveTimer = undefined;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(library));
  } catch {
    notify("保存失败，浏览器空间不足，请导出备份");
  }
}
watch(
  [() => library.mode, () => library.quality, () => library.playlists, () => library.queue],
  persistLibrary,
  { deep: true },
);
watch(
  () => library.volume,
  () => {
    clearTimeout(volumeSaveTimer);
    volumeSaveTimer = setTimeout(() => {
      volumeSaveTimer = undefined;
      persistLibrary();
    }, 250);
  },
);
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (volumeSaveTimer !== undefined) persistLibrary();
  });
}
const favoriteKeys = computed(() => new Set(library.playlists[0].tracks.map(trackKey)));
export function liked(track: Track) {
  return favoriteKeys.value.has(trackKey(track));
}
const checkingFavorites = reactive(new Set<string>());
const checkingCount = ref(0);
export function checkingLike(track: Track) {
  if (!checkingCount.value) return false;
  return checkingFavorites.has(trackKey(track));
}
export async function toggleLike(track: Track, signal?: AbortSignal) {
  if (signal?.aborted) return;
  const key = trackKey(track);
  if (checkingFavorites.has(key)) return;
  const playlist = library.playlists[0];
  if (liked(track)) {
    playlist.tracks = playlist.tracks.filter(
      (t) => trackKey(t) !== key,
    );
    return;
  }
  checkingFavorites.add(key);
  checkingCount.value = checkingFavorites.size;
  notify(`正在检查「${track.title}」的播放资源…`);
  try {
    if (track.source === "local") {
      if (track.streamUrl) {
        await api("extract-media/play", { url: track.streamUrl, referer: track.referer, hls: track.hls }, signal);
      } else {
        const audio = await readAudio(String(track.id));
        if (!audio.size) throw new Error("本地媒体文件为空，请重新导入");
      }
    } else {
      if (!sourceIds.includes(track.source) && !needsMatch(track.source) && track.source !== sharedFileSource)
        throw new Error("此音源已移除，请选择其他来源");
      const result = await api("check-track", { source: track.source, item: track, quality: library.quality }, signal);
      if (result.ok !== true) throw new Error("播放资源未通过检查");
    }
    if (signal?.aborted) return;
    // Resolve the live playlist again: importing a backup may replace it while checking.
    if (!liked(track)) library.playlists[0].tracks.push(track);
    notify(`已加入「${library.playlists[0].name}」：${track.title}`);
  } catch (error) {
    if (!signal?.aborted) notify(`未收藏「${track.title}」：${error instanceof Error ? error.message : "播放资源检查失败"}`);
  } finally {
    checkingFavorites.delete(key);
    checkingCount.value = checkingFavorites.size;
  }
}
export async function addTracks(id: string, tracks: Track[], options: {
  signal?: AbortSignal; progress?: (done: number, total: number) => void;
} = {}) {
  if (id === "favorites") {
    const pending = uniqueTracks(tracks).filter((track) => !liked(track));
    let done = 0;
    options.progress?.(done, pending.length);
    for (const track of pending) {
      if (options.signal?.aborted) break;
      if (!liked(track)) await toggleLike(track, options.signal);
      if (options.signal?.aborted) break;
      options.progress?.(++done, pending.length);
    }
    return;
  }
  const playlist = library.playlists.find((p) => p.id === id);
  if (!playlist) return;
  playlist.tracks = uniqueTracks([...playlist.tracks, ...tracks]);
  notify(`已加入「${playlist.name}」`);
}
