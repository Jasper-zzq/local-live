<script setup lang="ts">
import { computed, ref } from "vue";
import { Share2 } from "lucide-vue-next";
import { api } from "./api";
import { library, notify } from "./store";
import { readAudio } from "./local-audio";
import { maxAudioBytes } from "../shared/room";
import { maxPlaylistTracks, playlistCoverDataUrlPattern } from "../shared/playlists";
import { normalizeMediaMime } from "../shared/media-formats";
import { studioArtwork } from "../shared/room-artwork";
import { UiButton, UiModal, UiSelect } from "./ui";

const modal = ref<InstanceType<typeof UiModal>>();
const chosen = ref("");
const error = ref("");
const progress = ref("");
const options = computed(() => library.playlists.filter(p => p.tracks.length)
  .map(p => ({ value: p.id, label: p.name + " · " + p.tracks.length + " 首" })));
const list = computed(() => library.playlists.find(p => p.id === chosen.value));
const localCount = computed(() => list.value?.tracks.filter(t => t.source === "local").length || 0);
const emit = defineEmits<{ published: [] }>();
function open(id?: string) {
  if (progress.value) return;
  error.value = "";
  chosen.value = id || options.value[0]?.value || "";
  modal.value?.showModal();
}
defineExpose({ open });
function close() {
  if (!progress.value) modal.value?.close();
}
async function share() {
  if (progress.value || !list.value?.tracks.length) return;
  const { name, cover, tracks } = list.value;
  const shareableCover =
    cover && (playlistCoverDataUrlPattern.test(cover) || Boolean(studioArtwork({ artwork: cover })))
      ? cover
      : undefined;
  if (tracks.length > maxPlaylistTracks) {
    error.value = "一次最多分享 " + maxPlaylistTracks + " 首歌曲";
    return;
  }
  error.value = "";
  progress.value = "正在准备…";
  let draft = "";
  try {
    const files = new Map<number, Blob>();
    const items = [];
    for (const [i, item] of [...tracks].entries()) {
      if (item.source === "local") {
        if (item.streamUrl) throw new Error("「" + item.title + "」为网页直链流媒体，请先在本地音乐中以「下载到本地」方式导入后再分享");
        const file = await readAudio(String(item.id));
        if (!file.size || file.size > maxAudioBytes) throw new Error("「" + item.title + "」为空或超过 128 MB");
        files.set(i, file);
        items.push({ source: "local", title: item.title, artist: item.artist, album: item.album,
          duration: item.duration, size: file.size });
      } else {
        const { id, title, source, artist, album, artwork, duration, songmid, mediaMid, vid, bvid, aid, cid, TSID, songId, songType, mvhash } = item;
        items.push({ id, title, source, artist, album, artwork, duration, songmid, mediaMid, vid, bvid, aid, cid, TSID, songId, songType, mvhash,
          urls: source === "yinyuetai" ? item.urls : undefined, manifest: source === "kuaishou" ? item.manifest : undefined });
      }
    }
    const result = await api<{ id: string }>("shared-playlists", {
      name,
      ...(shareableCover ? { cover: shareableCover } : {}),
      tracks: items,
    });
    draft = result.id;
    let done = 0;
    for (const [index, file] of files) {
      progress.value = "上传音频 " + (++done) + " / " + files.size;
      const response = await fetch("/api/shared-playlists/" + draft + "/audio/" + index, {
        method: "PUT", headers: { "Content-Type": normalizeMediaMime(file.type, tracks[index]?.title) },
        body: file, signal: AbortSignal.timeout(180000),
      });
      if (!response.ok) throw new Error((await response.json()).error || "上传失败");
    }
    draft = "";
    modal.value?.close();
    notify("已分享「" + name + "」到本地歌单");
    emit("published");
  } catch (cause) {
    if (draft) void fetch("/api/shared-playlists/" + draft, { method: "DELETE" }).catch(() => {});
    error.value = cause instanceof Error ? cause.message : "分享失败，请重试";
  } finally { progress.value = ""; }
}
</script>

<template>
  <UiModal ref="modal" title="分享到本地歌单" :close-disabled="!!progress" @close="close">
    <form @submit.prevent="share">
      <template v-if="options.length">
        <span class="field-label">选择我的歌单</span>
        <UiSelect v-model="chosen" :options="options" :disabled="!!progress" aria-label="选择我的歌单" />
        <p class="muted">音乐室所有成员都能查看和播放这份歌单。分享的是当前版本，之后的编辑不会自动同步。</p>
        <p v-if="localCount" class="upload-note">将上传 {{ localCount }} 首本地音频到内网服务器，取消分享后会移除这些文件。请确认你有权分享。</p>
      </template>
      <p v-else class="muted">先把歌曲加入「我的歌单」，或导入本地音乐后再来分享。</p>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
      <div class="dialog-actions">
        <UiButton :disabled="!!progress" @click="close">取消</UiButton>
        <UiButton variant="primary" type="submit" :loading="!!progress" :disabled="!list?.tracks.length">
          <Share2 v-if="!progress" :size="15" />{{ progress || (localCount ? "上传并分享" : "确认分享") }}
        </UiButton>
      </div>
    </form>
  </UiModal>
</template>

<style scoped>
p { font-size: 13px; line-height: 1.65; }
.upload-note { color: var(--status-warn-fg); }
</style>
