<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import {
  AudioLines,
  FileText,
  Heart,
  ListPlus,
  LoaderCircle,
  MoreHorizontal,
  Music2,
  Play,
  SkipForward,
  Trash2,
} from "lucide-vue-next";
import { checkingLike, liked, toggleLike } from "./store";
import { current, following, loading, playbackError, queueNext } from "./player";
import { trackKey } from "./library";
import { trackLength, displayTitle } from "./presentation";
import { matchedStream } from "./stream-quality";
import TrackCover from "./TrackCover.vue";
import type { Track } from "./types";
import { UiButton } from "./ui";

const props = withDefaults(
  defineProps<{
    tracks: Track[];
    playable: (track: Track) => boolean;
    sourceLabel: (source: string) => string;
    providerName: (source: string) => string;
    removable: boolean;
    removeLabel?: string;
    requesting: string;
  }>(),
  {
    removeLabel: "从歌单移除",
  },
);
const emit = defineEmits<{
  select: [track: Track];
  request: [track: Track];
  expand: [track: Track];
  remove: [track: Track];
  add: [track: Track];
}>();
const menu = ref<HTMLDialogElement>();
const selected = ref<Track>();
const currentKey = computed(() => (current.value ? trackKey(current.value) : ""));
function active(track: Track) {
  return Boolean(currentKey.value) && currentKey.value === trackKey(track);
}
async function more(event: MouseEvent, track: Track) {
  const anchor = (event.currentTarget as HTMLElement).getBoundingClientRect();
  selected.value = track;
  await nextTick();
  const el = menu.value!;
  el.showModal();
  const width = el.offsetWidth,
    height = el.offsetHeight;
  const y = anchor.bottom + height + 8 > innerHeight ? anchor.top - height - 4 : anchor.bottom + 4;
  el.style.left = Math.max(8, Math.min(innerWidth - width - 8, anchor.right - width)) + "px";
  el.style.top = Math.max(8, Math.min(innerHeight - height - 8, y)) + "px";
}
function action(type: "next" | "add" | "remove") {
  menu.value?.close();
  const track = selected.value;
  if (!track) return;
  if (type === "next") queueNext(track);
  else if (type === "add") emit("add", track);
  else emit("remove", track);
}
function select(event: MouseEvent, track: Track) {
  // A double click has already fired one click. Do not start decoding twice.
  if (event.detail <= 1) emit("select", track);
}
</script>

<template>
  <div v-if="following" class="request-hint">
    <Music2 :size="15" /><span>{{ requesting ? "正在发送「" + displayTitle(requesting) + "」" : "给 " + following.name + " 点歌，全群可见" }}</span>
  </div>
  <div class="track-table" role="list" aria-label="歌曲列表">
    <div class="track-row table-head" aria-hidden="true">
      <span>歌曲</span><span class="album-col">专辑</span><span class="source-cell">来源</span
      ><span class="time-col">时长</span><span></span>
    </div>
    <div
      v-for="(track, index) in props.tracks"
      :key="trackKey(track) + ':' + index"
      v-memo="[
        track,
        index,
        active(track),
        active(track) && loading,
        active(track) ? playbackError : '',
        active(track) ? matchedStream?.service : '',
        liked(track),
        checkingLike(track),
        !!following,
        following?.name,
        !!requesting,
        requesting === track.title,
        playable(track),
      ]"
      class="track-row"
      :class="{ 'is-current': active(track) }"
      role="listitem"
      @click="select($event, track)"
      @dblclick="playable(track) && emit('expand', track)"
    >
      <button class="track-title" :aria-label="(playable(track) ? '播放 ' : '查看歌词 ') + track.title">
        <span class="row-index">
          <LoaderCircle v-if="active(track) && loading" class="spin" :size="16" />
          <AudioLines v-else-if="active(track)" :size="17" />
          <template v-else>
            <span>{{ String(index + 1).padStart(2, "0") }}</span>
            <component :is="playable(track) ? Play : FileText" class="hover-icon" :size="15" />
          </template>
        </span>
        <TrackCover :track="track" />
        <span class="song-copy">
          <strong class="song-name truncate" :title="track.title">{{ displayTitle(track.title) }}</strong>
          <small v-if="active(track) && playbackError" class="loved truncate" :title="playbackError"
            >播放失败 · 点击重试</small
          >
          <small v-else class="truncate" :title="track.artist">
            {{ track.artist || "未知歌手"
            }}<span class="mobile-origin">
              · {{ track.formatBadge ? `${providerName(track.source)} (${track.formatBadge})` : providerName(track.source) }}
            </span>
          </small>
        </span>
      </button>
      <span class="album-col truncate" :title="track.album">{{ track.album || "—" }}</span>
      <span v-if="active(track) && matchedStream" class="source-cell truncate"
        :title="providerName(track.source) + '歌单 · ' + matchedStream.matched?.title">
        {{ matchedStream.service }}
      </span>
      <span v-else class="source-cell truncate" :title="sourceLabel(track.source)">{{
        track.formatBadge ? `${providerName(track.source)} · ${track.formatBadge}` : providerName(track.source)
      }}</span>
      <span class="time-col">{{ trackLength(track) }}</span>
      <div class="row-actions" @click.stop @dblclick.stop>
        <UiButton
          v-if="following && playable(track)"
          variant="subtle"
          size="xs"
          class="request-button"
          :disabled="!!requesting"
          :loading="requesting === track.title"
          :aria-label="(track.source === 'local' ? '上传并点歌 ' : '点歌 ') + track.title"
          :title="track.source === 'local' ? '上传本地音频并在群聊点歌' : '在群聊向 ' + following.name + ' 点歌'"
          @click="emit('request', track)"
        >
          <span v-if="requesting !== track.title && track.source === 'local'">上传点歌</span>
          <template v-else-if="requesting !== track.title">点歌</template>
        </UiButton>
        <UiButton
          v-else
          variant="icon"
          size="md"
          :class="{ loved: liked(track) }"
          :active="liked(track)"
          :aria-label="(liked(track) ? '取消喜欢 ' : '喜欢 ') + track.title"
          :disabled="checkingLike(track)"
          @click="toggleLike(track)"
        >
          <LoaderCircle v-if="checkingLike(track)" class="spin" :size="18" />
          <Heart v-else :size="18" :fill="liked(track) ? 'currentColor' : 'none'" />
        </UiButton>
        <UiButton
          variant="icon"
          size="md"
          aria-haspopup="dialog"
          :aria-label="track.title + ' 更多操作'"
          @click="more($event, track)"
        >
          <MoreHorizontal :size="19" />
        </UiButton>
      </div>
    </div>
  </div>
  <dialog ref="menu" class="track-options" aria-label="歌曲操作" @click.self="menu?.close()">
    <div v-if="selected">
      <strong :title="selected.title">{{ displayTitle(selected.title) }}</strong>
      <small
        >{{ selected.artist }} · {{ sourceLabel(selected.source) }} · {{ trackLength(selected) }}</small
      >
      <button v-if="following && playable(selected)" :disabled="!!requesting" @click="menu?.close(); emit('request', selected)">
        <Music2 :size="16" />{{ selected.source === 'local' ? '上传并点歌' : '点歌' }}
      </button>
      <button v-if="following && playable(selected)" :disabled="checkingLike(selected)" @click="menu?.close(); toggleLike(selected)">
        <Heart :size="16" />{{ liked(selected) ? '取消喜欢' : '喜欢' }}
      </button>
      <button v-if="playable(selected)" @click="action('next')">
        <SkipForward :size="16" />下一首播放
      </button>
      <button @click="action('add')"><ListPlus :size="16" />加入歌单</button>
      <button v-if="removable" class="danger-item" @click="action('remove')">
        <Trash2 :size="16" />{{ props.removeLabel }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.track-table {
  container: tracks / inline-size;
}
.track-row {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(84px, 0.8fr) 50px 88px;
  align-items: center;
  gap: 12px;
  padding: 0 12px;
  min-height: var(--row-height, 62px);
  color: var(--muted);
  font-size: 13px;
  border-radius: 11px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
  transition: background-color 140ms var(--ease-out);
}
.table-head {
  min-height: 34px;
  font-size: 11.5px;
  letter-spacing: 0.02em;
  color: var(--muted);
  border-radius: 0;
  border-bottom: 1px solid var(--line-strong);
  margin-bottom: 4px;
  cursor: default;
}
.table-head > span:first-child {
  padding-left: 34px;
}
.track-row:not(.table-head) {
  content-visibility: auto;
  contain-intrinsic-size: auto 62px;
}
.track-row:not(.table-head):hover {
  background: var(--glass-control);
}
.track-row.is-current {
  background: var(--glass-active);
  box-shadow: var(--glass-active-shadow);
  border-bottom-color: transparent;
}
.track-row.is-current:hover {
  background: var(--glass-card-hover);
}
.track-title {
  border: 0;
  padding: 0;
  gap: 12px;
  text-align: left;
  justify-content: start;
  background: transparent;
  min-width: 0;
}
.track-title:hover:not(:disabled) {
  background: transparent;
}
.track-title:focus-visible {
  outline: none;
}
.track-row:has(.track-title:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  background: var(--glass-control);
}
.row-index {
  width: 22px;
  flex: none;
  font-size: 12px;
  color: var(--muted);
  display: grid;
  place-items: center;
}
.hover-icon,
.mobile-origin {
  display: none;
}
.track-row:is(:hover, :focus-within) .hover-icon {
  display: block;
}
.track-row:is(:hover, :focus-within) .row-index > span {
  display: none;
}
.song-copy {
  min-width: 0;
  display: grid;
  gap: 4px;
}
.song-copy strong {
  font-size: 14px;
  font-weight: 530;
  color: var(--fg);
}
.song-copy small {
  font-size: 12px;
  color: var(--muted);
}
.song-copy .loved,
.is-current :is(.song-name, .row-index) {
  color: var(--accent);
  font-weight: 600;
}
.row-actions {
  display: flex;
  align-items: center;
  justify-content: end;
  gap: 2px;
}
.time-col,
.row-index {
  font-variant-numeric: tabular-nums;
}
.track-options {
  margin: 0;
  width: 232px;
  padding: 0;
  position: fixed;
  background: var(--glass-floating, rgba(28, 30, 37, 0.76));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  border-radius: 14px;
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  animation: menu-pop 140ms var(--ease-out);
}
@keyframes menu-pop {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.96);
  }
}
.track-options::backdrop {
  background: rgba(0, 0, 0, 0.14);
  backdrop-filter: none;
}
.track-options > div {
  padding: 6px;
}
.track-options :is(strong, small) {
  display: block;
  overflow-wrap: anywhere;
  padding: 6px 10px;
}
.track-options small {
  color: var(--muted);
  border-bottom: 1px solid var(--line);
  margin-bottom: 5px;
}
.track-options button {
  width: 100%;
  justify-content: start;
  border: 0;
  border-radius: 7px;
  min-height: 38px;
  padding: 0 10px;
  background: transparent;
  font-size: 13px;
}
.track-options button:hover:not(:disabled) {
  background: var(--glass-control);
}
.track-options button:active:not(:disabled) {
  transform: scale(0.98);
}
.track-options button.danger-item {
  color: var(--danger-fg);
}
.track-options button.danger-item:hover:not(:disabled) {
  background: var(--status-bad-bg);
  color: var(--status-bad-fg);
}
@container tracks (max-width: 680px) {
  .track-row {
    grid-template-columns: minmax(0, 1fr) 94px 44px 80px;
    gap: 6px;
  }
  .album-col {
    display: none;
  }
}
@media (max-width: 960px) {
  .track-row {
    grid-template-columns: minmax(0, 1fr) 94px 44px 80px;
    gap: 6px;
  }
  .album-col {
    display: none;
  }
}
@container tracks (max-width: 510px) {
  .track-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px;
    padding: 4px 6px;
    min-height: 58px;
  }
  .table-head,
  .row-index,
  .album-col,
  .source-cell,
  .time-col {
    display: none;
  }
  .mobile-origin {
    display: inline;
  }
  .row-actions button {
    width: 38px;
    min-height: 38px;
    height: 38px;
  }
  .row-actions .request-button {
    width: auto;
    height: 32px;
    min-height: 32px;
  }
  .track-title {
    gap: 10px;
  }
}
@media (max-width: 760px) {
  .track-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px;
    padding: 4px 6px;
    min-height: 58px;
  }
  .table-head,
  .row-index,
  .album-col,
  .source-cell,
  .time-col {
    display: none;
  }
  .mobile-origin {
    display: inline;
  }
  .track-title {
    gap: 10px;
  }
  .track-title :deep(.art) {
    width: 42px;
  }
  .song-copy {
    gap: 3px;
  }
  .song-copy strong {
    font-size: 13.5px;
  }
  .song-copy small {
    font-size: 11.5px;
  }
  .row-actions button {
    width: 38px;
    min-height: 38px;
    height: 38px;
  }
  .row-actions .request-button {
    width: auto;
    height: 32px;
    min-height: 32px;
  }
  .track-options {
    top: auto !important;
    left: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    width: 100%;
    max-width: 100%;
    border-radius: 16px 16px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
    animation: sheet-up 180ms var(--ease-out);
  }
  @keyframes sheet-up {
    from {
      opacity: 0;
      transform: translateY(20px);
    }
  }
  .track-options::backdrop {
    background: var(--backdrop-scrim);
  }
  .track-options button {
    min-height: 46px;
  }
}
.request-hint {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--highlight);
  font-size: 13px;
  padding: 6px 0 10px;
  overflow-wrap: anywhere;
}
.row-actions .request-button {
  padding-inline: 9px;
}
</style>
