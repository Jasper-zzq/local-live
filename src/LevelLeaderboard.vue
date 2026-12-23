<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { Crown, Flame, LoaderCircle, RefreshCw, Sparkles, Users, Zap } from "lucide-vue-next";
import { api } from "./api";
import {
  levelCurrentExp,
  levelExpInterval,
  levelInterval,
  levelRemainingExp,
  levelTitles,
  listeningExp,
  listeningLevel,
  listeningTier,
  listeningTitle,
  maxLevel,
  nextListeningTitle,
} from "../shared/listening";
import type { LeaderboardEntry, Profile } from "../shared/room";
import RoomAvatar from "./RoomAvatar.vue";
import ListeningLevel from "./ListeningLevel.vue";
import { UiButton } from "./ui";

const props = defineProps<{
  me: (Profile & { ip?: string }) | null;
  listenedMs: number;
  multiplier: number;
  studioPeers: number;
}>();

const emit = defineEmits<{ openSettings: [] }>();

const maxDisplayRows = 10;
const items = ref<LeaderboardEntry[]>([]);
const serverMyRank = ref(1);
const loading = ref(true);
const error = ref("");
let controller: AbortController | undefined;
let refreshTimer = 0;

async function load(silent = false) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  if (!silent) loading.value = true;
  error.value = "";
  try {
    const res = await api<{ items: LeaderboardEntry[]; myRank?: number }>(
      "session/leaderboard",
      undefined,
      signal,
    );
    if (signal.aborted) return;
    items.value = (res.items || []).slice(0, maxDisplayRows);
    if (typeof res.myRank === "number" && res.myRank > 0) serverMyRank.value = res.myRank;
  } catch (cause) {
    if (!signal.aborted) error.value = (cause as Error).message || "等级排行榜加载失败";
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

onMounted(() => {
  void load();
  refreshTimer = window.setInterval(() => void load(true), 12000);
});

onUnmounted(() => {
  controller?.abort();
  window.clearInterval(refreshTimer);
});

watch(
  () => [props.me?.name, props.me?.avatar, props.me?.avatarUrl],
  () => void load(true),
);

const myLevel = computed(() => listeningLevel(props.listenedMs));
const myExp = computed(() => listeningExp(props.listenedMs));
const myCurrentExp = computed(() => levelCurrentExp(props.listenedMs));
const myRemainingExp = computed(() => levelRemainingExp(props.listenedMs));
const myNextTitle = computed(() => nextListeningTitle(myLevel.value));
const myProgressPct = computed(() =>
  Math.min(100, Math.round(((props.listenedMs % levelInterval) / levelInterval) * 100)),
);

const rateLabel = computed(() => {
  if (props.multiplier >= 2.5) {
    const countText = props.studioPeers > 1 ? `演播厅 ${props.studioPeers} 人共鸣` : "演播厅共鸣";
    return `${countText} · +${props.multiplier} EXP/秒`;
  }
  if (props.multiplier >= 1.8) return "听歌双倍 · +2 EXP/秒";
  return "在线挂机 · +1 EXP/秒";
});

const liveRows = computed<LeaderboardEntry[]>(() => {
  const updated = items.value.map((row) => {
    if (!row.mine) return row;
    return {
      ...row,
      name: props.me?.name || row.name,
      avatar: props.me?.avatar ?? row.avatar,
      avatarUrl: props.me?.avatarUrl ?? row.avatarUrl,
      level: myLevel.value,
      title: listeningTitle(myLevel.value),
      tier: listeningTier(myLevel.value),
      exp: myExp.value,
      progress: (props.listenedMs % levelInterval) / levelInterval,
      online: true,
      listening: props.multiplier > 1,
      multiplier: props.multiplier,
      studioPeers: props.studioPeers,
    };
  });
  updated.sort((a, b) => b.exp - a.exp || Number(b.listening) - Number(a.listening));
  return updated.slice(0, maxDisplayRows).map((row, i) => ({ ...row, rank: i + 1 }));
});

const myRank = computed(() => liveRows.value.find((r) => r.mine)?.rank || serverMyRank.value || 1);

function rowStatusText(entry: LeaderboardEntry): string {
  const mult = entry.multiplier || (entry.listening ? 2 : entry.online ? 1 : 0);
  if (mult >= 2.5) {
    return entry.studioPeers > 1 ? `${entry.studioPeers}人共鸣 ${mult}×` : `共鸣 ${mult}×`;
  }
  if (entry.listening) return "听歌 2×";
  if (entry.online) return "在线 1×";
  return "";
}
</script>

<template>
  <section class="level-board" aria-label="音乐室用户等级排行榜">
    <div v-if="props.me" class="my-status-card">
      <div class="my-status-top">
        <button
          type="button"
          class="my-profile-trigger"
          title="点击前往设置修改头像或昵称"
          @click="emit('openSettings')"
        >
          <RoomAvatar :avatar="props.me.avatar" :src="props.me.avatarUrl" :user="props.me" size="lg" />
          <div class="my-identity">
            <div class="my-name-line">
              <strong class="truncate">{{ props.me.name }}</strong>
              <span class="my-rank-pill">第 #{{ myRank }} 名</span>
            </div>
            <div class="my-tag-line">
              <ListeningLevel :level="myLevel" size="md" />
            </div>
          </div>
        </button>

        <div
          class="exp-rate-pill"
          :class="{
            resonance: props.multiplier >= 2.5,
            double: props.multiplier >= 1.8 && props.multiplier < 2.5,
          }"
        >
          <Flame v-if="props.multiplier >= 2.5" :size="13" fill="currentColor" />
          <Zap v-else-if="props.multiplier >= 1.8" :size="13" fill="currentColor" />
          <Sparkles v-else :size="13" />
          <span>{{ rateLabel }}</span>
        </div>
      </div>

      <div class="my-exp-bar">
        <div class="my-exp-labels">
          <span>累计 <b>{{ myExp.toLocaleString("zh-CN") }}</b> EXP</span>
          <span v-if="myLevel < maxLevel">
            本级 {{ myCurrentExp }} / {{ levelExpInterval }} · 距「{{ myNextTitle }}」差 {{ myRemainingExp }} EXP
          </span>
          <span v-else>
            已登顶至高职位「{{ levelTitles[levelTitles.length - 1] }}」 · 距 Lv.{{ myLevel + 1 }} 差 {{ myRemainingExp }} EXP
          </span>
        </div>
        <div class="exp-track" role="progressbar" :aria-valuenow="myProgressPct" aria-valuemin="0" aria-valuemax="100">
          <div class="exp-fill" :style="{ width: `${myProgressPct}%` }"></div>
        </div>
      </div>

      <div class="board-actions">
        <span class="rule-hint">
          演播厅人越多经验越快（最高 5×），点歌、获赞、送礼、全场大场景礼物与分享歌单均可触发额外联动经验
        </span>
        <div class="board-action-btns">
          <span class="member-count-tag">
            <Users :size="13" />前 {{ liveRows.length }} 名（最多显示 10 名）
          </span>
          <UiButton variant="ghost" size="xs" :loading="loading" @click="load()">
            <RefreshCw v-if="!loading" :size="13" />刷新排行
          </UiButton>
        </div>
      </div>
    </div>

    <div v-if="error" class="notice error" role="alert">
      <div>
        {{ error }}
        <UiButton variant="subtle" size="xs" @click="load()">重试</UiButton>
      </div>
    </div>
    <div v-else-if="loading && !liveRows.length" class="empty-state">
      <LoaderCircle class="spin" :size="30" />
      <p>正在加载用户等级排行榜…</p>
    </div>
    <div v-else class="rank-table" role="list" aria-label="前十名用户等级排行">
      <div
        v-for="entry in liveRows"
        :key="`${entry.rank}:${entry.name}`"
        class="rank-row"
        :class="[
          entry.rank <= 3 ? `is-top-${entry.rank}` : '',
          { 'is-mine': entry.mine },
        ]"
        role="listitem"
      >
        <div class="rank-medal">
          <Crown v-if="entry.rank <= 3" :size="16" class="medal-crown" />
          <span>{{ entry.rank }}</span>
        </div>

        <RoomAvatar :avatar="entry.avatar" :src="entry.avatarUrl" :user="entry" />

        <div class="rank-user">
          <div class="rank-user__top">
            <strong class="truncate">{{ entry.name }}</strong>
            <span v-if="entry.mine" class="mine-tag">我</span>
            <span
              v-if="rowStatusText(entry)"
              class="live-pill"
              :class="{
                'is-resonance': (entry.multiplier || 0) >= 2.5,
                'is-listening': entry.listening && (entry.multiplier || 0) < 2.5,
                'is-online': !entry.listening && entry.online,
              }"
            >
              {{ rowStatusText(entry) }}
            </span>
          </div>
          <div class="rank-user__bottom">
            <ListeningLevel :level="entry.level" />
          </div>
        </div>

        <div class="rank-score">
          <strong>{{ entry.exp.toLocaleString("zh-CN") }} <small>EXP</small></strong>
          <div class="mini-exp-track" aria-hidden="true">
            <i :style="{ width: `${Math.round(entry.progress * 100)}%` }"></i>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.level-board {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.my-status-card {
  padding: 18px 20px;
  border-radius: 16px;
  background:
    radial-gradient(circle at 12% 0%, rgba(242, 87, 73, 0.16), transparent 55%),
    radial-gradient(circle at 90% 100%, rgba(99, 102, 241, 0.14), transparent 55%),
    rgba(255, 255, 255, 0.038);
  border: 1px solid rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow: visible;
}

.my-status-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.my-profile-trigger {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 8px 4px 4px;
  margin: -4px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  text-align: left;
  min-width: 0;
  overflow: visible;
}

.my-profile-trigger:hover {
  background: rgba(255, 255, 255, 0.05);
}

.my-identity {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.my-name-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.my-name-line strong {
  font-size: 16px;
  font-weight: 650;
  color: #f7f6f2;
}

.my-rank-pill {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  color: #ffd59e;
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(251, 191, 36, 0.32);
  font-variant-numeric: tabular-nums;
}

.exp-rate-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #a7f3d0;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(52, 211, 153, 0.32);
  font-variant-numeric: tabular-nums;
}

.exp-rate-pill.double {
  color: #ffe4c4;
  background: linear-gradient(135deg, rgba(242, 87, 73, 0.24), rgba(245, 158, 11, 0.22));
  border-color: rgba(251, 146, 60, 0.48);
  box-shadow: 0 4px 14px rgba(242, 87, 73, 0.18);
}

.exp-rate-pill.resonance {
  color: #fef08a;
  background: linear-gradient(135deg, rgba(244, 63, 94, 0.32), rgba(245, 158, 11, 0.28), rgba(168, 85, 247, 0.28));
  border-color: rgba(253, 224, 71, 0.6);
  box-shadow: 0 4px 18px rgba(244, 63, 94, 0.28);
}

.my-exp-bar {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.my-exp-labels {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.my-exp-labels b {
  color: #f6f5f2;
  font-weight: 650;
}

.exp-track {
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.exp-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #f25749 0%, #fb923c 55%, #fde047 100%);
  transition: width 320ms var(--ease-out);
}

.board-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.rule-hint {
  flex: 1 1 240px;
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.5;
}

.board-action-btns {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.member-count-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--metal);
  font-variant-numeric: tabular-nums;
}

/* Rank List */
.rank-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rank-row {
  display: grid;
  grid-template-columns: 38px auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.028);
  border: 1px solid rgba(255, 255, 255, 0.055);
  transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out);
}

.rank-row:hover {
  background: rgba(255, 255, 255, 0.05);
}

.rank-row.is-mine {
  background: linear-gradient(90deg, rgba(242, 87, 73, 0.11), rgba(255, 255, 255, 0.03));
  border-color: rgba(242, 87, 73, 0.3);
}

.rank-row.is-top-1 {
  background: linear-gradient(90deg, rgba(251, 191, 36, 0.13), rgba(255, 255, 255, 0.03));
  border-color: rgba(251, 191, 36, 0.34);
}

.rank-row.is-top-2 {
  background: linear-gradient(90deg, rgba(203, 213, 225, 0.11), rgba(255, 255, 255, 0.03));
  border-color: rgba(203, 213, 225, 0.26);
}

.rank-row.is-top-3 {
  background: linear-gradient(90deg, rgba(217, 119, 6, 0.12), rgba(255, 255, 255, 0.03));
  border-color: rgba(217, 119, 6, 0.28);
}

.rank-medal {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  font: 700 16px/1 "Barlow Condensed", sans-serif;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.is-top-1 .rank-medal {
  color: #fde047;
}

.is-top-2 .rank-medal {
  color: #e2e8f0;
}

.is-top-3 .rank-medal {
  color: #fdba74;
}

.rank-user {
  min-width: 0;
  display: grid;
  gap: 5px;
}

.rank-user__top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.rank-user__top strong {
  font-size: 14px;
  font-weight: 600;
  color: #f3f2ee;
}

.mine-tag {
  flex: none;
  font-size: 10px;
  font-weight: 650;
  padding: 1px 6px;
  border-radius: 999px;
  color: #ffc5ba;
  background: rgba(242, 87, 73, 0.22);
}

.live-pill {
  flex: none;
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.live-pill.is-resonance {
  color: #fef08a;
  background: linear-gradient(120deg, rgba(244, 63, 94, 0.26), rgba(245, 158, 11, 0.26));
  border: 1px solid rgba(253, 224, 71, 0.45);
}

.live-pill.is-listening {
  color: #fed7aa;
  background: rgba(249, 115, 22, 0.2);
  border: 1px solid rgba(251, 146, 60, 0.34);
}

.live-pill.is-online {
  color: #a7f3d0;
  background: rgba(16, 185, 129, 0.16);
  border: 1px solid rgba(52, 211, 153, 0.28);
}

.rank-score {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  font-variant-numeric: tabular-nums;
}

.rank-score strong {
  font-size: 13.5px;
  font-weight: 650;
  color: #f3f2ee;
}

.rank-score small {
  font-size: 10.5px;
  font-weight: 500;
  color: var(--muted);
}

.mini-exp-track {
  width: 64px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.mini-exp-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #f25749, #fbbf24);
}

@media (max-width: 760px) {
  .my-status-card {
    padding: 14px;
    gap: 12px;
  }
  .my-name-line strong {
    font-size: 15px;
  }
  .rank-row {
    grid-template-columns: 30px auto minmax(0, 1fr) auto;
    gap: 9px;
    padding: 10px 11px;
  }
  .mini-exp-track {
    width: 50px;
  }
}
</style>
