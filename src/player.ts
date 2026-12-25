import { computed, ref, shallowRef, watch } from "vue";
import { newId } from "./id";
import type { Broadcast, Clock, Profile, ResumeSource } from "../shared/room";
import { api, call } from "./api";
import { library, notify } from "./store";
import { trackKey, nextIndex, uniqueTracks } from "./library";
import { readAudio } from "./local-audio";
import {
  archiveStreamToCache,
  audioCacheEnabled,
  deleteCachedAudio,
  isAudioCacheAvailable,
  readCachedAudio,
  writeCachedAudio,
} from "./audio-cache";
import { NextTrackCache } from "./next-track";
import { audioInfo } from "../shared/audio-quality";
import { clearStream, lowerStream, refreshStreamInfo, selectStream, streamQuality, type PlaybackStream } from "./stream-quality";
import type { Track } from "./types";
import { createPlaybackFocus } from "./playback-focus";
import { compactSongTitle } from "../shared/title";
import { DEFAULT_TAB_TITLE, formatTabTitle } from "../shared/tab-title";
import { setBaseTabTitle } from "./tab-title";
import { canAutoLink, lyricBindings, selectedLyricSources, saveLyricBinding } from "./lyric-preferences";
import { connectMenuLyrics } from "./menu-lyrics";
import { bindAudioFx, disposeAudioFx } from "./audio-fx";
import {
  resolveLyrics,
  normalizeLyric,
  parseLyric,
  lyricSourceNames,
  type LyricCandidate,
} from "./lyric-matching";

// Vite can re-evaluate this module without reloading the document.
// Retire the previous owner before constructing another Audio instance.
const playerScope = globalThis as typeof globalThis & {
  __musicWebPlayer?: { dispose: () => void };
};
playerScope.__musicWebPlayer?.dispose();
export const audio = new Audio();
let disposed = false;
const mediaEvents = new AbortController();
let playbackRequest: AbortController | null = null;
const isPlaybackCurrent = (ticket: number) =>
  !disposed && ticket === generation;
audio.preload = "metadata";
if (typeof document !== "undefined" && document.body) {
  audio.dataset.musicWebPlayer = "true";
  audio.hidden = true;
  document.body.append(audio);
}
bindAudioFx(audio);
export const current = ref<Track | null>(null);
export const broadcastSource = shallowRef<{ id: string; media: Blob | string; hls: boolean } | null>(null);
export const following = shallowRef<Profile | null>(null);
export const roomTrack = shallowRef<Broadcast | null>(null);
export const queueHidden = computed(() => Boolean(following.value && roomTrack.value?.hideTitle));
const unwatchTabTitle = watch(
  [current, following, () => roomTrack.value?.hideTitle],
  ([track, host, hideTitle]) => {
    setBaseTabTitle(
      formatTabTitle({
        track,
        followingName: host?.name,
        hideTitle: Boolean(host && hideTitle),
      }),
    );
  },
  { immediate: true },
);
export const roomMuted = ref(false);
export const playing = ref(false);
export const preloadNext = ref(true);
const upcoming = new NextTrackCache();
export const loading = ref(false);
export const time = ref(0);
export const duration = ref(0);
export const wholeSecond = computed(() => Math.floor(time.value));
export const wholeDuration = computed(() => Math.floor(duration.value));
// The device is just the host's monitor. Only explicit controls drive the studio.
type StudioControl = (id: string, action: "play" | "pause" | "seek", position?: number) => void;
let controlStudio: StudioControl | undefined;
let pendingStudioSeek: { ticket: number; position: number } | undefined;
export const studioClock = shallowRef<(Clock & { id: string; at: number }) | null>(null);
export const studioLive = computed(() => studioClock.value?.id === broadcastSource.value?.id && !!studioClock.value);
export const localHold = ref(false);
export function bindStudio(control?: StudioControl) {
  controlStudio = control;
  if (!control) {
    pendingStudioSeek = undefined;
    studioClock.value = null;
    localHold.value = false;
  }
}
export function studioPosition() {
  const state = studioClock.value;
  if (!state || !studioLive.value) return time.value;
  return Math.min(duration.value || Infinity, state.position + (state.playing ? (performance.now() - state.at) / 1000 : 0));
}
export function updateStudioClock(id: string, clock: Clock) {
  if (id !== broadcastSource.value?.id || !controlStudio || following.value) return;
  studioClock.value = { ...clock, id, at: performance.now() };
  // Metadata can make the scrubber usable before the server acknowledges a new song.
  const seek = pendingStudioSeek;
  pendingStudioSeek = undefined;
  if (seek?.ticket === generation) {
    commandStudio("seek", seek.position);
    return;
  }
  if (!clock.playing && playing.value) pausePlayback();
  if ((!audio.paused || !clock.playing) && !audio.ended && !audio.seeking &&
    Math.abs(audio.currentTime - clock.position) > 0.75 && duration.value)
    audio.currentTime = Math.min(duration.value, clock.position);
  if (clock.playing && audio.paused && !audio.ended && !loading.value) localHold.value = true;
}
function commandStudio(action: "play" | "pause" | "seek", position?: number) {
  if (!studioLive.value || !studioClock.value) return;
  const clock = studioClock.value;
  studioClock.value = { ...clock, position: position ?? studioPosition(), at: performance.now(),
    playing: action === "seek" ? clock.playing : action === "play" };
  controlStudio?.(clock.id, action, position);
}
export function toggleStudio() {
  if (studioLive.value && studioClock.value?.playing) {
    commandStudio("pause");
    pausePlayback();
  } else void togglePlay();
}
export const playbackError = ref("");
export const lyric = ref("");
export const lyricError = ref("");
export const lyricLoading = ref(false);
export const lyricPhase = ref("");
export const lyricSource = ref("");
export const lyricMatchedTitle = ref("");
export const lyricCandidates = shallowRef<LyricCandidate[]>([]);
export const lyricSearch = ref("");
export const lyricFailures = ref<string[]>([]);
export const lyricOffset = ref(0);
export const currentLyricBinding = computed(() => current.value ? lyricBindings.value[trackKey(current.value)] : undefined);
export function associateCurrentLyric() {
  if (!current.value || !normalizeLyric(lyric.value)) return;
  try {
    saveLyricBinding(current.value, { raw: lyric.value, source: lyricSource.value,
      title: lyricMatchedTitle.value, offset: lyricOffset.value });
    lyricError.value = "";
    notify("歌词已关联，下次优先使用");
  } catch (error) { lyricError.value = (error as Error).message; }
}
export function removeLyricAssociation() {
  if (!current.value) return;
  try { saveLyricBinding(current.value, null); lyricCache.delete(lyricCacheKey(current.value)); lyricError.value = ""; }
  catch (error) { lyricError.value = (error as Error).message; }
}
export async function previewLyricCandidate(candidate: Track, signal?: AbortSignal) {
  const response = await call(candidate.source, "getLyric", [candidate], signal);
  const raw = normalizeLyric(response?.rawLrc);
  if (!raw) throw new Error("此版本没有返回歌词正文，请换一个版本或来源");
  return raw;
}
let lyricRequest: AbortController | undefined;
let lyricResolvedKey = "";
let lyricResolvedDuration = 0;
function isRoomLyricConcealed() {
  return Boolean(following.value && (roomTrack.value?.hideLyrics || roomTrack.value?.hideTitle));
}
function startLyricRequest(track: Track) {
  lyricRequest?.abort();
  lyricRequest = new AbortController();
  const { signal } = lyricRequest;
  const key = trackKey(track);
  const wasFollowing = Boolean(following.value);
  const isCurrent = () =>
    !signal.aborted &&
    Boolean(following.value) === wasFollowing &&
    !isRoomLyricConcealed() &&
    !!current.value &&
    trackKey(current.value) === key;
  return { signal, isCurrent };
}
const lyricCache = new Map<
  string,
  { raw: string; source: string; title: string }
>();
function lyricCacheKey(track: Track) {
  return `${trackKey(track)}:${track.title}:${track.artist || ""}`;
}
function resetLyrics() {
  lyricRequest?.abort();
  lyricResolvedKey = "";
  lyricResolvedDuration = 0;
  lyricSearch.value = "";
  lyric.value = "";
  lyricError.value = "";
  lyricLoading.value = false;
  lyricSource.value = "";
  lyricMatchedTitle.value = "";
  lyricPhase.value = "";
  lyricCandidates.value = [];
  lyricFailures.value = [];
  lyricOffset.value = 0;
}
function commitLyrics(
  raw: string,
  source: string,
  title: string,
  track: Track,
  cache = true,
) {
  lyric.value = raw;
  lyricSource.value = source;
  lyricMatchedTitle.value = title;
  lyricError.value = "";
  lyricOffset.value = 0;
  if (cache) {
    if (lyricCache.size >= 50) lyricCache.delete(lyricCache.keys().next().value!);
    lyricCache.set(lyricCacheKey(track), { raw, source, title });
  }
}
export function applyMatchedLyric(raw: string, source: string, title: string) {
  if (!current.value) return;
  const normalized = normalizeLyric(raw);
  if (!normalized) {
    lyricError.value = "所选结果没有有效歌词";
    return;
  }
  lyricRequest?.abort();
  lyricLoading.value = false;
  lyricPhase.value = "";
  commitLyrics(normalized, source, title, current.value);
}
export function savePastedLyrics(text: string) {
  const track = current.value;
  if (!track) throw new Error("请先选择歌曲");
  const raw = normalizeLyric(text);
  if (text.length > 200000 || raw.length > 200000) throw new Error("歌词超过 20 万字，请缩短后再保存");
  if (!raw) throw new Error("请输入歌词正文");
  const title = track.title.slice(0, 200);
  saveLyricBinding(track, { raw, source: "manual", title, offset: 0 });
  applyMatchedLyric(raw, "manual", title);
  notify(`已保存「${title}」的歌词`);
}
let generation = 0;
// Failed entries are skipped for this playback session; an explicit selection retries them.
const failedTracks = new Set<string>();
let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
let handledFailure = -1;
let skipOnFailure = false;
function cancelRecovery() {
  clearTimeout(recoveryTimer);
  recoveryTimer = undefined;
}
function availableNextIndex(ended = false, recovering = false) {
  const queue = library.queue;
  if (!queue.length) return -1;
  const mode = recovering && library.mode !== "random" ? "list" : library.mode;
  if (mode === "random") {
    const eligible = queue
      .map((_track, index) => index)
      .filter((index) => !failedTracks.has(trackKey(queue[index])));
    const others = eligible.filter((index) => index !== currentIndex.value);
    const pool = others.length ? others : eligible;
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : -1;
  }
  const from = current.value?.source === "request"
    ? queue.findIndex((item) => trackKey(item) === current.value?.requestAfter)
    : currentIndex.value;
  let index = nextIndex(from, queue.length, mode, ended);
  for (let checked = 0; checked < queue.length && index >= 0; checked++) {
    if (!failedTracks.has(trackKey(queue[index]))) return index;
    index = nextIndex(
      index,
      queue.length,
      mode === "single" ? "list" : mode,
      false,
    );
  }
  return -1;
}
function failureMessage(error: unknown) {
  if (error instanceof DOMException && error.name === "NotAllowedError")
    return following.value ? "浏览器阻止自动播放，请点击重试" : "浏览器阻止自动播放，请点击播放按钮";
  if (error instanceof DOMException && error.name === "NotSupportedError")
    return "浏览器无法解码此音频";
  return error instanceof Error ? error.message : "播放失败";
}
async function handlePlaybackFailure(ticket: number, error: unknown): Promise<boolean | undefined> {
  if (!isPlaybackCurrent(ticket) || handledFailure === ticket) return;
  handledFailure = ticket;
  const message = failureMessage(error);
  const denied = error instanceof DOMException && error.name === "NotAllowedError";
  if (!denied && current.value) {
    const position = audio.currentTime || time.value;
    const lower = await lowerStream();
    if (!isPlaybackCurrent(ticket)) return;
    if (lower) {
      notify("当前音质无法播放，正在尝试较低音质");
      if (following.value) {
        if (roomTrack.value) await loadRoomTrack(roomTrack.value, lower);
        return;
      }
      return attemptTrack(current.value, undefined, skipOnFailure, position, { play: wantsPlayback, choice: lower });
    }
  }
  if (following.value) {
    roomReady = false;
    roomAudioFailed.value = true;
    releaseMedia();
    playbackError.value = message;
    return;
  }
  // This is a browser permission issue, not a bad song. Wait for a user click.
  if (denied) {
    releaseMedia();
    playbackError.value = message;
    return;
  }
  // A manual choice expresses intent to hear this song, not a different queue entry.
  if (!skipOnFailure) {
    releaseMedia();
    playbackError.value = `「${current.value?.title || "当前歌曲"}」无法播放：${message}。可点击重试或手动选择其他歌曲。`;
    return;
  }
  if (current.value) failedTracks.add(trackKey(current.value));
  if (current.value && /请求过于频繁|429|IP.*限制|block ip/i.test(message)) {
    for (const track of library.queue)
      if (track.source === current.value.source)
        failedTracks.add(trackKey(track));
  }
  const canContinue = availableNextIndex(false, true) >= 0;
  // Keep the claim until handoff, so another tab can cancel a delayed continuation.
  releaseMedia(canContinue);
  if (!canContinue) {
    playbackError.value = `当前队列已尝试一轮，暂无可播放歌曲。点击播放可重试。最后错误：${message}`;
    return;
  }
  playbackError.value = `「${current.value?.title || "当前歌曲"}」无法播放，正在跳过：${message}`;
  loading.value = true;
  recoveryTimer = setTimeout(() => {
    recoveryTimer = undefined;
    if (!isPlaybackCurrent(ticket)) return;
    const index = availableNextIndex(false, true);
    if (index < 0) {
      releaseMedia();
      playbackError.value = "当前队列没有可播放歌曲，点击播放可重试。";
      return;
    }
    void attemptTrack(library.queue[index], undefined, true);
  }, 300);
}
let wantsPlayback = false;
let rejectStart: ((error: Error) => void) | undefined;
function mediaFailed(ticket: number, error: Error) {
  if (!isPlaybackCurrent(ticket)) return;
  // A decode failure may both fire an error event and reject play().
  if (rejectStart) rejectStart(error);
  else void handlePlaybackFailure(ticket, error);
}
async function startAudio() {
  wantsPlayback = true;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const failed = new Promise<never>((_, reject) => { rejectStart = reject; });
  const reject = rejectStart;
  try {
    await Promise.race([
      failed,
      audio.play(),
      new Promise<void>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("音频加载超时")), 20000);
      }),
    ]);
  } finally {
    if (rejectStart === reject) rejectStart = undefined;
    clearTimeout(timeout);
  }
}
let objectUrl = "";
let archiveTimer: ReturnType<typeof setTimeout> | undefined;
let archiveAbort: AbortController | null = null;
function cancelBackgroundArchive() {
  if (archiveTimer) {
    clearTimeout(archiveTimer);
    archiveTimer = undefined;
  }
  archiveAbort?.abort();
  archiveAbort = null;
}
function scheduleBackgroundArchive(
  ticket: number,
  track: Track,
  quality: string,
  stream: PlaybackStream,
) {
  cancelBackgroundArchive();
  if (!isAudioCacheAvailable() || !audioCacheEnabled.value) return;
  if (stream.format !== "audio" || !/^\/api\/media\/[a-f0-9-]+$/.test(stream.url)) return;
  const controller = new AbortController();
  archiveAbort = controller;
  archiveTimer = setTimeout(() => {
    archiveTimer = undefined;
    if (!isPlaybackCurrent(ticket) || controller.signal.aborted) return;
    void archiveStreamToCache(track, quality, stream, controller.signal);
  }, 2200);
}
async function resolveBroadcastStream(
  track: Track,
  quality: string,
  signal: AbortSignal,
): Promise<PlaybackStream | undefined> {
  try {
    if (track.source === "local" && track.streamUrl) {
      return await api<PlaybackStream>(
        "extract-media/play",
        { url: track.streamUrl, referer: track.referer, hls: track.hls },
        signal,
      );
    }
    return await api<PlaybackStream>(
      "play-url",
      { source: track.source, item: track, quality, preload: true },
      signal,
    );
  } catch {
    return undefined;
  }
}
let hlsEngine: import("hls.js").default | null = null;
let cancelHls: (() => void) | null = null;
function cleanupHls() {
  const cancel = cancelHls;
  cancelHls = null;
  cancel?.();
  const engine = hlsEngine;
  hlsEngine = null;
  if (engine) {
    try {
      engine.stopLoad();
    } finally {
      engine.destroy();
    }
  }
}
function releaseMedia(retainFocus = false) {
  cancelRecovery();
  cancelBackgroundArchive();
  upcoming.clear();
  clearStream();
  rejectStart?.(new Error("已取消加载"));
  rejectStart = undefined;
  wantsPlayback = false;
  broadcastSource.value = null;
  // Pause first: teardown or a pending network response must never keep the old song audible.
  audio.pause();
  playbackRequest?.abort();
  playbackRequest = null;
  try {
    cleanupHls();
  } finally {
    audio.srcObject = null;
    audio.removeAttribute("src");
    audio.load();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
    playing.value = false;
    loading.value = false;
    if (!retainFocus) focus.release();
  }
}
const focus = createPlaybackFocus(() => {
  if (studioLive.value) return pausePlayback();
  generation++;
  releaseMedia();
});
function pausePlayback() {
  if (disposed) return;
  if (following.value) {
    audio.muted = roomMuted.value = true;
    return;
  }
  if (loading.value) {
    generation++;
    releaseMedia();
  } else {
    wantsPlayback = false;
    audio.pause();
    playing.value = false;
    focus.release();
  }
}
export const currentIndex = computed(() =>
  current.value
    ? library.queue.findIndex((t) => trackKey(t) === trackKey(current.value!))
    : -1,
);
// Share one random choice between the preloader and Next, including automatic advances.
const plannedNext = computed(() => library.queue[availableNextIndex()]);
const unwatchPreload = watch(
  [plannedNext, () => library.quality, preloadNext, broadcastSource, playing, loading, following],
  ([track, quality, enabled, source, active, busy, host], previous, onCleanup) => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!enabled || !track || !source || host || !current.value || trackKey(track) === trackKey(current.value) ||
        (connection?.saveData && track.source !== "local")) {
      upcoming.clear();
      return;
    }
    if (previous[0] !== track || previous[1] !== quality) upcoming.clear();
    if (!active || busy) return;
    // Let the currently audible track start and avoid work during rapid skips.
    const timer = setTimeout(() => upcoming.prepare(track, quality), 1500);
    onCleanup(() => clearTimeout(timer));
  },
);
audio.volume = library.volume;
const unwatchVolume = watch(
  () => library.volume,
  (value) => (audio.volume = value),
);
function onMedia(type: string, listener: EventListener) {
  audio.addEventListener(type, listener, { signal: mediaEvents.signal });
}
// A late event from the released room stream must not erase a paused bookmark.
onMedia("timeupdate", () => {
  if (resumePending) return;
  const nextTime = audio.currentTime;
  if (
    nextTime === 0 ||
    Math.abs(nextTime - time.value) >= 0.18 ||
    (duration.value > 0 && nextTime >= duration.value - 0.15)
  ) {
    time.value = nextTime;
  }
});
onMedia(
  "durationchange",
  () => {
    if (!resumePending) duration.value = Number.isFinite(audio.duration) ? audio.duration : 0;
  },
);
onMedia("playing", () => {
  if (audio.getAttribute("src") && audio.paused !== true) {
    if (studioLive.value && localHold.value && studioClock.value?.playing) audio.currentTime = studioPosition();
    localHold.value = false;
    playing.value = true;
  }
});
onMedia("pause", () => {
  if (studioLive.value && studioClock.value?.playing && !audio.ended && audio.paused) localHold.value = true;
  playing.value = false;
});
onMedia("ended", () => {
  if (studioLive.value && duration.value) return;
  if (!following.value && !loading.value && audio.getAttribute("src")) void next(true);
});
onMedia("error", () => {
  if (!audio.getAttribute("src") || !audio.error || audio.error.code === 1)
    return;
  mediaFailed(generation, new Error("音频地址失效或无法解码"));
});
onMedia("loadedmetadata", () => { void refreshStreamInfo(); });
export async function playTrack(track: Track, queue?: Track[], options: { skipOnFailure?: boolean } = {}) {
  if (disposed) return;
  if (following.value) stop();
  localHold.value = false;
  failedTracks.clear();
  return attemptTrack(track, queue, options.skipOnFailure === true);
}
async function attemptTrack(track: Track, queue?: Track[], autoSkip = false, startAt = 0,
  resume?: { play: boolean; source?: ResumeSource; choice?: PlaybackStream },
  skipDiskCache = false): Promise<boolean | undefined> {
  resumePending = false;
  if (disposed) return;
  const ticket = ++generation;
  const request = new AbortController();
  const prepared = !resume?.choice && !resume?.source && preloadNext.value
    ? upcoming.take(track, library.quality, request.signal) : undefined;
  releaseMedia();
  skipOnFailure = autoSkip;
  const autoplay = resume?.play ?? true;
  wantsPlayback = autoplay;
  const claim = autoplay ? focus.claim() : null;
  playbackRequest = request;
  if (queue) library.queue = uniqueTracks(queue);
  // A request is a temporary interlude. Keep its URL out of saved queues and backups.
  if (track.source === "request") {
    if (!/^\/api\/(media|room\/audio)\/[a-f0-9-]+$/.test(track.requestUrl)) {
      releaseMedia();
      playbackError.value = "点歌地址无效";
      return false;
    }
    if (!resume) track = { ...track, requestAfter: current.value?.source === "request"
      ? current.value.requestAfter : current.value && trackKey(current.value) };
  } else if (!library.queue.some((t) => trackKey(t) === trackKey(track)))
    library.queue.push(track);
  if (!current.value || trackKey(current.value) !== trackKey(track))
    resetLyrics();
  current.value = track;
  time.value = startAt;
  duration.value = 0;
  playbackError.value = "";
  loading.value = true;
  let usedPreload = false;
  let usedDiskCache = false;
  let diskCacheBlob: Blob | undefined;
  try {
    let stream: PlaybackStream;
    let localFile: Blob | undefined;
    const activeQuality = library.quality;
    const cached = prepared ? await prepared : undefined;
    if (!isPlaybackCurrent(ticket)) return;
    const eligibleForDiskCache =
      !skipDiskCache &&
      !resume?.choice &&
      !resume?.source &&
      track.source !== "request" &&
      !(track.source === "local" && !track.streamUrl) &&
      !cached?.file &&
      isAudioCacheAvailable() &&
      audioCacheEnabled.value;
    const diskHit = eligibleForDiskCache
      ? await readCachedAudio(track, activeQuality)
      : undefined;
    if (!isPlaybackCurrent(ticket)) return;
    if (resume?.choice) {
      stream = resume.choice;
    } else if (resume?.source?.url.startsWith("/api/media/")) {
      stream = { url: resume.source.url, format: resume.source.hls ? "hls" : "audio" };
    } else if (track.source === "request") {
      stream = { url: track.requestUrl, format: track.requestHls ? "hls" : "audio" };
    } else if (diskHit) {
      usedDiskCache = true;
      diskCacheBlob = diskHit.blob;
      objectUrl = URL.createObjectURL(diskHit.blob);
      stream = {
        url: cached?.stream?.url || objectUrl,
        format: "audio",
        ...(diskHit.meta.bitrate ? { bitrate: diskHit.meta.bitrate } : {}),
        ...(diskHit.meta.codec ? { codec: diskHit.meta.codec } : {}),
        ...(diskHit.meta.streamSource ? { source: diskHit.meta.streamSource } : {}),
        ...(diskHit.meta.service ? { service: diskHit.meta.service } : {}),
        ...(diskHit.meta.matched ? { matched: diskHit.meta.matched } : {}),
      };
    } else if (track.source === "local") {
      if (track.streamUrl) {
        if (cached?.stream) {
          usedPreload = true;
          stream = cached.stream;
          if (cached.file) {
            objectUrl = URL.createObjectURL(cached.file);
            void writeCachedAudio(track, activeQuality, cached.file, stream);
          }
        } else {
          stream = await api<PlaybackStream>(
            "extract-media/play",
            {
              url: track.streamUrl,
              referer: track.referer,
              hls: track.hls,
            },
            request.signal,
          );
        }
      } else {
        const blob = cached?.file ?? await readAudio(String(track.id));
        if (!isPlaybackCurrent(ticket)) return;
        localFile = blob;
        objectUrl = URL.createObjectURL(blob);
        stream = { url: objectUrl, format: "audio" };
      }
    } else if (cached?.stream) {
      usedPreload = true;
      stream = cached.stream;
      if (cached.file) {
        objectUrl = URL.createObjectURL(cached.file);
        void writeCachedAudio(track, activeQuality, cached.file, stream);
      }
    } else {
      stream = await api<PlaybackStream>(
        "play-url",
        {
          source: track.source,
          item: track,
          quality: activeQuality,
        },
        request.signal,
      );
    }
    if (!isPlaybackCurrent(ticket)) return;
    if ((autoplay && !(await focus.acquire(claim))) || !isPlaybackCurrent(ticket)) return;
    selectStream(stream, localFile || diskCacheBlob);
    const { url } = stream;
    const hls = stream.format === "hls";
    // A blob URL is only valid on this device. Broadcast the original server URL.
    await attachSource(ticket, objectUrl || url, hls);
    if (!isPlaybackCurrent(ticket)) return;
    if (startAt > 0) audio.currentTime = startAt;
    if (autoplay) {
      try { await startAudio(); }
      catch (err) {
        if (!resume || !(err instanceof DOMException) || err.name !== "NotAllowedError") throw err;
        if (!isPlaybackCurrent(ticket)) return;
        focus.release();
        wantsPlayback = false;
        notify("已恢复进度，点击播放继续收听");
      }
    }
    if (!isPlaybackCurrent(ticket)) return;
    const sourceId = resume?.source?.id || newId();
    if (usedDiskCache && url === objectUrl && diskCacheBlob) {
      // Register a lightweight server relay token in the background for studio listeners
      // without uploading the cached local Blob or delaying local playback.
      void resolveBroadcastStream(track, activeQuality, request.signal).then((remote) => {
        if (!isPlaybackCurrent(ticket)) return;
        broadcastSource.value = remote?.url
          ? { id: sourceId, media: remote.url, hls: remote.format === "hls" }
          : { id: sourceId, media: diskCacheBlob!, hls: false };
      });
    } else {
      broadcastSource.value = { id: sourceId, media: localFile || url, hls };
    }
    if (!usedDiskCache && !objectUrl && !localFile && !hls) {
      scheduleBackgroundArchive(ticket, track, activeQuality, stream);
    }
    updateMetadata(track);
    return true;
  } catch (error) {
    if (usedDiskCache && isPlaybackCurrent(ticket) && !(error instanceof DOMException && error.name === "NotAllowedError")) {
      await deleteCachedAudio(track, library.quality);
      return attemptTrack(track, undefined, autoSkip, startAt, resume, true);
    }
    if (usedPreload && isPlaybackCurrent(ticket) && !(error instanceof DOMException && error.name === "NotAllowedError")) {
      // A signed link may have expired since preparation. Retry the normal resolver once.
      return attemptTrack(track, undefined, autoSkip, startAt, resume, skipDiskCache);
    }
    return (await handlePlaybackFailure(ticket, error)) ?? false;
  } finally {
    if (isPlaybackCurrent(ticket) && !recoveryTimer) loading.value = false;
  }
}
async function attachSource(ticket: number, url: string, hls: boolean) {
  if (hls) {
    const { default: Hls } = await import("hls.js");
    if (!isPlaybackCurrent(ticket)) return;
    if (!Hls.isSupported()) {
      if (!audio.canPlayType("application/vnd.apple.mpegurl")) throw new Error("当前浏览器不支持此流媒体格式");
      audio.src = url;
      return;
    }
    const engine = new Hls({
      autoStartLoad: false,
      manifestLoadingMaxRetry: 0,
      levelLoadingMaxRetry: 0,
      fragLoadingMaxRetry: 0,
    });
    hlsEngine = engine;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(
        () => finish(new Error("流媒体加载超时，请手动重试")),
        20000,
      );
      function finish(error?: Error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cancelHls = null;
        error ? reject(error) : resolve();
      }
      cancelHls = () => finish(new Error("已取消加载"));
      engine.on(Hls.Events.MANIFEST_PARSED, () => {
        if (engine.levels.length) engine.startLevel = library.quality === "best" ? engine.levels.length - 1 : 0;
        engine.startLoad();
        finish();
      });
      engine.on(Hls.Events.BUFFER_CODECS, (_, { audio: track }) => {
        if (!isPlaybackCurrent(ticket) || !track) return;
        const { codec } = audioInfo(undefined, track.codec || track.levelCodec);
        if (codec) streamQuality.value = { ...streamQuality.value, codec };
      });
      engine.on(Hls.Events.LEVEL_SWITCHED, (_, { level }) => {
        if (!isPlaybackCurrent(ticket)) return;
        const active = engine.levels[level];
        if (active?.audioCodec) {
          streamQuality.value = audioInfo(active.videoCodec || active.width ? undefined : active.averageBitrate, active.audioCodec);
        }
      });
      engine.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        engine.stopLoad();
        const error = new Error("流媒体播放失败，请重新播放或切换来源");
        if (settled) mediaFailed(ticket, error);
        else finish(error);
      });
      engine.attachMedia(audio);
      engine.loadSource(url);
    });
  } else audio.src = url;
}

function updateMetadata(track: Track | null) {
  if ("mediaSession" in navigator && navigator.mediaSession) {
    try {
      navigator.mediaSession.metadata =
        track && typeof MediaMetadata === "function"
          ? new MediaMetadata({
              title: compactSongTitle(track.title) || track.title,
              artist: track.artist || "",
              album: track.album || "",
            })
          : null;
    } catch {
      /* Partial MediaSession implementation on mobile WebViews. */
    }
  }
}

// Reuse the audio element without taking focus from a host in a sibling tab.
// Shared songs never enter the listener's personal library.
let roomClock: Clock = { playing: false, position: 0 };
let receivedAt = 0;
let roomReady = false;
export const roomAudioFailed = ref(false);
function alignPosition(force = false) {
  if (!roomReady || !roomTrack.value || !following.value) return;
  const elapsed = roomClock.playing ? (performance.now() - receivedAt) / 1000 : 0;
  const target = Math.min(roomClock.position + elapsed, duration.value || Infinity);
  if (force || Math.abs(audio.currentTime - target) > (roomClock.playing ? 0.65 : 0.08)) {
    try {
      audio.currentTime = target;
      // A paused listener may not get a timeupdate until playback resumes.
      time.value = audio.currentTime;
    } catch { /* Retry when metadata arrives. */ }
  }
}
onMedia("loadedmetadata", () => alignPosition(true));

async function syncAudio() {
  if (!roomReady || !following.value) return;
  alignPosition();
  if (roomAudioFailed.value || playbackError.value) return;
  if (!roomClock.playing) {
    audio.pause();
    return;
  }
  if (!audio.paused || loading.value || audio.ended) return;
  const ticket = generation;
  loading.value = true;
  try {
    await startAudio();
    if (isPlaybackCurrent(ticket)) alignPosition();
  } catch (error) {
    if (isPlaybackCurrent(ticket) && error instanceof DOMException && error.name === "NotAllowedError") {
      // Keep the stream and its clock attached until the listener grants playback with a click.
      roomAudioFailed.value = true;
      playbackError.value = "浏览器阻止自动播放，请点击「重新同步」继续跟听";
      return;
    }
    if (roomClock.playing) await handlePlaybackFailure(ticket, error);
  } finally {
    if (isPlaybackCurrent(ticket)) loading.value = false;
  }
}

export function receiveClock(clock: Clock) {
  roomClock = clock;
  receivedAt = performance.now();
  void syncAudio();
}

async function loadRoomTrack(track: Broadcast, choice?: PlaybackStream) {
  const ticket = ++generation;
  roomReady = false;
  roomAudioFailed.value = false;
  releaseMedia();
  time.value = duration.value = 0;
  playbackError.value = "";
  if (!track.url) return;
  loading.value = true;
  try {
    const stream: PlaybackStream = choice ?? { url: track.url, format: track.hls ? "hls" : "audio" };
    selectStream(stream);
    await attachSource(ticket, stream.url, stream.format === "hls");
    if (!isPlaybackCurrent(ticket)) return;
    roomReady = true;
    loading.value = false;
    alignPosition(true);
    await syncAudio();
  } catch (error) {
    await handlePlaybackFailure(ticket, error);
  }
}

let savedPlayback: { track: Track; position: number; duration: number } | null = null;
let resumePending = false;

export function playbackSnapshot() {
  const personal = following.value ? savedPlayback : current.value && {
    track: current.value, position: resumePending ? time.value : audio.currentTime || time.value, duration: duration.value,
  };
  return {
    personal, muted: roomMuted.value, hostId: following.value?.id,
    sourceId: broadcastSource.value?.id, playing: playing.value,
    lyrics: !following.value && lyric.value ? {
      raw: lyric.value, offset: lyricOffset.value, source: lyricSource.value, title: lyricMatchedTitle.value,
    } : null,
  };
}

export async function restorePlayback(state: ReturnType<typeof playbackSnapshot>, hostId?: string, source?: ResumeSource) {
  const { personal, lyrics } = state;
  if (hostId) {
    savedPlayback = personal;
    audio.muted = roomMuted.value = state.muted;
    return;
  }
  if (!personal) return;
  if (state.hostId || !state.sourceId) {
    // The old host left, or the private song was bookmarked without an attached source.
    resumePending = true;
    current.value = personal.track;
    time.value = personal.position;
    duration.value = personal.duration;
    updateMetadata(personal.track);
    return;
  }
  const same = source?.id === state.sourceId ? source : undefined;
  const position = state.playing && same?.playing ? Math.max(personal.position, same.position) : personal.position;
  const result = attemptTrack(personal.track, undefined, false, position, { play: state.playing, source: same });
  if (lyrics) {
    lyric.value = lyrics.raw;
    lyricOffset.value = lyrics.offset;
    lyricSource.value = lyrics.source;
    lyricMatchedTitle.value = lyrics.title;
  }
  await result;
}

export function leaveRoom() {
  if (!following.value) return;
  const saved = savedPlayback;
  stop();
  if (!saved) return;
  // Restore the private selection paused. Resume only after an explicit play gesture.
  resumePending = true;
  current.value = saved.track;
  time.value = saved.position;
  duration.value = saved.duration;
  updateMetadata(saved.track);
}

export function receiveBroadcast(host: Profile, track: Broadcast | null) {
  if (!following.value && current.value) {
    savedPlayback = { track: current.value, position: time.value, duration: duration.value };
    resumePending = false;
  }
  const previous = roomTrack.value;
  const changed = following.value?.id !== host.id || !track || track.id !== previous?.id || track.url !== previous.url;
  if (following.value?.id !== host.id) following.value = host;
  roomTrack.value = track;
  if (changed) resetLyrics();
  if (!track) {
    generation++;
    roomReady = false;
    releaseMedia();
    time.value = duration.value = 0;
    playbackError.value = "";
    current.value = null;
    updateMetadata(null);
    return;
  }
  const originDuration = Number(track.track?.duration || track.track?.interval) || 0;
  current.value = {
    id: track.id,
    source: "room",
    title: track.title,
    artist: track.artist,
    ...(originDuration > 0 ? { duration: originDuration } : {}),
    artwork: track.hideTitle ? undefined : track.artwork,
  };
  updateMetadata(current.value);
  const sharedLyric = !track.hideLyrics && !track.hideTitle ? normalizeLyric(track.lyrics) : "";
  if (track.hideLyrics || track.hideTitle) {
    resetLyrics();
  } else if (sharedLyric) {
    lyricRequest?.abort();
    lyricLoading.value = false;
    lyricPhase.value = "";
    lyricError.value = "";
    lyric.value = sharedLyric;
    lyricOffset.value = track.offset;
    lyricSource.value = "room";
    lyricMatchedTitle.value = track.title;
  } else if (lyricSource.value === "room") {
    resetLyrics();
  }
  roomClock = track;
  receivedAt = performance.now();
  if (changed) void loadRoomTrack(track);
  else void syncAudio();
  // When following a host whose broadcast has no lyrics (and lyrics/title aren't hidden), auto-fetch locally!
  if (!track.hideLyrics && !track.hideTitle && !sharedLyric && !lyric.value && !lyricLoading.value && track.title && track.title !== "歌名已隐藏") {
    void fetchLyric({ native: false, defer: true });
  }
}

export function retryRoom() {
  if (roomReady && roomAudioFailed.value) {
    roomAudioFailed.value = false;
    playbackError.value = "";
    void syncAudio();
  } else if (roomTrack.value) void loadRoomTrack(roomTrack.value);
}
export async function monitorStudio(track: Track, source: ResumeSource, listen: boolean) {
  localHold.value = !listen;
  return attemptTrack(track, undefined, false, source.position, { play: listen && source.playing, source });
}
export async function togglePlay() {
  if (following.value) {
    if (playbackError.value) retryRoom();
    else audio.muted = roomMuted.value = !roomMuted.value;
    return;
  }

  if (disposed) return;
  if (loading.value || playing.value) {
    commandStudio("pause");
    pausePlayback();
    return;
  }
  if (
    current.value &&
    (!audio.getAttribute("src") || audio.error || playbackError.value)
  ) {
    if (resumePending) {
      failedTracks.clear();
      await attemptTrack(current.value, undefined, false, time.value);
    } else await playTrack(current.value);
    return;
  }
  if (audio.getAttribute("src")) {
    if (studioLive.value) {
      localHold.value = false;
      const target = studioPosition();
      audio.currentTime = duration.value && target >= duration.value ? 0 : target;
      if (!studioClock.value?.playing) commandStudio("play");
    }
    const ticket = generation;
    const claim = focus.claim();
    loading.value = true;
    try {
      if (!(await focus.acquire(claim)) || !isPlaybackCurrent(ticket)) return;
      await startAudio();
      if (isPlaybackCurrent(ticket)) playbackError.value = "";
    } catch (error) {
      await handlePlaybackFailure(ticket, error);
    } finally {
      if (isPlaybackCurrent(ticket) && !recoveryTimer) loading.value = false;
    }
    return;
  }
  const track = library.queue[0];
  if (track) await playTrack(track);
  else notify("先选择一首歌曲");
}
export async function next(ended = false) {
  if (disposed || following.value) return;
  const index = library.mode === "random" && plannedNext.value
    ? library.queue.indexOf(plannedNext.value) : availableNextIndex(ended);
  if (index >= 0) {
    const silent = studioLive.value && localHold.value;
    await attemptTrack(library.queue[index], undefined, ended, 0, silent ? { play: false } : undefined);
  } else {
    commandStudio("pause");
    pausePlayback();
  }
}
export function previous() {
  if (following.value || !library.queue.length) return;
  void playTrack(library.queue[Math.max(0, currentIndex.value - 1)]);
}
export function seek(value: number) {
  if (!following.value && Number.isFinite(value) && duration.value) {
    const target = Math.max(0, Math.min(value, duration.value));
    if (controlStudio && !studioLive.value && !resumePending)
      pendingStudioSeek = { ticket: generation, position: target };
    else commandStudio("seek", target);
    if (resumePending) time.value = target;
    else {
      audio.currentTime = target;
      time.value = target;
    }
  }
}
export function queueNext(track: Track) {
  library.queue = library.queue.filter(
    (t) =>
      trackKey(t) !== trackKey(track) ||
      trackKey(t) === (current.value && trackKey(current.value)),
  );
  if (current.value && trackKey(current.value) === trackKey(track)) return;
  library.queue.splice(currentIndex.value + 1, 0, track);
  notify("已加入下一首");
}
export async function fetchLyric(
  options: { native?: boolean; forceFallback?: boolean; query?: string; defer?: boolean } = {},
) {
  const track = current.value;
  if (!track || isRoomLyricConcealed()) return;
  if (following.value && (!track.title || track.title === "歌名已隐藏")) return;
  if (
    following.value &&
    !options.forceFallback &&
    options.query === undefined &&
    normalizeLyric(roomTrack.value?.lyrics)
  ) {
    lyric.value = normalizeLyric(roomTrack.value!.lyrics);
    lyricOffset.value = roomTrack.value!.offset;
    lyricSource.value = "room";
    lyricMatchedTitle.value = track.title;
    return;
  }
  const { signal, isCurrent } = startLyricRequest(track);
  lyricSearch.value = options.query || "";
  lyricPhase.value = "";
  lyricError.value = "";
  lyricFailures.value = [];
  lyricCandidates.value = [];
  if (!options.forceFallback && options.query === undefined && !following.value) {
    const binding = currentLyricBinding.value;
    if (binding) {
      commitLyrics(binding.raw, binding.source, binding.title, track);
      lyricOffset.value = binding.offset;
      lyricResolvedKey = trackKey(track);
      lyricResolvedDuration = duration.value || Number(track.duration) || 0;
      lyricLoading.value = false;
      lyricPhase.value = "";
      return;
    }
    const cached = lyricCache.get(lyricCacheKey(track));
    if (cached) {
      commitLyrics(cached.raw, cached.source, cached.title, track);
      lyricResolvedKey = trackKey(track);
      lyricResolvedDuration = duration.value || Number(track.duration) || 0;
      lyricLoading.value = false;
      return;
    }
  }
  lyricLoading.value = true;
  try {
    // Let quick skips settle before sending a search to every enabled source.
    if (options.defer) {
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      if (!isCurrent()) return;
    }
    // Only wait for real <audio> metadata duration during deferred auto-lookup while a stream is actively loading.
    if (options.defer && options.query === undefined && loading.value && duration.value <= 0) {
      const waitUntil = Date.now() + 1500;
      while (Date.now() < waitUntil && loading.value && duration.value <= 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 100));
        if (!isCurrent()) return;
      }
    }
    const effectiveDuration =
      duration.value > 0
        ? duration.value
        : Number(track.duration) > 0
          ? Number(track.duration)
          : undefined;
    const target = effectiveDuration ? { ...track, duration: effectiveDuration } : track;
    if (options.query === undefined) {
      lyricResolvedKey = trackKey(track);
      lyricResolvedDuration = effectiveDuration || 0;
    }
    const result = await resolveLyrics(target, (source, method, args) => call(source, method, args, signal), {
      sources: selectedLyricSources.value,
      native: options.forceFallback || following.value ? false : options.native,
      query: options.query,
      autoChoose: options.query === undefined,
      isCurrent,
      onPhase: (phase) => {
        if (isCurrent()) lyricPhase.value = phase;
      },
      onCandidates: (candidates) => {
        if (isCurrent()) lyricCandidates.value = candidates;
      },
    });
    if (!isCurrent()) return;
    lyricFailures.value = result.failures;
    if (result.raw) {
      commitLyrics(result.raw, result.source, result.title, track);
      if (result.matched && options.query === undefined && !options.forceFallback && !following.value && canAutoLink(track)) {
        try {
          saveLyricBinding(track, { raw: result.raw, source: result.source,
            title: result.title.slice(0, 200), offset: 0, automatic: true });
        } catch (error) {
          notify("已匹配歌词，本次未保存。" + (error as Error).message);
        }
      }
    } else if (!result.candidates.length)
      lyricError.value = selectedLyricSources.value.length
        ? "未找到歌词，可修改关键词再搜索"
        : "已关闭自动补全，可勾选歌词源或粘贴歌词";
  } catch (error) {
    if (isCurrent())
      lyricError.value =
        error instanceof Error ? error.message : "歌词匹配失败";
  } finally {
    if (isCurrent()) {
      lyricLoading.value = false;
      lyricPhase.value = "";
    }
  }
}
const unwatchLyricDuration = watch(duration, (dur) => {
  if (dur <= 0 || !current.value || isRoomLyricConcealed()) return;
  if (following.value && lyricSource.value === "room") return;
  if (lyricLoading.value) return;
  const binding = !following.value ? currentLyricBinding.value : undefined;
  if (binding && !binding.automatic) return;
  const key = trackKey(current.value);
  // 1. Initial lookup ran before <audio> metadata arrived (duration was 0) and didn't find a match yet
  if (!lyric.value && (lyricResolvedKey !== key || lyricResolvedDuration <= 0)) {
    void fetchLyric({ native: false });
    return;
  }
  // 2. Initial lookup used catalog duration, but the actual matched stream differs by > 8s
  if (
    lyric.value &&
    lyricSource.value !== "manual" &&
    lyricResolvedKey === key &&
    lyricResolvedDuration > 0 &&
    Math.abs(dur - lyricResolvedDuration) > 8
  ) {
    if (binding?.automatic) {
      lyricCache.delete(lyricCacheKey(current.value));
    }
    void fetchLyric({ forceFallback: true });
  }
});
export async function chooseLyricCandidate(candidate: Track, associate = false, previewRaw?: string) {
  const track = current.value;
  if (!track || isRoomLyricConcealed()) return false;
  const shouldAssociate = associate && !following.value;
  const { signal, isCurrent } = startLyricRequest(track);
  lyricLoading.value = true;
  lyricError.value = "";
  lyricPhase.value = `正在读取${lyricSourceNames[candidate.source] || "歌词"}`;
  try {
    const raw = previewRaw !== undefined ? normalizeLyric(previewRaw) : await previewLyricCandidate(candidate, signal);
    if (!isCurrent()) return false;
    if (!raw) throw new Error("此结果没有有效歌词，请选择其他版本");
    const offset = lyric.value === raw ? lyricOffset.value : 0;
    const title = candidate.title.slice(0, 200);
    if (shouldAssociate) saveLyricBinding(track, { raw, source: candidate.source, title, offset });
    commitLyrics(raw, candidate.source, title, track, false);
    lyricOffset.value = offset;
    notify(shouldAssociate ? `已为「${track.title}」关联歌词` : "已使用此版本，仅本次有效");
    return true;
  } catch (error) {
    if (isCurrent()) lyricError.value = (error as Error).message;
    return false;
  } finally {
    if (isCurrent()) {
      lyricLoading.value = false;
      lyricPhase.value = "";
    }
  }
}
export const lyricLines = computed(() => parseLyric(lyric.value));
export const lyricTimed = computed(() =>
  lyricLines.value.some((line) => line.time >= 0),
);
export const lyricSourceLabel = computed(
  () =>
    lyricSourceNames[lyricSource.value] || (lyricSource.value ? "原音源" : ""),
);
export function seekLyric(seconds: number) {
  seek(seconds - lyricOffset.value);
  if (!following.value && duration.value && !resumePending) time.value = audio.currentTime;
}
export const activeLyric = computed(() => {
  const lines = lyricLines.value;
  const at = time.value + lyricOffset.value;
  // parseLyric sorts timestamps. Find the last line at or before the playhead.
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && lines[lo - 1].time >= 0 ? lo - 1 : -1;
});
function setMediaAction(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
  if (!("mediaSession" in navigator) || !navigator.mediaSession) return;
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch {
    /* Unsupported MediaSessionAction in some mobile browsers. */
  }
}
const disconnectMenuLyrics = connectMenuLyrics(() => ({
  title: current.value?.title || "",
  artist: current.value?.artist || "",
  line: lyricLines.value[activeLyric.value]?.text || "",
  playing: playing.value,
}));
export function stop() {
  studioClock.value = null;
  localHold.value = false;
  savedPlayback = null;
  resumePending = false;
  generation++;
  following.value = null;
  roomTrack.value = null;
  roomReady = false;
  roomAudioFailed.value = false;
  audio.muted = roomMuted.value = false;
  playbackError.value = "";
  updateMetadata(null);
  failedTracks.clear();
  resetLyrics();
  releaseMedia();
  current.value = null;
  time.value = 0;
  duration.value = 0;
}
const owner = {
  dispose() {
    if (disposed) return;
    disposed = true;
    try {
      stop();
    } finally {
      mediaEvents.abort();
      if (typeof document !== "undefined") audio.remove();
      unwatchVolume();
      unwatchPreload();
      unwatchTabTitle();
      unwatchLyricDuration();
      setBaseTabTitle(DEFAULT_TAB_TITLE);
      disconnectMenuLyrics();
      disposeAudioFx();
      focus.dispose();
      if (playerScope.__musicWebPlayer === owner) {
        for (const action of [
          "play",
          "pause",
          "previoustrack",
          "nexttrack",
          "seekto",
        ] as const)
          setMediaAction(action, null);
        delete playerScope.__musicWebPlayer;
      }
    }
  },
};
playerScope.__musicWebPlayer = owner;
if (import.meta.hot) import.meta.hot.dispose(owner.dispose);
setMediaAction("play", () => {
  if (following.value && roomMuted.value) audio.muted = roomMuted.value = false;
  else if (!playing.value && !following.value) void togglePlay();
});
setMediaAction("pause", pausePlayback);
setMediaAction("previoustrack", previous);
setMediaAction("nexttrack", () => void next());
setMediaAction("seekto", (details) => seek(details.seekTime || 0));
export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
