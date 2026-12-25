<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  Crosshair,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Music2,
  RefreshCw,
  X,
} from "lucide-vue-next";
import {
  activeLyric,
  current,
  duration,
  following,
  lyricError,
  lyricLines,
  lyricLoading,
  lyricTimed,
  roomTrack,
  seekLyric,
} from "./player";
import { trackKey } from "./library";
import { artwork, displayTitle } from "./presentation";
import { hasActiveWallpaper } from "./theme";
import { UiButton } from "./ui";

type PureGlassStyle = "frost" | "smoke" | "clear";

const PURE_GLASS_STORAGE_KEY = "music-web:pure-lyric-glass";

const props = defineProps<{
  controlsVisible: boolean;
  canFullScreen?: boolean;
  fullScreen?: boolean;
}>();

const emit = defineEmits<{
  exit: [];
  reload: [];
  toggleFullScreen: [];
  hudHover: [hovering: boolean];
  stageTap: [];
}>();

function readStoredGlassStyle(): PureGlassStyle {
  if (typeof localStorage === "undefined") return "frost";
  try {
    const raw = localStorage.getItem(PURE_GLASS_STORAGE_KEY);
    if (raw === "smoke" || raw === "clear" || raw === "frost") return raw;
  } catch {
    /* Ignore storage access errors. */
  }
  return "frost";
}

const glassStyle = ref<PureGlassStyle>(readStoredGlassStyle());

function setGlassStyle(next: PureGlassStyle) {
  glassStyle.value = next;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(PURE_GLASS_STORAGE_KEY, next);
    } catch {
      /* Ignore storage quota errors. */
    }
  }
}

const glassOptions: readonly { id: PureGlassStyle; label: string; title: string }[] = [
  { id: "frost", label: "浅雾", title: "对照透明浅色毛玻璃衬底（深浅背景皆清晰）" },
  { id: "smoke", label: "暗玻", title: "柔焦深色高斯模糊衬底" },
  { id: "clear", label: "净透", title: "无框悬浮光学字影歌词" },
];

const fallbackCoverStyle = computed(() => {
  if (hasActiveWallpaper.value) return undefined;
  const cover = current.value ? artwork(current.value) : "";
  return cover ? { backgroundImage: `url(${JSON.stringify(cover)})` } : undefined;
});

const viewport = ref<HTMLElement>();
const manual = ref(false);
let frame = 0;
const reducedMotion =
  typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

const roomConcealed = computed(() =>
  Boolean(following.value && (roomTrack.value?.hideLyrics || roomTrack.value?.hideTitle)),
);

const titleText = computed(() => {
  if (roomConcealed.value && roomTrack.value?.hideTitle) return "神秘曲目 · 猜歌中";
  if (current.value) return displayTitle(current.value.title);
  if (following.value) return `正在跟听 · ${following.value.name}`;
  return "纯享模式";
});

const subtitleText = computed(() => {
  if (roomConcealed.value && roomTrack.value?.hideTitle) return following.value?.name || "";
  if (current.value?.artist) {
    return current.value.album
      ? `${current.value.artist} · ${current.value.album}`
      : current.value.artist;
  }
  return following.value ? `演播厅 · ${following.value.name}` : "播放一首音乐开启沉浸歌词";
});

const emptyText = computed(() =>
  !current.value
    ? "暂未播放歌曲，选择音乐后在此沉浸展示同步歌词"
    : roomConcealed.value
      ? roomTrack.value?.hideTitle
        ? "房主已隐藏歌名与歌词"
        : "房主已隐藏歌词"
      : lyricError.value || "当前曲目暂无歌词",
);

function center(smooth = true) {
  cancelAnimationFrame(frame);
  if (manual.value || !lyricTimed.value) return;
  frame = requestAnimationFrame(() => {
    const el = viewport.value;
    if (!el || !el.clientHeight) return;
    const line = el.querySelector<HTMLElement>(".is-current");
    const top = line ? line.offsetTop - (el.clientHeight - line.offsetHeight) / 2 : 0;
    if (Math.abs(el.scrollTop - top) > 1) {
      el.scrollTo({
        top,
        behavior: smooth && !reducedMotion?.matches ? "smooth" : "instant",
      });
    }
  });
}

function browse() {
  if (!lyricTimed.value || manual.value) return;
  manual.value = true;
  cancelAnimationFrame(frame);
}

function resume() {
  manual.value = false;
  center();
}

function jump(seconds: number) {
  if (following.value || seconds < 0 || !duration.value) return;
  seekLyric(seconds);
  resume();
}

function lyricTier(index: number) {
  if (!lyricTimed.value || activeLyric.value < 0 || manual.value) return "plain";
  const distance = Math.abs(index - activeLyric.value);
  if (distance === 0) return "active";
  if (distance === 1) return "near";
  if (distance === 2) return "mid";
  return "far";
}

function onStageClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  if (target.closest("button, a, input, .pure-top-hud")) return;
  emit("stageTap");
}

watch(activeLyric, () => center(), { flush: "post" });
watch(
  [() => current.value && trackKey(current.value), lyricLines],
  () => {
    manual.value = false;
    if (viewport.value && !lyricTimed.value) viewport.value.scrollTop = 0;
    center(false);
  },
  { flush: "post" },
);
watch(
  viewport,
  (el, _, cleanup) => {
    if (!el) return;
    manual.value = false;
    const observer = new ResizeObserver(() => center(false));
    observer.observe(el);
    cleanup(() => observer.disconnect());
  },
  { flush: "post" },
);
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <section
    class="pure-stage"
    :class="[
      `glass-${glassStyle}`,
      {
        'controls-hidden': !props.controlsVisible,
        'has-wallpaper': hasActiveWallpaper,
      },
    ]"
    aria-label="纯享模式"
    @click="onStageClick"
  >
    <!-- Fallback ambient cover stage ONLY when user hasn't set a custom or followed wallpaper image -->
    <div v-if="!hasActiveWallpaper" class="pure-fallback-bg" aria-hidden="true">
      <div v-if="fallbackCoverStyle" class="pure-fallback-bg__cover" :style="fallbackCoverStyle"></div>
      <div class="pure-fallback-bg__veil"></div>
    </div>

    <!-- Auto-hiding top-right floating capsule (hidden by default, shown on mouse move) -->
    <header
      class="pure-top-hud"
      :class="{ 'is-visible': props.controlsVisible }"
      @pointerenter="emit('hudHover', true)"
      @pointerleave="emit('hudHover', false)"
    >
      <div class="pure-glass-switcher" role="radiogroup" aria-label="歌词衬底样式">
        <button
          v-for="opt in glassOptions"
          :key="opt.id"
          type="button"
          role="radio"
          class="pure-glass-chip"
          :class="{ 'is-active': glassStyle === opt.id }"
          :aria-checked="glassStyle === opt.id"
          :title="opt.title"
          @click.stop="setGlassStyle(opt.id)"
        >
          {{ opt.label }}
        </button>
      </div>

      <button
        v-if="props.canFullScreen"
        type="button"
        class="pure-hud-btn"
        :aria-label="props.fullScreen ? '退出全屏' : '全屏显示'"
        :title="props.fullScreen ? '退出全屏' : '全屏显示'"
        @click.stop="emit('toggleFullScreen')"
      >
        <Minimize2 v-if="props.fullScreen" :size="15" />
        <Maximize2 v-else :size="15" />
      </button>

      <button
        type="button"
        class="pure-hud-btn pure-hud-exit"
        aria-label="退出纯享模式"
        title="退出纯享模式 (Esc)"
        @click.stop="emit('exit')"
      >
        <X :size="15" />
        <span>退出纯享</span>
      </button>
    </header>

    <!-- Centered Contrasting Frosted Glass Lyrics Stage -->
    <div class="pure-lyrics-card">
      <div class="pure-track-caption">
        <strong class="truncate" :title="titleText">{{ titleText }}</strong>
        <small v-if="subtitleText" class="truncate">{{ subtitleText }}</small>
      </div>

      <div
        ref="viewport"
        class="pure-lyrics-scroll"
        :class="{ timed: lyricTimed }"
        tabindex="0"
        aria-label="纯享滚动歌词"
        @wheel.passive="browse"
        @touchmove.passive="browse"
        @pointerdown.self="browse"
        @keydown.up="browse"
        @keydown.down="browse"
      >
        <div v-if="!lyricLines.length" class="pure-lyrics-empty">
          <template v-if="lyricLoading">
            <LoaderCircle class="spin" :size="24" />
            <span>正在匹配同步歌词…</span>
          </template>
          <template v-else>
            <Music2 :size="26" />
            <span>{{ emptyText }}</span>
            <UiButton
              v-if="current && !roomConcealed && !lyricLoading"
              size="xs"
              variant="subtle"
              class="pure-retry-btn"
              @click.stop="emit('reload')"
            >
              <RefreshCw :size="13" />重新获取歌词
            </UiButton>
          </template>
        </div>

        <button
          v-for="(line, i) in lyricLines"
          :key="i"
          type="button"
          class="pure-lyric-line"
          v-memo="[line, lyricTier(i), !!following, !!duration]"
          :aria-current="i === activeLyric ? 'true' : undefined"
          :class="{
            'is-current': i === activeLyric,
            'is-near': lyricTier(i) === 'near',
            'is-mid': lyricTier(i) === 'mid',
            'is-far': lyricTier(i) === 'far',
          }"
          :disabled="!!following || line.time < 0 || !duration"
          @click.stop="jump(line.time)"
        >
          {{ line.text || "♪" }}
        </button>
      </div>

      <button
        v-if="manual"
        type="button"
        class="pure-resume-pill"
        @click.stop="resume"
      >
        <Crosshair :size="14" />回到当前句
      </button>
    </div>
  </section>
</template>

<style scoped>
.pure-stage {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: clamp(56px, 8vh, 88px) clamp(16px, 4vw, 48px) clamp(92px, 13vh, 126px);
  overflow: hidden;
  background: transparent;
  isolation: isolate;
}

.pure-stage.controls-hidden {
  cursor: none;
}

.pure-stage.controls-hidden .pure-lyric-line:not(:disabled) {
  cursor: none;
}

/* Fallback ambient backdrop ONLY when no custom/followed wallpaper is active */
.pure-fallback-bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  background: var(--bg-canvas);
  pointer-events: none;
}

.pure-fallback-bg__cover {
  position: absolute;
  inset: -14%;
  background: center / cover no-repeat;
  filter: blur(56px) saturate(150%);
  opacity: 0.62;
  transform: scale(1.06);
}

.pure-fallback-bg__veil {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at 50% 45%,
    rgba(12, 15, 24, 0.16) 0%,
    rgba(8, 10, 18, 0.52) 100%
  );
}

/* Auto-hiding Top-Right Floating Capsule */
.pure-top-hud {
  position: fixed;
  top: max(16px, env(safe-area-inset-top));
  right: max(18px, env(safe-area-inset-right));
  z-index: 32;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border-radius: 999px;
  background: rgba(18, 22, 32, 0.56);
  -webkit-backdrop-filter: blur(22px) saturate(170%);
  backdrop-filter: blur(22px) saturate(170%);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 12px 32px rgba(0, 0, 0, 0.32);
  opacity: 0;
  transform: translateY(-12px);
  pointer-events: none;
  transition:
    opacity 240ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pure-top-hud.is-visible {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}

.pure-glass-switcher {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
}

.pure-glass-chip {
  border: 0;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  background: transparent;
  color: rgba(241, 245, 249, 0.78);
  font-size: 12px;
  font-weight: 560;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}

.pure-glass-chip:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.12);
}

.pure-glass-chip.is-active {
  background: rgba(255, 255, 255, 0.92);
  color: #0f172a;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.pure-hud-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.1);
  color: #f8fafc;
  font-size: 12.5px;
  font-weight: 560;
}

.pure-hud-btn:hover {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.3);
}

/* Centered Lyrics Stage Card */
.pure-lyrics-card {
  position: relative;
  width: min(760px, 100%);
  height: min(64vh, 540px);
  height: min(64dvh, 540px);
  display: flex;
  flex-direction: column;
  padding: clamp(18px, 2.6vh, 28px) clamp(18px, 3vw, 38px);
  border-radius: 28px;
  transition:
    background 260ms ease,
    border-color 260ms ease,
    box-shadow 260ms ease;
}

/* Style 1 (Default): Contrasting Translucent Light Frost + Gaussian Blur ("浅雾") */
.pure-stage.glass-frost .pure-lyrics-card {
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.5) 0%,
    rgba(244, 247, 253, 0.38) 100%
  );
  -webkit-backdrop-filter: blur(24px) saturate(155%);
  backdrop-filter: blur(24px) saturate(155%);
  border: 1px solid rgba(255, 255, 255, 0.58);
  box-shadow:
    inset 0 1.5px 0 rgba(255, 255, 255, 0.82),
    0 24px 64px rgba(8, 12, 22, 0.22);
  --pure-ink-strong: #090e1a;
  --pure-ink-near: rgba(15, 23, 42, 0.64);
  --pure-ink-mid: rgba(15, 23, 42, 0.44);
  --pure-ink-far: rgba(15, 23, 42, 0.28);
  --pure-ink-plain: rgba(15, 23, 42, 0.76);
  --pure-ink-muted: rgba(30, 41, 59, 0.66);
  --pure-line-hover: rgba(255, 255, 255, 0.34);
  --pure-active-shadow: 0 1px 14px rgba(255, 255, 255, 0.72);
  --pure-divider: rgba(15, 23, 42, 0.08);
}

/* Style 2: Smoked Dark Frosted Gaussian Blur ("暗玻") */
.pure-stage.glass-smoke .pure-lyrics-card {
  background: linear-gradient(
    180deg,
    rgba(15, 19, 30, 0.46) 0%,
    rgba(10, 13, 22, 0.36) 100%
  );
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 24px 64px rgba(4, 6, 14, 0.38);
  --pure-ink-strong: #ffffff;
  --pure-ink-near: rgba(248, 250, 252, 0.66);
  --pure-ink-mid: rgba(248, 250, 252, 0.44);
  --pure-ink-far: rgba(248, 250, 252, 0.26);
  --pure-ink-plain: rgba(248, 250, 252, 0.82);
  --pure-ink-muted: rgba(226, 232, 240, 0.7);
  --pure-line-hover: rgba(255, 255, 255, 0.08);
  --pure-active-shadow: 0 2px 18px rgba(0, 0, 0, 0.45);
  --pure-divider: rgba(255, 255, 255, 0.1);
}

/* Style 3: Frameless Floating Optical Halo Lyrics ("净透") */
.pure-stage.glass-clear .pure-lyrics-card {
  background: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  border: 1px solid transparent;
  box-shadow: none;
  --pure-ink-strong: #ffffff;
  --pure-ink-near: rgba(255, 255, 255, 0.76);
  --pure-ink-mid: rgba(255, 255, 255, 0.54);
  --pure-ink-far: rgba(255, 255, 255, 0.36);
  --pure-ink-plain: rgba(255, 255, 255, 0.9);
  --pure-ink-muted: rgba(255, 255, 255, 0.82);
  --pure-line-hover: rgba(255, 255, 255, 0.1);
  --pure-active-shadow: 0 2px 18px rgba(0, 0, 0, 0.78), 0 1px 3px rgba(0, 0, 0, 0.9);
  --pure-divider: transparent;
}

.pure-stage.glass-clear :is(.pure-track-caption, .pure-lyric-line, .pure-lyrics-empty) {
  text-shadow:
    0 2px 16px rgba(0, 0, 0, 0.72),
    0 1px 3px rgba(0, 0, 0, 0.86);
}

.pure-track-caption {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding-bottom: 12px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--pure-divider);
  text-align: center;
}

.pure-track-caption strong {
  max-width: 100%;
  font-size: clamp(15px, 1.35vw, 18px);
  font-weight: 660;
  letter-spacing: -0.01em;
  color: var(--pure-ink-strong);
}

.pure-track-caption small {
  max-width: 100%;
  font-size: 12.5px;
  color: var(--pure-ink-muted);
}

.pure-lyrics-scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 6px;
  overflow-anchor: none;
  scrollbar-width: none;
}

.pure-lyrics-scroll::-webkit-scrollbar {
  display: none;
}

.pure-lyrics-scroll:focus-visible {
  outline: none;
}

.pure-lyrics-scroll.timed {
  mask-image: linear-gradient(transparent 0%, black 14% 86%, transparent 100%);
  -webkit-mask-image: linear-gradient(transparent 0%, black 14% 86%, transparent 100%);
}

.pure-lyrics-scroll.timed::before,
.pure-lyrics-scroll.timed::after {
  content: "";
  display: block;
  height: 46%;
}

.pure-lyric-line {
  display: block;
  width: 100%;
  border: 0;
  margin: 0 auto;
  padding: 12px 14px;
  border-radius: 14px;
  background: transparent;
  text-align: center;
  font-size: clamp(19px, 2vw, 28px);
  font-weight: 620;
  line-height: 1.52;
  letter-spacing: -0.015em;
  color: var(--pure-ink-plain);
  overflow-wrap: anywhere;
  transform-origin: center center;
  transition:
    color 240ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    opacity 240ms ease;
}

.pure-lyric-line:disabled {
  opacity: 1;
  cursor: default;
}

.pure-lyric-line.is-near {
  color: var(--pure-ink-near);
}

.pure-lyric-line.is-mid {
  color: var(--pure-ink-mid);
}

.pure-lyric-line.is-far {
  color: var(--pure-ink-far);
}

.pure-lyric-line.is-current {
  color: var(--pure-ink-strong);
  font-weight: 740;
  transform: scale(1.055);
  text-shadow: var(--pure-active-shadow);
}

.pure-lyric-line:not(:disabled):hover {
  background: var(--pure-line-hover);
  color: var(--pure-ink-strong);
}

.pure-lyrics-empty {
  height: 100%;
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  text-align: center;
  color: var(--pure-ink-muted);
  font-size: 14px;
}

.pure-retry-btn {
  margin-top: 4px;
}

.pure-resume-pill {
  position: absolute;
  right: 20px;
  bottom: 18px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.36);
  background: rgba(15, 23, 42, 0.72);
  -webkit-backdrop-filter: blur(14px);
  backdrop-filter: blur(14px);
  color: #ffffff;
  font-size: 12px;
  font-weight: 560;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.26);
}

.pure-resume-pill:hover {
  background: rgba(15, 23, 42, 0.88);
}

@media (max-width: 760px) {
  .pure-stage {
    padding: calc(max(12px, env(safe-area-inset-top)) + 48px) 14px
      calc(max(12px, env(safe-area-inset-bottom)) + 116px);
  }

  .pure-top-hud {
    top: max(10px, env(safe-area-inset-top));
    right: 12px;
    left: 12px;
    justify-content: space-between;
  }

  .pure-lyrics-card {
    height: min(62dvh, 480px);
    padding: 16px 14px;
    border-radius: 22px;
  }

  .pure-lyric-line {
    padding: 10px 8px;
    font-size: clamp(17px, 4.8vw, 22px);
  }
}
</style>
