<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  Clock3,
  Crown,
  Disc3,
  Flame,
  Headphones,
  ListPlus,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  Users,
} from "lucide-vue-next";
import {
  buildSiteSongTitleKey,
  formatCompactSongDuration,
  formatStatsDuration,
  maxSiteLeaderboardSongs,
  type SiteSongLeaderboardEntry,
  type SiteSongLeaderboardResponse,
  type SiteSongPeriodSummary,
  type SiteSongRangeId,
} from "../shared/listening-stats";
import { api } from "./api";
import { trackKey } from "./library";
import { current, playing, playTrack } from "./player";
import { displayTitle } from "./presentation";
import TrackCover from "./TrackCover.vue";
import type { Track } from "./types";
import { UiButton, UiTabs, type TabItem } from "./ui";

const emit = defineEmits<{
  searchSong: [query: string];
  addTrack: [track: Track];
}>();

const range = ref<SiteSongRangeId>("all");
const expanded = ref(false);
const loading = ref(true);
const error = ref("");
const board = ref<SiteSongLeaderboardResponse | null>(null);

let controller: AbortController | undefined;
let refreshTimer = 0;

const rangeTabs: TabItem[] = [
  { value: "all", label: "总榜" },
  { value: "today", label: "今日" },
  { value: "week", label: "本周" },
  { value: "month", label: "本月" },
];

const fallbackPeriods: Record<SiteSongRangeId, SiteSongPeriodSummary> = {
  today: {
    range: "today",
    label: "今日榜",
    subtitle: "今日热播",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    activeListeners: 0,
    songs: [],
  },
  week: {
    range: "week",
    label: "本周榜",
    subtitle: "周一至今",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    activeListeners: 0,
    songs: [],
  },
  month: {
    range: "month",
    label: "本月榜",
    subtitle: "本月累计",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    activeListeners: 0,
    songs: [],
  },
  all: {
    range: "all",
    label: "总榜",
    subtitle: "全站累计收听",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    activeListeners: 0,
    songs: [],
  },
};

const activePeriod = computed<SiteSongPeriodSummary>(() => {
  return board.value?.periods[range.value] ?? fallbackPeriods[range.value];
});

const maxPlaysInList = computed(() => {
  const first = activePeriod.value.songs[0];
  return first && first.plays > 0 ? first.plays : 1;
});

const collapsedLimit = 20;
const displayedSongs = computed(() => {
  const list = activePeriod.value.songs;
  return expanded.value || list.length <= collapsedLimit ? list : list.slice(0, collapsedLimit);
});

const playableQueue = computed<Track[]>(() => {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const entry of activePeriod.value.songs) {
    if (!entry.track) continue;
    const t = entry.track as Track;
    const key = trackKey(t);
    if (!seen.has(key)) {
      seen.add(key);
      tracks.push(t);
    }
  }
  return tracks;
});

watch(range, () => {
  expanded.value = false;
});

async function load(silent = false) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  if (!silent) loading.value = true;
  error.value = "";
  try {
    const tz = new Date().getTimezoneOffset();
    const res = await api<SiteSongLeaderboardResponse>(`song-leaderboard?tz=${tz}`, undefined, signal);
    if (signal.aborted) return;
    board.value = res;
  } catch (cause) {
    if (!signal.aborted) {
      error.value = cause instanceof Error ? cause.message : "本站播放榜加载失败";
    }
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

onMounted(() => {
  void load();
  refreshTimer = window.setInterval(() => void load(true), 15000);
});

onUnmounted(() => {
  controller?.abort();
  window.clearInterval(refreshTimer);
});

function coverTrackFor(entry: SiteSongLeaderboardEntry): Track {
  if (entry.track) return entry.track as Track;
  return {
    id: entry.key,
    source: "room",
    title: entry.title,
    artist: entry.artist,
    artwork: entry.artwork,
  };
}

function isSongCurrent(entry: SiteSongLeaderboardEntry): boolean {
  const cur = current.value;
  if (!cur) return false;
  if (entry.track && trackKey(cur) === trackKey(entry.track as Track)) return true;
  return buildSiteSongTitleKey(cur.title) === entry.key;
}

function handleSongActivate(entry: SiteSongLeaderboardEntry) {
  if (entry.track) {
    void playTrack(entry.track as Track, playableQueue.value, { skipOnFailure: true });
    return;
  }
  emit("searchSong", entry.title);
}

function playAllChart() {
  if (!playableQueue.value.length) return;
  void playTrack(playableQueue.value[0], playableQueue.value, { skipOnFailure: true });
}

function barWidthPct(entry: SiteSongLeaderboardEntry): number {
  if (entry.plays <= 0) return 6;
  return Math.max(8, Math.min(100, Math.round((entry.plays / maxPlaysInList.value) * 100)));
}
</script>

<template>
  <section class="site-song-board" aria-label="本站歌曲播放榜">
    <div class="board-hero">
      <div class="board-hero__top">
        <div class="board-hero__intro">
          <div class="board-hero__badge">
            <Flame :size="13" fill="currentColor" />
            <span>以歌名维度自动合并全站跨平台同曲播放</span>
          </div>
          <p class="board-hero__sub">
            {{ activePeriod.label }} · {{ activePeriod.subtitle }} · 单次真实收听满 10 秒计入播放（最多展示前 {{ maxSiteLeaderboardSongs }} 首）
          </p>
        </div>

        <div class="board-hero__controls">
          <UiTabs
            v-model="range"
            :items="rangeTabs"
            variant="segmented"
            size="sm"
            aria-label="播放榜统计周期"
          />
          <div class="board-hero__actions">
            <UiButton
              v-if="playableQueue.length"
              variant="primary"
              size="sm"
              @click="playAllChart"
            >
              <Play :size="14" fill="currentColor" />播放榜单
            </UiButton>
            <UiButton
              variant="ghost"
              size="sm"
              :loading="loading"
              aria-label="刷新本站播放榜"
              @click="load()"
            >
              <RefreshCw v-if="!loading" :size="14" />刷新
            </UiButton>
          </div>
        </div>
      </div>

      <div class="board-metrics">
        <div class="board-metric">
          <span class="board-metric__label">
            <Headphones :size="13" />全站累计播放
          </span>
          <strong class="board-metric__value">
            {{ activePeriod.totalPlays.toLocaleString("zh-CN") }}
            <span class="board-metric__unit">次</span>
          </strong>
        </div>

        <div class="board-metric">
          <span class="board-metric__label">
            <Disc3 :size="13" />上榜歌曲（按歌名）
          </span>
          <strong class="board-metric__value">
            {{ activePeriod.uniqueSongs.toLocaleString("zh-CN") }}
            <span class="board-metric__unit">首</span>
          </strong>
        </div>

        <div class="board-metric">
          <span class="board-metric__label">
            <Clock3 :size="13" />全站收听时长
          </span>
          <strong class="board-metric__value">
            {{ formatStatsDuration(activePeriod.totalDurationMs) }}
          </strong>
        </div>

        <div class="board-metric">
          <span class="board-metric__label">
            <Users :size="13" />参与贡献乐迷
          </span>
          <strong class="board-metric__value">
            {{ activePeriod.activeListeners.toLocaleString("zh-CN") }}
            <span class="board-metric__unit">人</span>
          </strong>
        </div>
      </div>
    </div>

    <div v-if="error" class="notice error" role="alert">
      <div>
        {{ error }}
        <UiButton variant="subtle" size="xs" @click="load()">重试</UiButton>
      </div>
    </div>

    <div v-else-if="loading && !board" class="empty-state">
      <LoaderCircle class="spin" :size="30" />
      <p>正在加载本站歌曲播放榜…</p>
    </div>

    <div v-else-if="!activePeriod.songs.length" class="board-empty">
      <div class="empty-disc"><Disc3 :size="52" :stroke-width="1.2" /></div>
      <h2>{{ activePeriod.label }}暂无上榜歌曲</h2>
      <p>本站任意用户收听歌曲满 10 秒后，将自动按歌名汇总并登上播放榜</p>
      <UiButton v-if="range !== 'all'" variant="subtle" size="sm" @click="range = 'all'">
        查看全站总榜
      </UiButton>
    </div>

    <div v-else class="song-rank-section">
      <ol class="song-rank-list" :aria-label="`本站${activePeriod.label}歌曲排行`">
        <li
          v-for="song in displayedSongs"
          :key="song.key"
          class="song-rank-row"
          :class="[
            song.rank <= 3 ? `is-top-${song.rank}` : '',
            { 'is-playing': isSongCurrent(song) },
          ]"
        >
          <span
            class="song-rank-heat"
            :style="{ width: `${barWidthPct(song)}%` }"
            aria-hidden="true"
          ></span>

          <div
            class="song-rank-main-hit"
            role="button"
            tabindex="0"
            :title="song.track ? `点击播放《${displayTitle(song.title)}》` : `点击搜索《${displayTitle(song.title)}》`"
            @click="handleSongActivate(song)"
            @keydown.enter.prevent="handleSongActivate(song)"
            @keydown.space.prevent="handleSongActivate(song)"
          >
            <span class="song-rank-medal">
              <Crown v-if="song.rank <= 3" :size="15" class="song-rank-crown" />
              <span>{{ song.rank }}</span>
            </span>

            <span class="song-rank-cover-wrap">
              <TrackCover :track="coverTrackFor(song)" class="song-rank-cover" />
              <span class="song-rank-cover-overlay" aria-hidden="true">
                <AudioLines v-if="isSongCurrent(song) && playing" :size="15" />
                <Play v-else-if="song.track" :size="14" fill="currentColor" />
                <Search v-else :size="14" />
              </span>
            </span>

            <span class="song-rank-copy">
              <span class="song-rank-title-line">
                <strong class="truncate">{{ displayTitle(song.title) }}</strong>
                <span v-if="song.variantCount > 1" class="song-pill" title="已自动合并同歌名不同音源或版本">
                  {{ song.variantCount }} 版聚合
                </span>
                <span v-if="song.myPlays > 0" class="song-pill song-pill--mine">
                  我听 {{ song.myPlays }} 次
                </span>
              </span>
              <small class="truncate">
                {{ song.artist || "全站热播曲目" }} · {{ song.listeners }} 人听过 · {{ formatCompactSongDuration(song.durationMs) }}
              </small>
            </span>
          </div>

          <div class="song-rank-actions">
            <UiButton
              v-if="song.track"
              variant="icon"
              size="xs"
              :aria-label="`将 ${displayTitle(song.title)} 加入歌单`"
              title="加入歌单"
              @click.stop="emit('addTrack', song.track as Track)"
            >
              <ListPlus :size="15" />
            </UiButton>
            <UiButton
              variant="icon"
              size="xs"
              :aria-label="`搜索 ${displayTitle(song.title)} 的全部音源版本`"
              title="搜索同歌名所有版本"
              @click.stop="emit('searchSong', displayTitle(song.title))"
            >
              <Search :size="15" />
            </UiButton>
          </div>

          <div class="song-rank-stats" @click="handleSongActivate(song)">
            <strong>{{ song.plays.toLocaleString("zh-CN") }} <small>次</small></strong>
            <span>{{ song.listeners }} 人共听</span>
          </div>
        </li>
      </ol>

      <div v-if="activePeriod.songs.length > collapsedLimit" class="song-rank-more">
        <UiButton variant="ghost" size="sm" @click="expanded = !expanded">
          <component :is="expanded ? ChevronUp : ChevronDown" :size="15" />
          {{
            expanded
              ? `收起至前 ${collapsedLimit} 首`
              : `展开查看全部 ${activePeriod.songs.length} 首上榜歌曲`
          }}
        </UiButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.site-song-board {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.board-hero {
  padding: 18px 20px;
  border-radius: 16px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.board-hero__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px 18px;
  flex-wrap: wrap;
}

.board-hero__intro {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 220px;
  flex: 1;
}

.board-hero__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: var(--highlight);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.board-hero__sub {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--muted);
}

.board-hero__controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.board-hero__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.board-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.board-metric {
  padding: 11px 13px;
  border-radius: 13px;
  background: var(--glass-subtle);
  border: 1px solid var(--glass-border);
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.board-metric__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--muted);
}

.board-metric__value {
  font-size: 18px;
  font-weight: 700;
  color: var(--fg);
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-metric__unit {
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}

.board-empty {
  min-height: 260px;
  padding: 28px 18px;
  border-radius: 16px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
}

.board-empty h2 {
  font-size: 17px;
  font-weight: 600;
  color: var(--fg);
}

.board-empty p {
  font-size: 12.5px;
  color: var(--muted);
  max-width: 380px;
  line-height: 1.55;
}

.song-rank-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.song-rank-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.song-rank-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px 9px 10px;
  border-radius: 14px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  overflow: hidden;
  transition:
    background-color 150ms var(--ease-out),
    border-color 150ms var(--ease-out),
    box-shadow 150ms var(--ease-out);
}

.song-rank-row:hover {
  background: var(--glass-card-hover);
  border-color: var(--glass-border-strong);
}

.song-rank-row.is-playing {
  background: var(--glass-active);
  border-color: var(--glass-active-border);
  box-shadow: var(--glass-active-shadow);
}

.song-rank-heat {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, var(--accent-soft) 0%, transparent 100%);
  opacity: 0.65;
  pointer-events: none;
  transition: width 280ms var(--ease-out);
}

.song-rank-main-hit {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  outline: none;
}

.song-rank-main-hit:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
  border-radius: 8px;
}

.song-rank-medal {
  width: 34px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  font: 700 15px/1 "Barlow Condensed", sans-serif;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.song-rank-row.is-top-1 .song-rank-medal {
  color: var(--gold);
}

.song-rank-row.is-top-2 .song-rank-medal {
  color: var(--metal);
}

.song-rank-row.is-top-3 .song-rank-medal {
  color: #d98a55;
}

.song-rank-cover-wrap {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
}

.song-rank-cover {
  width: 44px;
  height: 44px;
  border-radius: 10px;
}

.song-rank-cover-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(12, 15, 22, 0.52);
  color: #ffffff;
  opacity: 0;
  transition: opacity 150ms ease;
}

.song-rank-row:hover .song-rank-cover-overlay,
.song-rank-row.is-playing .song-rank-cover-overlay {
  opacity: 1;
}

.song-rank-row.is-playing .song-rank-cover-overlay {
  background: var(--accent);
  color: var(--accent-fg);
}

.song-rank-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.song-rank-title-line {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.song-rank-title-line strong {
  font-size: 14px;
  font-weight: 620;
  color: var(--fg);
  line-height: 1.3;
}

.song-rank-row.is-playing .song-rank-title-line strong {
  color: var(--accent);
}

.song-pill {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 560;
  color: var(--muted);
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
  font-variant-numeric: tabular-nums;
}

.song-pill--mine {
  color: var(--highlight);
  background: var(--accent-soft);
  border-color: var(--accent-border);
}

.song-rank-copy small {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.3;
}

.song-rank-actions {
  position: relative;
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  opacity: 0.72;
  transition: opacity 150ms ease;
}

.song-rank-row:hover .song-rank-actions,
.song-rank-row:focus-within .song-rank-actions {
  opacity: 1;
}

.song-rank-stats {
  position: relative;
  flex-shrink: 0;
  min-width: 68px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}

.song-rank-stats strong {
  font-size: 14px;
  font-weight: 700;
  color: var(--fg);
  line-height: 1.2;
}

.song-rank-stats strong small {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}

.song-rank-stats span {
  font-size: 11px;
  color: var(--muted);
}

.song-rank-more {
  display: flex;
  justify-content: center;
  padding-top: 4px;
}

@media (max-width: 760px) {
  .board-hero {
    padding: 14px;
    gap: 13px;
  }

  .board-hero__controls {
    width: 100%;
    justify-content: space-between;
  }

  .board-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .song-rank-row {
    padding: 8px 10px 8px 8px;
    gap: 7px;
  }

  .song-rank-main-hit {
    gap: 9px;
  }

  .song-rank-medal {
    width: 26px;
    font-size: 14px;
  }

  .song-rank-cover-wrap,
  .song-rank-cover {
    width: 40px;
    height: 40px;
  }

  .song-rank-actions {
    opacity: 1;
  }

  .song-rank-stats {
    min-width: 54px;
  }
}

@media (max-width: 460px) {
  .song-pill:not(.song-pill--mine) {
    display: none;
  }
}
</style>
