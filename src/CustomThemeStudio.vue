<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ImagePlus,
  Moon,
  Pipette,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  WandSparkles,
} from "lucide-vue-next";
import {
  CUSTOM_PALETTE_PRESETS,
  clearCustomWallpaper,
  customTheme,
  customWallpaperUrl,
  extractPaletteFromCurrentWallpaper,
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
  saveCustomWallpaper,
  type CustomPalettePreset,
} from "./custom-theme";
import { notify } from "./store";
import { resetCustomTheme, setTheme, updateCustomTheme } from "./theme";
import { UiButton } from "./ui";

type ColorTarget = "accent" | "canvasColor";

const activeTarget = ref<ColorTarget>("accent");
const boardRef = ref<HTMLElement>();
const wallpaperInput = ref<HTMLInputElement>();
const nativeColorInput = ref<HTMLInputElement>();
const isDraggingWallpaper = ref(false);
const busyWallpaper = ref(false);

const currentTargetHex = computed(() =>
  activeTarget.value === "accent" ? customTheme.accent : customTheme.canvasColor,
);

// Keep HSV state in sync without losing Hue when dragging onto pure white/black edges
const hsv = ref(hexToHsv(currentTargetHex.value));
const hexDraft = ref(currentTargetHex.value.toUpperCase());
let internalColorSync = false;

watch(
  currentTargetHex,
  (nextHex) => {
    hexDraft.value = nextHex.toUpperCase();
    if (internalColorSync) return;
    const parsed = hexToHsv(nextHex);
    // Preserve hue if saturation collapsed to 0
    hsv.value = {
      h: parsed.s < 0.005 ? hsv.value.h : parsed.h,
      s: parsed.s,
      v: parsed.v,
    };
  },
  { immediate: true },
);

watch(activeTarget, () => {
  const parsed = hexToHsv(currentTargetHex.value);
  hsv.value = parsed;
  hexDraft.value = currentTargetHex.value.toUpperCase();
});

function commitHsv(nextH: number, nextS: number, nextV: number) {
  const cleanH = Math.min(360, Math.max(0, nextH));
  const cleanS = Math.min(1, Math.max(0, nextS));
  const cleanV = Math.min(1, Math.max(0, nextV));
  hsv.value = { h: cleanH, s: cleanS, v: cleanV };
  const hex = hsvToHex(cleanH, cleanS, cleanV);
  internalColorSync = true;
  setTheme("custom");
  updateCustomTheme(
    activeTarget.value === "accent" ? { accent: hex } : { canvasColor: hex },
  );
  queueMicrotask(() => {
    internalColorSync = false;
  });
}

function updateBoardFromPointer(event: PointerEvent) {
  const el = boardRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const s = (event.clientX - rect.left) / rect.width;
  const v = 1 - (event.clientY - rect.top) / rect.height;
  commitHsv(hsv.value.h, s, v);
}

function onBoardPointerDown(event: PointerEvent) {
  if (event.button !== 0 && event.pointerType === "mouse") return;
  const el = boardRef.value;
  if (!el) return;
  el.setPointerCapture(event.pointerId);
  updateBoardFromPointer(event);
}

function onBoardPointerMove(event: PointerEvent) {
  const el = boardRef.value;
  if (!el || !el.hasPointerCapture(event.pointerId)) return;
  updateBoardFromPointer(event);
}

function onBoardPointerUp(event: PointerEvent) {
  const el = boardRef.value;
  if (el?.hasPointerCapture(event.pointerId)) {
    el.releasePointerCapture(event.pointerId);
  }
}

function onHueInput(event: Event) {
  const nextHue = Number((event.target as HTMLInputElement).value);
  commitHsv(nextHue, hsv.value.s, hsv.value.v);
}

function onHexCommit() {
  const fallback = currentTargetHex.value;
  const normalized = normalizeHexColor(hexDraft.value, fallback);
  hexDraft.value = normalized.toUpperCase();
  setTheme("custom");
  updateCustomTheme(
    activeTarget.value === "accent" ? { accent: normalized } : { canvasColor: normalized },
  );
}

function onNativeColorPick(event: Event) {
  const val = (event.target as HTMLInputElement).value;
  const normalized = normalizeHexColor(val, currentTargetHex.value);
  setTheme("custom");
  updateCustomTheme(
    activeTarget.value === "accent" ? { accent: normalized } : { canvasColor: normalized },
  );
}

async function openEyedropper() {
  const EyeDropperCtor = (window as Window & { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } })
    .EyeDropper;
  if (EyeDropperCtor) {
    try {
      const result = await new EyeDropperCtor().open();
      const normalized = normalizeHexColor(result.sRGBHex, currentTargetHex.value);
      setTheme("custom");
      updateCustomTheme(
        activeTarget.value === "accent" ? { accent: normalized } : { canvasColor: normalized },
      );
      return;
    } catch {
      return;
    }
  }
  nativeColorInput.value?.click();
}

function applyPreset(preset: CustomPalettePreset) {
  setTheme("custom");
  updateCustomTheme({
    accent: preset.accent,
    canvasColor: preset.canvasColor,
    mode: preset.mode,
  });
}

function switchGlassMode(mode: "dark" | "light") {
  if (customTheme.mode === mode) return;
  const [, s, v] = [hsv.value.h, hsv.value.s, hsv.value.v];
  void s;
  void v;
  // Adapt default-like dark/light canvas tint automatically if user hasn't picked a matching polarity canvas
  const canvasHsv = hexToHsv(customTheme.canvasColor);
  let nextCanvas = customTheme.canvasColor;
  if (mode === "light" && canvasHsv.v < 0.5) {
    nextCanvas = hsvToHex(canvasHsv.h, Math.min(0.16, canvasHsv.s * 0.45), 0.95);
  } else if (mode === "dark" && canvasHsv.v > 0.65) {
    nextCanvas = hsvToHex(canvasHsv.h, Math.min(0.45, Math.max(0.2, canvasHsv.s)), 0.19);
  }
  setTheme("custom");
  updateCustomTheme({ mode, canvasColor: nextCanvas });
}

async function handleWallpaperFile(file: File | undefined) {
  if (!file || busyWallpaper.value) return;
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|avif)$/i.test(file.name)) {
    notify("请选择 PNG、JPG、WebP 或 GIF 格式的背景图片");
    return;
  }
  busyWallpaper.value = true;
  const hadWallpaper = Boolean(customWallpaperUrl.value) || customTheme.hasWallpaper;
  try {
    setTheme("custom");
    const suggested = await saveCustomWallpaper(file, customTheme.mode);
    // First-time wallpaper upload defaults to crisp original mode and airy glass transparency so the image isn't hidden
    const patch: Record<string, unknown> = {};
    if (!hadWallpaper) {
      patch.wallpaperMode = "original";
      if (customTheme.glassOpacity > 52) patch.glassOpacity = 42;
      if (customTheme.dimAmount > 22) patch.dimAmount = 16;
      if (suggested) {
        patch.accent = suggested.accent;
        patch.canvasColor = suggested.canvasColor;
      }
    }
    updateCustomTheme(patch);
    notify("自定义背景壁纸已应用");
  } catch (err) {
    notify((err as Error).message || "背景图片设置失败");
  } finally {
    busyWallpaper.value = false;
  }
}

function onPickWallpaper(event: Event) {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (input) input.value = "";
  void handleWallpaperFile(file);
}

function onDropWallpaper(event: DragEvent) {
  isDraggingWallpaper.value = false;
  const file = event.dataTransfer?.files?.[0];
  void handleWallpaperFile(file);
}

async function syncColorsFromWallpaper() {
  if (!customWallpaperUrl.value) return;
  try {
    const extracted = await extractPaletteFromCurrentWallpaper(customTheme.mode);
    if (!extracted) {
      notify("未能提取图片主色，请直接在左侧色板选取");
      return;
    }
    setTheme("custom");
    updateCustomTheme({
      accent: extracted.accent,
      canvasColor: extracted.canvasColor,
    });
    notify("已从背景图提取主题配色");
  } catch {
    notify("提取壁纸配色失败");
  }
}

async function removeWallpaper() {
  await clearCustomWallpaper();
  notify("已移除自定义背景图，恢复流光渐变底色");
}

function handleResetPalette() {
  resetCustomTheme();
  notify("已恢复默认流光配色参数");
}

const pureHueHex = computed(() => hsvToHex(hsv.value.h, 1, 1));
const loupeStyle = computed(() => ({
  left: `${(hsv.value.s * 100).toFixed(2)}%`,
  top: `${((1 - hsv.value.v) * 100).toFixed(2)}%`,
  backgroundColor: currentTargetHex.value,
}));
</script>

<template>
  <div class="custom-studio" aria-label="流光自定主题工作台">
    <!-- Left Column: Freeform 2D Color Palette -->
    <div class="custom-studio__pane">
      <div class="studio-pane__head">
        <div>
          <strong>自由调色板</strong>
          <small>在色板上任意滑动取色，界面玻璃与按钮对比度自动适配</small>
        </div>
        <div class="glass-polarity" role="group" aria-label="玻璃明暗基底">
          <button
            type="button"
            class="polarity-btn"
            :class="{ 'is-active': customTheme.mode === 'dark' }"
            @click="switchGlassMode('dark')"
          >
            <Moon :size="13" />深色玻璃
          </button>
          <button
            type="button"
            class="polarity-btn"
            :class="{ 'is-active': customTheme.mode === 'light' }"
            @click="switchGlassMode('light')"
          >
            <Sun :size="13" />浅色玻璃
          </button>
        </div>
      </div>

      <div class="target-tabs" role="tablist" aria-label="选择要调整的颜色通道">
        <button
          type="button"
          role="tab"
          class="target-tab"
          :class="{ 'is-active': activeTarget === 'accent' }"
          :aria-selected="activeTarget === 'accent'"
          @click="activeTarget = 'accent'"
        >
          <span class="target-tab__dot" :style="{ background: customTheme.accent }"></span>
          <span class="target-tab__copy">
            <strong>主强调色</strong>
            <small>{{ customTheme.accent.toUpperCase() }}</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          class="target-tab"
          :class="{ 'is-active': activeTarget === 'canvasColor' }"
          :aria-selected="activeTarget === 'canvasColor'"
          @click="activeTarget = 'canvasColor'"
        >
          <span class="target-tab__dot" :style="{ background: customTheme.canvasColor }"></span>
          <span class="target-tab__copy">
            <strong>氛围底色</strong>
            <small>{{ customTheme.canvasColor.toUpperCase() }}</small>
          </span>
        </button>
      </div>

      <!-- 2D Saturation x Value Color Board -->
      <div
        ref="boardRef"
        class="sv-board"
        :style="{ '--board-hue': pureHueHex }"
        role="slider"
        :aria-label="activeTarget === 'accent' ? '主强调色二维取色板' : '氛围底色二维取色板'"
        :aria-valuetext="currentTargetHex"
        tabindex="0"
        @pointerdown="onBoardPointerDown"
        @pointermove="onBoardPointerMove"
        @pointerup="onBoardPointerUp"
        @pointercancel="onBoardPointerUp"
      >
        <div class="sv-board__white"></div>
        <div class="sv-board__black"></div>
        <span class="sv-board__loupe" :style="loupeStyle"></span>
      </div>

      <!-- 360° Hue Slider + Hex & Eyedropper -->
      <div class="hue-row">
        <input
          type="range"
          min="0"
          max="360"
          step="1"
          :value="Math.round(hsv.h)"
          class="hue-slider"
          aria-label="色相滑杆"
          @input="onHueInput"
        />
      </div>

      <div class="hex-toolbar">
        <label class="hex-field">
          <span class="hex-field__swatch" :style="{ background: currentTargetHex }"></span>
          <input
            v-model="hexDraft"
            type="text"
            maxlength="7"
            spellcheck="false"
            aria-label="十六进制颜色值"
            @change="onHexCommit"
            @keydown.enter.prevent="onHexCommit"
          />
        </label>
        <UiButton
          variant="subtle"
          size="xs"
          title="屏幕吸色 / 系统调色盘"
          @click="openEyedropper"
        >
          <Pipette :size="13" />取色器
        </UiButton>
        <UiButton
          variant="ghost"
          size="xs"
          title="恢复默认流光配色"
          @click="handleResetPalette"
        >
          <RotateCcw :size="13" />重置
        </UiButton>
        <input
          ref="nativeColorInput"
          hidden
          type="color"
          :value="currentTargetHex"
          @input="onNativeColorPick"
        />
      </div>

      <div class="preset-row">
        <span class="preset-row__label">灵感色卡</span>
        <div class="preset-swatches">
          <button
            v-for="preset in CUSTOM_PALETTE_PRESETS"
            :key="preset.id"
            type="button"
            class="preset-chip"
            :class="{
              'is-active':
                customTheme.accent === preset.accent &&
                customTheme.canvasColor === preset.canvasColor &&
                customTheme.mode === preset.mode,
            }"
            :title="`${preset.name}（${preset.mode === 'light' ? '浅色' : '深色'}）`"
            @click="applyPreset(preset)"
          >
            <span
              class="preset-chip__orb"
              :style="{
                background: `linear-gradient(135deg, ${preset.accent} 0%, ${preset.accent} 52%, ${preset.canvasColor} 52%, ${preset.canvasColor} 100%)`,
              }"
            ></span>
            <span>{{ preset.name }}</span>
          </button>
        </div>
      </div>

      <div class="studio-slider-row">
        <div class="studio-slider-row__head">
          <span>玻璃面板浓度</span>
          <strong>{{ customTheme.glassOpacity }}%</strong>
        </div>
        <input
          type="range"
          min="12"
          max="92"
          step="1"
          :value="customTheme.glassOpacity"
          :style="{ '--progress': ((customTheme.glassOpacity - 12) / 80) * 100 + '%' }"
          aria-label="玻璃面板浓度"
          @input="updateCustomTheme({ glassOpacity: Number(($event.target as HTMLInputElement).value) })"
        />
      </div>
    </div>

    <!-- Right Column: Custom Wallpaper & Original vs Atmospheric Blur -->
    <div class="custom-studio__pane">
      <div class="studio-pane__head">
        <div>
          <strong>自定义背景图与模糊</strong>
          <small>支持高清原图展示，或融合色板生成流光高斯模糊渐变背景</small>
        </div>
      </div>

      <div
        class="wallpaper-dropzone"
        :class="{
          'is-dragging': isDraggingWallpaper,
          'has-wallpaper': Boolean(customWallpaperUrl),
          'is-blur-preview': customTheme.wallpaperMode === 'blur',
        }"
        @dragenter.prevent="isDraggingWallpaper = true"
        @dragover.prevent="isDraggingWallpaper = true"
        @dragleave.prevent="isDraggingWallpaper = false"
        @drop.prevent="onDropWallpaper"
        @click="wallpaperInput?.click()"
      >
        <div
          class="wallpaper-dropzone__bg"
          :style="{
            background: `radial-gradient(circle at 22% 24%, ${customTheme.accent}66 0%, transparent 58%), linear-gradient(145deg, ${customTheme.canvasColor} 0%, #0d1017 100%)`,
          }"
        >
          <img
            v-if="customWallpaperUrl"
            :src="customWallpaperUrl"
            alt="当前自定义背景预览"
            class="wallpaper-dropzone__img"
            :style="{
              filter:
                customTheme.wallpaperMode === 'blur'
                  ? `blur(${Math.round(customTheme.blurAmount * 0.36)}px) saturate(180%)`
                  : 'none',
              transform: customTheme.wallpaperMode === 'blur' ? 'scale(1.16)' : 'scale(1)',
            }"
          />
          <div
            v-if="customWallpaperUrl && customTheme.wallpaperMode === 'original'"
            class="wallpaper-dropzone__dim"
            :style="{ opacity: (customTheme.dimAmount / 100).toFixed(2) }"
          ></div>
        </div>

        <div class="wallpaper-dropzone__overlay">
          <ImagePlus :size="20" />
          <strong>{{
            busyWallpaper
              ? "正在处理图片…"
              : customWallpaperUrl
                ? "点击或拖入新图片更换背景"
                : "点击上传或拖入自定义背景图"
          }}</strong>
          <small>支持 PNG / JPG / WebP / GIF，自动存入浏览器本地不丢失</small>
        </div>
      </div>

      <div class="wallpaper-actions">
        <UiButton
          variant="subtle"
          size="sm"
          :loading="busyWallpaper"
          @click="wallpaperInput?.click()"
        >
          <ImagePlus v-if="!busyWallpaper" :size="14" />{{ customWallpaperUrl ? "更换背景图" : "选择背景图" }}
        </UiButton>
        <UiButton
          v-if="customWallpaperUrl"
          variant="subtle"
          size="sm"
          title="自动提取这张图片的代表色应用到左侧色板"
          @click="syncColorsFromWallpaper"
        >
          <WandSparkles :size="14" />吸取壁纸配色
        </UiButton>
        <UiButton
          v-if="customWallpaperUrl"
          variant="ghost"
          size="sm"
          @click="removeWallpaper"
        >
          <Trash2 :size="14" />移除背景
        </UiButton>
        <input
          ref="wallpaperInput"
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          @change="onPickWallpaper"
        />
      </div>

      <!-- Mode Switcher: Original vs Atmospheric Gaussian Blur -->
      <div class="wp-mode-block">
        <span class="preset-row__label">背景呈现效果</span>
        <div class="wp-mode-grid" role="radiogroup" aria-label="背景呈现效果">
          <button
            type="button"
            role="radio"
            class="wp-mode-card"
            :class="{ 'is-active': customTheme.wallpaperMode === 'original' }"
            :aria-checked="customTheme.wallpaperMode === 'original'"
            @click="updateCustomTheme({ wallpaperMode: 'original' })"
          >
            <div class="wp-mode-card__title">
              <ImagePlus :size="14" />
              <strong>原图清晰</strong>
            </div>
            <small>保留壁纸完整画面细节，配合半透毛玻璃浮窗</small>
          </button>

          <button
            type="button"
            role="radio"
            class="wp-mode-card"
            :class="{ 'is-active': customTheme.wallpaperMode === 'blur' }"
            :aria-checked="customTheme.wallpaperMode === 'blur'"
            @click="updateCustomTheme({ wallpaperMode: 'blur' })"
          >
            <div class="wp-mode-card__title">
              <Sparkles :size="14" />
              <strong>流光模糊</strong>
            </div>
            <small>大半径高斯模糊融合色板柔光渐变，氛围感拉满</small>
          </button>
        </div>
      </div>

      <div v-if="customTheme.wallpaperMode === 'blur'" class="studio-slider-row">
        <div class="studio-slider-row__head">
          <span>流光高斯模糊度</span>
          <strong>{{ customTheme.blurAmount }} px</strong>
        </div>
        <input
          type="range"
          min="20"
          max="96"
          step="1"
          :value="customTheme.blurAmount"
          :style="{ '--progress': ((customTheme.blurAmount - 20) / 76) * 100 + '%' }"
          aria-label="流光高斯模糊度"
          @input="updateCustomTheme({ blurAmount: Number(($event.target as HTMLInputElement).value) })"
        />
      </div>

      <div v-else class="studio-slider-row">
        <div class="studio-slider-row__head">
          <span>原图护眼暗角遮罩</span>
          <strong>{{ customTheme.dimAmount }}%</strong>
        </div>
        <input
          type="range"
          min="0"
          max="75"
          step="1"
          :value="customTheme.dimAmount"
          :style="{ '--progress': (customTheme.dimAmount / 75) * 100 + '%' }"
          aria-label="原图护眼暗角遮罩"
          @input="updateCustomTheme({ dimAmount: Number(($event.target as HTMLInputElement).value) })"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-studio {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  animation: studio-unfold 200ms var(--ease-out);
}

@keyframes studio-unfold {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.custom-studio__pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: 16px;
  background: var(--glass-card);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-specular);
  min-width: 0;
}

.studio-pane__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.studio-pane__head strong {
  display: block;
  font-size: 13.5px;
  font-weight: 620;
  color: var(--fg-strong);
}

.studio-pane__head small {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--muted);
}

.glass-polarity {
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  background: var(--glass-control);
  border: 1px solid var(--glass-border);
  gap: 2px;
}

.polarity-btn {
  height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 560;
  gap: 4px;
}

.polarity-btn.is-active {
  background: var(--accent);
  color: var(--accent-fg);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16);
}

.target-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.target-tab {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 9px;
  padding: 7px 10px;
  border-radius: 11px;
  background: var(--glass-subtle);
  border: 1px solid var(--glass-border);
  text-align: left;
}

.target-tab.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  box-shadow: 0 0 0 2px var(--accent-ring);
}

.target-tab__dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 1.5px solid rgba(255, 255, 255, 0.72);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
}

.target-tab__copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.target-tab__copy strong {
  font-size: 12px;
  font-weight: 600;
  color: var(--fg-strong);
  line-height: 1.25;
}

.target-tab__copy small {
  font-size: 10.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--muted);
}

/* 2D Saturation-Value Interactive Color Board */
.sv-board {
  position: relative;
  height: 146px;
  border-radius: 12px;
  background: var(--board-hue, #8b5cf6);
  overflow: hidden;
  cursor: crosshair;
  touch-action: none;
  user-select: none;
  border: 1px solid var(--glass-border-strong);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
}

.sv-board__white {
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, #ffffff 0%, rgba(255, 255, 255, 0) 100%);
}

.sv-board__black {
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, #000000 100%);
}

.sv-board__loupe {
  position: absolute;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2.5px solid #ffffff;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.38),
    0 3px 8px rgba(0, 0, 0, 0.42);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.hue-row {
  display: flex;
  align-items: center;
}

input[type="range"].hue-slider,
input[type="range"].hue-slider:hover:not(:disabled) {
  width: 100%;
  height: 14px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    #ff0000 0%,
    #ffff00 16.66%,
    #00ff00 33.33%,
    #00ffff 50%,
    #0000ff 66.66%,
    #ff00ff 83.33%,
    #ff0000 100%
  ) !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.2);
}

.hue-slider::-webkit-slider-thumb {
  width: 16px !important;
  height: 16px !important;
  border: 2px solid #ffffff !important;
  background: var(--board-hue, #ffffff) !important;
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.45) !important;
}

.hex-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.hex-field {
  flex: 1;
  min-width: 112px;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 9px;
  border-radius: 9px;
  background: var(--glass-input);
  border: 1px solid var(--glass-border);
}

.hex-field__swatch {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.35);
}

.hex-field input {
  width: 100%;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  padding: 0 !important;
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 600;
  color: var(--fg-strong);
  outline: none;
}

.preset-row {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.preset-row__label {
  font-size: 11.5px;
  font-weight: 580;
  color: var(--metal);
}

.preset-swatches {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.preset-chip {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  height: 29px;
  padding: 0 8px;
  border-radius: 9px;
  background: var(--glass-subtle);
  border: 1px solid var(--glass-border);
  font-size: 11px;
  font-weight: 540;
  color: var(--fg);
  white-space: nowrap;
  overflow: hidden;
}

.preset-chip.is-active {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--fg-strong);
}

.preset-chip__orb {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.45);
}

/* Wallpaper Dropzone & Preview */
.wallpaper-dropzone {
  position: relative;
  height: 158px;
  border-radius: 13px;
  overflow: hidden;
  border: 1.5px dashed var(--glass-border-strong);
  cursor: pointer;
  transition:
    border-color 160ms var(--ease-out),
    transform 160ms var(--ease-out);
}

.wallpaper-dropzone:hover,
.wallpaper-dropzone.is-dragging {
  border-color: var(--accent);
}

.wallpaper-dropzone__bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.wallpaper-dropzone__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition:
    filter 320ms var(--ease-out),
    transform 360ms var(--ease-out);
}

.wallpaper-dropzone__dim {
  position: absolute;
  inset: 0;
  background: #080a10;
}

.wallpaper-dropzone__overlay {
  position: relative;
  z-index: 1;
  height: 100%;
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  text-align: center;
  color: #f4f5f8;
  background: rgba(10, 12, 18, 0.36);
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
  transition: background-color 160ms ease, opacity 160ms ease;
}

.wallpaper-dropzone.has-wallpaper:not(:hover):not(.is-dragging) .wallpaper-dropzone__overlay {
  background: linear-gradient(180deg, transparent 35%, rgba(8, 10, 15, 0.72) 100%);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  justify-content: flex-end;
}

.wallpaper-dropzone.has-wallpaper:not(:hover):not(.is-dragging) .wallpaper-dropzone__overlay svg,
.wallpaper-dropzone.has-wallpaper:not(:hover):not(.is-dragging) .wallpaper-dropzone__overlay small {
  display: none;
}

.wallpaper-dropzone__overlay strong {
  font-size: 12.5px;
  font-weight: 600;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.55);
}

.wallpaper-dropzone__overlay small {
  font-size: 11px;
  color: rgba(244, 245, 248, 0.8);
}

.wallpaper-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.wp-mode-block {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.wp-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.wp-mode-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 4px;
  padding: 10px 11px;
  border-radius: 12px;
  background: var(--glass-subtle);
  border: 1px solid var(--glass-border);
  text-align: left;
}

.wp-mode-card.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  box-shadow: 0 0 0 2px var(--accent-ring);
}

.wp-mode-card__title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--fg-strong);
  font-size: 12.5px;
}

.wp-mode-card.is-active .wp-mode-card__title svg {
  color: var(--highlight);
}

.wp-mode-card small {
  font-size: 11px;
  line-height: 1.4;
  color: var(--muted);
}

.studio-slider-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: auto;
}

.studio-slider-row__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--metal);
}

.studio-slider-row__head strong {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--fg-strong);
}

@media (max-width: 920px) {
  .custom-studio {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 540px) {
  .preset-swatches {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
