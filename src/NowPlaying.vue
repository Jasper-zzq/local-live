<script setup lang="ts">
import { computed } from "vue";
import { Heart, LoaderCircle, RefreshCw, Sparkles } from "lucide-vue-next";
import { current, playing } from "./player";
import {
  canLikeCurrent,
  isCurrentCheckingLike,
  isCurrentLiked,
  toggleCurrentLike,
} from "./current-like";
import TrackCover from "./TrackCover.vue";
import LyricsView from "./LyricsView.vue";
import AudioFxPopover from "./AudioFxPopover.vue";
import { artwork, displayTitle } from "./presentation";
import { hasActiveWallpaper } from "./theme";
import type { Provider } from "./types";
import { UiButton } from "./ui";
defineProps<{ provider?: Provider }>();
defineEmits<{ refresh: []; reload: []; pure: [] }>();
const background = computed(() =>
  !hasActiveWallpaper.value && current.value && artwork(current.value)
    ? { backgroundImage: "url(" + JSON.stringify(artwork(current.value)) + ")" }
    : {},
);
</script>
<template>
  <section class="now-playing-view" :class="{ 'has-wallpaper': hasActiveWallpaper }">
    <div v-if="!hasActiveWallpaper" class="cover-stage" aria-hidden="true">
      <div class="cover-backdrop" :style="background"></div>
      <div class="cover-vignette"></div>
    </div>
    <div class="record-info">
      <TrackCover :track="current" class="record-cover" :class="{ 'is-playing': playing }" />
      <div class="record-meta">
        <div>
          <h1 :title="current?.title" class="truncate">{{ current ? displayTitle(current.title) : "等待房主播放" }}</h1>
          <p class="truncate">
            {{ current?.artist }}<span v-if="current?.album"> · {{ current.album }}</span>
          </p>
        </div>
        <UiButton
          v-if="canLikeCurrent"
          variant="icon"
          size="lg"
          :class="{ loved: isCurrentLiked }"
          :disabled="isCurrentCheckingLike"
          :aria-label="isCurrentLiked ? '取消喜欢当前歌曲' : '加入我喜欢的音乐'"
          :title="isCurrentLiked ? '取消喜欢' : '加入我喜欢的音乐'"
          :active="isCurrentLiked"
          @click="toggleCurrentLike()"
        >
          <LoaderCircle v-if="isCurrentCheckingLike" class="spin" :size="20" /><Heart
            v-else
            :size="22"
            :fill="isCurrentLiked ? 'currentColor' : 'none'"
          />
        </UiButton>
      </div>
      <div class="stage-tools">
        <div v-if="provider" class="provider-info">
          <small
            class="truncate"
            :title="
              [provider.pluginName, provider.playbackService, provider.activities.play?.message].join(
                ' · ',
              )
            "
          >
            {{ provider.name }} · {{ provider.playbackService }}
          </small>
          <UiButton
            v-if="provider.capabilities.includes('getMusicInfo')"
            variant="icon"
            size="sm"
            aria-label="更新歌曲信息"
            @click="$emit('refresh')"
          >
            <RefreshCw :size="15" />
          </UiButton>
        </div>
        <div class="stage-fx-desktop">
          <UiButton
            variant="subtle"
            size="sm"
            class="pure-mode-trigger"
            title="进入纯享模式：仅展示背景图与歌词，播放控件随鼠标移动浮现"
            @click="$emit('pure')"
          >
            <Sparkles :size="14" />纯享模式
          </UiButton>
          <AudioFxPopover variant="stage" />
        </div>
      </div>
    </div>
    <LyricsView @reload="$emit('reload')" />
  </section>
</template>
<style scoped>
.now-playing-view {
  flex: 1;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background: var(--bg);
  min-height: 0;
  display: flex;
  align-items: center;
  gap: clamp(32px, 5.2vw, 104px);
  padding: 0 clamp(30px, 5vw, 96px);
}
.now-playing-view.has-wallpaper {
  background: transparent;
}
.now-playing-view.has-wallpaper .record-meta h1,
.now-playing-view.has-wallpaper .record-meta p,
.now-playing-view.has-wallpaper .provider-info {
  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.28);
}
:global(html[data-theme-mode="light"]) .now-playing-view.has-wallpaper .record-meta h1,
:global(html[data-theme-mode="light"]) .now-playing-view.has-wallpaper .record-meta p,
:global(html[data-theme-mode="light"]) .now-playing-view.has-wallpaper .provider-info {
  text-shadow: 0 1px 12px rgba(255, 255, 255, 0.65);
}
.now-playing-view.has-wallpaper :deep(.lyrics-view) {
  padding: 10px 18px 14px;
  border-radius: 22px;
  background: color-mix(in srgb, var(--panel) 44%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
  backdrop-filter: blur(18px) saturate(150%);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
}
.cover-stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  contain: strict;
  z-index: -1;
  pointer-events: none;
}
.cover-backdrop {
  position: absolute;
  inset: -10%;
  background: center / cover no-repeat;
  filter: blur(68px) saturate(1.22);
  opacity: 0.34;
  transform: translateZ(0);
}
.cover-vignette {
  position: absolute;
  inset: 0;
  background: var(--stage-vignette);
}
.record-info {
  width: min(42%, 47vh, 430px);
  width: min(42%, 47dvh, 430px);
}
.record-info .record-cover {
  width: 100%;
  border-radius: 18px;
  transform: scale(0.95);
  box-shadow:
    var(--glass-shadow),
    0 0 0 1px var(--glass-border);
  transition:
    transform 420ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    box-shadow 420ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}
.record-info .record-cover.is-playing {
  transform: scale(1);
  box-shadow:
    var(--glass-shadow),
    0 0 0 1px var(--glass-border-strong);
}
.record-meta,
.provider-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.record-meta {
  margin-top: 24px;
}
.record-meta > div {
  min-width: 0;
}
.record-meta h1 {
  font-size: clamp(20px, 2vw, 32px);
}
.record-meta p {
  color: var(--metal);
  margin-top: 6px;
}
.stage-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-top: 10px;
}
.provider-info {
  min-width: 0;
  color: var(--muted);
}
.stage-fx-desktop {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
@media (max-width: 760px) {
  .now-playing-view {
    flex-direction: column;
    align-items: stretch;
    padding: 10px 18px 0;
    gap: 4px;
  }
  .record-info {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    width: 100%;
    gap: 2px 12px;
    align-items: center;
  }
  .record-info .record-cover,
  .record-info .record-cover.is-playing {
    width: clamp(60px, 9.5vh, 82px);
    width: clamp(60px, 9.5dvh, 82px);
    border-radius: 13px;
    transform: none;
    grid-row: 1/3;
  }
  .record-meta,
  .stage-tools,
  .provider-info {
    margin: 0;
  }
  .stage-fx-desktop {
    display: none;
  }
  .record-meta h1 {
    font-size: 17.5px;
    line-height: 1.3;
  }
  .record-meta p {
    font-size: 12.5px;
    margin-top: 3px;
  }
  .provider-info {
    font-size: 11.5px;
  }
  .now-playing-view.has-wallpaper :deep(.lyrics-view) {
    margin-bottom: 8px;
    padding: 6px 12px 10px;
    border-radius: 16px;
  }
}
@media (max-height: 475px) {
  .record-info {
    display: none;
  }
  .now-playing-view {
    padding-top: 0;
  }
}
</style>
