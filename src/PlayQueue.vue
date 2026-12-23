<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { AudioLines, Crosshair, GripVertical, ListMusic, Trash2, X } from "lucide-vue-next";
import { current, currentIndex, following, roomTrack, playTrack } from "./player";
import { trackKey } from "./library";
import { library } from "./store";
import { modes, modeLabels, modeIcons, trackLength, displayTitle } from "./presentation";
import TrackCover from "./TrackCover.vue";
import { UiButton, UiSelect, UiModal, type SelectOption } from "./ui";

const modeOptions: SelectOption[] = modes.map((m) => ({
  value: m,
  label: modeLabels[m],
  icon: modeIcons[m],
}));

const list = ref<HTMLElement>();
const confirm = ref<InstanceType<typeof UiModal>>();
const dragging = ref(-1);
const target = ref(-1);
const count = computed(() => (following.value ? roomTrack.value?.total || 0 : library.queue.length));
const index = computed(() => (following.value ? (roomTrack.value?.index ?? -1) : currentIndex.value));
async function locate() {
  await nextTick();
  const el = list.value,
    item = el?.querySelector<HTMLElement>(".is-current");
  if (el && item) el.scrollTop = item.offsetTop - (el.clientHeight - item.offsetHeight) / 2;
}
onMounted(locate);
watch(() => current.value?.id, locate);
function move(from: number, to: number) {
  if (from < 0 || from >= library.queue.length || to < 0 || to >= library.queue.length || from === to)
    return;
  const [track] = library.queue.splice(from, 1);
  library.queue.splice(to, 0, track);
}
function endDrag(event: PointerEvent) {
  if (dragging.value < 0) return;
  if (event.type === "pointerup") move(dragging.value, target.value);
  dragging.value = target.value = -1;
}
function drag(event: PointerEvent) {
  if (dragging.value < 0 || !list.value) return;
  const rect = list.value.getBoundingClientRect();
  if (event.clientY < rect.top + 32) list.value.scrollTop -= 12;
  if (event.clientY > rect.bottom - 32) list.value.scrollTop += 12;
  const row = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>("[data-index]");
  if (row) target.value = Number(row.dataset.index);
}
function beginDrag(event: PointerEvent, from: number) {
  if (!event.isPrimary || event.button !== 0) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  dragging.value = target.value = from;
}
function clear() {
  if (!following.value) library.queue = current.value && current.value.source !== "request" ? [current.value] : [];
  confirm.value?.close();
}
</script>
<template>
  <div class="queue-heading">
    <strong>{{ following ? "跟听队列" : "播放队列" }} · {{ count }}</strong>
    <UiButton
      v-if="index >= 0"
      variant="icon"
      size="xs"
      aria-label="定位当前歌曲"
      title="定位当前歌曲"
      @click="locate"
    >
      <Crosshair :size="15" />
    </UiButton>
    <UiSelect
      v-if="!following"
      v-model="library.mode"
      class="queue-mode-select"
      :options="modeOptions"
      variant="ghost"
      size="sm"
      aria-label="队列播放模式"
    />
  </div>
  <div class="queue-list" ref="list">
    <template v-if="following">
      <p class="muted">{{ following.name }} 的演播厅</p>
      <template v-if="roomTrack">
        <div
          v-for="(title, i) in roomTrack.queue"
          :key="i"
          class="queue-item"
          :class="{ 'is-current': roomTrack.queueStart + i === index }"
        >
          <small>{{ roomTrack.queueStart + i + 1 }}</small
          ><strong class="truncate" :title="title">{{ displayTitle(title) }}</strong>
        </div>
      </template>
      <p v-else class="muted">等待房主播放</p>
    </template>
    <template v-else>
      <div v-if="!count" class="queue-empty">
        <ListMusic :size="32" />
        <p>播放队列为空</p>
      </div>
      <div
        v-for="(track, i) in library.queue"
        :key="trackKey(track)"
        v-memo="[track, i === index, i === dragging, i === target]"
        :data-index="i"
        class="queue-item"
        :class="{ 'is-current': i === index, moving: i === dragging, drop: i === target }"
      >
        <button
          class="handle"
          :aria-label="'调整顺序 ' + track.title"
          title="拖动排序，或按上下方向键"
          @pointerdown="beginDrag($event, i)"
          @pointermove="drag"
          @pointerup="endDrag"
          @pointercancel="endDrag"
          @lostpointercapture="endDrag"
          @keydown.up.prevent="move(i, i - 1)"
          @keydown.down.prevent="move(i, i + 1)"
        >
          <AudioLines v-if="index === i" :size="16" /><GripVertical v-else :size="14" />
        </button>
        <button class="queue-song" @click="playTrack(track)" :title="track.title">
          <TrackCover :track="track" /><span
            ><strong class="truncate">{{ displayTitle(track.title) }}</strong>
            <small class="truncate">{{ track.artist || "未知歌手" }}</small></span
          >
        </button>
        <small>{{ trackLength(track) }}</small>
        <button
          class="remove"
          :aria-label="'移出队列 ' + track.title"
          @click="library.queue.splice(i, 1)"
        >
          <X :size="15" />
        </button>
      </div>
    </template>
  </div>
  <div v-if="!following && count" class="queue-footer">
    <UiButton variant="ghost" size="sm" @click="confirm?.showModal()">
      <Trash2 :size="15" />清空队列
    </UiButton>
  </div>
  <UiModal ref="confirm" title="清空播放队列？" width="380px" @close="confirm?.close()">
    <p class="confirm-copy">保留当前播放的歌曲，歌单和收藏不受影响。</p>
    <div class="dialog-actions">
      <UiButton @click="confirm?.close()">取消</UiButton
      ><UiButton variant="danger" @click="clear">确定清空</UiButton>
    </div>
  </UiModal>
</template>
<style scoped>
.queue-heading,
.queue-footer,
.queue-item {
  display: flex;
  align-items: center;
}
.queue-heading,
.queue-footer {
  padding: 10px 14px;
  gap: 6px;
}
.queue-mode-select {
  margin-left: auto;
}
.confirm-copy {
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 16px;
}
.queue-list {
  position: relative;
  overflow-y: auto;
  min-height: 0;
  flex: 1;
  padding: 4px 10px;
}
.queue-empty {
  text-align: center;
  padding: 30% 0;
  color: var(--muted);
}
.queue-empty p {
  margin-top: 12px;
}
.queue-item {
  gap: 7px;
  padding: 6px 8px;
  min-height: 52px;
  border-radius: var(--radius-md);
  border-bottom: 1px solid var(--line);
  content-visibility: auto;
  contain-intrinsic-size: auto 52px;
  transition: background-color 140ms var(--ease-out);
}
.queue-item.is-current {
  background: var(--glass-active);
  box-shadow: var(--glass-active-shadow);
  border-bottom-color: transparent;
}
.queue-item small {
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.queue-item button {
  border: 0;
  background: transparent;
  padding: 0;
}
.queue-item button:hover:not(:disabled) {
  background: transparent;
}
.handle,
.remove {
  min-width: 26px;
  height: 28px;
  border-radius: 50%;
  color: var(--muted);
}
.remove:hover:not(:disabled) {
  background: var(--glass-control-hover);
}
.handle {
  touch-action: none;
  cursor: grab;
}
.queue-item:hover {
  background: var(--glass-control);
}
.queue-item.is-current:hover {
  background: var(--glass-card-hover);
}
.queue-song {
  min-width: 0;
  flex: 1;
  justify-content: flex-start;
  text-align: left;
}
.queue-song span:not(.art) {
  display: grid;
  min-width: 0;
  gap: 4px;
}
.queue-song .art {
  width: 38px;
}
.queue-item strong {
  font-weight: 500;
}
.is-current :is(.handle, strong),
.remove:hover {
  color: var(--accent);
}
.moving {
  opacity: 0.6;
}
.drop {
  border-color: var(--accent);
}
.queue-footer {
  border-top: 1px solid var(--line);
  justify-content: end;
}
@media (max-width: 760px) {
  .handle,
  .remove {
    min-width: 36px;
    height: 44px;
  }
}
</style>
