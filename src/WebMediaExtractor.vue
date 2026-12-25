<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from "vue";
import {
  AlertCircle,
  Download,
  Film,
  Globe,
  Link2,
  LoaderCircle,
  Music2,
  Pause,
  Play,
  Radio,
} from "lucide-vue-next";
import { api } from "./api";
import { newId } from "./id";
import { storeAudio } from "./local-audio";
import { inspectImportedMediaBlob } from "./local-metadata";
import { audio as mainAudio, formatTime, playing as mainPlaying } from "./player";
import { notify } from "./store";
import type { Track } from "./types";
import { UiButton, UiCheckbox, UiModal } from "./ui";

interface ExtractedMediaItem {
  id: string;
  title: string;
  artist: string;
  artwork?: string;
  formatBadge: string;
  mime: string;
  isVideoContainer: boolean;
  isHls: boolean;
  sizeBytes?: number;
  duration?: number;
  previewUrl: string;
  downloadUrl?: string;
  canDownload: boolean;
  streamUrl: string;
  referer: string;
  originLabel: string;
}

interface WebExtractionResult {
  pageUrl: string;
  pageTitle: string;
  siteName?: string;
  pageArtwork?: string;
  items: ExtractedMediaItem[];
}

const emit = defineEmits<{
  imported: [tracks: Track[], playFirst: boolean];
}>();

const modal = ref<InstanceType<typeof UiModal>>();
const inputUrl = ref("");
const extracting = ref(false);
const importing = ref(false);
const importStatus = ref("");
const importPercent = ref(0);
const error = ref("");
const result = ref<WebExtractionResult | null>(null);
const selectedIds = ref<string[]>([]);
const customTitles = reactive<Record<string, string>>({});
const saveMode = ref<"download" | "stream">("download");

const previewingId = ref("");
const previewLoadingId = ref("");
let previewAudio: HTMLAudioElement | null = null;
let previewHls: import("hls.js").default | null = null;
let extractAbort: AbortController | null = null;
let importAbort: AbortController | null = null;

function stopPreview() {
  previewingId.value = "";
  previewLoadingId.value = "";
  if (previewHls) {
    try {
      previewHls.stopLoad();
      previewHls.destroy();
    } catch {
      /* Ignore teardown errors. */
    }
    previewHls = null;
  }
  if (previewAudio) {
    try {
      previewAudio.pause();
      previewAudio.removeAttribute("src");
      previewAudio.load();
    } catch {
      /* Ignore teardown errors. */
    }
    previewAudio = null;
  }
}

function open(prefill = "") {
  if (importing.value) return;
  stopPreview();
  error.value = "";
  importStatus.value = "";
  importPercent.value = 0;
  if (prefill) {
    inputUrl.value = prefill;
    result.value = null;
    selectedIds.value = [];
  }
  modal.value?.showModal();
}

function close() {
  if (importing.value) {
    importAbort?.abort();
    return;
  }
  extractAbort?.abort();
  stopPreview();
  modal.value?.close();
}

defineExpose({ open, close });

onBeforeUnmount(() => {
  extractAbort?.abort();
  importAbort?.abort();
  stopPreview();
});

const selectedItems = computed(() =>
  (result.value?.items || []).filter((item) => selectedIds.value.includes(item.id)),
);

const hasDownloadableSelection = computed(() =>
  selectedItems.value.some((item) => item.canDownload && Boolean(item.downloadUrl)),
);

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toggleSelect(id: string, checked: boolean) {
  if (checked) {
    if (!selectedIds.value.includes(id)) selectedIds.value = [...selectedIds.value, id];
  } else {
    selectedIds.value = selectedIds.value.filter((x) => x !== id);
  }
}

function toggleSelectAll() {
  if (!result.value) return;
  if (selectedIds.value.length === result.value.items.length) {
    selectedIds.value = [];
  } else {
    selectedIds.value = result.value.items.map((item) => item.id);
  }
}

async function runExtract() {
  const url = inputUrl.value.trim();
  if (!url || extracting.value || importing.value) return;
  stopPreview();
  extractAbort?.abort();
  const controller = new AbortController();
  extractAbort = controller;
  extracting.value = true;
  error.value = "";
  result.value = null;
  selectedIds.value = [];

  try {
    const data = await api<WebExtractionResult>("extract-media", { url }, controller.signal);
    if (controller.signal.aborted) return;
    result.value = data;
    for (const key of Object.keys(customTitles)) delete customTitles[key];
    for (const item of data.items) {
      customTitles[item.id] = item.title;
    }
    if (data.items.length) {
      // Pre-select the top extracted item by default (prefer pure audio when available)
      selectedIds.value = [data.items[0].id];
      saveMode.value = data.items[0].canDownload ? "download" : "stream";
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      error.value = err instanceof Error ? err.message : "网页媒体提取失败，请检查地址";
    }
  } finally {
    if (extractAbort === controller) {
      extracting.value = false;
      extractAbort = null;
    }
  }
}

async function togglePreview(item: ExtractedMediaItem) {
  if (previewingId.value === item.id || previewLoadingId.value === item.id) {
    stopPreview();
    return;
  }
  stopPreview();
  if (mainPlaying.value) {
    try {
      mainAudio.pause();
    } catch {
      /* Ignore main player pause error. */
    }
  }

  previewLoadingId.value = item.id;
  const el = new Audio();
  previewAudio = el;

  el.onplaying = () => {
    if (previewAudio === el) {
      previewLoadingId.value = "";
      previewingId.value = item.id;
    }
  };
  el.onended = () => {
    if (previewAudio === el) stopPreview();
  };
  el.onerror = () => {
    if (previewAudio === el) {
      stopPreview();
      notify("该资源试听失败，可尝试直接下载导入");
    }
  };

  try {
    if (item.isHls) {
      const { default: Hls } = await import("hls.js");
      if (previewAudio !== el) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ manifestLoadingMaxRetry: 1 });
        previewHls = hls;
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (data.fatal && previewAudio === el) {
            stopPreview();
            notify("HLS 流试听加载失败");
          }
        });
        hls.loadSource(item.previewUrl);
        hls.attachMedia(el);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          void el.play().catch(() => stopPreview());
        });
        return;
      }
    }
    el.src = item.previewUrl;
    await el.play();
  } catch {
    if (previewAudio === el) {
      stopPreview();
      notify("无法开始试听，请检查浏览器音频权限");
    }
  }
}

async function downloadStreamAsBlob(
  url: string,
  mime: string,
  signal: AbortSignal,
  onProgress: (loaded: number, total?: number) => void,
): Promise<Blob> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || `下载失败 (HTTP ${response.status})`);
  }
  const totalHeader = Number(response.headers.get("Content-Length"));
  const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : undefined;
  const contentType = response.headers.get("Content-Type")?.split(";")[0]?.trim() || mime;

  if (!response.body) {
    const blob = await response.blob();
    onProgress(blob.size, total);
    return new Blob([blob], { type: contentType });
  }

  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  const maxLocalBytes = 256 * 1024 * 1024;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      loaded += value.byteLength;
      if (loaded > maxLocalBytes) {
        await reader.cancel();
        throw new Error("媒体体积超过 256 MB，建议改用「仅保存直链流」模式添加");
      }
      parts.push(value);
      onProgress(loaded, total);
    }
  }

  return new Blob(parts as BlobPart[], { type: contentType });
}

async function confirmImport(playFirst: boolean) {
  if (!result.value || !selectedItems.value.length || importing.value) return;
  stopPreview();
  const items = selectedItems.value;
  const controller = new AbortController();
  importAbort = controller;
  importing.value = true;
  error.value = "";
  importPercent.value = 0;

  const createdTracks: Track[] = [];
  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const editedTitle = (customTitles[item.id] || item.title).trim() || item.title;
      const shouldDownload =
        saveMode.value === "download" && item.canDownload && Boolean(item.downloadUrl);

      if (shouldDownload && item.downloadUrl) {
        importStatus.value = `正在下载 (${i + 1}/${items.length})：${editedTitle}`;
        const rawBlob = await downloadStreamAsBlob(
          item.downloadUrl,
          item.mime,
          controller.signal,
          (loaded, total) => {
            if (total) {
              const itemPct = Math.min(100, Math.round((loaded / total) * 100));
              importPercent.value = Math.round(((i + itemPct / 100) / items.length) * 100);
              importStatus.value = `正在下载 (${i + 1}/${items.length})：${formatBytes(loaded)} / ${formatBytes(total)}`;
            } else {
              importStatus.value = `正在下载 (${i + 1}/${items.length})：已接收 ${formatBytes(loaded)}`;
            }
          },
        );
        if (controller.signal.aborted) return;

        importStatus.value = `正在解析标签与音轨 (${i + 1}/${items.length})…`;
        const inspected = await inspectImportedMediaBlob(
          rawBlob,
          `${editedTitle}.${item.formatBadge.toLowerCase()}`,
          {
            title: editedTitle,
            artist: item.artist,
            album: result.value.siteName || "",
            artwork: item.artwork,
            duration: item.duration,
          },
        );
        const localId = `webfile:${newId()}`;
        await storeAudio(localId, inspected.blob);

        createdTracks.push({
          id: localId,
          source: "local",
          local: true,
          title: inspected.title,
          artist: inspected.artist,
          album: inspected.album,
          ...(inspected.duration ? { duration: inspected.duration } : {}),
          ...(inspected.artwork ? { artwork: inspected.artwork } : {}),
          formatBadge: inspected.formatBadge,
          pageUrl: result.value.pageUrl,
        });
      } else {
        const streamId = `webstream:${item.streamUrl}`;
        createdTracks.push({
          id: streamId,
          source: "local",
          local: true,
          title: editedTitle.slice(0, 200),
          artist: (item.artist || "网页媒体").slice(0, 120),
          album: (result.value.siteName || "").slice(0, 120),
          ...(item.duration ? { duration: item.duration } : {}),
          ...(item.artwork ? { artwork: item.artwork } : {}),
          formatBadge: item.formatBadge,
          streamUrl: item.streamUrl,
          referer: item.referer,
          hls: item.isHls,
          pageUrl: result.value.pageUrl,
        });
      }
      importPercent.value = Math.round(((i + 1) / items.length) * 100);
    }

    if (createdTracks.length) {
      modal.value?.close();
      emit("imported", createdTracks, playFirst);
      notify(`已成功导入 ${createdTracks.length} 首媒体到本地音乐`);
    }
  } catch (err) {
    if (controller.signal.aborted) {
      error.value = "已取消导入";
    } else {
      error.value = err instanceof Error ? err.message : "导入失败，请稍后重试";
    }
  } finally {
    importing.value = false;
    importStatus.value = "";
    importPercent.value = 0;
    importAbort = null;
  }
}
</script>

<template>
  <UiModal
    ref="modal"
    title="从网页或直链提取音视频"
    width="560px"
    :close-disabled="false"
    @close="close"
  >
    <div class="web-extractor">
      <form class="extractor-form" @submit.prevent="runExtract">
        <div class="extractor-input-row">
          <div class="extractor-url-field">
            <Globe :size="16" class="extractor-url-icon" />
            <input
              v-model="inputUrl"
              type="url"
              name="extract-source-url"
              autocomplete="off"
              maxlength="2048"
              autofocus
              :disabled="extracting || importing"
              placeholder="粘贴网页地址、B 站视频页，或 .mp4 / .mp3 / .m4a / .flac / .m3u8 链接…"
              aria-label="网页地址或音视频直链"
            />
          </div>
          <UiButton
            type="submit"
            variant="primary"
            :loading="extracting"
            :disabled="!inputUrl.trim() || importing"
          >
            {{ extracting ? "解析中" : "提取资源" }}
          </UiButton>
        </div>
        <p class="extractor-hint">
          支持自动嗅探网页内嵌音视频（播客、博客、Bilibili 视频音轨等），也支持直接输入 MP4 / MP3 / M4A / FLAC / WAV / OGG / OPUS / WebM / HLS 直链。
        </p>
      </form>

      <div v-if="error" class="extractor-alert" role="alert">
        <AlertCircle :size="16" />
        <span>{{ error }}</span>
      </div>

      <section v-if="result" class="extractor-results" aria-label="提取到的媒体资源">
        <header class="extractor-results__head">
          <div class="extractor-page-meta">
            <strong class="truncate" :title="result.pageTitle">{{ result.pageTitle }}</strong>
            <small>发现 {{ result.items.length }} 个可播放资源</small>
          </div>
          <UiButton
            v-if="result.items.length > 1"
            variant="ghost"
            size="xs"
            :disabled="importing"
            @click="toggleSelectAll"
          >
            {{ selectedIds.length === result.items.length ? "取消全选" : "全选" }}
          </UiButton>
        </header>

        <div class="extractor-list">
          <div
            v-for="item in result.items"
            :key="item.id"
            class="extractor-item"
            :class="{ 'is-selected': selectedIds.includes(item.id) }"
          >
            <div class="extractor-item__check">
              <UiCheckbox
                :checked="selectedIds.includes(item.id)"
                :disabled="importing"
                :aria-label="'选择 ' + item.title"
                @update:model-value="toggleSelect(item.id, $event)"
              />
            </div>

            <div class="extractor-item__body">
              <input
                v-model="customTitles[item.id]"
                type="text"
                autocomplete="off"
                data-1p-ignore
                data-lpignore="true"
                maxlength="180"
                class="extractor-title-input"
                :disabled="importing"
                aria-label="编辑导入后的歌曲名称"
              />
              <div class="extractor-item__tags">
                <span
                  class="format-pill"
                  :class="{
                    'is-video': item.isVideoContainer,
                    'is-hls': item.isHls,
                  }"
                >
                  <Film v-if="item.isVideoContainer" :size="11" />
                  <Radio v-else-if="item.isHls" :size="11" />
                  <Music2 v-else :size="11" />
                  {{ item.formatBadge }}
                </span>
                <span v-if="item.duration" class="meta-chip">{{ formatTime(item.duration) }}</span>
                <span v-if="formatBytes(item.sizeBytes)" class="meta-chip">
                  {{ formatBytes(item.sizeBytes) }}
                </span>
                <span class="meta-origin truncate">{{ item.originLabel }}</span>
              </div>
            </div>

            <UiButton
              variant="default"
              size="xs"
              pill
              :disabled="importing"
              :active="previewingId === item.id"
              :aria-label="previewingId === item.id ? '停止试听' : '试听 ' + item.title"
              @click="togglePreview(item)"
            >
              <LoaderCircle v-if="previewLoadingId === item.id" :size="13" class="spin" />
              <Pause v-else-if="previewingId === item.id" :size="13" fill="currentColor" />
              <Play v-else :size="13" fill="currentColor" />
              {{ previewingId === item.id ? "停止" : "试听" }}
            </UiButton>
          </div>
        </div>

        <div v-if="hasDownloadableSelection" class="extractor-mode-bar" role="radiogroup" aria-label="保存方式">
          <button
            type="button"
            role="radio"
            class="mode-option"
            :class="{ 'is-active': saveMode === 'download' }"
            :aria-checked="saveMode === 'download'"
            :disabled="importing"
            @click="saveMode = 'download'"
          >
            <Download :size="14" />
            <div>
              <strong>下载到本地音乐（推荐）</strong>
              <small>离线永久可听 · 支持演播厅共享、点歌与歌单分享</small>
            </div>
          </button>
          <button
            type="button"
            role="radio"
            class="mode-option"
            :class="{ 'is-active': saveMode === 'stream' }"
            :aria-checked="saveMode === 'stream'"
            :disabled="importing"
            @click="saveMode = 'stream'"
          >
            <Link2 :size="14" />
            <div>
              <strong>仅保存直链流</strong>
              <small>免下载秒速添加 · 适合较大视频或在线电台流</small>
            </div>
          </button>
        </div>
        <p v-else-if="selectedItems.length" class="extractor-stream-note">
          当前所选为 HLS 流媒体（<code>.m3u8</code>），将以在线代理流方式加入本地音乐。
        </p>

        <div v-if="importing" class="extractor-progress" role="status">
          <div class="extractor-progress__head">
            <LoaderCircle :size="14" class="spin" />
            <span class="truncate">{{ importStatus }}</span>
            <b>{{ importPercent }}%</b>
          </div>
          <div class="extractor-progress__track">
            <i :style="{ width: `${importPercent}%` }"></i>
          </div>
        </div>

        <div class="dialog-actions">
          <UiButton @click="close">{{ importing ? "取消下载" : "关闭" }}</UiButton>
          <UiButton
            :disabled="!selectedItems.length || importing"
            @click="confirmImport(false)"
          >
            导入到本地 ({{ selectedItems.length }})
          </UiButton>
          <UiButton
            variant="primary"
            :loading="importing"
            :disabled="!selectedItems.length"
            @click="confirmImport(true)"
          >
            <Play v-if="!importing" :size="14" fill="currentColor" />导入并播放
          </UiButton>
        </div>
      </section>
    </div>
  </UiModal>
</template>

<style scoped>
.web-extractor {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.extractor-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.extractor-input-row {
  display: flex;
  align-items: stretch;
  gap: 8px;
}

.extractor-url-field {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 11px;
  border-radius: var(--radius-md);
  background: var(--glass-input);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  transition:
    border-color 150ms var(--ease-out),
    background-color 150ms var(--ease-out),
    box-shadow 150ms var(--ease-out);
}

.extractor-url-field:focus-within {
  border-color: var(--accent-border);
  background: var(--glass-input-focus);
  box-shadow:
    0 0 0 3px var(--accent-ring),
    var(--glass-specular);
}

.extractor-url-icon {
  color: var(--muted);
  flex-shrink: 0;
}

.extractor-url-field input,
.extractor-url-field input:hover,
.extractor-url-field input:focus-visible {
  flex: 1;
  width: 100%;
  height: 38px;
  padding: 0;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  outline: none !important;
  font-size: 13.5px;
  color: var(--fg);
}

.extractor-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.extractor-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--status-bad-fg);
  background: var(--status-bad-bg);
  border: 1px solid var(--status-bad-border);
}

.extractor-alert svg {
  margin-top: 2px;
  flex-shrink: 0;
}

.extractor-results {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 4px;
  border-top: 1px solid var(--line);
}

.extractor-results__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.extractor-page-meta {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.extractor-page-meta strong {
  font-size: 13.5px;
  font-weight: 620;
  color: var(--fg);
}

.extractor-page-meta small {
  font-size: 11.5px;
  color: var(--muted);
}

.extractor-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 240px;
  overflow-y: auto;
  padding-right: 2px;
}

.extractor-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 13px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  transition:
    background-color 140ms var(--ease-out),
    border-color 140ms var(--ease-out);
}

.extractor-item.is-selected {
  background: var(--glass-active);
  border-color: var(--accent-border);
  box-shadow: var(--glass-active-shadow);
}

.extractor-item__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.extractor-title-input,
.extractor-title-input:hover {
  width: 100%;
  padding: 3px 7px;
  margin-left: -7px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  box-shadow: none;
  font-size: 13px;
  font-weight: 580;
  color: var(--fg);
}

.extractor-title-input:hover:not(:disabled) {
  background: var(--glass-subtle);
  border-color: var(--line);
}

.extractor-title-input:focus-visible {
  background: var(--glass-input-focus);
  border-color: var(--accent-border);
  box-shadow: 0 0 0 2px var(--accent-ring);
}

.extractor-item__tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

.format-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1.5px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.02em;
  color: var(--highlight);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.format-pill.is-video {
  color: var(--status-warn-fg);
  background: var(--status-warn-bg);
  border-color: var(--status-warn-border);
}

.format-pill.is-hls {
  color: var(--status-ok-fg);
  background: var(--status-ok-bg);
  border-color: var(--status-ok-border);
}

.meta-chip {
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--metal);
  background: var(--glass-control);
}

.meta-origin {
  font-size: 11px;
  color: var(--muted);
}

.extractor-mode-bar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.mode-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: 12px;
  text-align: left;
  justify-content: flex-start;
  background: var(--glass-card);
  border: 1.5px solid var(--glass-border);
  box-shadow: var(--glass-specular);
}

.mode-option:hover:not(:disabled) {
  background: var(--glass-card-hover);
}

.mode-option.is-active {
  background: var(--glass-active);
  border-color: var(--accent);
  box-shadow:
    0 0 0 2px var(--accent-ring),
    var(--glass-active-shadow);
}

.mode-option svg {
  margin-top: 2px;
  color: var(--accent);
  flex-shrink: 0;
}

.mode-option div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.mode-option strong {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--fg);
}

.mode-option small {
  font-size: 11px;
  line-height: 1.35;
  color: var(--muted);
}

.extractor-stream-note {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}

.extractor-progress {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 11px;
  background: var(--glass-subtle);
  border: 1px solid var(--line);
}

.extractor-progress__head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--metal);
}

.extractor-progress__head span {
  flex: 1;
}

.extractor-progress__head b {
  font-variant-numeric: tabular-nums;
  color: var(--fg);
}

.extractor-progress__track {
  height: 5px;
  border-radius: 999px;
  background: var(--track-bg);
  overflow: hidden;
}

.extractor-progress__track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--exp-fill);
  transition: width 160ms linear;
}

@media (max-width: 560px) {
  .extractor-input-row {
    flex-direction: column;
  }
  .extractor-url-field input {
    font-size: 16px;
  }
  .extractor-mode-bar {
    grid-template-columns: 1fr;
  }
}
</style>
