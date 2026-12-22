<script setup lang="ts">
import { Bird, Cat, Dog, Fish, Rabbit, Snail, Squirrel, Turtle } from "lucide-vue-next";
defineProps<{ avatar: number }>();
const animals = [Cat, Dog, Bird, Fish, Rabbit, Squirrel, Turtle, Snail];
const colors = [
  "linear-gradient(140deg, #b85845, #7e3326)",
  "linear-gradient(140deg, #5572b8, #324372)",
  "linear-gradient(140deg, #3c8d7a, #24574c)",
  "linear-gradient(140deg, #9c538b, #5f2f55)",
  "linear-gradient(140deg, #a8833e, #6b5224)",
  "linear-gradient(140deg, #7d62ad, #4a386e)",
  "linear-gradient(140deg, #4289a3, #275366)",
  "linear-gradient(140deg, #a45c68, #66343d)",
];
</script>

<template>
  <span class="room-avatar" :style="{ background: colors[Math.floor(avatar / 8)] }" aria-hidden="true">
    <component :is="animals[avatar % 8]" :size="20" :stroke-width="1.75" />
  </span>
</template>

<style scoped>
.room-avatar {
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 50%;
  color: #fff8f2;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 4px 10px rgba(0, 0, 0, 0.28);
}
</style>
