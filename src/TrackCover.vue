<script setup lang="ts">
import { Disc3 } from "lucide-vue-next";
import { artwork, coverFailed } from "./presentation";
import type { Track } from "./types";
defineProps<{ track?: Track | null }>();
</script>
<template>
  <span class="art" aria-hidden="true">
    <Disc3 :stroke-width="1.35" />
    <img
      v-if="track && artwork(track)"
      :key="artwork(track)"
      :src="artwork(track)"
      alt=""
      loading="lazy"
      referrerpolicy="no-referrer"
      @error="coverFailed($event, track)"
    />
  </span>
</template>
<style scoped>
.art {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  aspect-ratio: 1;
  position: relative;
  border-radius: 8px;
  overflow: hidden;
  color: var(--muted);
  background: var(--cover-placeholder);
  box-shadow: inset 0 0 0 1px var(--glass-border);
}
.art svg {
  width: 58%;
  height: 58%;
}
.art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
