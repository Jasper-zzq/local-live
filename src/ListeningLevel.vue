<script setup lang="ts">
defineProps<{ level?: number }>();
</script>

<template>
  <span class="listening-level" :aria-label="'听歌等级 ' + (level || 1)">Lv.{{ level || 1 }}</span>
</template>

<style scoped>
.listening-level {
  display: inline-flex;
  align-items: center;
  flex: none;
  vertical-align: middle;
  font: 700 11px/16px "Barlow Condensed", sans-serif;
  white-space: nowrap;
  letter-spacing: .4px;
  border-radius: 5px;
  padding: 0 5px;
  color: #ffcd91;
  background: #ffac541a;
  box-shadow: inset 0 0 0 1px #ffc58038;
}
</style>
