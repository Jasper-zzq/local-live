<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  AlertCircle,
  Heart,
  ListMusic,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-vue-next";
import {
  current,
  duration,
  following,
  formatTime,
  loading,
  next,
  playbackError,
  playing,
  playTrack,
  previous,
  retryRoom,
  roomAudioFailed,
  roomMuted,
  roomTrack,
  queueHidden,
  seek,
  time,
  wholeDuration,
  wholeSecond,
  togglePlay,
  localHold,
  studioLive,
  studioClock,
  toggleStudio,
} from "./player";
import { checkingLike, library, liked, toggleLike } from "./store";
import { modeLabels, modes, modeIcons, artwork, displayTitle } from "./presentation";
import { matchedStream, streamQuality } from "./stream-quality";
import { needsMatch } from "../shared/sources";
import { qualityLabel } from "../shared/audio-quality";
import TrackCover from "./TrackCover.vue";
import DesktopLyrics from "./DesktopLyrics.vue";
import AudioFxPopover from "./AudioFxPopover.vue";
import { audioFxIntensity, audioFxPreset } from "./audio-fx";
import { UiButton } from "./ui";

defineProps<{ expanded: boolean }>();
const quality = computed(() => {
  if (!current.value || (following.value && !roomTrack.value?.url)) return "";
  if (loading.value && !streamQuality.value.codec && !streamQuality.value.bitrate) return "读取音质…";
  return qualityLabel(streamQuality.value);
});
defineEmits<{ expand: []; queue: []; leave: [] }>();
const preview = ref<number>();
const position = computed(() => preview.value ?? time.value);
const formattedPosition = computed(() =>
  formatTime(preview.value !== undefined ? preview.value : wholeSecond.value),
);
const formattedDuration = computed(() => formatTime(wholeDuration.value));
const currentLiked = computed(() => (current.value ? liked(current.value) : false));
const currentCheckingLike = computed(() => (current.value ? checkingLike(current.value) : false));
const currentDisplayTitle = computed(() =>
  current.value ? displayTitle(current.value.title) : following.value ? "等待房主播放" : "选择一首音乐",
);
const progress = computed(() =>
  duration.value ? Math.min(100, (( position.value / duration.value) * 100)).toFixed(2) + "%" : "0%",
);
const playerGlow = computed(() =>
  current.value && artwork(current.value)
    ? { backgroundImage: "url(" + JSON.stringify(artwork(current.value)) + ")" }
    : undefined,
);
const mode = computed(() => library.mode as keyof typeof modeLabels);
let lastVolume = 0.7;
function mute() {
  if (library.volume > 0) {
    lastVolume = library.volume;
    library.volume = 0;
  } else library.volume = lastVolume;
}
function drag(event: Event) {
  preview.value = (event.target as HTMLInputElement).valueAsNumber;
}
function commit(event: Event) {
  seek((event.target as HTMLInputElement).valueAsNumber);
  preview.value = undefined;
}
watch(current, () => {
  preview.value = undefined;
});
</script>
<template>
  <footer class="player" :class="{ expanded, 'is-following': following }">
    <div class="player-glow-clip" aria-hidden="true">
      <div v-if="playerGlow" class="player-glow" :style="playerGlow"></div>
    </div>
    <div v-if="playbackError" class="playback-error" role="alert">
      <AlertCircle :size="17" /><span>{{ playbackError }}</span>
      <UiButton
        v-if="current"
        size="xs"
        variant="subtle"
        @click="following ? retryRoom() : playTrack(current)"
      >
        重试
      </UiButton>
      <UiButton variant="icon" size="xs" aria-label="关闭播放错误" @click="playbackError = ''">
        <X :size="16" />
      </UiButton>
    </div>
    <div v-else-if="studioLive && studioClock?.playing && localHold && !playing && !loading"
      class="playback-error monitor-paused" role="status">
      <span>本机已暂停，演播厅仍在播放</span>
      <UiButton variant="primary" size="xs" @click="togglePlay">恢复收听</UiButton>
      <UiButton size="xs" @click="toggleStudio">暂停演播厅</UiButton>
    </div>
    <div
      v-memo="[
        current,
        expanded,
        following?.id,
        following?.name,
        matchedStream,
        loading,
        quality,
        currentLiked,
        currentCheckingLike,
      ]"
      class="player-track"
    >
      <button
        class="song-button"
        :disabled="!current"
        :aria-label="expanded ? '收起播放页' : '打开当前歌曲播放页'"
        @click="$emit('expand')"
      >
        <TrackCover :track="current" />
        <span class="song-text">
          <strong class="truncate" :title="current?.title">{{ currentDisplayTitle }}</strong>
          <small v-if="!following && current && needsMatch(current.source)" class="truncate"
            :title="matchedStream?.matched?.title || current.artist">
            {{ current.artist }}{{ matchedStream ? ' · ' + matchedStream.service : loading ? ' · 正在匹配' : '' }}{{ matchedStream?.matched?.alternate ? ' · 其他版本' : '' }}
          </small>
          <small v-else class="truncate">{{
            following ? "跟听 · " + following.name : current?.artist || "—"
          }}</small>
          <span v-if="quality" class="quality truncate" :title="quality">{{ quality }}</span>
        </span>
      </button>
      <UiButton
        v-if="!following && current && current.source !== 'request'"
        variant="icon"
        size="md"
        class="favorite"
        :disabled="currentCheckingLike"
        :active="currentLiked"
        aria-label="收藏当前歌曲"
        :class="{ loved: currentLiked }"
        @click="toggleLike(current)"
      >
        <LoaderCircle v-if="currentCheckingLike" class="spin" :size="19" /><Heart
          v-else
          :size="19"
          :fill="currentLiked ? 'currentColor' : 'none'"
        />
      </UiButton>
    </div>
    <div class="transport">
      <div
        v-if="following"
        v-memo="[!roomTrack, !roomTrack?.url, loading, playing, roomAudioFailed, roomMuted]"
        class="transport-buttons shared-controls"
      >
        <span class="truncate">{{
          !roomTrack
            ? "等待房主播放"
            : !roomTrack.url
              ? "等待音频上传"
              : loading
                ? "正在同步"
                : playing
                  ? "同步播放中"
                  : "已暂停"
        }}</span>
        <UiButton v-if="roomAudioFailed" size="xs" @click="retryRoom">重新同步</UiButton>
        <UiButton
          v-else
          variant="icon"
          size="md"
          :aria-label="roomMuted ? '取消静音' : '静音'"
          @click="togglePlay"
        >
          <VolumeX v-if="roomMuted" :size="20" /><Volume2 v-else :size="20" />
        </UiButton>
        <UiButton variant="subtle" size="xs" class="leave" @click="$emit('leave')">
          退出跟听
        </UiButton>
      </div>
      <div
        v-else
        v-memo="[mode, library.queue.length > 0, loading, playing]"
        class="transport-buttons"
      >
        <UiButton
          variant="icon"
          size="md"
          class="mode-button"
          :aria-label="modeLabels[mode]"
          :title="modeLabels[mode]"
          @click="library.mode = modes[(modes.indexOf(mode) + 1) % modes.length]"
        >
          <component :is="modeIcons[mode]" :size="18" />
        </UiButton>
        <UiButton
          variant="icon"
          size="md"
          class="skip"
          :disabled="!library.queue.length"
          aria-label="上一首"
          @click="previous"
        >
          <SkipBack :size="20" fill="currentColor" />
        </UiButton>
        <button
          class="main-play"
          :aria-label="loading ? '取消加载' : playing ? '暂停' : '播放'"
          @click="togglePlay"
        >
          <LoaderCircle v-if="loading" class="spin" :size="21" /><Pause
            v-else-if="playing"
            :size="20"
            fill="currentColor"
          />
          <Play v-else :size="20" fill="currentColor" class="play-nudge" />
        </button>
        <UiButton
          variant="icon"
          size="md"
          class="skip"
          :disabled="!library.queue.length"
          aria-label="下一首"
          @click="next(false)"
        >
          <SkipForward :size="20" fill="currentColor" />
        </UiButton>
        <UiButton
          variant="icon"
          size="md"
          class="inline-queue"
          aria-label="打开队列"
          @click="$emit('queue')"
        >
          <ListMusic :size="18" />
        </UiButton>
      </div>
      <div class="progress-row" :style="{ '--progress': progress }">
        <span>{{ formattedPosition }}</span>
        <input
          type="range"
          aria-label="播放进度"
          :aria-valuetext="formattedPosition"
          min="0"
          :max="duration || 1"
          step="0.1"
          :value="position"
          :disabled="!!following || !duration"
          @input="drag"
          @change="commit"
          @pointercancel="preview = undefined"
        />
        <span>{{ formattedDuration }}</span>
      </div>
    </div>
    <div
      v-memo="[quality, library.volume, queueHidden, expanded, !!current, audioFxPreset, audioFxIntensity]"
      class="volume"
    >
      <span v-if="quality" class="quality mobile-quality">{{ quality }}</span>
      <DesktopLyrics />
      <span class="fx-bar-slot">
        <AudioFxPopover variant="bar" />
      </span>
      <UiButton
        variant="icon"
        size="md"
        class="sound"
        :aria-label="library.volume ? '关闭音量' : '恢复音量'"
        @click="mute"
      >
        <Volume2 v-if="library.volume" :size="18" /><VolumeX v-else :size="18" />
      </UiButton>
      <input
        v-model.number="library.volume"
        type="range"
        aria-label="音量"
        min="0"
        max="1"
        step="0.01"
        :style="{ '--progress': library.volume * 100 + '%' }"
      />
      <UiButton
        v-if="!queueHidden"
        variant="icon"
        size="md"
        class="queue-toggle"
        aria-label="显示播放队列"
        @click="$emit('queue')"
      >
        <ListMusic :size="20" />
      </UiButton>
      <UiButton
        variant="icon"
        size="md"
        class="expand"
        :aria-label="expanded ? '收起播放器' : '展开播放器'"
        :disabled="!current"
        @click="$emit('expand')"
      >
        <Minimize v-if="expanded" :size="19" /><Maximize v-else :size="19" />
      </UiButton>
    </div>
  </footer>
</template>
<style scoped>
.player {
  grid-area: player;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 1.65fr) minmax(266px, 1fr);
  padding: 8px clamp(16px, 2vw, 28px);
  align-items: center;
  gap: 24px;
  background: var(--glass-bar, rgba(24, 25, 31, 0.62));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border-radius: var(--radius-xl);
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.11));
  box-shadow:
    0 14px 36px rgba(0, 0, 0, 0.4),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.22));
  position: relative;
  isolation: isolate;
  z-index: 6;
}
.player-glow-clip {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  contain: strict;
  z-index: -1;
}
.player-glow {
  position: absolute;
  left: -24px;
  top: -32px;
  width: 300px;
  height: 160px;
  background: center / cover no-repeat;
  filter: blur(52px) saturate(1.15);
  opacity: 0.09;
  transform: translateZ(0);
  mask-image: linear-gradient(90deg, rgba(0, 0, 0, 1) 0%, transparent 100%);
}
.player-track,
.song-button,
.transport-buttons,
.volume,
.progress-row,
.playback-error {
  display: flex;
  align-items: center;
}
.player-track,
.song-button {
  min-width: 0;
  gap: 14px;
}
.song-button {
  border: 0;
  padding: 4px 6px 4px 0;
  border-radius: var(--radius-md);
  background: none;
  text-align: left;
  transition:
    opacity 150ms ease,
    transform 130ms var(--ease-out);
}
.song-button:hover:not(:disabled) {
  background: none;
}
.song-button:hover:not(:disabled) .song-text strong {
  color: #fff;
}
.song-button:active:not(:disabled) {
  transform: scale(0.985);
}
.song-button .art {
  width: 56px;
}
.song-text {
  display: grid;
  min-width: 0;
  gap: 2px;
  line-height: 1.25;
}
.song-text strong {
  font-size: 14px;
  font-weight: 550;
}
.song-text small,
.progress-row,
.shared-controls {
  font-size: 12px;
  color: #b9bbbd;
}
.transport {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.transport-buttons {
  justify-content: center;
  gap: clamp(6px, 1.35vw, 22px);
  height: 42px;
}
.player .inline-queue {
  display: none;
}
.quality {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  padding: 1px 6px;
  margin-top: 1px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.065);
  border: 1px solid rgba(255, 255, 255, 0.095);
  font-size: 10px;
  letter-spacing: 0.02em;
  color: #d6dae3;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mobile-quality {
  display: none;
}
.main-play {
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  background: linear-gradient(180deg, #ff4a62 0%, #fa2d48 100%);
  color: #ffffff;
  border: 1px solid rgba(255, 184, 194, 0.36);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    0 6px 16px rgba(8, 10, 22, 0.34);
  transition:
    transform 140ms var(--ease-out),
    background-color 150ms ease,
    box-shadow 150ms ease;
}
.main-play .play-nudge {
  transform: translateX(1px);
}
.main-play:hover:not(:disabled) {
  background: linear-gradient(180deg, #ff5e74 0%, #ff3853 100%);
  transform: scale(1.05);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.42),
    0 8px 20px rgba(8, 10, 22, 0.42);
}
.main-play:active:not(:disabled) {
  transform: scale(0.94);
}
.progress-row {
  gap: 12px;
  font-variant-numeric: tabular-nums;
  font-size: 11px;
}
.progress-row input {
  flex: 1;
}
.progress-row input:disabled {
  cursor: default;
}
.shared-controls button:not(.icon-button) {
  padding: 7px 10px;
  white-space: nowrap;
}
.leave {
  color: var(--highlight);
}
.volume {
  justify-content: end;
  gap: 6px;
}
.fx-bar-slot {
  display: inline-flex;
  align-items: center;
}
.volume input {
  width: clamp(72px, 7vw, 125px);
  flex-shrink: 1;
  margin-right: 8px;
}
.playback-error {
  position: absolute;
  top: auto;
  left: 12px;
  right: 12px;
  bottom: calc(100% + 8px);
  padding: 8px 14px;
  gap: 10px;
  border-radius: 14px;
  background: rgba(42, 24, 27, 0.76);
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid rgba(250, 45, 72, 0.32);
  box-shadow:
    0 14px 34px rgba(0, 0, 0, 0.44),
    inset 0 1px 0 rgba(255, 255, 255, 0.14);
  color: #ffd8de;
  font-size: 13px;
}
.playback-error span {
  flex: 1;
  max-height: 18vh;
  max-height: 18dvh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.monitor-paused {
  background: rgba(24, 38, 33, 0.76);
  border-color: rgba(134, 224, 176, 0.28);
  color: #d6f2e2;
  flex-wrap: wrap;
}
.monitor-paused span { min-width: 10em; }
@media (max-width: 950px) {
  .player {
    grid-template-columns: minmax(0, 1fr) minmax(240px, 1.6fr) 210px;
    gap: 12px;
  }
  .player .favorite,
  .player .inline-queue {
    display: none;
  }
  .volume {
    gap: 0;
  }
}
@media (max-width: 760px) {
  .player {
    padding: 6px 12px;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 6px;
    border-radius: 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    box-shadow: none;
  }
  .playback-error {
    top: auto;
    left: 8px;
    right: 8px;
    bottom: calc(100% + 6px);
  }
  :global(.chat-following) .player:not(.expanded) .leave {
    display: none;
  }
  .player:not(.expanded)
    :is(
      .skip,
      .mode-button,
      .sound,
      .expand,
      .fx-bar-slot,
      .progress-row span,
      .volume input,
      .shared-controls span,
      .song-text .quality
    ) {
    display: none;
  }
  .player:not(.expanded) .progress-row {
    position: absolute;
    top: -1px;
    left: 0;
    right: 0;
    bottom: auto;
    height: 2.5px;
    pointer-events: none;
    background: linear-gradient(to right, var(--accent) var(--progress), rgba(255, 255, 255, 0.16) var(--progress));
  }
  .player:not(.expanded) .progress-row input {
    display: none;
  }
  .player:not(.expanded) .transport-buttons {
    height: 38px;
  }
  .song-button {
    padding: 2px 4px 2px 0;
    gap: 10px;
  }
  .song-button .art {
    width: 42px;
  }
  .song-text {
    gap: 2px;
  }
  .song-text strong {
    font-size: 13.5px;
  }
  .song-text small {
    font-size: 11.5px;
  }
  .player:not(.expanded) .main-play {
    width: 38px;
    height: 38px;
  }
  .player:not(.expanded) .volume button,
  .player:not(.expanded) .transport .icon-button {
    width: 38px;
    min-height: 38px;
    height: 38px;
  }
  .shared-controls {
    gap: 4px;
  }
  .shared-controls button:not(.icon-button) {
    font-size: 12px;
    padding: 0 9px;
  }
  .player.expanded {
    grid-template-columns: 1fr;
    gap: 2px;
    padding: 8px 18px max(10px, env(safe-area-inset-bottom));
  }
  .player.expanded .player-track,
  .player.expanded .expand,
  .player.expanded:not(.is-following) .queue-toggle {
    display: none;
  }
  .player.expanded .inline-queue {
    display: inline-flex;
  }
  .player.expanded .transport-buttons {
    gap: clamp(8px, 4vw, 20px);
    height: 50px;
  }
  .player.expanded .main-play {
    width: 48px;
    height: 48px;
  }
  .player.expanded .progress-row {
    order: -1;
  }
  .player.expanded .volume {
    justify-content: center;
    gap: 8px;
    min-height: 36px;
  }
  .player.expanded .mobile-quality {
    display: inline-flex;
  }
  .player.expanded .volume input {
    width: 48%;
    margin-right: 0;
  }
}
</style>
