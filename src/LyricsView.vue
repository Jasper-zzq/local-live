<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Crosshair, LoaderCircle, Music2, SlidersHorizontal, X } from "lucide-vue-next";
import LyricTools from "./LyricTools.vue";
import {
  activeLyric,
  current,
  duration,
  following,
  lyricCandidates,
  lyricError,
  lyricLines,
  lyricLoading,
  lyricTimed,
  roomTrack,
  seekLyric,
} from "./player";
import { trackKey } from "./library";
import { UiButton } from "./ui";

defineProps<{ compact?: boolean }>();
defineEmits<{ reload: [] }>();
const viewport = ref<HTMLElement>();
const manual = ref(false);
const settings = ref(false);
const roomConcealed = computed(() =>
  Boolean(following.value && (roomTrack.value?.hideLyrics || roomTrack.value?.hideTitle)),
);
const empty = computed(() =>
  !current.value
    ? "播放歌曲后查看歌词"
    : roomConcealed.value
      ? roomTrack.value?.hideTitle
        ? "房主已隐藏歌名与歌词"
        : "房主已隐藏歌词"
      : lyricError.value || "暂无歌词",
);
let frame = 0;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function center(smooth = true) {
  cancelAnimationFrame(frame);
  if (manual.value || settings.value || !lyricTimed.value) return;
  frame = requestAnimationFrame(() => {
    const el = viewport.value;
    if (!el || !el.clientHeight) return;
    const line = el.querySelector<HTMLElement>(".current-lyric");
    const top = line ? line.offsetTop - (el.clientHeight - line.offsetHeight) / 2 : 0;
    if (Math.abs(el.scrollTop - top) > 1)
      el.scrollTo({ top, behavior: smooth && !reducedMotion.matches ? "smooth" : "instant" });
  });
}
function browse() {
  if (!lyricTimed.value || manual.value) return;
  manual.value = true;
  cancelAnimationFrame(frame);
  // Leave wheel momentum and touch scrolling entirely to the browser.
}
function resume() {
  manual.value = false;
  center();
}
function jump(seconds: number) {
  if (following.value) return;
  seekLyric(seconds);
  resume();
}
function lyricTier(index: number) {
  if (!lyricTimed.value || activeLyric.value < 0 || manual.value) return "plain";
  const distance = Math.abs(index - activeLyric.value);
  if (distance === 0) return "active";
  if (distance === 1) return "near";
  return "far";
}
watch(activeLyric, () => center(), { flush: "post" });
watch([() => current.value && trackKey(current.value), lyricLines], () => {
  manual.value = false;
  if (viewport.value && !lyricTimed.value) viewport.value.scrollTop = 0;
  center(false);
}, { flush: "post" });
watch(viewport, (el, _, cleanup) => {
  if (!el) return;
  manual.value = false;
  const observer = new ResizeObserver(() => center(false));
  observer.observe(el);
  cleanup(() => observer.disconnect());
}, { flush: "post" });
watch(() => following.value?.id, () => { settings.value = false; });
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <section class="lyrics-view" :class="{ compact }">
    <header>
      <span>{{ settings ? "歌词设置" : lyricTimed ? "同步歌词" : "歌词" }}</span>
      <UiButton
        v-if="current && !roomConcealed"
        variant="ghost"
        size="sm"
        :active="settings"
        :aria-expanded="settings"
        @click="settings = !settings"
      >
        <X v-if="settings" :size="16" /><SlidersHorizontal v-else :size="15" />
        {{ settings ? "返回歌词" : "歌词设置" }}
      </UiButton>
    </header>
    <div v-if="settings && !roomConcealed" class="tools-scroll">
      <LyricTools :compact="compact" @applied="settings = false" />
      <UiButton
        v-if="current && !lyricLoading"
        variant="ghost"
        size="sm"
        @click="$emit('reload')"
      >
        重新获取歌词
      </UiButton>
    </div>
    <template v-else>
      <div
        class="scrolling-lyrics"
        :class="{ timed: lyricTimed }"
        tabindex="0"
        aria-label="滚动歌词"
        ref="viewport"
        @wheel.passive="browse"
        @touchmove.passive="browse"
        @pointerdown.self="browse"
        @keydown.up="browse"
        @keydown.down="browse"
        @keydown.page-down="browse"
        @keydown.page-up="browse"
        @keydown.home="browse"
        @keydown.end="browse"
      >
        <div v-if="!lyricLines.length" class="lyric-empty">
          <template v-if="lyricLoading && !lyricCandidates.length"><LoaderCircle class="spin" :size="24" />正在获取歌词</template>
          <template v-else>
            <Music2 :size="27" /><span>{{ lyricCandidates.length ? '找到 ' + lyricCandidates.length + ' 个歌词版本' : empty }}</span>
            <div v-if="current && !roomConcealed" class="button-row">
              <UiButton v-if="!lyricLoading" size="sm" @click="$emit('reload')">重试</UiButton>
              <UiButton variant="primary" size="sm" @click="settings = true">匹配歌词</UiButton>
            </div>
          </template>
        </div>
        <button
          v-for="(line, i) in lyricLines"
          :key="i"
          class="lyric-line"
          v-memo="[line, lyricTier(i), !!following, !!duration]"
          :aria-current="i === activeLyric ? 'true' : undefined"
          :class="{
            'current-lyric': i === activeLyric,
            'near-lyric': lyricTier(i) === 'near',
            'far-lyric': lyricTier(i) === 'far',
          }"
          :disabled="!!following || line.time < 0 || !duration"
          @click="jump(line.time)"
        >
          {{ line.text || "♪" }}
        </button>
      </div>
      <UiButton v-if="manual" pill size="sm" class="resume" @click="resume">
        <Crosshair :size="15" />回到当前句
      </UiButton>
    </template>
  </section>
</template>

<style scoped>
.lyrics-view {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: min(75%, 680px);
}
.compact {
  padding: 0 16px;
  height: auto;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 48px;
  color: var(--muted);
  font-size: 13px;
}
header button {
  color: inherit;
  min-height: 40px;
}
.tools-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 6px 16px 0;
}
.scrolling-lyrics {
  position: relative;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
  padding: 0 8px;
  overflow-anchor: none;
  scrollbar-gutter: stable;
}
.scrolling-lyrics.timed {
  mask-image: linear-gradient(transparent, black 12% 88%, transparent);
}
.scrolling-lyrics.timed::before,
.scrolling-lyrics.timed::after {
  content: "";
  display: block;
  height: 50%;
}

.scrolling-lyrics .lyric-line {
  display: block;
  border: 0;
  width: 100%;
  padding: 13px 10px;
  border-radius: 12px;
  background: none;
  font-size: clamp(20px, 1.85vw, 29px);
  line-height: 1.5;
  letter-spacing: -0.015em;
  text-align: left;
  color: color-mix(in srgb, var(--fg) 70%, transparent);
  overflow-wrap: anywhere;
  font-weight: 600;
  transform-origin: left center;
  transition:
    color 220ms var(--ease-out),
    transform 240ms var(--ease-out),
    background-color 150ms ease;
}
.scrolling-lyrics.timed .lyric-line {
  width: 95%;
}
.scrolling-lyrics .lyric-line.near-lyric {
  color: color-mix(in srgb, var(--fg) 54%, transparent);
}
.scrolling-lyrics .lyric-line.far-lyric {
  color: color-mix(in srgb, var(--fg) 28%, transparent);
}
.scrolling-lyrics:hover .lyric-line:not(.current-lyric),
.scrolling-lyrics .lyric-line:focus-visible:not(.current-lyric) {
  color: color-mix(in srgb, var(--fg) 78%, transparent);
}
.scrolling-lyrics button:disabled {
  cursor: default;
}
.scrolling-lyrics .lyric-line.current-lyric {
  color: var(--fg-strong);
  font-weight: 700;
  transform: scale(1.045);
}
.scrolling-lyrics button:hover:enabled {
  color: var(--fg-strong);
  background: var(--glass-control);
}
.compact .scrolling-lyrics .lyric-line {
  font-size: 15.5px;
  padding: 9px 8px;
  font-weight: 540;
}
.compact .scrolling-lyrics .lyric-line.far-lyric {
  color: color-mix(in srgb, var(--fg) 42%, transparent);
}
.compact .scrolling-lyrics .lyric-line.current-lyric {
  color: var(--accent);
  font-weight: 650;
  text-shadow: none;
}
.lyric-empty {
  display: flex;
  height: 100%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  text-align: center;
}
.resume {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  box-shadow: var(--glass-shadow-sm);
}
.resume:active:not(:disabled) {
  transform: translateX(-50%) scale(0.97);
}
@media (max-width: 760px) {
  .lyrics-view {
    height: auto;
  }
  header {
    min-height: 40px;
  }
  .scrolling-lyrics .lyric-line {
    text-align: center;
    margin-inline: auto;
    transform-origin: center;
    padding: 8px 6px;
    font-size: 16.5px;
    line-height: 1.55;
  }
  .scrolling-lyrics .lyric-line.current-lyric {
    transform: scale(1.025);
  }
}
</style>
