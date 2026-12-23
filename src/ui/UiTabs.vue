<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from "vue";

export interface TabItem {
  value: string;
  label: string;
  badge?: number | string;
  disabled?: boolean;
  icon?: Component;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    items: TabItem[];
    variant?: "underline" | "segmented";
    size?: "sm" | "md";
    stretch?: boolean;
    flush?: boolean;
    ariaLabel?: string;
  }>(),
  {
    variant: "underline",
    size: "md",
    stretch: false,
    flush: false,
    ariaLabel: undefined,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
  change: [value: string];
}>();

const listRef = ref<HTMLElement>();
const indicator = ref({ left: 0, width: 0, visible: false, animated: false });
let observer: ResizeObserver | undefined;

function measure(animate = true) {
  const container = listRef.value;
  if (!container) return;
  const activeEl = container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  if (!activeEl || !activeEl.offsetWidth) {
    indicator.value.visible = false;
    return;
  }
  const wasVisible = indicator.value.visible;
  indicator.value = {
    left: activeEl.offsetLeft,
    width: activeEl.offsetWidth,
    visible: true,
    animated: animate && wasVisible,
  };
}

function select(item: TabItem) {
  if (item.disabled) return;
  if (item.value !== props.modelValue) {
    emit("update:modelValue", item.value);
    emit("change", item.value);
  }
}

function onKeydown(event: KeyboardEvent, index: number) {
  const enabled = props.items
    .map((item, idx) => ({ item, idx }))
    .filter((entry) => !entry.item.disabled);
  if (!enabled.length) return;
  const pos = enabled.findIndex((entry) => entry.idx === index);
  let targetPos = -1;
  if (event.key === "ArrowRight") targetPos = (pos + 1) % enabled.length;
  else if (event.key === "ArrowLeft") targetPos = (pos - 1 + enabled.length) % enabled.length;
  else if (event.key === "Home") targetPos = 0;
  else if (event.key === "End") targetPos = enabled.length - 1;
  if (targetPos < 0) return;
  event.preventDefault();
  const nextEntry = enabled[targetPos];
  select(nextEntry.item);
  void nextTick(() => {
    const buttons = listRef.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[nextEntry.idx]?.focus();
  });
}

watch(
  () => [
    props.modelValue,
    props.variant,
    props.items.map((i) => `${i.value}:${i.label}:${i.badge ?? ""}:${i.disabled ?? ""}`).join("|"),
  ],
  () => {
    void nextTick(() => measure(true));
  },
);

onMounted(() => {
  measure(false);
  if (listRef.value && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => measure(false));
    observer.observe(listRef.value);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
});
</script>

<template>
  <div
    class="ui-tabs"
    :class="[
      `ui-tabs--${props.variant}`,
      `ui-tabs--${props.size}`,
      { 'is-stretch': props.stretch, 'is-flush': props.flush },
    ]"
  >
    <div ref="listRef" class="ui-tabs__list" role="tablist" :aria-label="props.ariaLabel">
      <span
        v-show="indicator.visible"
        class="ui-tabs__indicator"
        :class="{ 'is-animated': indicator.animated }"
        :style="{
          width: `${indicator.width}px`,
          transform: `translate3d(${indicator.left}px, 0, 0)`,
        }"
        aria-hidden="true"
      />
      <button
        v-for="(item, index) in props.items"
        :key="item.value"
        type="button"
        role="tab"
        class="ui-tabs__tab"
        :class="{ 'is-selected': props.modelValue === item.value }"
        :aria-selected="props.modelValue === item.value"
        :tabindex="props.modelValue === item.value ? 0 : -1"
        :disabled="item.disabled"
        @click="select(item)"
        @keydown="onKeydown($event, index)"
      >
        <component :is="item.icon" v-if="item.icon" :size="15" />
        <span class="ui-tabs__label">{{ item.label }}</span>
        <span v-if="item.badge" class="ui-tabs__badge">{{ item.badge }}</span>
      </button>
    </div>
    <div v-if="$slots.trailing" class="ui-tabs__trailing">
      <slot name="trailing" />
    </div>
  </div>
</template>

<style scoped>
.ui-tabs {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.ui-tabs__list {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.ui-tabs__list::-webkit-scrollbar {
  display: none;
}

.ui-tabs.is-stretch .ui-tabs__list {
  flex: 1;
  display: flex;
}

.ui-tabs.is-stretch .ui-tabs__tab {
  flex: 1;
}

.ui-tabs__tab {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 0;
  background: transparent;
  color: var(--muted, #a0a3a8);
  font-family: inherit;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  transition:
    color 160ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    background-color 160ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 120ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-tabs__tab:hover:not(:disabled):not(.is-selected) {
  color: #e6e5e1;
}

.ui-tabs__tab:active:not(:disabled) {
  transform: scale(0.97);
}

.ui-tabs__tab:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ui-tabs__tab.is-selected {
  color: #f6f4ef;
  font-weight: 600;
}

.ui-tabs__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: #fff9f8;
  background: var(--accent, #f25749);
  line-height: 1;
}

.ui-tabs__trailing {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

/* Variant: Underline */
.ui-tabs--underline {
  border-bottom: 1px solid var(--line, #303338);
}

.ui-tabs--underline .ui-tabs__list {
  gap: 6px;
}

.ui-tabs--underline.ui-tabs--md .ui-tabs__tab {
  min-height: 42px;
  padding: 6px 12px 10px;
  font-size: 13.5px;
  border-radius: var(--radius-sm, 6px) var(--radius-sm, 6px) 0 0;
}

.ui-tabs--underline.ui-tabs--sm .ui-tabs__tab {
  min-height: 36px;
  padding: 4px 10px 8px;
  font-size: 13px;
  border-radius: var(--radius-sm, 6px) var(--radius-sm, 6px) 0 0;
}

.ui-tabs--underline .ui-tabs__tab:hover:not(:disabled):not(.is-selected) {
  background: rgba(255, 255, 255, 0.035);
}

.ui-tabs--underline .ui-tabs__indicator {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--accent, #f25749);
  pointer-events: none;
}

.ui-tabs.is-flush {
  flex: 1;
  width: 100%;
  height: 100%;
  border-bottom: 0;
}

.ui-tabs.is-flush .ui-tabs__list {
  height: 100%;
  overflow-y: hidden;
}

.ui-tabs.is-flush.ui-tabs--underline .ui-tabs__tab {
  height: 100%;
  min-height: 0;
  padding: 0 10px;
  border-radius: 0;
}

/* Variant: Segmented */
.ui-tabs--segmented .ui-tabs__list {
  padding: 3px;
  gap: 2px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.1));
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2);
  border-radius: 11px;
}

.ui-tabs--segmented.ui-tabs--md .ui-tabs__tab {
  min-height: 32px;
  padding: 0 13px;
  font-size: 13px;
  border-radius: 8px;
}

.ui-tabs--segmented.ui-tabs--sm .ui-tabs__tab {
  min-height: 28px;
  padding: 0 10px;
  font-size: 12px;
  border-radius: 7px;
}

.ui-tabs--segmented .ui-tabs__indicator {
  position: absolute;
  left: 0;
  top: 3px;
  bottom: 3px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.145);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow:
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24)),
    0 2px 8px rgba(0, 0, 0, 0.24);
  pointer-events: none;
}

.ui-tabs--segmented.ui-tabs--sm .ui-tabs__indicator {
  border-radius: 6px;
}

.ui-tabs__indicator.is-animated {
  transition:
    transform 220ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    width 220ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

@media (max-width: 760px) {
  .ui-tabs--underline:not(.is-flush) .ui-tabs__list {
    flex: 1;
    display: flex;
    gap: 2px;
  }
  .ui-tabs--underline:not(.is-flush) .ui-tabs__tab {
    flex: 1;
    min-height: 40px;
    padding: 6px 8px 9px;
    font-size: 13.5px;
  }
}
</style>
