<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { AudioLines, Headphones, LoaderCircle, Music2, Play, ThumbsDown, ThumbsUp } from "lucide-vue-next";
import { current, following, loading, playing } from "./player";
import { displayTitle } from "./presentation";
import type { SongCard, SongVote } from "../shared/room";
import { UiButton } from "./ui";

const props = defineProps<{ id: string; song: SongCard; recipient: boolean; concealed: boolean; joinable: boolean; connected: boolean }>();
defineEmits<{ play: []; join: []; vote: [choice: SongVote] }>();
const expired = ref(props.song.expires <= Date.now());
const timer = window.setTimeout(() => { expired.value = true; }, Math.max(0, props.song.expires - Date.now()));
onBeforeUnmount(() => clearTimeout(timer));
const choices = [
  { value: "up", label: "好听", icon: ThumbsUp },
  { value: "down", label: "不好听", icon: ThumbsDown },
] as const;
</script>
<template>
  <section class="song-card" aria-label="点歌卡片">
    <small><Music2 :size="14" />{{ recipient ? "向你点歌" : "给 " + song.hostName + " 点歌" }}</small>
    <strong :title="concealed ? undefined : song.title">{{ concealed ? "歌名已隐藏" : displayTitle(song.title) }}</strong>
    <span v-if="!concealed">{{ song.artist && song.artist !== song.source ? song.artist + " · " + song.source : song.source }}</span>
    <div class="votes" role="group" aria-label="为这首歌投票">
      <button v-for="option in choices" :key="option.value" type="button" class="vote-btn"
        :aria-pressed="song.votes.mine === option.value" :disabled="expired || !connected"
        :title="song.votes.mine === option.value ? '取消投票' : option.label"
        @click="$emit('vote', song.votes.mine === option.value ? null : option.value)">
        <component :is="option.icon" :size="14" />{{ option.label }}
        <b>{{ song.votes[option.value] }}</b>
      </button>
    </div>
    <small v-if="recipient && current?.id === id && (loading || playing)">
      <LoaderCircle v-if="loading" class="spin" :size="15" /><AudioLines v-else :size="15" />
      {{ loading ? '加载中' : '正在播放' }}
    </small>
    <small v-else-if="expired">点歌和投票已结束</small>
    <small v-else-if="recipient && following">退出跟听后可播放</small>
    <UiButton
      v-else-if="recipient"
      variant="primary"
      size="sm"
      block
      :aria-label="'播放点歌 ' + song.title"
      @click="$emit('play')"
    >
      <Play :size="14" fill="currentColor" />播放
    </UiButton>
    <UiButton v-else-if="joinable" variant="subtle" size="sm" block @click="$emit('join')">
      <Headphones :size="14" />加入跟听
    </UiButton>
  </section>
</template>
<style scoped>
.song-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 7px;
  background: linear-gradient(135deg, rgba(242, 87, 73, 0.16) 0%, rgba(26, 29, 40, 0.88) 100%);
  border: 1px solid rgba(242, 87, 73, 0.3);
  border-radius: 14px;
  padding: 13px;
  margin-top: 6px;
  box-shadow:
    0 10px 24px rgba(0, 0, 0, 0.26),
    inset 0 1px 0 rgba(255, 255, 255, 0.07);
  overflow-wrap: anywhere;
}
small, button { display: flex; align-items: center; gap: 5px; }
small { color: #ffab98; font-size: 12px; }
strong { font-size: 16px; font-weight: 600; line-height: 1.35; }
span { font-size: 12px; color: #d4c0bd; }
.votes { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 5px 0 2px; }
.vote-btn {
  min-height: 34px;
  justify-content: center;
  padding: 4px 8px;
  font-size: 12px;
  border-radius: var(--radius-md);
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: #eee5e1;
}
.vote-btn:hover:not(:disabled) {
  border-color: rgba(255, 173, 153, 0.55);
  background: rgba(255, 255, 255, 0.08);
}
.vote-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.vote-btn[aria-pressed="true"] {
  border-color: #ff816c;
  color: #ffb9aa;
  background: rgba(240, 90, 70, 0.2);
}
.vote-btn[aria-pressed="true"] svg { fill: currentColor; }
b { font-variant-numeric: tabular-nums; }
@media (pointer: coarse) { .vote-btn { min-height: 42px; } }
</style>
