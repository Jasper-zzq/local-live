<script setup lang="ts">
import { ref, watch } from "vue";
import { Search, Minus, Plus, LoaderCircle, RotateCcw } from "lucide-vue-next";
import {
  current,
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
  chooseLyricCandidate,
  previewLyricCandidate,
  currentLyricBinding,
  associateCurrentLyric,
  removeLyricAssociation,
  savePastedLyrics,
} from "./player";
import { lyricQuery, lyricSourceNames } from "./lyric-matching";
import type { LyricCandidate } from "./lyric-matching";
import { lyricSources } from "../shared/lyric-sources";
import { selectedLyricSources, setLyricSources } from "./lyric-preferences";
import { trackKey } from "./library";
defineProps<{ compact?: boolean }>();
const panel = ref<"search" | "paste" | null>(null);
const draft = ref("");
const pasteError = ref("");
function saveDraft() {
  try {
    savePastedLyrics(draft.value);
    resetPreview();
    draft.value = "";
    pasteError.value = "";
    panel.value = null;
  } catch (error) { pasteError.value = (error as Error).message; }
}
const query = ref("");
const preview = ref<{ candidate: LyricCandidate; raw: string } | null>(null);
const previewLoading = ref(false);
const panelError = ref("");
let previewRevision = 0;
function resetPreview() { previewRevision++; preview.value = null; previewLoading.value = false; panelError.value = ""; }
function toggleSource(id: string, event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  try { setLyricSources(checked ? [...selectedLyricSources.value, id] : selectedLyricSources.value.filter((s) => s !== id)); }
  catch (error) { panelError.value = (error as Error).message; (event.target as HTMLInputElement).checked = !checked; }
}
async function inspect(candidate: LyricCandidate) {
  const ticket = ++previewRevision;
  previewLoading.value = true; panelError.value = ""; preview.value = null;
  try {
    const raw = await previewLyricCandidate(candidate);
    if (ticket === previewRevision) preview.value = { candidate, raw };
  } catch (error) { if (ticket === previewRevision) panelError.value = (error as Error).message; }
  finally { if (ticket === previewRevision) previewLoading.value = false; }
}
function usePreview(associate: boolean) {
  if (preview.value) void chooseLyricCandidate(preview.value.candidate, associate, preview.value.raw);
}
watch(
  () => current.value && trackKey(current.value),
  () => {
    resetPreview();
    query.value = current.value ? lyricQuery(current.value) : "";
    panel.value = null;
    draft.value = "";
    pasteError.value = "";
  },
  { immediate: true },
);
watch(
  () => lyricCandidates.value.length,
  (count) => {
    if (count && !lyric.value && !panel.value) panel.value = "search";
  },
);

function search() {
  resetPreview();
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
      <button class="text-button" :aria-expanded="panel === 'paste'" @click="panel = panel === 'paste' ? null : 'paste'">{{ panel === 'paste' ? '收起输入框' : '粘贴歌词' }}</button>
      <button
        class="text-button"
        :aria-expanded="panel === 'search'"
        @click="panel = panel === 'search' ? null : 'search'"
      >
        {{ panel === 'search' ? "收起" : lyric ? "更换歌词" : "匹配歌词" }}
      </button>
      </div>
    </div>
    <div v-if="lyric && lyricTimed" class="lyric-offset-controls">
      <span
        >歌词偏移 {{ lyricOffset > 0 ? "+" : ""
        }}{{ lyricOffset.toFixed(1) }}s</span
      >
      <button
        class="icon-button"
        aria-label="歌词延后0.5秒"
        title="歌词延后0.5秒"
        @click="adjust(-0.5)"
      >
        <Minus :size="13" />
      </button>
      <button
        class="icon-button"
        aria-label="歌词提前0.5秒"
        title="歌词提前0.5秒"
        @click="adjust(0.5)"
      >
        <Plus :size="13" />
      </button>
      <button
        class="icon-button"
        aria-label="重置歌词偏移"
        title="重置歌词偏移"
        @click="lyricOffset = 0"
      >
        <RotateCcw :size="12" />
      </button>
    </div>
    <form v-if="panel === 'paste'" class="lyric-paste-form" @submit.prevent="saveDraft">
      <textarea v-model="draft" rows="6" aria-label="歌词正文" placeholder="粘贴歌词，支持纯文本或带时间戳的 LRC" @input="pasteError = ''"></textarea>
      <p v-if="pasteError" class="lyric-match-note" role="alert">{{ pasteError }}</p>
      <button :disabled="!draft.trim()" type="submit">保存到当前歌曲</button>
    </form>
    <div v-if="panel === 'search'" class="lyric-match-panel">
      <div class="lyric-binding-actions">
        <span v-if="currentLyricBinding">已关联：{{ currentLyricBinding.title }} · {{ lyricSourceNames[currentLyricBinding.source] || "原音源" }}（下次优先）</span>
        <button v-if="lyric" type="button" :disabled="lyricLoading" @click="associateCurrentLyric">{{ currentLyricBinding ? "更新关联与偏移" : "关联当前歌词" }}</button>
        <button v-if="currentLyricBinding" type="button" @click="removeLyricAssociation">取消关联</button>
      </div>
      <fieldset class="lyric-source-options">
        <legend>歌词源（也用于自动补全）</legend>
        <label v-for="source in lyricSources" :key="source.id">
          <input type="checkbox" :checked="selectedLyricSources.includes(source.id)" @change="toggleSource(source.id, $event)" />{{ source.name }}
        </label>
      </fieldset>
      <p v-if="!selectedLyricSources.length" class="lyric-match-note">请至少选择一个歌词源；当前已关闭自动补全。</p>
      <form @submit.prevent="search">
        <input
          v-model="query"
          :aria-label="compact ? '侧栏歌词关键词' : '歌词关键词'"
          maxlength="200"
          placeholder="歌曲名，可补充歌手"
        /><button :disabled="lyricLoading || !query.trim() || !selectedLyricSources.length" type="submit">
          <Search :size="14" />搜索
        </button>
      </form>
      <p v-if="lyricError" class="lyric-match-note" role="status">
        {{ lyricError }}
      </p>
      <p v-else-if="lyricCandidates.length" class="lyric-match-note">
        点击结果预览，确认后选择仅本次使用或关联此歌曲
      </p>
      <div class="lyric-candidates">
        <button
          v-for="candidate in lyricCandidates"
          :key="`${candidate.source}:${candidate.id}`"
          :disabled="lyricLoading"
          @click="inspect(candidate)"
        >
          <span
            ><strong>{{ candidate.title }}</strong
            ><small
              >{{ candidate.artist || "歌手未知" }} ·
              {{ lyricSourceNames[candidate.source] }}</small
            ></span
          ><small>{{
            candidate.exactMatch ? "名称与歌手匹配" : "手动确认"
          }}</small>
        </button>
      </div>
      <p v-if="previewLoading" class="lyric-match-note" role="status">正在读取预览…</p>
      <p v-if="panelError" class="lyric-match-note" role="alert">{{ panelError }}</p>
      <section v-if="preview" class="lyric-preview" aria-label="歌词预览">
        <strong>{{ preview.candidate.title }} · {{ lyricSourceNames[preview.candidate.source] }}</strong>
        <pre tabindex="0">{{ preview.raw }}</pre>
        <div class="lyric-binding-actions">
          <button :disabled="lyricLoading" @click="usePreview(false)">仅本次使用</button>
          <button :disabled="lyricLoading" @click="usePreview(true)">使用并关联此歌曲</button>
        </div>
      </section>
      <p
        v-for="failure in lyricFailures"
        :key="failure"
        class="lyric-match-note"
      >
        {{ failure }}
      </p>
    </div>
  </div>
</template>
