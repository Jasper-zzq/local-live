<script setup lang="ts">
import { computed, ref, watch } from "vue";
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

const props = withDefaults(
  defineProps<{
    avatar?: number;
    src?: string;
    size?: "sm" | "md" | "lg" | "xl";
  }>(),
  {
    avatar: 0,
    src: undefined,
    size: "md",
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

const idx = computed(() => normalizeAvatarIndex(props.avatar));
const preset = computed(() => presetAvatars[idx.value]);
const icon = computed(() => icons[idx.value]);
const iconSize = computed(() =>
  props.size === "sm" ? 15 : props.size === "lg" ? 22 : props.size === "xl" ? 30 : 19,
);

const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
</script>

<template>
  <span
    class="room-avatar"
    :class="`room-avatar--${props.size}`"
    :style="{ background: preset.gradient, '--avatar-glow': preset.glow }"
    aria-hidden="true"
  >
    <component :is="icon" :size="iconSize" :stroke-width="1.8" class="room-avatar__icon" />
    <img
      v-if="props.src && !failed"
      :src="props.src"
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
  color: #fffaf5;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    inset 0 0 0 1px rgba(255, 255, 255, 0.12),
    0 4px 12px rgba(0, 0, 0, 0.3);
}

.room-avatar--sm {
  width: 28px;
  height: 28px;
}

.room-avatar--md {
  width: 36px;
  height: 36px;
}

.room-avatar--lg {
  width: 42px;
  height: 42px;
}

.room-avatar--xl {
  width: 60px;
  height: 60px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.32),
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.18),
    0 8px 22px var(--avatar-glow, rgba(0, 0, 0, 0.35));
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
