<script setup lang="ts">
import { ref, watch } from "vue";
import { Search, Minus, Plus, LoaderCircle, RotateCcw } from "lucide-vue-next";
import {
  current,
  following,
  lyric,
  lyricLoading,
  lyricPhase,
  lyricSourceLabel,
  lyricMatchedTitle,
  lyricCandidates,
  lyricFailures,
  lyricOffset,
  lyricTimed,
  lyricError,
  fetchLyric,
  lyricSearch,
  currentLyricBinding,
  associateCurrentLyric,
  removeLyricAssociation,
  savePastedLyrics,
} from "./player";
import { lyricQuery, lyricSourceNames } from "./lyric-matching";
import LyricResults from "./LyricResults.vue";
import { lyricSources } from "../shared/lyric-sources";
import { selectedLyricSources, setLyricSources } from "./lyric-preferences";
import { trackKey } from "./library";
import { displayTitle } from "./presentation";
import { UiButton, UiCheckbox } from "./ui";
defineProps<{ compact?: boolean }>();
const emit = defineEmits<{ applied: [] }>();
const panel = ref<"search" | "paste" | null>(null);
const draft = ref("");
const pasteError = ref("");
function saveDraft() {
  try {
    savePastedLyrics(draft.value);
    emit("applied");
    draft.value = "";
    pasteError.value = "";
    panel.value = null;
  } catch (error) { pasteError.value = (error as Error).message; }
}
const query = ref("");
const panelError = ref("");
function toggleSource(id: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  try { setLyricSources(checked ? [...selectedLyricSources.value, id] : selectedLyricSources.value.filter((s) => s !== id)); }
  catch (error) { panelError.value = (error as Error).message; (event.target as HTMLInputElement).checked = !checked; }
}
watch(
  () => current.value && trackKey(current.value),
  () => {
    panelError.value = "";
    query.value = lyricSearch.value || (current.value ? lyricQuery(current.value) : "");
    panel.value = lyric.value ? null : "search";
    draft.value = "";
    pasteError.value = "";
  },
  { immediate: true },
);
function search(event: SubmitEvent) {
  if (matchMedia("(max-width: 760px)").matches)
    (event.currentTarget as HTMLFormElement).querySelector("input")?.blur();
  panelError.value = "";
  if (query.value.trim() && selectedLyricSources.value.length)
    void fetchLyric({ forceFallback: true, query: query.value.trim() });
}
function adjust(value: number) {
  lyricOffset.value =
    Math.round(Math.max(-30, Math.min(30, lyricOffset.value + value)) * 10) /
    10;
}
</script>
<template>
  <div v-if="current" class="lyric-tools" :class="{ compact, expanded: panel !== null }">
    <div class="lyric-tools-summary">
      <span v-if="lyricLoading" role="status"
        ><LoaderCircle :size="13" class="spin" />{{
          lyricPhase || "正在获取歌词"
        }}</span
      >
      <span v-else-if="lyricSourceLabel" :title="lyricMatchedTitle"
        >歌词：{{ lyricSourceLabel
        }}<small>{{
          lyricTimed ? "同步歌词" : "纯文本，无时间轴"
        }}</small></span
      >
      <span v-else>尚未匹配歌词</span>
      <div class="lyric-binding-actions">
        <UiButton
          v-if="!following"
          variant="ghost"
          size="xs"
          :active="panel === 'paste'"
          :aria-expanded="panel === 'paste'"
          @click="panel = panel === 'paste' ? null : 'paste'"
        >
          {{ panel === "paste" ? "收起输入框" : "粘贴歌词" }}
        </UiButton>
        <UiButton
          variant="subtle"
          size="xs"
          :active="panel === 'search'"
          :aria-expanded="panel === 'search'"
          @click="panel = panel === 'search' ? null : 'search'"
        >
          {{ panel === "search" ? "收起" : lyric ? "更换歌词" : "匹配歌词" }}
        </UiButton>
      </div>
    </div>
    <div v-if="lyric && lyricTimed" class="lyric-offset-controls">
      <span
        >歌词偏移 {{ lyricOffset > 0 ? "+" : ""
        }}{{ lyricOffset.toFixed(1) }}s</span
      >
      <UiButton
        variant="icon"
        size="xs"
        aria-label="歌词延后0.5秒"
        title="歌词延后0.5秒"
        @click="adjust(-0.5)"
      >
        <Minus :size="13" />
      </UiButton>
      <UiButton
        variant="icon"
        size="xs"
        aria-label="歌词提前0.5秒"
        title="歌词提前0.5秒"
        @click="adjust(0.5)"
      >
        <Plus :size="13" />
      </UiButton>
      <UiButton
        variant="icon"
        size="xs"
        aria-label="重置歌词偏移"
        title="重置歌词偏移"
        @click="lyricOffset = 0"
      >
        <RotateCcw :size="12" />
      </UiButton>
    </div>
    <div v-if="!following && (lyric || currentLyricBinding)" class="lyric-binding-actions association">
      <span v-if="currentLyricBinding">
        {{ currentLyricBinding.automatic ? "已自动关联" : "已关联" }}「{{ displayTitle(currentLyricBinding.title) }}」 · {{ lyricSourceNames[currentLyricBinding.source] || "原音源" }}
      </span>
      <UiButton
        v-if="lyric"
        variant="subtle"
        size="xs"
        :disabled="lyricLoading"
        @click="associateCurrentLyric"
      >
        {{ currentLyricBinding ? "更新关联与偏移" : "关联当前歌词" }}
      </UiButton>
      <UiButton v-if="currentLyricBinding" size="xs" @click="removeLyricAssociation">
        取消关联
      </UiButton>
    </div>
    <p v-if="lyricError" class="lyric-match-note" role="status">{{ lyricError }}</p>
    <form v-if="panel === 'paste'" class="lyric-paste-form" @submit.prevent="saveDraft">
      <textarea v-model="draft" rows="6" aria-label="歌词正文" placeholder="粘贴歌词，支持纯文本或带时间戳的 LRC" @input="pasteError = ''"></textarea>
      <p v-if="pasteError" class="lyric-match-note" role="alert">{{ pasteError }}</p>
      <UiButton type="submit" variant="primary" size="sm" :disabled="!draft.trim()">
        保存到当前歌曲
      </UiButton>
    </form>
    <div v-if="panel === 'search'" class="lyric-match-panel">
      <fieldset class="lyric-source-options">
        <legend>歌词源（也用于自动补全）</legend>
        <UiCheckbox
          v-for="source in lyricSources"
          :key="source.id"
          :checked="selectedLyricSources.includes(source.id)"
          @change="toggleSource(source.id, $event)"
        >
          {{ source.name }}
        </UiCheckbox>
      </fieldset>
      <p v-if="!selectedLyricSources.length" class="lyric-match-note">已关闭自动补全。勾选至少一个歌词源即可搜索。</p>
      <form @submit.prevent="search">
        <input
          v-model="query"
          :aria-label="compact ? '侧栏歌词关键词' : '歌词关键词'"
          maxlength="200"
          placeholder="歌曲名，可补充歌手"
        /><UiButton
          type="submit"
          variant="primary"
          size="sm"
          :disabled="(lyricLoading && lyricSearch === query.trim()) || !query.trim() || !selectedLyricSources.length"
        >
          <Search :size="14" />搜索
        </UiButton>
      </form>
      <p v-if="panelError" class="lyric-match-note" role="alert">{{ panelError }}</p>
      <p v-if="lyricCandidates.length" class="lyric-match-note" role="status">
        {{ lyricCandidates.length }} 个版本 · 点歌名预览，关联到「{{ displayTitle(current.title) }}」
      </p>
      <LyricResults v-if="lyricCandidates.length" :items="lyricCandidates" @applied="emit('applied')" />
      <details v-if="lyricFailures.length" :open="!lyricCandidates.length" class="lyric-match-note">
        <summary>{{ lyricFailures.length }} 个歌词源暂时不可用</summary>
        <p v-for="failure in lyricFailures" :key="failure">{{ failure }}</p>
      </details>
    </div>
  </div>
</template>
