<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import {
  AudioLines,
  Headphones,
  LoaderCircle,
  LockKeyhole,
  Music2,
  Play,
  Radio,
  ThumbsDown,
  ThumbsUp,
} from "lucide-vue-next";
import { current, following, loading, playing } from "./player";
import { displayTitle } from "./presentation";
import type { SongCard, SongVote } from "../shared/room";
import type { Track } from "./types";
import TrackCover from "./TrackCover.vue";
import { UiButton } from "./ui";

const props = defineProps<{
  id: string;
  song: SongCard;
  recipient: boolean;
  concealed: boolean;
  joinable: boolean;
  connected: boolean;
}>();

const emit = defineEmits<{
  play: [];
  join: [];
  vote: [choice: SongVote];
}>();

const expired = ref(props.song.expires <= Date.now());
const timer = expired.value
  ? 0
  : window.setTimeout(() => {
      expired.value = true;
    }, Math.max(0, props.song.expires - Date.now()));
onBeforeUnmount(() => clearTimeout(timer));

const choices = [
  { value: "up", label: "好听", icon: ThumbsUp },
  { value: "down", label: "不好听", icon: ThumbsDown },
] as const;

const isActiveTrack = computed(
  () => props.recipient && current.value?.id === props.id && (loading.value || playing.value),
);

const canPlayNow = computed(
  () => props.recipient && !isActiveTrack.value && !expired.value && !following.value,
);

const coverTrack = computed<Track>(() => ({
  id: props.id,
  source: "room",
  title: props.concealed ? "歌名已隐藏" : props.song.title,
  artist: props.concealed ? "" : props.song.artist,
  artwork: props.concealed ? undefined : props.song.artwork,
}));

const shownTitle = computed(() =>
  props.concealed ? "歌名已隐藏" : displayTitle(props.song.title) || "未命名曲目",
);

const subtitleText = computed(() => {
  if (props.concealed) return "房主已开启歌名隐藏";
  const artist = (props.song.artist || "").trim();
  const source = (props.song.source || "").trim();
  if (artist && artist !== source) {
    return (isActiveTrack.value || expired.value) && source ? `${artist} · ${source}` : artist;
  }
  return artist || source || "在线音源";
});

const totalVotes = computed(() => props.song.votes.up + props.song.votes.down);
const approvalPct = computed(() =>
  totalVotes.value > 0 ? Math.round((props.song.votes.up / totalVotes.value) * 100) : 50,
);
</script>

<template>
  <section
    class="song-card"
    :class="{
      'is-recipient': recipient,
      'is-playing': isActiveTrack,
      'is-expired': expired && !isActiveTrack,
    }"
    aria-label="点歌卡片"
  >
    <div class="song-card__top">
      <span class="song-card__role" :class="{ 'is-to-me': recipient }">
        <Radio v-if="recipient" :size="12" />
        <Music2 v-else :size="12" />
        <span class="truncate">{{ recipient ? "向你点歌" : `点播至 ${song.hostName}` }}</span>
      </span>

      <span v-if="isActiveTrack" class="song-card__badge is-live">
        <LoaderCircle v-if="loading" class="spin" :size="12" />
        <AudioLines v-else :size="12" />
        {{ loading ? "加载中" : "正在播放" }}
      </span>
      <span v-else-if="expired" class="song-card__badge is-ended">已结束</span>
      <span v-else-if="!concealed && song.source" class="song-card__badge is-source">
        {{ song.source }}
      </span>
    </div>

    <div class="song-card__media">
      <button
        v-if="canPlayNow"
        type="button"
        class="song-card__sleeve is-playable"
        :aria-label="'播放点歌 ' + song.title"
        title="立即播放这首点歌"
        @click="emit('play')"
      >
        <span class="song-card__disc" aria-hidden="true"></span>
        <TrackCover :track="coverTrack" class="song-card__cover" />
        <span class="song-card__play-overlay" aria-hidden="true">
          <Play :size="16" fill="currentColor" />
        </span>
      </button>
      <div v-else class="song-card__sleeve" aria-hidden="true">
        <span class="song-card__disc"></span>
        <TrackCover :track="coverTrack" class="song-card__cover" />
      </div>

      <div class="song-card__meta">
        <strong class="song-card__title" :title="concealed ? undefined : song.title">
          {{ shownTitle }}
        </strong>
        <span class="song-card__sub" :class="{ 'is-concealed': concealed }">
          <LockKeyhole v-if="concealed" :size="11" />
          <span class="truncate">{{ subtitleText }}</span>
        </span>
      </div>
    </div>

    <div class="song-card__votes-wrap">
      <div class="votes" role="group" aria-label="为这首歌投票">
        <button
          v-for="option in choices"
          :key="option.value"
          type="button"
          class="vote-btn"
          :class="`vote-btn--${option.value}`"
          :aria-pressed="song.votes.mine === option.value"
          :disabled="expired || !connected"
          :title="song.votes.mine === option.value ? '取消投票' : option.label"
          @click="emit('vote', song.votes.mine === option.value ? null : option.value)"
        >
          <component :is="option.icon" :size="13" />
          <span>{{ option.label }}</span>
          <b class="vote-count">{{ song.votes[option.value] }}</b>
        </button>
      </div>
      <div v-if="totalVotes > 0" class="vote-meter" aria-hidden="true">
        <span class="vote-meter__up" :style="{ width: `${approvalPct}%` }"></span>
      </div>
    </div>

    <div
      v-if="canPlayNow || (recipient && !isActiveTrack && !expired && following) || (!recipient && joinable && !expired)"
      class="song-card__actions"
    >
      <UiButton
        v-if="canPlayNow"
        variant="primary"
        size="sm"
        block
        class="song-card__cta"
        :aria-label="'播放点歌 ' + song.title"
        @click="emit('play')"
      >
        <Play :size="13" fill="currentColor" />播放这首点歌
      </UiButton>
      <p v-else-if="recipient && following" class="song-card__hint">
        退出当前跟听后即可播放此点歌
      </p>
      <UiButton
        v-else-if="joinable"
        variant="subtle"
        size="sm"
        block
        class="song-card__cta"
        @click="emit('join')"
      >
        <Headphones :size="14" />加入跟听
      </UiButton>
    </div>
  </section>
</template>

<style scoped>
.song-card {
  display: flex;
  flex-direction: column;
  gap: 11px;
  width: 100%;
  margin-top: 5px;
  padding: 12px;
  border-radius: 15px;
  background:
    radial-gradient(120% 95% at 0% 0%, rgba(242, 87, 73, 0.13) 0%, transparent 62%),
    linear-gradient(165deg, rgba(30, 34, 46, 0.94) 0%, rgba(19, 22, 30, 0.96) 100%);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow:
    0 10px 26px rgba(0, 0, 0, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.07);
  overflow-wrap: anywhere;
  transition:
    border-color 180ms var(--ease-out),
    background-color 180ms var(--ease-out);
}

.song-card.is-recipient {
  background:
    radial-gradient(130% 100% at 0% 0%, rgba(242, 87, 73, 0.22) 0%, transparent 66%),
    linear-gradient(165deg, rgba(34, 31, 41, 0.96) 0%, rgba(20, 22, 30, 0.97) 100%);
  border-color: rgba(242, 87, 73, 0.36);
}

.song-card.is-playing {
  border-color: rgba(255, 139, 125, 0.52);
}

.song-card.is-expired {
  background: linear-gradient(165deg, rgba(24, 27, 36, 0.88) 0%, rgba(17, 19, 26, 0.92) 100%);
  border-color: rgba(255, 255, 255, 0.065);
}

.song-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.song-card__role {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 2px 8px 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: #d6dae4;
  background: rgba(255, 255, 255, 0.065);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.song-card__role svg {
  color: var(--highlight);
  flex-shrink: 0;
}

.song-card__role.is-to-me {
  color: #ffe4dc;
  background: rgba(242, 87, 73, 0.22);
  border-color: rgba(242, 87, 73, 0.42);
}

.song-card__role.is-to-me svg {
  color: #ffb4a6;
}

.song-card__badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 560;
  line-height: 1.35;
  white-space: nowrap;
}

.song-card__badge.is-source {
  color: #b7becb;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.075);
}

.song-card__badge.is-live {
  color: #ffd8cf;
  background: rgba(242, 87, 73, 0.24);
  border: 1px solid rgba(255, 139, 125, 0.45);
}

.song-card__badge.is-ended {
  color: #8c92a0;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.055);
}

.song-card__media {
  display: flex;
  align-items: center;
  gap: 13px;
  min-width: 0;
}

.song-card__sleeve {
  position: relative;
  display: block;
  width: 54px;
  height: 54px;
  padding: 0;
  margin-right: 5px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  flex-shrink: 0;
}

.song-card__sleeve.is-playable {
  cursor: pointer;
}

.song-card__sleeve.is-playable:hover {
  background: transparent;
}

.song-card__disc {
  position: absolute;
  top: 4px;
  bottom: 4px;
  right: -7px;
  width: 46px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 50% 50%, #12141a 0 19%, #e86b5c 20% 30%, #1a1d26 31% 52%, #292d3a 53% 56%, #141720 57% 100%);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 2px 3px 10px rgba(0, 0, 0, 0.45);
  transition: transform 200ms var(--ease-out);
}

.song-card.is-playing .song-card__disc,
.song-card__sleeve.is-playable:hover .song-card__disc {
  transform: translateX(3px);
}

.song-card__cover {
  position: relative;
  z-index: 1;
  width: 54px !important;
  height: 54px !important;
  border-radius: 11px !important;
  box-shadow:
    0 6px 16px rgba(0, 0, 0, 0.38),
    inset 0 0 0 1px rgba(255, 255, 255, 0.13);
}

.song-card__play-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: grid;
  place-items: center;
  border-radius: 11px;
  color: #fff;
  background: rgba(10, 12, 17, 0.56);
  opacity: 0;
  transition: opacity 150ms var(--ease-out);
}

.song-card__sleeve.is-playable:is(:hover, :focus-visible) .song-card__play-overlay {
  opacity: 1;
}

.song-card__meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.song-card__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 14.5px;
  font-weight: 640;
  line-height: 1.36;
  letter-spacing: -0.01em;
  color: #f7f6f2;
}

.song-card.is-expired .song-card__title {
  color: #cfd2db;
}

.song-card__sub {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-size: 12px;
  line-height: 1.35;
  color: #a8afbe;
}

.song-card__sub.is-concealed {
  color: #8f96a6;
}

.song-card__votes-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.votes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}

.vote-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 33px;
  padding: 4px 10px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 550;
  color: #d7dbe4;
  background: rgba(255, 255, 255, 0.042);
  border: 1px solid rgba(255, 255, 255, 0.09);
  transition:
    background-color 150ms var(--ease-out),
    border-color 150ms var(--ease-out),
    color 150ms var(--ease-out),
    transform 120ms var(--ease-out);
}

.vote-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.085);
  border-color: rgba(255, 255, 255, 0.18);
  color: #fff;
}

.vote-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.vote-btn:disabled {
  opacity: 0.52;
}

.vote-count {
  min-width: 16px;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 660;
  line-height: 1.5;
  text-align: center;
  font-variant-numeric: tabular-nums;
  background: rgba(255, 255, 255, 0.065);
  color: #eef0f5;
}

.vote-btn--up[aria-pressed="true"] {
  color: #ffd8cf;
  background: rgba(242, 87, 73, 0.2);
  border-color: rgba(242, 87, 73, 0.5);
}

.vote-btn--up[aria-pressed="true"] svg {
  fill: currentColor;
  color: #ff8b7d;
}

.vote-btn--up[aria-pressed="true"] .vote-count {
  background: rgba(242, 87, 73, 0.34);
  color: #fff7f5;
}

.vote-btn--down[aria-pressed="true"] {
  color: #e2e8f0;
  background: rgba(148, 163, 184, 0.18);
  border-color: rgba(148, 163, 184, 0.42);
}

.vote-btn--down[aria-pressed="true"] svg {
  fill: currentColor;
  color: #cbd5e1;
}

.vote-btn--down[aria-pressed="true"] .vote-count {
  background: rgba(148, 163, 184, 0.28);
  color: #f8fafc;
}

.vote-meter {
  height: 3px;
  width: 100%;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(148, 163, 184, 0.22);
}

.vote-meter__up {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #f25749 0%, #fb923c 100%);
  transition: width 220ms var(--ease-out);
}

.song-card__actions {
  display: flex;
  flex-direction: column;
}

.song-card__cta {
  border-radius: 10px;
}

.song-card__hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
  text-align: center;
  color: #9ba3b4;
}

@media (pointer: coarse) {
  .vote-btn {
    min-height: 38px;
  }
}
</style>
