<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  AudioWaveform,
  Bird,
  Cat,
  Crown,
  Disc3,
  Feather,
  Fish,
  Guitar,
  Headphones,
  MicVocal,
  Rabbit,
  Sparkles,
  Star,
} from "lucide-vue-next";
import { normalizeAvatarIndex, presetAvatars } from "../shared/avatars";
import { listeningChapter, listeningTierTint } from "../shared/listening";
import {
  closeAvatarHoverImmediate,
  openAvatarLightbox,
  resolveLiveAvatarMedia,
  scheduleCloseAvatarHover,
  scheduleOpenAvatarHover,
  type AvatarSubject,
} from "./avatar-inspector";

const props = withDefaults(
  defineProps<{
    avatar?: number;
    src?: string;
    size?: "sm" | "md" | "chat" | "lg" | "xl";
    user?: AvatarSubject | null;
    level?: number;
    playing?: boolean;
    showEq?: boolean;
    decorated?: boolean;
    previewable?: boolean;
  }>(),
  {
    avatar: 0,
    src: undefined,
    size: "md",
    user: null,
    level: undefined,
    playing: undefined,
    showEq: true,
    decorated: true,
    previewable: true,
  },
);

const icons = [
  Disc3,
  Headphones,
  Cat,
  MicVocal,
  AudioWaveform,
  Bird,
  Guitar,
  Rabbit,
  Fish,
  Sparkles,
] as const;

const rootEl = ref<HTMLElement | null>(null);

const liveMedia = computed(() =>
  resolveLiveAvatarMedia(props.user, props.avatar, props.src),
);
const idx = computed(() => normalizeAvatarIndex(liveMedia.value.avatar));
const effectiveSrc = computed(() => liveMedia.value.src);
const effectiveLevel = computed(() => {
  const raw = props.level ?? liveMedia.value.level;
  return typeof raw === "number" && Number.isFinite(raw) ? Math.max(1, Math.floor(raw)) : 0;
});
const isPlaying = computed(() =>
  typeof props.playing === "boolean" ? props.playing : liveMedia.value.playing,
);
const chapter = computed(() => (effectiveLevel.value > 0 ? listeningChapter(effectiveLevel.value) : 1));
const tierTint = computed(() => (effectiveLevel.value > 0 ? listeningTierTint(effectiveLevel.value) : "#93c5fd"));
const hasRing = computed(() => Boolean(props.decorated && (effectiveLevel.value >= 16 || isPlaying.value)));
const hasCrown = computed(() => Boolean(props.decorated && chapter.value >= 3));
const hasEqBadge = computed(() => Boolean(isPlaying.value && props.showEq));
const crownIcon = computed(() =>
  chapter.value >= 5 ? Crown : chapter.value === 4 ? Feather : Star,
);
const crownIconSize = computed(() =>
  props.size === "sm"
    ? 7.5
    : props.size === "md"
      ? 9
      : props.size === "xl"
        ? 12
        : 10,
);

const preset = computed(() => presetAvatars[idx.value]);
const icon = computed(() => icons[idx.value]);
const iconSize = computed(() =>
  props.size === "sm"
    ? 15
    : props.size === "chat"
      ? 21
      : props.size === "lg"
        ? 22
        : props.size === "xl"
          ? 30
          : 19,
);

const failed = ref(false);
watch(effectiveSrc, () => {
  failed.value = false;
});

const canPreviewLarge = computed(() =>
  Boolean(props.previewable && props.user && effectiveSrc.value && !failed.value),
);

function onPointerEnter(event: PointerEvent) {
  if (!props.user || !rootEl.value) return;
  if (event.pointerType === "touch") return;
  scheduleOpenAvatarHover(props.user, rootEl.value);
}

function onPointerLeave(event: PointerEvent) {
  if (!props.user || !rootEl.value) return;
  if (event.pointerType === "touch") return;
  scheduleCloseAvatarHover(rootEl.value);
}

function onClick(event: MouseEvent) {
  if (!canPreviewLarge.value || !props.user || !effectiveSrc.value) return;
  event.stopPropagation();
  event.preventDefault();
  openAvatarLightbox(props.user, effectiveSrc.value);
}

onBeforeUnmount(() => {
  if (rootEl.value) closeAvatarHoverImmediate(rootEl.value);
});
</script>

<template>
  <span
    ref="rootEl"
    class="room-avatar"
    :class="[
      `room-avatar--${props.size}`,
      `room-avatar--ch-${chapter}`,
      {
        'room-avatar--playing': isPlaying,
        'room-avatar--ringed': hasRing,
        'room-avatar--crowned': hasCrown,
        'room-avatar--interactive': Boolean(props.user),
        'room-avatar--zoomable': canPreviewLarge,
      },
    ]"
    :style="hasRing || isPlaying ? { '--av-tint': tierTint } : undefined"
    :title="props.user ? '' : undefined"
    :aria-hidden="canPreviewLarge ? undefined : 'true'"
    :role="canPreviewLarge ? 'img' : undefined"
    :aria-label="canPreviewLarge ? `点击查看 ${props.user?.name || '用户'} 的头像大图` : undefined"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @click="onClick"
  >
    <span v-if="isPlaying" class="room-avatar__wave" aria-hidden="true"></span>
    <span class="room-avatar__clip" :style="{ background: preset.gradient }">
      <component :is="icon" :size="iconSize" :stroke-width="1.8" class="room-avatar__icon" />
      <img
        v-if="effectiveSrc && !failed"
        :src="effectiveSrc"
        alt=""
        class="room-avatar__img"
        @error="failed = true"
      />
    </span>
    <span v-if="hasRing" class="room-avatar__ring" aria-hidden="true"></span>
    <span v-if="hasCrown" class="room-avatar__crown" aria-hidden="true">
      <component :is="crownIcon" :size="crownIconSize" :stroke-width="2.4" />
    </span>
    <span v-if="hasEqBadge" class="room-avatar__eq" aria-hidden="true">
      <i></i><i></i><i></i>
    </span>
  </span>
</template>

<style scoped>
.room-avatar {
  --av-tint: #93c5fd;
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 50%;
  overflow: visible;
  color: rgba(245, 245, 247, 0.92);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.room-avatar__clip {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.26),
    inset 0 0 0 1px rgba(255, 255, 255, 0.14),
    0 4px 12px rgba(0, 0, 0, 0.26);
  transition: box-shadow 150ms ease;
}

.room-avatar--zoomable {
  cursor: zoom-in;
}

.room-avatar--interactive:hover .room-avatar__clip {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.26),
    0 6px 16px rgba(0, 0, 0, 0.34);
}

.room-avatar--zoomable:hover {
  transform: scale(1.06);
}

.room-avatar--sm {
  width: 28px;
  height: 28px;
}

.room-avatar--md {
  width: 36px;
  height: 36px;
}

.room-avatar--chat {
  width: 42px;
  height: 42px;
}

.room-avatar--lg {
  width: 44px;
  height: 44px;
}

.room-avatar--xl {
  width: 60px;
  height: 60px;
}

.room-avatar--xl .room-avatar__clip {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.3),
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.18),
    0 8px 22px rgba(0, 0, 0, 0.32);
}

/* 播放中：精密 1px 同心声波涟漪扩散 */
.room-avatar__wave {
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--av-tint) 62%, var(--accent, #ff553e));
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  animation: avatar-soundwave 2.3s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}

@keyframes avatar-soundwave {
  0% {
    opacity: 0.62;
    transform: scale(0.96);
  }
  100% {
    opacity: 0;
    transform: scale(1.26);
  }
}

/* 方案 1C：黑胶刻度纹框（播放时全等级点亮并如黑胶唱盘匀速旋转） */
.room-avatar__ring {
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  border: 1.5px dashed color-mix(in srgb, var(--av-tint) 68%, rgba(255, 255, 255, 0.32));
  pointer-events: none;
  z-index: 2;
}

.room-avatar--playing .room-avatar__ring {
  border-color: color-mix(in srgb, var(--av-tint) 82%, var(--accent, #ff553e));
  animation: avatar-vinyl-spin 6.2s linear infinite;
}

.room-avatar--ch-4 .room-avatar__ring,
.room-avatar--ch-5 .room-avatar__ring {
  inset: -2px;
  border: 2px solid color-mix(in srgb, var(--av-tint) 65%, #fbbf24);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.38);
}

/* 高阶实线鎏金环在播放时切换为流转双高光声轨光弧，使旋转清晰可见 */
.room-avatar--playing.room-avatar--ch-4 .room-avatar__ring,
.room-avatar--playing.room-avatar--ch-5 .room-avatar__ring {
  border: 0;
  padding: 2px;
  background: conic-gradient(
    from 0deg,
    var(--av-tint),
    #fef08a 26%,
    color-mix(in srgb, var(--av-tint) 45%, transparent) 50%,
    #f59e0b 76%,
    var(--av-tint)
  );
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  box-shadow: none;
  animation: avatar-vinyl-spin 4.6s linear infinite;
}

@keyframes avatar-vinyl-spin {
  to {
    transform: rotate(360deg);
  }
}

:global(html[data-theme="frost"]) .room-avatar__ring,
:global(html[data-theme="sky"]) .room-avatar__ring {
  border-color: color-mix(in srgb, var(--av-tint) 72%, rgba(15, 23, 42, 0.24));
}

:global(html[data-theme="frost"]) .room-avatar--playing .room-avatar__ring,
:global(html[data-theme="sky"]) .room-avatar--playing .room-avatar__ring {
  border-color: color-mix(in srgb, var(--av-tint) 65%, var(--accent, #fa233b));
}

:global(html[data-theme="frost"]) .room-avatar--ch-4:not(.room-avatar--playing) .room-avatar__ring,
:global(html[data-theme="frost"]) .room-avatar--ch-5:not(.room-avatar--playing) .room-avatar__ring,
:global(html[data-theme="sky"]) .room-avatar--ch-4:not(.room-avatar--playing) .room-avatar__ring,
:global(html[data-theme="sky"]) .room-avatar--ch-5:not(.room-avatar--playing) .room-avatar__ring {
  border-color: color-mix(in srgb, var(--av-tint) 62%, #d97706);
}

/* 方案 1C：15 阶（Lv.71+）起解锁右上角斜戴微缩音符/篇章冠冕角标 */
.room-avatar__crown {
  position: absolute;
  top: -4px;
  right: -2px;
  z-index: 3;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: linear-gradient(145deg, #fef08a 0%, #f59e0b 100%);
  color: #1c1917;
  border: 1.5px solid var(--bg, #1b1e26);
  display: grid;
  place-items: center;
  transform: rotate(14deg);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.26);
  pointer-events: none;
}

.room-avatar--sm .room-avatar__crown {
  width: 13px;
  height: 13px;
  top: -3px;
  right: -2px;
  border-width: 1px;
}

.room-avatar--chat .room-avatar__crown,
.room-avatar--lg .room-avatar__crown {
  width: 18px;
  height: 18px;
  top: -5px;
  right: -2px;
}

.room-avatar--xl .room-avatar__crown {
  width: 22px;
  height: 22px;
  top: -5px;
  right: -2px;
  border-width: 2px;
}

/* 播放中右下角实时跳动三柱音频均衡器微标 */
.room-avatar__eq {
  position: absolute;
  right: -2px;
  bottom: -2px;
  z-index: 3;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--accent, #ff553e);
  border: 1.5px solid var(--bg, #1b1e26);
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  gap: 1.5px;
  padding-bottom: 3px;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.26);
  pointer-events: none;
}

.room-avatar__eq i {
  display: block;
  width: 1.8px;
  height: 7px;
  border-radius: 1px;
  background: #ffffff;
  transform-origin: bottom;
  animation: avatar-eq-bounce 520ms ease-in-out infinite alternate;
}

.room-avatar__eq i:nth-child(1) {
  animation-delay: 0ms;
}

.room-avatar__eq i:nth-child(2) {
  height: 8px;
  animation-delay: 160ms;
}

.room-avatar__eq i:nth-child(3) {
  animation-delay: 310ms;
}

@keyframes avatar-eq-bounce {
  0% {
    transform: scaleY(0.36);
  }
  100% {
    transform: scaleY(1);
  }
}

.room-avatar--sm .room-avatar__eq {
  width: 12px;
  height: 12px;
  padding-bottom: 2.2px;
  gap: 1px;
  border-width: 1px;
}

.room-avatar--sm .room-avatar__eq i {
  width: 1.5px;
  height: 5.5px;
}

.room-avatar--chat .room-avatar__eq,
.room-avatar--lg .room-avatar__eq {
  width: 17px;
  height: 17px;
  padding-bottom: 3.5px;
}

.room-avatar--xl .room-avatar__eq {
  width: 20px;
  height: 20px;
  padding-bottom: 4px;
  gap: 2px;
  border-width: 2px;
}

.room-avatar--xl .room-avatar__eq i {
  width: 2px;
  height: 9px;
}

@media (prefers-reduced-motion: reduce) {
  .room-avatar__wave {
    animation: none;
    display: none;
  }
  .room-avatar--playing .room-avatar__ring,
  .room-avatar--playing.room-avatar--ch-4 .room-avatar__ring,
  .room-avatar--playing.room-avatar--ch-5 .room-avatar__ring,
  .room-avatar__eq i {
    animation: none;
  }
}

.room-avatar__icon {
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.28));
}

.room-avatar__img {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
