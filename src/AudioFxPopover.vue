<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from "vue";
import { Disc3, Headphones, Orbit, Radio, RotateCcw, Sparkles, X } from "lucide-vue-next";
import {
  SPATIAL_PRESETS,
  audioFxActive,
  audioFxIntensity,
  audioFxPreset,
  audioFxSupported,
  currentAudioFxMeta,
  resetSpatialFx,
  selectSpatialPreset,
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
  livehouse: Radio,
  hall: Sparkles,
  earcare: Headphones,
};

const spatialModes = computed(() => SPATIAL_PRESETS.filter((item) => item.id !== "off"));
const bypassMode = SPATIAL_PRESETS[0];

function positionPanel() {
  const trigger = triggerRef.value;
  if (!trigger || typeof window === "undefined") return;
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const panelWidth = Math.min(316, vw - 20);

  // Center horizontally on narrow phones; anchor smoothly to trigger on tablet/desktop.
  let left =
    vw <= 520
      ? Math.round((vw - panelWidth) / 2)
      : Math.round(rect.right - panelWidth);
  left = Math.max(10, Math.min(vw - panelWidth - 10, left));

  const spaceAbove = rect.top - 12;
  const spaceBelow = vh - rect.bottom - 12;
  const preferAbove = props.variant === "bar" || (spaceBelow < 320 && spaceAbove > spaceBelow);

  const style: Record<string, string> = {
    width: `${panelWidth}px`,
    left: `${left}px`,
  };

  if (preferAbove) {
    style.bottom = `${Math.max(10, vh - rect.top + 10)}px`;
    style.maxHeight = `${Math.max(220, rect.top - 20)}px`;
  } else {
    style.top = `${Math.min(vh - 240, rect.bottom + 10)}px`;
    style.maxHeight = `${Math.max(220, spaceBelow)}px`;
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
  // Apply the preset's recommended comfort intensity when first turning on from bypass.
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
    :aria-expanded="open"
    aria-haspopup="dialog"
    :aria-label="`空间声场音效：当前${currentAudioFxMeta.name}`"
    :title="`空间声场音效（当前：${currentAudioFxMeta.name}）`"
    @click="togglePanel"
  >
    <Orbit :size="props.variant === 'stage' ? 14 : 16" class="fx-trigger__icon" />
    <span class="fx-trigger__label">
      {{
        props.variant === "stage"
          ? audioFxActive
            ? `空间音效 · ${currentAudioFxMeta.name}`
            : "空间音效 · 原声"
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
      aria-label="空间声场音效调节"
      :style="panelStyle"
    >
      <header class="fx-popover__head">
        <div class="fx-popover__title">
          <strong>空间声场</strong>
          <span class="fx-status-pill" :class="{ 'is-on': audioFxActive }">
            {{ audioFxActive ? currentAudioFxMeta.name : "原声直通" }}
          </span>
        </div>
        <div class="fx-popover__head-actions">
          <button
            v-if="audioFxActive"
            type="button"
            class="fx-reset-btn"
            title="恢复零染色原声直通"
            @click="resetSpatialFx"
          >
            <RotateCcw :size="12" />原声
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

      <button
        type="button"
        class="fx-bypass-card"
        :class="{ selected: audioFxPreset === 'off' }"
        :aria-pressed="audioFxPreset === 'off'"
        @click="choosePreset('off')"
      >
        <span class="fx-preset-icon"><Disc3 :size="16" /></span>
        <span class="fx-bypass-card__copy">
          <strong>{{ bypassMode.name }}</strong>
          <small>{{ bypassMode.subtitle }}</small>
        </span>
      </button>

      <div class="fx-grid" role="radiogroup" aria-label="空间声场预设">
        <button
          v-for="mode in spatialModes"
          :key="mode.id"
          type="button"
          role="radio"
          class="fx-card"
          :class="{ selected: audioFxPreset === mode.id }"
          :aria-checked="audioFxPreset === mode.id"
          @click="choosePreset(mode.id)"
        >
          <div class="fx-card__top">
            <span class="fx-preset-icon">
              <component :is="presetIcons[mode.id]" :size="15" />
            </span>
            <strong>{{ mode.name }}</strong>
          </div>
          <small>{{ mode.subtitle }}</small>
        </button>
      </div>

      <div class="fx-slider-block" :class="{ disabled: !audioFxActive }">
        <div class="fx-slider-head">
          <span>声场强度</span>
          <b>{{ audioFxActive ? `${audioFxIntensity}%` : "直通关闭" }}</b>
        </div>
        <input
          type="range"
          min="10"
          max="100"
          step="1"
          :value="audioFxIntensity"
          :disabled="!audioFxActive"
          aria-label="空间声场强度"
          :style="{ '--progress': `${((audioFxIntensity - 10) / 90) * 100}%` }"
          @input="onIntensityInput"
        />
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
.fx-trigger {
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
  color: #ffd8cf;
  background: rgba(242, 87, 73, 0.16);
  border-color: rgba(242, 87, 73, 0.36);
}

.fx-trigger.is-active:hover {
  background: rgba(242, 87, 73, 0.23);
  border-color: rgba(242, 87, 73, 0.5);
}

.fx-trigger.is-active .fx-trigger__icon {
  color: var(--highlight);
}

.fx-trigger__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--highlight);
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
  position: fixed;
  z-index: 70;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 13px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 16px;
  background: rgba(20, 23, 31, 0.97);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow:
    0 22px 52px rgba(0, 0, 0, 0.64),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: var(--fg);
  animation: fx-pop-in 150ms var(--ease-out);
}

@keyframes fx-pop-in {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
}

.fx-popover__head {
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
  font-weight: 650;
  color: #f6f5f1;
}

.fx-status-pill {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: #a6adbc;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.fx-status-pill.is-on {
  color: #ffd7ce;
  background: rgba(242, 87, 73, 0.2);
  border-color: rgba(242, 87, 73, 0.42);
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
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.045);
  color: #cfd3df;
  font-size: 11px;
  font-weight: 560;
}

.fx-reset-btn:hover {
  background: rgba(255, 255, 255, 0.1);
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

.fx-bypass-card {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 12px;
  text-align: left;
  background: rgba(255, 255, 255, 0.034);
  border: 1px solid rgba(255, 255, 255, 0.075);
}

.fx-bypass-card__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.fx-bypass-card strong,
.fx-card strong {
  font-size: 12.5px;
  font-weight: 630;
  color: #f4f3ef;
}

.fx-bypass-card small,
.fx-card small {
  font-size: 11px;
  line-height: 1.38;
  color: #979eae;
}

.fx-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.fx-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 6px;
  padding: 10px;
  border-radius: 12px;
  text-align: left;
  background: rgba(255, 255, 255, 0.034);
  border: 1px solid rgba(255, 255, 255, 0.075);
  min-width: 0;
}

.fx-card__top {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
}

.fx-preset-icon {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  color: #d5d9e4;
  background: rgba(255, 255, 255, 0.06);
}

.fx-bypass-card:hover,
.fx-card:hover {
  background: rgba(255, 255, 255, 0.065);
  border-color: rgba(255, 255, 255, 0.14);
}

.fx-bypass-card.selected,
.fx-card.selected {
  background:
    radial-gradient(120% 120% at 0% 0%, rgba(242, 87, 73, 0.22) 0%, transparent 70%),
    rgba(242, 87, 73, 0.1);
  border-color: rgba(242, 87, 73, 0.54);
}

.fx-bypass-card.selected .fx-preset-icon,
.fx-card.selected .fx-preset-icon {
  color: #fff5f2;
  background: linear-gradient(140deg, #ff6f61 0%, #e04637 100%);
}

.fx-bypass-card.selected small,
.fx-card.selected small {
  color: #d9c5c0;
}

.fx-slider-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 11px 7px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.032);
  border: 1px solid rgba(255, 255, 255, 0.065);
}

.fx-slider-block.disabled {
  opacity: 0.5;
}

.fx-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: #b7becd;
}

.fx-slider-head b {
  font-weight: 640;
  color: #f4f3ef;
  font-variant-numeric: tabular-nums;
}

.fx-slider-block input[type="range"] {
  width: 100%;
}
</style>
