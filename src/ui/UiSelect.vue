<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from "vue";
import { Check, ChevronDown } from "lucide-vue-next";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  description?: string;
  icon?: Component;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: SelectOption[];
    placeholder?: string;
    disabled?: boolean;
    size?: "sm" | "md";
    variant?: "default" | "ghost";
    ariaLabel?: string;
    id?: string;
  }>(),
  {
    placeholder: "请选择",
    disabled: false,
    size: "md",
    variant: "default",
    ariaLabel: undefined,
    id: undefined,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
  change: [value: string];
}>();

const open = ref(false);
const activeIndex = ref(-1);
const triggerRef = ref<HTMLButtonElement>();
const menuRef = ref<HTMLElement>();
const menuStyle = ref<Record<string, string>>({});

const selectedOption = computed(() =>
  props.options.find((opt) => opt.value === props.modelValue),
);

function positionMenu() {
  const trigger = triggerRef.value;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const maxMenuHeight = 280;
  const spaceBelow = window.innerHeight - rect.bottom - 12;
  const spaceAbove = rect.top - 12;
  const flipUp = spaceBelow < 180 && spaceAbove > spaceBelow;
  const availableHeight = Math.max(120, Math.min(maxMenuHeight, flipUp ? spaceAbove : spaceBelow));
  const minWidth = Math.min(Math.max(rect.width, 136), window.innerWidth - 16);
  let desiredLeft = Math.max(8, Math.min(window.innerWidth - minWidth - 8, rect.left));

  menuStyle.value = {
    left: `${desiredLeft}px`,
    top: flipUp ? `${Math.max(8, rect.top - availableHeight - 6)}px` : `${rect.bottom + 6}px`,
    minWidth: `${minWidth}px`,
    maxWidth: `min(320px, calc(100vw - 16px))`,
    maxHeight: `${availableHeight}px`,
  };

  const menuEl = menuRef.value;
  if (menuEl && menuEl.offsetWidth > 0) {
    const measured = menuEl.getBoundingClientRect();
    desiredLeft = Math.max(8, Math.min(window.innerWidth - measured.width - 8, rect.left));
    const desiredTop = flipUp
      ? Math.max(8, rect.top - measured.height - 6)
      : Math.min(window.innerHeight - measured.height - 8, rect.bottom + 6);
    const dx = desiredLeft - measured.left;
    const dy = desiredTop - measured.top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      menuStyle.value = {
        ...menuStyle.value,
        left: `${parseFloat(menuStyle.value.left) + dx}px`,
        top: `${parseFloat(menuStyle.value.top) + dy}px`,
      };
    }
  }
}

function showTopLayer() {
  const el = menuRef.value as (HTMLElement & { showPopover?: () => void }) | undefined;
  if (el && typeof el.showPopover === "function") {
    try {
      el.showPopover();
    } catch {
      /* Fallback to fixed positioning when already open or unsupported. */
    }
  }
}

function hideTopLayer() {
  const el = menuRef.value as (HTMLElement & { hidePopover?: () => void }) | undefined;
  if (el && typeof el.hidePopover === "function") {
    try {
      el.hidePopover();
    } catch {
      /* Already hidden. */
    }
  }
}

async function openMenu() {
  if (props.disabled || !props.options.length) return;
  positionMenu();
  open.value = true;
  const currentIdx = props.options.findIndex((o) => o.value === props.modelValue && !o.disabled);
  activeIndex.value =
    currentIdx >= 0 ? currentIdx : props.options.findIndex((o) => !o.disabled);
  await nextTick();
  showTopLayer();
  positionMenu();
  scrollActiveIntoView();
}

function closeMenu(restoreFocus = false) {
  if (!open.value) return;
  hideTopLayer();
  open.value = false;
  if (restoreFocus) triggerRef.value?.focus();
}

function toggleMenu() {
  if (open.value) closeMenu();
  else void openMenu();
}

function choose(option: SelectOption) {
  if (option.disabled) return;
  if (option.value !== props.modelValue) {
    emit("update:modelValue", option.value);
    emit("change", option.value);
  }
  closeMenu(true);
}

function scrollActiveIntoView() {
  const el = menuRef.value?.querySelector<HTMLElement>(`[data-idx="${activeIndex.value}"]`);
  el?.scrollIntoView({ block: "nearest" });
}

function stepActive(delta: number) {
  const enabled = props.options
    .map((opt, idx) => ({ opt, idx }))
    .filter((entry) => !entry.opt.disabled);
  if (!enabled.length) return;
  const currentPos = enabled.findIndex((entry) => entry.idx === activeIndex.value);
  const nextPos =
    currentPos < 0
      ? 0
      : (currentPos + delta + enabled.length) % enabled.length;
  activeIndex.value = enabled[nextPos].idx;
  void nextTick(scrollActiveIntoView);
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (props.disabled) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (!open.value) void openMenu();
    else stepActive(event.key === "ArrowDown" ? 1 : -1);
  } else if (event.key === "Enter" || event.key === " ") {
    if (open.value) {
      event.preventDefault();
      const opt = props.options[activeIndex.value];
      if (opt && !opt.disabled) choose(opt);
      else closeMenu();
    }
  } else if (event.key === "Escape" && open.value) {
    event.preventDefault();
    event.stopPropagation();
    closeMenu(true);
  } else if (event.key === "Tab" && open.value) {
    closeMenu(false);
  } else if (event.key === "Home" && open.value) {
    event.preventDefault();
    const first = props.options.findIndex((o) => !o.disabled);
    if (first >= 0) {
      activeIndex.value = first;
      void nextTick(scrollActiveIntoView);
    }
  } else if (event.key === "End" && open.value) {
    event.preventDefault();
    for (let i = props.options.length - 1; i >= 0; i--) {
      if (!props.options[i].disabled) {
        activeIndex.value = i;
        void nextTick(scrollActiveIntoView);
        break;
      }
    }
  }
}

function onOutsidePointerDown(event: PointerEvent) {
  const target = event.target as Node | null;
  if (!target) return;
  if (triggerRef.value?.contains(target) || menuRef.value?.contains(target)) return;
  closeMenu(false);
}

function onViewportChange(event: Event) {
  if (event.type === "scroll" && menuRef.value && event.target instanceof Node && menuRef.value.contains(event.target)) {
    return;
  }
  positionMenu();
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener("pointerdown", onOutsidePointerDown, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
  } else {
    window.removeEventListener("pointerdown", onOutsidePointerDown, true);
    window.removeEventListener("resize", onViewportChange);
    window.removeEventListener("scroll", onViewportChange, true);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("pointerdown", onOutsidePointerDown, true);
  window.removeEventListener("resize", onViewportChange);
  window.removeEventListener("scroll", onViewportChange, true);
});
</script>

<template>
  <div class="ui-select-wrap">
    <button
      :id="props.id"
      ref="triggerRef"
      type="button"
      class="ui-select"
      :class="[`ui-select--${props.size}`, `ui-select--${props.variant}`, { 'is-open': open }]"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-label="props.ariaLabel"
      :disabled="props.disabled"
      @click="toggleMenu"
      @keydown="onTriggerKeydown"
    >
      <component :is="selectedOption.icon" v-if="selectedOption?.icon" :size="14" class="ui-select__icon" />
      <span class="ui-select__value truncate">
        {{ selectedOption ? selectedOption.label : props.placeholder }}
      </span>
      <ChevronDown :size="15" class="ui-select__chevron" />
    </button>

    <div
      v-if="open"
      ref="menuRef"
      popover="manual"
      role="listbox"
      :aria-label="props.ariaLabel"
      class="ui-select-menu"
      :style="menuStyle"
      @keydown.esc.stop.prevent="closeMenu(true)"
    >
      <button
        v-for="(option, idx) in props.options"
        :key="option.value"
        type="button"
        role="option"
        :data-idx="idx"
        class="ui-select-option"
        :class="{
          'is-selected': option.value === props.modelValue,
          'is-highlighted': idx === activeIndex,
        }"
        :aria-selected="option.value === props.modelValue"
        :disabled="option.disabled"
        @pointerenter="!option.disabled && (activeIndex = idx)"
        @click="choose(option)"
      >
        <component :is="option.icon" v-if="option.icon" :size="15" class="ui-select-option__icon" />
        <span class="ui-select-option__text">
          <span class="truncate">{{ option.label }}</span>
          <small v-if="option.description" class="truncate">{{ option.description }}</small>
        </span>
        <Check v-if="option.value === props.modelValue" :size="14" class="ui-select-option__check" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.ui-select-wrap {
  display: inline-flex;
  min-width: 0;
}

.ui-select {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-radius: var(--radius-md, 8px);
  font-family: inherit;
  font-weight: 500;
  color: var(--fg, #ecebe7);
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  text-align: left;
  transition:
    background-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    box-shadow 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 120ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-select:active:not(:disabled) {
  transform: scale(0.985);
}

.ui-select:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ui-select--md {
  min-height: 36px;
  padding: 0 11px 0 12px;
  font-size: 13px;
}

.ui-select--sm {
  min-height: 32px;
  padding: 0 9px 0 10px;
  font-size: 12px;
  border-radius: var(--radius-sm, 6px);
}

.ui-select--default {
  background: var(--glass-control, rgba(255, 255, 255, 0.068));
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.11));
  box-shadow: var(--glass-specular, inset 0 1px 0 rgba(255, 255, 255, 0.14));
}

.ui-select--default:hover:not(:disabled) {
  background: var(--glass-control-hover, rgba(255, 255, 255, 0.118));
  border-color: var(--glass-border-strong, rgba(255, 255, 255, 0.18));
}

.ui-select--default.is-open {
  border-color: rgba(255, 255, 255, 0.3);
  box-shadow:
    0 0 0 3px rgba(255, 255, 255, 0.08),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.22));
}

.ui-select--ghost {
  background: transparent;
  border: 1px solid transparent;
  color: var(--metal, #c8c9c5);
}

.ui-select--ghost:hover:not(:disabled),
.ui-select--ghost.is-open {
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
}

.ui-select__value {
  flex: 1;
  min-width: 0;
}

.ui-select__icon {
  color: var(--muted, #a4a7ac);
  flex-shrink: 0;
}

.ui-select__chevron {
  color: var(--muted, #a4a7ac);
  flex-shrink: 0;
  transition: transform 180ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-select.is-open .ui-select__chevron {
  transform: rotate(180deg);
  color: var(--highlight, #ff8a78);
}

.ui-select-menu {
  position: fixed;
  inset: auto;
  margin: 0;
  z-index: 9999;
  padding: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--glass-floating, rgba(28, 30, 37, 0.74));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  color: var(--fg, #f5f5f7);
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  border-radius: 14px;
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  display: flex;
  flex-direction: column;
  gap: 2px;
  animation: select-pop 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

@keyframes select-pop {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.98);
  }
}

.ui-select-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 6px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #dadad6;
  font-family: inherit;
  font-size: 13px;
  font-weight: 450;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 110ms ease,
    color 110ms ease;
}

.ui-select-option.is-highlighted:not(:disabled),
.ui-select-option:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.07);
  color: #fff;
}

.ui-select-option.is-selected {
  color: #ffffff;
  font-weight: 560;
  background: rgba(255, 255, 255, 0.115);
}

.ui-select-option.is-selected.is-highlighted {
  background: rgba(255, 255, 255, 0.16);
}

.ui-select-option:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ui-select-option__icon {
  color: var(--muted, #a4a7ac);
  flex-shrink: 0;
}

.ui-select-option.is-selected .ui-select-option__icon,
.ui-select-option__check {
  color: var(--highlight, #ff8a78);
  flex-shrink: 0;
}

.ui-select-option__text {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.ui-select-option__text small {
  font-size: 11px;
  color: var(--muted, #a4a7ac);
}

@media (max-width: 760px) {
  .ui-select--md {
    min-height: 38px;
  }
  .ui-select--sm {
    min-height: 34px;
  }
  .ui-select-option {
    min-height: 38px;
  }
}
</style>
