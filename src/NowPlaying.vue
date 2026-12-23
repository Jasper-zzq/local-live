<script setup lang="ts">
import { computed } from "vue";
import { Heart, LoaderCircle, RefreshCw } from "lucide-vue-next";
import { current, following, playing } from "./player";
import { checkingLike, liked, toggleLike } from "./store";
import TrackCover from "./TrackCover.vue";
import LyricsView from "./LyricsView.vue";
import { artwork, displayTitle } from "./presentation";
import type { Provider } from "./types";
import { UiButton } from "./ui";
defineProps<{ provider?: Provider }>();
defineEmits<{ refresh: []; reload: [] }>();
const background = computed(() =>
  current.value && artwork(current.value)
    ? { backgroundImage: "url(" + JSON.stringify(artwork(current.value)) + ")" }
    : {},
);
</script>
<template>
  <section class="now-playing-view">
    <div class="cover-stage" aria-hidden="true">
      <div class="cover-backdrop cover-backdrop--a" :style="background"></div>
      <div class="cover-backdrop cover-backdrop--b" :style="background"></div>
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
          v-if="current && !following && current.source !== 'request'"
          variant="icon"
          size="lg"
          :class="{ loved: liked(current) }"
          :disabled="checkingLike(current)"
          :aria-label="liked(current) ? '取消喜欢当前歌曲' : '喜欢当前歌曲'"
          :active="liked(current)"
          @click="toggleLike(current)"
        >
          <LoaderCircle v-if="checkingLike(current)" class="spin" :size="20" /><Heart
            v-else
            :size="22"
            :fill="liked(current) ? 'currentColor' : 'none'"
          />
        </UiButton>
      </div>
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
  background: #0c0e14;
  min-height: 0;
  display: flex;
  align-items: center;
  gap: clamp(32px, 5.2vw, 104px);
  padding: 0 clamp(30px, 5vw, 96px);
}
.cover-stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: -1;
  pointer-events: none;
}
.cover-backdrop {
  position: absolute;
  inset: -18%;
  background: center / cover no-repeat;
  filter: blur(74px) saturate(1.65);
  will-change: transform;
  transition: background-image 500ms ease;
}
.cover-backdrop--a {
  opacity: 0.44;
  animation: ambient-drift-a 26s ease-in-out infinite alternate;
}
.cover-backdrop--b {
  opacity: 0.28;
  transform: scale(1.18) rotate(12deg);
  animation: ambient-drift-b 32s ease-in-out infinite alternate;
}
.cover-vignette {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 26% 46%, rgba(12, 14, 20, 0.26) 0%, rgba(9, 10, 15, 0.78) 100%),
    linear-gradient(180deg, rgba(10, 12, 16, 0.35) 0%, rgba(10, 12, 16, 0.65) 100%);
}
@keyframes ambient-drift-a {
  from {
    transform: translate3d(-2%, -2%, 0) scale(1.08);
  }
  to {
    transform: translate3d(3%, 2%, 0) scale(1.18);
  }
}
@keyframes ambient-drift-b {
  from {
    transform: translate3d(3%, -3%, 0) scale(1.2) rotate(8deg);
  }
  to {
    transform: translate3d(-3%, 3%, 0) scale(1.12) rotate(-6deg);
  }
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
    0 20px 48px rgba(0, 0, 0, 0.46),
    0 0 0 1px rgba(255, 255, 255, 0.1);
  transition:
    transform 420ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    box-shadow 420ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}
.record-info .record-cover.is-playing {
  transform: scale(1);
  box-shadow:
    0 34px 80px rgba(0, 0, 0, 0.62),
    0 0 0 1px rgba(255, 255, 255, 0.14);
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
  color: #d1cecc;
  margin-top: 6px;
}
.provider-info {
  margin-top: 8px;
  color: #bcbdbf;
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
  .provider-info {
    margin: 0;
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
