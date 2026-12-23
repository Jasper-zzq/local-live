<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  AudioWaveform,
  Bird,
  Cat,
  Disc3,
  Fish,
  Guitar,
  Headphones,
  MicVocal,
  Rabbit,
  Sparkles,
} from "lucide-vue-next";
import { normalizeAvatarIndex, presetAvatars } from "../shared/avatars";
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
    previewable?: boolean;
  }>(),
  {
    avatar: 0,
    src: undefined,
    size: "md",
    user: null,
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
      {
        'room-avatar--interactive': Boolean(props.user),
        'room-avatar--zoomable': canPreviewLarge,
      },
    ]"
    :style="{ background: preset.gradient }"
    :title="props.user ? '' : undefined"
    :aria-hidden="canPreviewLarge ? undefined : 'true'"
    :role="canPreviewLarge ? 'img' : undefined"
    :aria-label="canPreviewLarge ? `点击查看 ${props.user?.name || '用户'} 的头像大图` : undefined"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @click="onClick"
  >
    <component :is="icon" :size="iconSize" :stroke-width="1.8" class="room-avatar__icon" />
    <img
      v-if="effectiveSrc && !failed"
      :src="effectiveSrc"
      alt=""
      class="room-avatar__img"
      @error="failed = true"
    />
  </span>
</template>

<style scoped>
.room-avatar {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 50%;
  overflow: hidden;
  color: rgba(245, 245, 247, 0.92);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.26),
    inset 0 0 0 1px rgba(255, 255, 255, 0.14),
    0 4px 12px rgba(0, 0, 0, 0.28);
  transition:
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 150ms ease;
}

.room-avatar--zoomable {
  cursor: zoom-in;
}

.room-avatar--interactive:hover {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.26),
    0 6px 16px rgba(0, 0, 0, 0.36);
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
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.3),
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.18),
    0 8px 22px rgba(0, 0, 0, 0.34);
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
