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
  Sparkles,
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
import { library } from "./store";
import {
  canLikeCurrent,
  isCurrentCheckingLike,
  isCurrentLiked,
  toggleCurrentLike,
} from "./current-like";
import { modeLabels, modes, modeIcons, artwork, displayTitle } from "./presentation";
import { matchedStream, streamQuality } from "./stream-quality";
import { needsMatch } from "../shared/sources";
import { qualityLabel } from "../shared/audio-quality";
import TrackCover from "./TrackCover.vue";
import DesktopLyrics from "./DesktopLyrics.vue";
import AudioFxPopover from "./AudioFxPopover.vue";
import { audioFxIntensity, audioFxPreset } from "./audio-fx";
import { UiButton } from "./ui";

const props = defineProps<{
  expanded: boolean;
  pure?: boolean;
  pureVisible?: boolean;
}>();
const quality = computed(() => {
  if (!current.value || (following.value && !roomTrack.value?.url)) return "";
  if (loading.value && !streamQuality.value.codec && !streamQuality.value.bitrate) return "读取音质…";
  return qualityLabel(streamQuality.value);
});
defineEmits<{
  expand: [];
  queue: [];
  leave: [];
  pure: [];
  hudHover: [hovering: boolean];
}>();
const preview = ref<number>();
const position = computed(() => preview.value ?? time.value);
const formattedPosition = computed(() =>
  formatTime(preview.value !== undefined ? preview.value : wholeSecond.value),
);
const formattedDuration = computed(() => formatTime(wholeDuration.value));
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
  <footer
    class="player"
    :class="{
      expanded: props.expanded || props.pure,
      'is-pure': props.pure,
      'is-pure-visible': props.pure && props.pureVisible,
      'is-following': following,
    }"
    @pointerenter="$emit('hudHover', true)"
    @pointerleave="$emit('hudHover', false)"
  >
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
        props.expanded,
        props.pure,
        following?.id,
        following?.name,
        matchedStream,
        loading,
        quality,
        canLikeCurrent,
        isCurrentLiked,
        isCurrentCheckingLike,
      ]"
      class="player-track"
    >
      <button
        class="song-button"
        :disabled="!current && !props.pure"
        :aria-label="props.pure ? '退出纯享模式' : props.expanded ? '收起播放页' : '打开当前歌曲播放页'"
        @click="props.pure ? $emit('pure') : $emit('expand')"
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
        v-if="canLikeCurrent"
        variant="icon"
        size="md"
        class="favorite"
        :disabled="isCurrentCheckingLike"
        :active="isCurrentLiked"
        :aria-label="isCurrentLiked ? '取消喜欢当前歌曲' : '加入我喜欢的音乐'"
        :title="isCurrentLiked ? '取消喜欢' : '加入我喜欢的音乐'"
        :class="{ loved: isCurrentLiked }"
        @click="toggleCurrentLike()"
      >
        <LoaderCircle v-if="isCurrentCheckingLike" class="spin" :size="19" /><Heart
          v-else
          :size="19"
          :fill="isCurrentLiked ? 'currentColor' : 'none'"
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
      v-memo="[quality, library.volume, queueHidden, props.expanded, props.pure, !!current, audioFxPreset, audioFxIntensity]"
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
        v-if="!queueHidden && !props.pure"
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
        class="pure-toggle"
        :active="props.pure"
        :aria-label="props.pure ? '退出纯享模式' : '进入纯享模式'"
        :title="props.pure ? '退出纯享模式 (Esc)' : '纯享模式：仅展示背景图与歌词，鼠标移动时浮现播放栏'"
        @click="$emit('pure')"
      >
        <Sparkles :size="18" />
      </UiButton>
      <UiButton
        v-if="!props.pure"
        variant="icon"
        size="md"
        class="expand"
        :aria-label="props.expanded ? '收起播放器' : '展开播放器'"
        :disabled="!current"
        @click="$emit('expand')"
      >
        <Minimize v-if="props.expanded" :size="19" /><Maximize v-else :size="19" />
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
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-pane-shadow);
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
  color: var(--fg-strong);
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
  color: var(--muted);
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
:global(html[data-wallpaper="active"]) .player-glow {
  display: none;
}
/* Floating auto-hiding dock mode inside Pure Mode ("纯享模式") */
.player.is-pure {
  position: fixed;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  width: min(980px, calc(100vw - 28px));
  z-index: 32;
  border-radius: 24px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: color-mix(in srgb, var(--glass-floating) 72%, transparent);
  -webkit-backdrop-filter: blur(26px) saturate(180%);
  backdrop-filter: blur(26px) saturate(180%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 20px 52px rgba(0, 0, 0, 0.36);
  opacity: 0;
  transform: translate(-50%, 20px);
  pointer-events: none;
  transition:
    opacity 240ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.player.is-pure.is-pure-visible {
  opacity: 1;
  transform: translate(-50%, 0);
  pointer-events: auto;
}
.player.is-pure .inline-queue {
  display: none !important;
}
.quality {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  padding: 1px 6px;
  margin-top: 1px;
  border-radius: 5px;
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
  font-size: 10px;
  letter-spacing: 0.02em;
  color: var(--metal);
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
  background: var(--accent);
  color: var(--accent-fg);
  border: 1px solid rgba(255, 255, 255, 0.26);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 5px 14px rgba(0, 0, 0, 0.2);
  transition:
    transform 140ms var(--ease-out),
    background-color 150ms ease,
    box-shadow 150ms ease;
}
.main-play .play-nudge {
  transform: translateX(1px);
}
.main-play:hover:not(:disabled) {
  background: var(--accent-hover);
  transform: scale(1.05);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.38),
    0 7px 18px rgba(0, 0, 0, 0.26);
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
  background: var(--glass-floating);
  -webkit-backdrop-filter: var(--glass-blur-heavy);
  backdrop-filter: var(--glass-blur-heavy);
  border: 1px solid var(--status-bad-border);
  box-shadow:
    var(--glass-shadow),
    var(--glass-specular);
  color: var(--status-bad-fg);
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
  background: var(--glass-floating);
  border-color: var(--status-ok-border);
  color: var(--status-ok-fg);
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
      .pure-toggle,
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
    background: linear-gradient(to right, var(--accent) var(--progress), var(--track-bg) var(--progress));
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
  .player.is-pure {
    left: 50%;
    bottom: max(12px, env(safe-area-inset-bottom));
    width: calc(100vw - 20px);
    border-radius: 20px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    padding: 8px 14px 10px;
  }
}
</style>
