<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  AudioLines,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock3,
  Crown,
  Disc3,
  Headphones,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
} from "lucide-vue-next";
import {
  formatCompactSongDuration,
  formatStatsDuration,
  maxStatSongs,
  type ListeningStatsResponse,
  type StatsPeriodSummary,
  type StatsRangeId,
  type StatsSongEntry,
} from "../shared/listening-stats";
import { api } from "./api";
import { trackKey } from "./library";
import { current, playing, playTrack } from "./player";
import { displayTitle } from "./presentation";
import TrackCover from "./TrackCover.vue";
import type { Track } from "./types";
import { UiButton, UiTabs, type TabItem } from "./ui";

const props = defineProps<{
  active?: boolean;
}>();

const emit = defineEmits<{
  searchSong: [query: string];
}>();

const range = ref<StatsRangeId>("week");
const expanded = ref(false);
const loading = ref(false);
const error = ref("");
const stats = ref<ListeningStatsResponse | null>(null);

const rangeTabs: TabItem[] = [
  { value: "yesterday", label: "昨日" },
  { value: "week", label: "本周" },
  { value: "month", label: "本月" },
  { value: "all", label: "全部" },
];

const fallbackPeriods: Record<StatsRangeId, StatsPeriodSummary> = {
  yesterday: {
    range: "yesterday",
    label: "昨日",
    subtitle: "昨日累计",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    songs: [],
  },
  week: {
    range: "week",
    label: "本周",
    subtitle: "周一至今",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    songs: [],
  },
  month: {
    range: "month",
    label: "本月",
    subtitle: "本月累计",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    songs: [],
  },
  all: {
    range: "all",
    label: "全部",
    subtitle: "历史累计",
    totalDurationMs: 0,
    totalPlays: 0,
    uniqueSongs: 0,
    songs: [],
  },
};

const activePeriod = computed<StatsPeriodSummary>(() => {
  return stats.value?.periods[range.value] ?? fallbackPeriods[range.value];
});

const maxPlaysInList = computed(() => {
  const first = activePeriod.value.songs[0];
  return first && first.plays > 0 ? first.plays : 1;
});

const collapsedLimit = 10;
const displayedSongs = computed(() => {
  const list = activePeriod.value.songs;
  return expanded.value || list.length <= collapsedLimit ? list : list.slice(0, collapsedLimit);
});

watch(range, () => {
  expanded.value = false;
});

async function load() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    const tz = new Date().getTimezoneOffset();
    stats.value = await api<ListeningStatsResponse>(`listening-stats?tz=${tz}`);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "听歌统计加载失败";
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.active,
  (isActive) => {
    if (isActive) void load();
  },
);

onMounted(() => {
  void load();
});

function coverTrackFor(entry: StatsSongEntry): Track {
  if (entry.track) return entry.track as Track;
  return {
    id: entry.key,
    source: "room",
    title: entry.title,
    artist: entry.artist,
    artwork: entry.artwork,
  };
}

function isSongCurrent(entry: StatsSongEntry): boolean {
  const cur = current.value;
  if (!cur) return false;
  if (entry.track && trackKey(cur) === trackKey(entry.track as Track)) return true;
  return (
    displayTitle(cur.title).toLowerCase() === displayTitle(entry.title).toLowerCase() &&
    (cur.artist || "").trim().toLowerCase() === (entry.artist || "").trim().toLowerCase()
  );
}

function handleSongActivate(entry: StatsSongEntry) {
  if (entry.track) {
    void playTrack(entry.track as Track);
    return;
  }
  const q = [displayTitle(entry.title), entry.artist].filter(Boolean).join(" ").trim();
  if (q) emit("searchSong", q);
}

function barWidthPct(entry: StatsSongEntry): number {
  if (entry.plays <= 0) return 8;
  return Math.max(10, Math.min(100, Math.round((entry.plays / maxPlaysInList.value) * 100)));
}
</script>

<template>
  <section class="settings-section listening-stats" aria-label="个人听歌统计">
    <div class="stats-head">
      <div class="stats-head__title">
        <h2><BarChart3 :size="17" class="stats-head__icon" />听歌统计</h2>
        <small>真实收听时长与常听曲目排行（单曲最多保存前 {{ maxStatSongs }} 首）</small>
      </div>
      <div class="stats-head__controls">
        <UiTabs
          v-model="range"
          :items="rangeTabs"
          variant="segmented"
          size="sm"
          aria-label="听歌统计时间维度"
        />
        <UiButton
          variant="ghost"
          size="xs"
          :loading="loading"
          aria-label="刷新听歌统计"
          @click="load"
        >
          <RefreshCw v-if="!loading" :size="13" />刷新
        </UiButton>
      </div>
    </div>

    <div class="stats-summary-grid">
      <div class="stats-metric stats-metric--primary">
        <span class="stats-metric__label">
          <Clock3 :size="13" />{{ activePeriod.label }}听歌总时长
        </span>
        <strong class="stats-metric__value">
          {{ formatStatsDuration(activePeriod.totalDurationMs) }}
        </strong>
        <small class="stats-metric__sub">{{ activePeriod.subtitle }}</small>
      </div>

      <div class="stats-metric">
        <span class="stats-metric__label">
          <Headphones :size="13" />累计听歌次数
        </span>
        <strong class="stats-metric__value">
          {{ activePeriod.totalPlays.toLocaleString("zh-CN") }} <span class="stats-metric__unit">次</span>
        </strong>
        <small class="stats-metric__sub">单次收听满 10 秒计入</small>
      </div>

      <div class="stats-metric">
        <span class="stats-metric__label">
          <Disc3 :size="13" />常听曲目数
        </span>
        <strong class="stats-metric__value">
          {{ activePeriod.songs.length }} <span class="stats-metric__unit">首</span>
        </strong>
        <small class="stats-metric__sub">保存前 {{ maxStatSongs }} 首常听歌曲</small>
      </div>
    </div>

    <div v-if="error" class="stats-state stats-state--error" role="alert">
      <span>{{ error }}</span>
      <UiButton variant="subtle" size="xs" @click="load">重试</UiButton>
    </div>

    <div v-else-if="loading && !stats" class="stats-state">
      <LoaderCircle class="spin" :size="22" />
      <span>正在统计听歌记录…</span>
    </div>

    <div v-else-if="!activePeriod.songs.length" class="stats-empty">
      <Disc3 :size="28" :stroke-width="1.4" />
      <strong>{{ activePeriod.label }}暂无歌曲播放记录</strong>
      <small>
        {{
          activePeriod.totalDurationMs > 0
            ? `已累计收听 ${formatStatsDuration(activePeriod.totalDurationMs)}（隐藏曲名电台不计入单曲榜）`
            : "播放任意歌曲满 10 秒后，将自动计入你的常听榜与听歌时长"
        }}
      </small>
    </div>

    <div v-else class="stats-song-board">
      <div class="stats-song-board__head">
        <span>常听歌曲 TOP {{ activePeriod.songs.length }}</span>
        <small>点击歌曲可直接回放或搜索</small>
      </div>

      <ol class="stats-song-list" :aria-label="`${activePeriod.label}常听歌曲排行`">
        <li
          v-for="song in displayedSongs"
          :key="song.key"
          class="stats-song-item"
          :class="[
            song.rank <= 3 ? `is-top-${song.rank}` : '',
            { 'is-playing': isSongCurrent(song) },
          ]"
        >
          <button
            type="button"
            class="stats-song-btn"
            :title="song.track ? `点击播放 ${displayTitle(song.title)}` : `点击搜索 ${displayTitle(song.title)}`"
            @click="handleSongActivate(song)"
          >
            <span
              class="stats-song-heat"
              :style="{ width: `${barWidthPct(song)}%` }"
              aria-hidden="true"
            ></span>

            <span class="stats-song-rank">
              <Crown v-if="song.rank <= 3" :size="13" class="stats-song-crown" />
              <span>{{ song.rank }}</span>
            </span>

            <span class="stats-song-cover-wrap">
              <TrackCover :track="coverTrackFor(song)" class="stats-song-cover" />
              <span class="stats-song-play-overlay" aria-hidden="true">
                <AudioLines v-if="isSongCurrent(song) && playing" :size="14" />
                <Play v-else-if="song.track" :size="13" fill="currentColor" />
                <Search v-else :size="13" />
              </span>
            </span>

            <span class="stats-song-main">
              <strong class="truncate">{{ displayTitle(song.title) }}</strong>
              <small class="truncate">{{ song.artist || "未知歌手" }}</small>
            </span>

            <span class="stats-song-count">
              <strong>{{ song.plays }} <small>次</small></strong>
              <span class="stats-song-dur">{{ formatCompactSongDuration(song.durationMs) }}</span>
            </span>
          </button>
        </li>
      </ol>

      <div v-if="activePeriod.songs.length > collapsedLimit" class="stats-expand-bar">
        <UiButton
          variant="ghost"
          size="xs"
          @click="expanded = !expanded"
        >
          <component :is="expanded ? ChevronUp : ChevronDown" :size="14" />
          {{
            expanded
              ? `收起至前 ${collapsedLimit} 首`
              : `展开查看全部 ${activePeriod.songs.length} 首`
          }}
        </UiButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.listening-stats {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.stats-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.stats-head__title {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.stats-head__title h2 {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.stats-head__icon {
  color: var(--accent, #ff6b57);
}

.stats-head__title small {
  font-size: 12px;
  color: var(--muted, rgba(226, 229, 238, 0.6));
}

.stats-head__controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.stats-summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.stats-metric {
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.075);
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.stats-metric--primary {
  background: linear-gradient(
    135deg,
    rgba(255, 107, 87, 0.14) 0%,
    rgba(255, 173, 92, 0.05) 100%
  );
  border-color: rgba(255, 122, 98, 0.25);
}

.stats-metric__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--muted, rgba(226, 229, 238, 0.66));
}

.stats-metric--primary .stats-metric__label {
  color: rgba(255, 206, 194, 0.9);
}

.stats-metric__value {
  font-size: 19px;
  font-weight: 700;
  color: var(--fg, #f5f4f0);
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stats-metric__unit {
  font-size: 12px;
  font-weight: 500;
  opacity: 0.72;
}

.stats-metric__sub {
  font-size: 11px;
  color: var(--muted, rgba(214, 219, 230, 0.54));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stats-state {
  padding: 18px 14px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.03);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 13px;
  color: var(--muted, rgba(226, 229, 238, 0.68));
}

.stats-state--error {
  color: #ff9c8f;
  border: 1px solid rgba(255, 107, 87, 0.25);
}

.stats-empty {
  padding: 26px 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px dashed rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  color: var(--muted, rgba(220, 224, 235, 0.65));
}

.stats-empty strong {
  font-size: 13.5px;
  color: var(--fg, #f0efe9);
}

.stats-empty small {
  font-size: 12px;
  max-width: 360px;
  line-height: 1.45;
}

.stats-song-board {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stats-song-board__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(235, 237, 244, 0.84);
}

.stats-song-board__head small {
  font-weight: 400;
  font-size: 11.5px;
  color: var(--muted, rgba(214, 219, 230, 0.56));
}

.stats-song-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.stats-song-item {
  margin: 0;
}

.stats-song-btn {
  position: relative;
  width: 100%;
  padding: 7px 11px 7px 8px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.025);
  color: inherit;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 10px;
  overflow: hidden;
  cursor: pointer;
  transition:
    background 140ms ease,
    border-color 140ms ease,
    transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.stats-song-btn:hover {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.14);
}

.stats-song-item.is-playing .stats-song-btn {
  border-color: rgba(255, 107, 87, 0.38);
  background: rgba(255, 107, 87, 0.09);
}

.stats-song-heat {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(
    90deg,
    rgba(255, 107, 87, 0.11) 0%,
    rgba(255, 173, 92, 0.03) 100%
  );
  pointer-events: none;
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.stats-song-rank {
  position: relative;
  width: 28px;
  flex-shrink: 0;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  color: rgba(214, 219, 230, 0.62);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.stats-song-crown {
  margin-bottom: 1px;
}

.stats-song-item.is-top-1 .stats-song-rank {
  color: #ffd36a;
}

.stats-song-item.is-top-2 .stats-song-rank {
  color: #d7deeb;
}

.stats-song-item.is-top-3 .stats-song-rank {
  color: #f0a875;
}

.stats-song-cover-wrap {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
}

.stats-song-cover {
  width: 36px;
  height: 36px;
  border-radius: 8px;
}

.stats-song-play-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(12, 14, 20, 0.56);
  color: #fff;
  opacity: 0;
  transition: opacity 140ms ease;
}

.stats-song-btn:hover .stats-song-play-overlay,
.stats-song-item.is-playing .stats-song-play-overlay {
  opacity: 1;
}

.stats-song-main {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stats-song-main strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--fg, #f4f3ef);
  line-height: 1.3;
}

.stats-song-item.is-playing .stats-song-main strong {
  color: #ff9887;
}

.stats-song-main small {
  font-size: 11.5px;
  color: var(--muted, rgba(214, 219, 230, 0.58));
  line-height: 1.25;
}

.stats-song-count {
  position: relative;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-variant-numeric: tabular-nums;
}

.stats-song-count strong {
  font-size: 13px;
  font-weight: 700;
  color: var(--fg, #f4f3ef);
  line-height: 1.2;
}

.stats-song-count strong small {
  font-size: 10.5px;
  font-weight: 500;
  opacity: 0.72;
}

.stats-song-dur {
  font-size: 10.5px;
  color: var(--muted, rgba(210, 215, 228, 0.56));
}

.stats-expand-bar {
  display: flex;
  justify-content: center;
  padding-top: 4px;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .stats-head {
    flex-direction: column;
    align-items: stretch;
  }

  .stats-head__controls {
    justify-content: space-between;
  }

  .stats-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .stats-metric--primary {
    grid-column: 1 / -1;
  }
}
</style>
