<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { AudioLines, Headphones, LoaderCircle, Pause, PictureInPicture2, Play, RotateCw,
  SkipBack, SkipForward, Volume2, VolumeX } from "lucide-vue-next";
import {
  activeLyric, current, duration, following, formatTime, loading, lyricLines, lyricLoading,
  lyricTimed, next, playing, previous, retryRoom, roomAudioFailed, roomMuted, roomTrack,
  time, togglePlay,
} from "./player";
import { library, notify } from "./store";
import { displayTitle } from "./presentation";
import {
  applyCustomThemeVarsToElement,
  backdropToCustomConfig,
  clearCustomThemeVarsFromElement,
  customTheme,
  followedBackdrop,
} from "./custom-theme";
import { currentTheme, getThemeOption, normalizeTheme } from "./theme";
import styles from "./desktop-lyrics.css?inline";
import { UiButton } from "./ui";

type PipWindow = Window & {
  documentPictureInPicture?: {
    requestWindow(options: { width: number; height: number }): Promise<Window>;
  };
};

const pip = (window as PipWindow).documentPictureInPicture;
const target = shallowRef<Window | null>(null);
const opening = ref(false);
let disposed = false;

function syncLyricsWindowTheme(doc: Document) {
  const hostBackdrop = followedBackdrop.value?.backdrop ?? null;
  const effectiveTheme = hostBackdrop ? normalizeTheme(hostBackdrop.theme) : currentTheme.value;
  const effectiveCustomCfg =
    hostBackdrop && effectiveTheme === "custom" ? backdropToCustomConfig(hostBackdrop) : customTheme;
  const mode =
    effectiveTheme === "custom" ? effectiveCustomCfg.mode : getThemeOption(effectiveTheme).mode;
  doc.documentElement.dataset.theme = effectiveTheme;
  doc.documentElement.dataset.themeMode = mode;
  doc.documentElement.style.colorScheme = mode;
  if (effectiveTheme === "custom") {
    applyCustomThemeVarsToElement(doc.documentElement, effectiveCustomCfg);
  } else {
    clearCustomThemeVarsFromElement(doc.documentElement);
  }
}
function close() {
  const win = target.value;
  target.value = null;
  win?.close();
}
async function toggle() {
  if (target.value) return close();
  if (opening.value) return;
  opening.value = true;
  let win: Window | null = null;
  try {
    // Open synchronously from the click, while browser user activation is available.
    win = pip
      ? await pip.requestWindow({ width: 490, height: 160 })
      : window.open("", "_blank", "popup,width=490,height=170");
    if (!win) return notify("浏览器阻止了歌词窗口，请允许此网站打开弹窗");
    if (disposed) return win.close();
    const doc = win.document;
    doc.documentElement.lang = "zh-CN";
    syncLyricsWindowTheme(doc);
    doc.title = "桌面歌词 · Music Web";
    const style = doc.createElement("style");
    style.textContent = styles;
    doc.head.append(style);
    win.addEventListener("pagehide", () => {
      if (target.value === win) target.value = null;
    }, { once: true });
    target.value = win;
    if (!pip) notify("当前浏览器不支持置顶画中画，已打开普通歌词窗口");
  } catch {
    win?.close();
    notify("无法打开桌面歌词，请在桌面版 Chrome 中允许画中画后重试");
  } finally {
    opening.value = false;
  }
}
window.addEventListener("pagehide", close);
watch(
  [
    currentTheme,
    followedBackdrop,
    () => customTheme.accent,
    () => customTheme.canvasColor,
    () => customTheme.mode,
    () => customTheme.glassOpacity,
  ],
  () => {
    const doc = target.value?.document;
    if (!doc) return;
    syncLyricsWindowTheme(doc);
  },
);
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener("pagehide", close);
  close();
});

const hidden = computed(() => following.value && roomTrack.value?.hideLyrics);
const title = computed(() => {
  if (following.value && roomTrack.value?.hideTitle) return "歌名已隐藏";
  return current.value ? displayTitle(current.value.title) : following.value ? "等待房主播放" : "Music Web";
});
const status = computed(() => {
  if (following.value) return "跟听 · " + following.value.name;
  return current.value?.artist || "";
});
const line = computed(() => {
  if (hidden.value) return "房主已隐藏歌词";
  if (!current.value) return following.value ? "等待房主播放" : "请选择一首歌曲";
  if (activeLyric.value >= 0) return lyricLines.value[activeLyric.value]?.text || "♪";
  return title.value;
});
const subtitle = computed(() => {
  if (hidden.value || !current.value) return "";
  if (lyricTimed.value) {
    const first = activeLyric.value < 0 ? lyricLines.value.findIndex(l => l.time >= 0) : activeLyric.value + 1;
    return lyricLines.value[first]?.text || "";
  }
  if (lyricLoading.value) return "正在获取歌词";
  return following.value ? "房主暂无歌词" : "暂无同步歌词";
});
</script>

<template>
  <UiButton
    variant="ghost"
    size="sm"
    class="desktop-lyrics"
    aria-label="桌面歌词"
    :active="!!target"
    :disabled="opening"
    :title="target ? '关闭桌面歌词' : pip ? '桌面歌词' : '桌面歌词（普通窗口）'"
    @click="toggle"
  >
    <PictureInPicture2 :size="17" /><span>桌面歌词</span>
  </UiButton>
  <Teleport v-if="target" :to="target.document.body">
    <main class="floating-lyrics">
      <header>
        <component :is="following ? Headphones : AudioLines" :size="17" />
        <div class="metadata">
          <strong>{{ title }}</strong><span v-if="status">{{ status }}</span>
        </div>
        <time v-if="duration">{{ formatTime(time) }} / {{ formatTime(duration) }}</time>
        <template v-if="following">
          <button v-if="roomAudioFailed" aria-label="重新同步" title="重新同步" @click="retryRoom">
            <RotateCw :size="17" />
          </button>
          <button v-else :aria-label="roomMuted ? '取消静音' : '静音'" :title="roomMuted ? '取消静音' : '静音'" @click="togglePlay">
            <component :is="roomMuted ? VolumeX : Volume2" :size="17" />
          </button>
        </template>
        <template v-else>
          <button aria-label="上一首" title="上一首" :disabled="!library.queue.length" @click="previous">
            <SkipBack :size="15" fill="currentColor" />
          </button>
          <button class="play" :aria-label="loading ? '取消加载' : playing ? '暂停' : '播放'"
            :disabled="!current && !library.queue.length" @click="togglePlay">
            <LoaderCircle v-if="loading" class="spin" :size="16" />
            <component v-else :is="playing ? Pause : Play" :size="14" fill="currentColor" />
          </button>
          <button aria-label="下一首" title="下一首" :disabled="!library.queue.length" @click="next(false)">
            <SkipForward :size="15" fill="currentColor" />
          </button>
        </template>
      </header>
      <div v-if="!hidden && !lyricTimed && lyricLines.length" class="plain" tabindex="0" :key="current?.id">
        <p v-for="(entry, index) in lyricLines" :key="index">{{ entry.text }}</p>
      </div>
      <div v-else class="lines">
        <p class="now" :title="line">{{ line }}</p>
        <p v-if="subtitle" class="upcoming" :title="subtitle">{{ subtitle }}</p>
      </div>
      <div class="progress"><i :style="{ transform: 'scaleX(' + (duration ? Math.min(1, time / duration) : 0) + ')' }" /></div>
    </main>
  </Teleport>
</template>

<style scoped>
.desktop-lyrics {
  flex: none;
  gap: 5px;
  font-size: 12px;
  white-space: nowrap;
}
.desktop-lyrics[aria-pressed="true"] { color: var(--highlight); background: var(--accent-soft); }
@media (max-width: 1199px) {
  .desktop-lyrics span { display: none; }
}
@media (max-width: 760px) {
  .desktop-lyrics { display: none !important; }
}
</style>
