<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from "vue";
import {
  AudioWaveform,
  Disc3,
  Flame,
  Headphones,
  MicVocal,
  Orbit,
  Radio,
  RotateCcw,
  X,
} from "lucide-vue-next";
import {
  ORBIT_SPEEDS,
  SPATIAL_PRESETS,
  audioFxActive,
  audioFxIntensity,
  audioFxOrbitSpeed,
  audioFxPreset,
  audioFxSupported,
  currentAudioFxMeta,
  resetSpatialFx,
  selectSpatialPreset,
  setOrbitSpeed,
  setSpatialIntensity,
  type SpatialPresetId,
} from "./audio-fx";

const props = withDefaults(
  defineProps<{
    variant?: "bar" | "stage";
  }>(),
  {
    variant: "bar",
  },
);

const open = ref(false);
const triggerRef = ref<HTMLButtonElement>();
const panelRef = ref<HTMLElement>();
const panelStyle = ref<Record<string, string>>({});

const presetIcons: Record<SpatialPresetId, Component> = {
  off: Disc3,
  surround3d: Orbit,
  panoramic: AudioWaveform,
  superbass: Flame,
  concert: Radio,
  vocal: MicVocal,
  vinyl: Disc3,
  earcare: Headphones,
};

const bypassMode = SPATIAL_PRESETS[0];
const heroOrbitMode = computed(() => SPATIAL_PRESETS.find((p) => p.id === "surround3d")!);
const gridModes = computed(() =>
  SPATIAL_PRESETS.filter((item) => item.id !== "off" && item.id !== "surround3d"),
);

function positionPanel() {
  const trigger = triggerRef.value;
  if (!trigger || typeof window === "undefined") return;
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const panelWidth = Math.min(352, vw - 20);

  let left =
    vw <= 540
      ? Math.round((vw - panelWidth) / 2)
      : Math.round(rect.right - panelWidth);
  left = Math.max(10, Math.min(vw - panelWidth - 10, left));

  const spaceAbove = rect.top - 12;
  const spaceBelow = vh - rect.bottom - 12;
  const preferAbove = props.variant === "bar" || (spaceBelow < 380 && spaceAbove > spaceBelow);

  const style: Record<string, string> = {
    width: `${panelWidth}px`,
    left: `${left}px`,
  };

  if (preferAbove) {
    style.bottom = `${Math.max(10, vh - rect.top + 10)}px`;
    style.maxHeight = `${Math.max(240, rect.top - 18)}px`;
  } else {
    style.top = `${Math.min(vh - 260, rect.bottom + 10)}px`;
    style.maxHeight = `${Math.max(240, spaceBelow)}px`;
  }

  panelStyle.value = style;
}

async function openPanel() {
  positionPanel();
  open.value = true;
  await nextTick();
  positionPanel();
}

function closePanel(restoreFocus = false) {
  if (!open.value) return;
  open.value = false;
  if (restoreFocus) triggerRef.value?.focus();
}

function togglePanel() {
  if (open.value) closePanel();
  else void openPanel();
}

function choosePreset(id: SpatialPresetId) {
  const previous = audioFxPreset.value;
  selectSpatialPreset(id);
  if (previous === "off" && id !== "off") {
    const meta = SPATIAL_PRESETS.find((p) => p.id === id);
    if (meta) setSpatialIntensity(meta.defaultIntensity);
  }
}

function onIntensityInput(event: Event) {
  setSpatialIntensity((event.target as HTMLInputElement).valueAsNumber);
}

function onPointerDownOutside(event: PointerEvent) {
  if (!open.value) return;
  const target = event.target as Node | null;
  if (!target) return;
  if (triggerRef.value?.contains(target) || panelRef.value?.contains(target)) return;
  closePanel();
}

function onWindowKeydown(event: KeyboardEvent) {
  if (!open.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closePanel(true);
  }
}

watch(open, (isOpen) => {
  if (typeof window === "undefined") return;
  if (isOpen) {
    window.addEventListener("pointerdown", onPointerDownOutside, true);
    window.addEventListener("keydown", onWindowKeydown, true);
    window.addEventListener("resize", positionPanel);
    window.addEventListener("scroll", positionPanel, true);
  } else {
    window.removeEventListener("pointerdown", onPointerDownOutside, true);
    window.removeEventListener("keydown", onWindowKeydown, true);
    window.removeEventListener("resize", positionPanel);
    window.removeEventListener("scroll", positionPanel, true);
  }
});

onBeforeUnmount(() => {
  if (typeof window === "undefined") return;
  window.removeEventListener("pointerdown", onPointerDownOutside, true);
  window.removeEventListener("keydown", onWindowKeydown, true);
  window.removeEventListener("resize", positionPanel);
  window.removeEventListener("scroll", positionPanel, true);
});
</script>

<template>
  <button
    v-if="audioFxSupported"
    ref="triggerRef"
    type="button"
    class="fx-trigger"
    :class="[
      `fx-trigger--${props.variant}`,
      { 'is-active': audioFxActive, 'is-open': open },
    ]"
    :style="audioFxActive ? { '--fx-accent': currentAudioFxMeta.accent } : undefined"
    :aria-expanded="open"
    aria-haspopup="dialog"
    :aria-label="`音效调节：当前${currentAudioFxMeta.name}`"
    :title="`音效实验室（当前：${currentAudioFxMeta.name}）`"
    @click="togglePanel"
  >
    <component :is="presetIcons[audioFxPreset]" :size="props.variant === 'stage' ? 14 : 16" class="fx-trigger__icon" />
    <span class="fx-trigger__label">
      {{
        props.variant === "stage"
          ? audioFxActive
            ? `音效 · ${currentAudioFxMeta.name}`
            : "音效 · 原声直通"
          : audioFxActive
            ? currentAudioFxMeta.shortLabel
            : "音效"
      }}
    </span>
    <span v-if="audioFxActive" class="fx-trigger__dot" aria-hidden="true"></span>
  </button>

  <Teleport to="body">
    <section
      v-if="open"
      ref="panelRef"
      class="fx-popover"
      role="dialog"
      aria-label="音乐空间与母带音效实验室"
      :style="[panelStyle, { '--fx-active-accent': currentAudioFxMeta.accent }]"
    >
      <header class="fx-popover__head">
        <div class="fx-popover__title">
          <strong>音效实验室</strong>
          <span class="fx-status-pill" :class="{ 'is-on': audioFxActive }">
            {{ audioFxActive ? currentAudioFxMeta.name : "原声直通" }}
          </span>
        </div>
        <div class="fx-popover__head-actions">
          <button
            v-if="audioFxActive"
            type="button"
            class="fx-reset-btn"
            title="一键切回零染色原声对比"
            @click="resetSpatialFx"
          >
            <RotateCcw :size="12" />切回原声
          </button>
          <button
            type="button"
            class="fx-close-btn"
            aria-label="关闭音效面板"
            @click="closePanel(true)"
          >
            <X :size="15" />
          </button>
        </div>
      </header>

      <div class="fx-scroll-body" role="radiogroup" aria-label="音效模式选择">
        <button
          type="button"
          role="radio"
          class="fx-hero-card"
          :class="{ selected: audioFxPreset === heroOrbitMode.id }"
          :style="{ '--card-accent': heroOrbitMode.accent }"
          :aria-checked="audioFxPreset === heroOrbitMode.id"
          @click="choosePreset(heroOrbitMode.id)"
        >
          <span class="fx-corner-ribbon" aria-hidden="true">推荐</span>
          <span class="fx-preset-icon fx-preset-icon--hero">
            <Orbit :size="18" />
          </span>
          <span class="fx-hero-card__body">
            <span class="fx-card__title-row">
              <strong>{{ heroOrbitMode.name }}</strong>
              <em class="fx-tag">{{ heroOrbitMode.badge }}</em>
            </span>
            <small>{{ heroOrbitMode.subtitle }}</small>
          </span>
        </button>

        <div class="fx-grid">
          <button
            v-for="mode in gridModes"
            :key="mode.id"
            type="button"
            role="radio"
            class="fx-card"
            :class="{ selected: audioFxPreset === mode.id }"
            :style="{ '--card-accent': mode.accent }"
            :aria-checked="audioFxPreset === mode.id"
            @click="choosePreset(mode.id)"
          >
            <div class="fx-card__top">
              <span class="fx-preset-icon">
                <component :is="presetIcons[mode.id]" :size="15" />
              </span>
              <div class="fx-card__titles">
                <strong>{{ mode.name }}</strong>
                <em class="fx-tag">{{ mode.badge }}</em>
              </div>
            </div>
            <small>{{ mode.subtitle }}</small>
          </button>
        </div>

        <button
          type="button"
          role="radio"
          class="fx-bypass-bar"
          :class="{ selected: audioFxPreset === 'off' }"
          :aria-checked="audioFxPreset === 'off'"
          @click="choosePreset('off')"
        >
          <Disc3 :size="14" />
          <strong>{{ bypassMode.name }}</strong>
          <small>{{ bypassMode.subtitle }}</small>
        </button>
      </div>

      <footer class="fx-controls">
        <div v-if="audioFxPreset === 'surround3d'" class="fx-speed-row">
          <span>环绕速度</span>
          <div class="fx-speed-pills" role="group" aria-label="3D 环绕旋转速度">
            <button
              v-for="sp in ORBIT_SPEEDS"
              :key="sp.id"
              type="button"
              class="fx-speed-pill"
              :class="{ active: audioFxOrbitSpeed === sp.id }"
              @click="setOrbitSpeed(sp.id)"
            >
              {{ sp.label }}
            </button>
          </div>
        </div>

        <div class="fx-slider-block" :class="{ disabled: !audioFxActive }">
          <div class="fx-slider-head">
            <span>音效强度（建议戴耳机体验）</span>
            <b>{{ audioFxActive ? `${audioFxIntensity}%` : "已直通" }}</b>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            step="1"
            :value="audioFxIntensity"
            :disabled="!audioFxActive"
            aria-label="音效强度"
            :style="{ '--progress': `${((audioFxIntensity - 10) / 90) * 100}%` }"
            @input="onIntensityInput"
          />
        </div>
      </footer>
    </section>
  </Teleport>
</template>

<style scoped>
.fx-trigger {
  --fx-accent: #f25749;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex-shrink: 0;
  white-space: nowrap;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 560;
  color: #cfd2da;
  background: transparent;
  border: 1px solid transparent;
  transition:
    background-color 150ms var(--ease-out),
    border-color 150ms var(--ease-out),
    color 150ms var(--ease-out),
    transform 130ms var(--ease-out);
}

.fx-trigger--bar {
  height: 32px;
  padding: 0 9px;
}

.fx-trigger--stage {
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.11);
  color: #e4e6ee;
}

.fx-trigger:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.fx-trigger--stage:hover {
  background: rgba(255, 255, 255, 0.11);
  border-color: rgba(255, 255, 255, 0.2);
}

.fx-trigger:active {
  transform: scale(0.96);
}

.fx-trigger.is-open {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(255, 255, 255, 0.16);
  color: #fff;
}

.fx-trigger.is-active {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.13);
  border-color: rgba(255, 255, 255, 0.24);
  box-shadow: var(--glass-specular, inset 0 1px 0 rgba(255, 255, 255, 0.16));
}

.fx-trigger.is-active:hover {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.3);
}

.fx-trigger.is-active .fx-trigger__icon {
  color: #ffffff;
}

.fx-trigger__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent, #fa2d48);
  flex-shrink: 0;
}

@media (min-width: 761px) and (max-width: 1199px) {
  .fx-trigger--bar:not(.is-active) .fx-trigger__label {
    display: none;
  }
  .fx-trigger--bar:not(.is-active) {
    padding: 0 7px;
  }
}

.fx-popover {
  --fx-active-accent: #f5f5f7;
  position: fixed;
  z-index: 70;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 13px;
  border-radius: 18px;
  background: var(--glass-floating, rgba(28, 30, 37, 0.76));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  color: var(--fg);
  overflow: hidden;
  animation: fx-pop-in 150ms var(--ease-out);
}

@keyframes fx-pop-in {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
}

.fx-popover__head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.fx-popover__title {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.fx-popover__title strong {
  font-size: 14px;
  font-weight: 660;
  color: #f6f5f1;
}

.fx-status-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: #a6adbc;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.fx-status-pill.is-on {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.24);
}

.fx-popover__head-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.fx-reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.05);
  color: #d6dae6;
  font-size: 11px;
  font-weight: 560;
}

.fx-reset-btn:hover {
  background: rgba(255, 255, 255, 0.11);
  color: #fff;
}

.fx-close-btn {
  width: 26px;
  height: 26px;
  padding: 0;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: #9ea5b4;
}

.fx-close-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.fx-scroll-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-right: 1px;
}

/* Featured 360° 3D Orbit Hero Card */
.fx-hero-card {
  --card-accent: #e2e8f0;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 11px;
  width: 100%;
  padding: 11px 52px 11px 11px;
  border-radius: 14px;
  text-align: left;
  background: rgba(255, 255, 255, 0.052);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.fx-corner-ribbon {
  position: absolute;
  top: 9px;
  right: 9px;
  padding: 2px 7px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  font-size: 9.5px;
  font-weight: 620;
  line-height: 1.2;
  letter-spacing: 0.02em;
  color: rgba(245, 245, 247, 0.86);
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.15);
}

.fx-hero-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.fx-card__title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.fx-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.fx-card {
  --card-accent: #f25749;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 6px;
  padding: 9px 10px;
  border-radius: 12px;
  text-align: left;
  background: rgba(255, 255, 255, 0.034);
  border: 1px solid rgba(255, 255, 255, 0.075);
  min-width: 0;
}

.fx-card__top {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.fx-card__titles {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
}

.fx-preset-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  color: rgba(245, 245, 247, 0.88);
  background: rgba(255, 255, 255, 0.075);
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.fx-preset-icon--hero {
  width: 36px;
  height: 36px;
  border-radius: 10px;
}

.fx-tag {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 580;
  line-height: 1.3;
  padding: 1px 5px;
  border-radius: 999px;
  color: rgba(235, 235, 245, 0.72);
  background: rgba(255, 255, 255, 0.065);
  white-space: nowrap;
}

.fx-hero-card strong,
.fx-card strong,
.fx-bypass-bar strong {
  font-size: 12.5px;
  font-weight: 640;
  line-height: 1.25;
  color: #f5f4f0;
}

.fx-hero-card small,
.fx-card small {
  font-size: 10.5px;
  line-height: 1.36;
  color: #969eae;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.fx-bypass-bar {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 7px;
  width: 100%;
  padding: 7px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.026);
  border: 1px solid rgba(255, 255, 255, 0.065);
  color: #cbd0dc;
  text-align: left;
}

.fx-bypass-bar small {
  margin-left: auto;
  font-size: 10.5px;
  color: #8b93a4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fx-hero-card:hover,
.fx-card:hover,
.fx-bypass-bar:hover {
  background: rgba(255, 255, 255, 0.068);
  border-color: rgba(255, 255, 255, 0.15);
}

.fx-hero-card.selected,
.fx-card.selected {
  background: rgba(255, 255, 255, 0.13);
  border-color: rgba(255, 255, 255, 0.28);
  box-shadow: var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
}

.fx-hero-card.selected .fx-preset-icon,
.fx-card.selected .fx-preset-icon {
  color: #0b0c10;
  background: #f5f5f7;
  border-color: transparent;
}

.fx-hero-card.selected small,
.fx-card.selected small {
  color: #d5dce8;
}

.fx-bypass-bar.selected {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.24);
  color: #fff;
}

.fx-controls {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 2px;
}

.fx-speed-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.048);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 11px;
  color: rgba(235, 235, 245, 0.8);
}

.fx-speed-pills {
  display: flex;
  align-items: center;
  gap: 4px;
}

.fx-speed-pill {
  height: 23px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 580;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.045);
  color: #cbd5e1;
}

.fx-speed-pill:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}

.fx-speed-pill.active {
  background: rgba(255, 255, 255, 0.88);
  border-color: rgba(255, 255, 255, 0.95);
  color: #0b0c10;
  font-weight: 640;
}

.fx-slider-block {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 11px 6px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.034);
  border: 1px solid rgba(255, 255, 255, 0.07);
}

.fx-slider-block.disabled {
  opacity: 0.48;
}

.fx-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: #aeb6c7;
}

.fx-slider-head b {
  font-weight: 650;
  color: #f4f3ef;
  font-variant-numeric: tabular-nums;
}

.fx-slider-block input[type="range"] {
  width: 100%;
  --accent: var(--fx-active-accent, #f25749);
  --accent-hover: var(--fx-active-accent, #ff6c5e);
}
</style>
