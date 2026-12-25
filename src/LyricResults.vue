<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ChevronDown, Link2, LoaderCircle } from "lucide-vue-next";
import { trackKey } from "./library";
import { displayTitle } from "./presentation";
import { lyricSourceNames } from "./lyric-matching";
import {
  chooseLyricCandidate, current, following, formatTime, lyricError, previewLyricCandidate, roomTrack,
} from "./player";
import type { Track } from "./types";
import { UiButton } from "./ui";

const props = defineProps<{ items: Track[] }>();
const emit = defineEmits<{ applied: [] }>();
const selected = ref("");
const raw = ref("");
const expanded = ref(false);
const error = ref("");
const action = ref<"preview" | "associate" | null>(null);
const target = computed(() =>
  current.value && !(following.value && (roomTrack.value?.hideLyrics || roomTrack.value?.hideTitle))
    ? trackKey(current.value)
    : "",
);
let request: AbortController | undefined;
function reset() {
  request?.abort();
  selected.value = raw.value = error.value = "";
  expanded.value = false;
  action.value = null;
}
onBeforeUnmount(reset);
watch(target, reset, { flush: "sync" });
watch(() => props.items, (items) => {
  if (selected.value && !items.some((item) => trackKey(item) === selected.value)) reset();
});

const excerpt = computed(() => raw.value.split("\n", 7).slice(0, 6).join("\n"));
async function apply(item: Track, associate: boolean) {
  if (!target.value || !raw.value) return;
  const ok = await chooseLyricCandidate(item, associate, raw.value);
  if (ok) emit("applied");
  else error.value = lyricError.value;
}
async function select(item: Track, associate = false) {
  const id = trackKey(item);
  if (selected.value === id) {
    if (action.value) {
      // A click on 关联 while the preview loads reuses that same request.
      if (associate) action.value = "associate";
      else reset();
      return;
    }
    if (associate && raw.value) return apply(item, true);
    if (!associate && !error.value) return reset();
  }
  reset();
  selected.value = id;
  action.value = associate ? "associate" : "preview";
  request = new AbortController();
  const { signal } = request;
  try {
    const text = await previewLyricCandidate(item, signal);
    if (signal.aborted) return;
    raw.value = text;
    if (action.value === "associate") await apply(item, true);
  } catch (cause) {
    if (!signal.aborted) error.value = (cause as Error).message;
  } finally {
    if (!signal.aborted) action.value = null;
  }
}
</script>

<template>
  <div class="lyric-candidates">
    <article v-for="item in items" :key="trackKey(item)" :class="{ selected: selected === trackKey(item) }">
      <div class="version-row">
        <button type="button" class="preview-toggle" :aria-expanded="selected === trackKey(item)"
          :aria-label="'预览 ' + item.title + ' ' + (item.artist || '')" @click="select(item)">
          <span>
            <strong class="truncate" :title="item.title">{{ displayTitle(item.title) }}</strong>
            <small class="truncate">{{ item.artist || "歌手未知" }} · {{ lyricSourceNames[item.source] }}
              {{ item.synced ? ' · 同步' : item.synced === false ? ' · 纯文本' : '' }}
              {{ item.duration ? ' · ' + formatTime(Number(item.duration)) : '' }}
            </small>
          </span>
          <LoaderCircle v-if="selected === trackKey(item) && action === 'preview'" class="spin" :size="16" />
          <ChevronDown v-else :size="16" />
        </button>
        <UiButton
          v-if="target"
          variant="subtle"
          size="sm"
          :aria-label="(following ? '使用 ' : '关联 ') + item.title + ' 到 ' + current?.title"
          :loading="selected === trackKey(item) && action === 'associate'"
          @click="select(item, !following)"
        >
          <Link2 v-if="!following && !(selected === trackKey(item) && action === 'associate')" :size="14" />{{ following ? "使用" : "关联" }}
        </UiButton>
      </div>
      <template v-if="selected === trackKey(item)">
        <p v-if="error" role="alert">{{ error }}</p>
        <section v-if="raw" class="lyric-preview" aria-label="歌词预览">
          <div>
            <UiButton v-if="target" size="xs" @click="apply(item, false)">仅本次使用</UiButton>
            <UiButton v-if="excerpt !== raw" variant="ghost" size="xs" @click="expanded = !expanded">
              {{ expanded ? "收起全文" : "展开全文" }}
            </UiButton>
          </div>
          <pre>{{ expanded ? raw : excerpt }}</pre>
        </section>
      </template>
    </article>
  </div>
</template>

<style scoped>
article {
  border-bottom: 1px solid var(--line);
  padding: 3px 8px;
  border-radius: 10px;
  transition: background-color 150ms var(--ease-out);
}
article:hover {
  background: var(--glass-subtle);
}
article.selected {
  background: var(--glass-card);
  border-radius: 10px;
}
.version-row, .lyric-preview > div {
  display: flex;
  align-items: center;
  gap: 10px;
}
.preview-toggle,
.preview-toggle:hover:not(:disabled) {
  flex: 1;
  min-width: 0;
  min-height: 58px;
  padding: 6px 0;
  justify-content: space-between;
  text-align: left;
  border: 0;
  background: transparent;
}
.preview-toggle span {
  display: grid;
  gap: 5px;
  min-width: 0;
}
.preview-toggle strong {
  font-size: 14px;
  font-weight: 550;
  color: var(--fg);
}
.preview-toggle small, .preview-toggle svg {
  color: var(--muted);
  font-size: 12px;
}
.preview-toggle svg:not(.spin) {
  transition: transform 180ms var(--ease-out);
}
.preview-toggle:hover strong, .selected strong {
  color: var(--highlight);
}
.selected .preview-toggle svg:not(.spin) { transform: rotate(180deg); }
p {
  margin: 0 0 10px;
  color: var(--danger-fg);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.lyric-preview { padding-bottom: 9px; }
.lyric-preview pre {
  margin: 8px 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
  font-size: 13px;
  line-height: 1.8;
  color: var(--metal);
}
@media (pointer: coarse) {
  .associate, .lyric-preview button { min-height: 44px; }
}
</style>
