<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from "vue";
import { ArrowLeft, Camera, Disc3, FolderPlus, ListMusic, Pencil, Play, Share2 } from "lucide-vue-next";
import { api } from "./api";
import { notify } from "./store";
import { artwork, coverFailed } from "./presentation";
import { encodePlaylistCoverFile } from "./avatar-upload";
import { UiButton, UiModal } from "./ui";
import type { SharedPlaylist } from "../shared/playlists";
import type { Track } from "./types";

const props = defineProps<{ revision: number }>();
const emit = defineEmits<{ share: []; play: [Track[]]; add: [Track[]] }>();
const lists = shallowRef<SharedPlaylist[]>([]);
const selected = shallowRef<(SharedPlaylist & { tracks: Track[] })>();
const loading = ref(true);
const error = ref("");
const confirm = ref<InstanceType<typeof UiModal>>();
const editModal = ref<InstanceType<typeof UiModal>>();
const coverInput = ref<HTMLInputElement>();
const editName = ref("");
const editCover = ref("");
const editError = ref("");
const editSaving = ref(false);
const coverBusy = ref(false);
const removing = ref(false);
let listing: AbortController | undefined;
let opening: AbortController | undefined;

async function refresh() {
  listing?.abort();
  const { signal } = (listing = new AbortController());
  error.value = "";
  try {
    const result = await api<SharedPlaylist[]>("shared-playlists", undefined, signal);
    if (signal.aborted) return;
    lists.value = result;
    if (selected.value) {
      const fresh = result.find((list) => list.id === selected.value?.id);
      if (fresh) selected.value = { ...selected.value, ...fresh };
      else back();
    }
  } catch {
    if (!signal.aborted) error.value = "本地歌单加载失败";
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}
watch(() => props.revision, refresh, { immediate: true });
onUnmounted(() => {
  listing?.abort();
  opening?.abort();
});
function back() {
  opening?.abort();
  confirm.value?.close();
  editModal.value?.close();
  selected.value = undefined;
}
async function open(id: string) {
  opening?.abort();
  const { signal } = (opening = new AbortController());
  try {
    const detail = await api<SharedPlaylist & { tracks: Track[] }>("shared-playlists/" + id, undefined, signal);
    if (signal.aborted) return;
    selected.value = detail;
    document.querySelector(".browse-view")?.scrollTo(0, 0);
  } catch (cause) {
    if (!signal.aborted) notify((cause as Error).message);
  }
}

const trackCoverChoices = computed(() => {
  if (!selected.value) return [];
  const urls: string[] = [];
  for (const track of selected.value.tracks) {
    const url = artwork(track);
    if (url && !urls.includes(url)) urls.push(url);
    if (urls.length >= 6) break;
  }
  return urls;
});

function openEdit() {
  if (!selected.value?.mine || editSaving.value) return;
  editName.value = selected.value.name;
  editCover.value = selected.value.cover || "";
  editError.value = "";
  editModal.value?.showModal();
}

function closeEdit() {
  if (!editSaving.value) editModal.value?.close();
}

async function onPickCoverFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || coverBusy.value) return;
  coverBusy.value = true;
  editError.value = "";
  try {
    editCover.value = await encodePlaylistCoverFile(file);
  } catch (cause) {
    editError.value = (cause as Error).message || "封面图片处理失败";
  } finally {
    coverBusy.value = false;
  }
}

async function saveEdit() {
  if (editSaving.value || !selected.value?.mine) return;
  const name = editName.value.trim();
  if (!name) {
    editError.value = "请输入歌单名称";
    return;
  }
  editSaving.value = true;
  editError.value = "";
  try {
    const response = await fetch("/api/shared-playlists/" + selected.value.id, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, cover: editCover.value }),
      signal: AbortSignal.timeout(20000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "修改失败，请重试");
    selected.value = payload;
    editModal.value?.close();
    notify("已更新分享歌单封面与名称");
    await refresh();
  } catch (cause) {
    editError.value = (cause as Error).message || "修改失败，请重试";
  } finally {
    editSaving.value = false;
  }
}

async function remove() {
  if (removing.value || !selected.value?.mine) return;
  removing.value = true;
  try {
    const response = await fetch("/api/shared-playlists/" + selected.value.id, {
      method: "DELETE",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error();
    back();
    notify("已取消分享，原歌单仍在「我的歌单」中");
    await refresh();
  } catch {
    confirm.value?.close();
    notify("取消分享失败，请重试");
  } finally {
    removing.value = false;
  }
}
const palettes = [
  ["#782e46", "#d44a62"],
  ["#2d4678", "#4778c2"],
  ["#56387a", "#935ec4"],
  ["#734c2e", "#c48a47"],
];
function palette(id: string) {
  const [a, b] = palettes[parseInt(id[0], 16) % palettes.length];
  return { "--start": a, "--end": b };
}
</script>

<template>
  <template v-if="!selected">
    <div class="page-heading shared-heading">
      <div>
        <h1>本地歌单</h1>
        <p class="muted">音乐室成员分享的歌单</p>
      </div>
      <UiButton variant="primary" pill @click="emit('share')"><Share2 :size="16" />分享歌单</UiButton>
    </div>
    <div v-if="error" class="empty-state" role="alert">{{ error }}<UiButton @click="refresh">重试</UiButton></div>
    <div v-else-if="loading" class="empty-state" role="status">正在加载歌单…</div>
    <div v-else-if="!lists.length" class="empty-state">
      <ListMusic :size="40" /><h2>还没有人分享歌单</h2>
      <p>从「我的歌单」里选一份，让同事听听你最近的收藏。</p>
    </div>
    <div v-else class="shared-grid">
      <button v-for="item in lists" :key="item.id" :aria-label="'打开歌单 ' + item.name" @click="open(item.id)">
        <span class="cover" :style="palette(item.id)">
          <Disc3 :stroke-width="1.1" />
          <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" referrerpolicy="no-referrer" @error="coverFailed" />
          <span>{{ item.count }} 首</span>
        </span>
        <strong class="truncate">{{ item.name }}</strong>
        <small class="truncate">{{ item.author }}{{ item.mine ? " · 我" : "" }}</small>
      </button>
    </div>
  </template>
  <template v-else>
    <UiButton variant="ghost" size="sm" @click="back"><ArrowLeft :size="16" />本地歌单</UiButton>
    <div class="shared-detail">
      <div
        class="cover"
        :class="{ 'is-editable': selected.mine }"
        :style="palette(selected.id)"
        :role="selected.mine ? 'button' : undefined"
        :tabindex="selected.mine ? 0 : undefined"
        :title="selected.mine ? '点击编辑歌单封面与名称' : undefined"
        @click="selected.mine && openEdit()"
        @keydown.enter.prevent="selected.mine && openEdit()"
      >
        <Disc3 :stroke-width="1.1" />
        <img v-if="selected.cover" :src="selected.cover" alt="" referrerpolicy="no-referrer" @error="coverFailed" />
        <i v-if="selected.mine" class="edit-cover-pill" aria-hidden="true"><Camera :size="13" />换封面</i>
      </div>
      <div class="detail-copy">
        <h1>{{ selected.name }}</h1>
        <p class="muted">{{ selected.author }} 分享 · {{ selected.count }} 首</p>
        <div class="button-row">
          <UiButton variant="primary" size="sm" @click="emit('play', selected.tracks)"><Play :size="14" fill="currentColor" />播放全部</UiButton>
          <UiButton size="sm" @click="emit('add', selected.tracks)"><FolderPlus :size="15" />加入歌单</UiButton>
          <UiButton v-if="selected.mine" size="sm" @click="openEdit"><Pencil :size="14" />编辑歌单</UiButton>
          <UiButton v-if="selected.mine" size="sm" variant="ghost" @click="confirm?.showModal()">取消分享</UiButton>
        </div>
      </div>
    </div>
    <slot :tracks="selected.tracks" />

    <input
      ref="coverInput"
      hidden
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif,image/*"
      @change="onPickCoverFile"
    />
    <UiModal ref="editModal" title="编辑已分享歌单" :close-disabled="editSaving" @close="closeEdit">
      <form @submit.prevent="saveEdit">
        <div class="playlist-cover-editor">
          <button
            type="button"
            class="playlist-cover-preview"
            :disabled="editSaving || coverBusy"
            title="点击上传本地封面"
            @click="coverInput?.click()"
          >
            <img v-if="editCover" :src="editCover" alt="" referrerpolicy="no-referrer" @error="coverFailed" />
            <span v-else class="playlist-cover-placeholder"><Disc3 :size="32" /></span>
            <span class="playlist-cover-badge" aria-hidden="true"><Camera :size="13" /></span>
          </button>
          <div class="playlist-cover-controls">
            <span class="field-label">歌单封面</span>
            <div class="button-row">
              <UiButton size="xs" variant="subtle" :loading="coverBusy" :disabled="editSaving" @click="coverInput?.click()">
                <Camera v-if="!coverBusy" :size="13" />上传本地封面
              </UiButton>
              <UiButton v-if="editCover" size="xs" variant="ghost" :disabled="editSaving" @click="editCover = ''">
                恢复默认
              </UiButton>
            </div>
            <div v-if="trackCoverChoices.length" class="playlist-cover-thumbs" aria-label="选用歌单内歌曲封面">
              <button
                v-for="src in trackCoverChoices"
                :key="src"
                type="button"
                class="cover-thumb-btn"
                :class="{ selected: editCover === src }"
                title="选用此歌曲封面"
                @click="editCover = src"
              >
                <img :src="src" alt="" loading="lazy" referrerpolicy="no-referrer" @error="coverFailed" />
              </button>
            </div>
          </div>
        </div>
        <label>歌单名称
          <input v-model="editName" required maxlength="80" autofocus placeholder="输入歌单名称" :disabled="editSaving" />
        </label>
        <p v-if="editError" role="alert" class="form-error">{{ editError }}</p>
        <div class="dialog-actions">
          <UiButton :disabled="editSaving" @click="closeEdit">取消</UiButton>
          <UiButton type="submit" variant="primary" :loading="editSaving">保存修改</UiButton>
        </div>
      </form>
    </UiModal>

    <UiModal ref="confirm" title="取消分享" :close-disabled="removing" @close="confirm?.close()">
      <p>取消分享「{{ selected.name }}」后，成员将无法再打开这份歌单，上传的本地音频也会从服务器移除。你的原歌单会保留。</p>
      <div class="dialog-actions">
        <UiButton :disabled="removing" @click="confirm?.close()">保留分享</UiButton>
        <UiButton variant="danger" :loading="removing" @click="remove">确认取消分享</UiButton>
      </div>
    </UiModal>
  </template>
</template>

<style scoped>
.shared-heading { align-items: center; }
.shared-heading p, .shared-detail p { margin-top: 6px; font-size: 13px; }
.shared-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(156px, 45%), 1fr)); gap: 24px 16px; }
.shared-grid button { display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; text-align: left; padding: 0; border: 0; background: transparent; }
.shared-grid strong { font-size: 14.5px; color: var(--fg); }
.shared-grid small { font-size: 12px; color: var(--muted); }
.cover { display: grid; place-items: center; position: relative; overflow: hidden; width: 100%; aspect-ratio: 1; border-radius: 14px;
  background: linear-gradient(135deg, var(--start), var(--end)); margin-bottom: 6px; box-shadow: var(--card-elev-shadow); border: 1px solid var(--glass-border); }
.cover svg { width: 105%; height: 105%; position: absolute; left: 12%; top: 6%; color: #ffffff52; }
.cover::before { content: ""; position: absolute; inset: 0; background: repeating-radial-gradient(circle at 65% 58%, #fff1 1px, transparent 2px 5px); }
.cover img { position: absolute; inset: 0; height: 100%; width: 100%; object-fit: cover; }
.cover span { position: absolute; right: 10px; bottom: 10px; color: white; font-size: 12px; background: #10131dbf; border-radius: 6px; padding: 3px 7px; }
.cover.is-editable { cursor: pointer; }
.edit-cover-pill {
  position: absolute;
  left: 50%;
  bottom: 8px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  font-style: normal;
  font-size: 11px;
  color: #fff;
  background: rgba(18, 20, 26, 0.72);
  -webkit-backdrop-filter: blur(14px) saturate(180%);
  backdrop-filter: blur(14px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  white-space: nowrap;
  opacity: 0;
  transition: opacity 150ms ease;
}
.edit-cover-pill svg { position: static; width: 13px; height: 13px; color: currentColor; }
.cover.is-editable:hover .edit-cover-pill,
.cover.is-editable:focus-visible .edit-cover-pill {
  opacity: 1;
}
.shared-detail { display: flex; align-items: center; gap: 22px; margin: 20px 0 26px; }
.shared-detail .cover { width: min(28%, 160px); flex: none; margin: 0; }
.detail-copy { min-width: 0; overflow-wrap: anywhere; }
.detail-copy .button-row { margin-top: 16px; flex-wrap: wrap; }
@media (max-width: 760px) {
  .edit-cover-pill { opacity: 1; font-size: 10px; padding: 2px 6px; bottom: 5px; }
}
@media (max-width: 600px) {
  .shared-heading p { display: none; }
  .shared-detail { display: grid; grid-template-columns: 76px 1fr; gap: 8px 14px; }
  .shared-detail .cover { width: 76px; grid-row: 1/3; }
  .detail-copy { display: contents; }
  .detail-copy h1 { align-self: end; font-size: 21px; }
  .detail-copy p { align-self: start; margin: 0; }
  .detail-copy .button-row { grid-column: 1/-1; gap: 6px; margin-top: 8px; }
}
</style>
