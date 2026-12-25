<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    disabled?: boolean;
    size?: "sm" | "md";
    ariaLabel?: string;
  }>(),
  {
    disabled: false,
    size: "md",
    ariaLabel: undefined,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  change: [value: boolean];
}>();

function toggle() {
  if (props.disabled) return;
  const next = !props.modelValue;
  emit("update:modelValue", next);
  emit("change", next);
}
</script>

<template>
  <button
    type="button"
    role="switch"
    class="ui-switch"
    :class="[`ui-switch--${props.size}`, { 'is-checked': props.modelValue }]"
    :aria-checked="props.modelValue"
    :aria-label="props.ariaLabel"
    :disabled="props.disabled"
    @click="toggle"
  >
    <span class="ui-switch__track" aria-hidden="true">
      <i class="ui-switch__thumb" />
    </span>
    <span v-if="$slots.default" class="ui-switch__label">
      <slot />
    </span>
  </button>
</template>

<style scoped>
.ui-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  flex-shrink: 0;
}

.ui-switch:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ui-switch__track {
  position: relative;
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: var(--control-track);
  border: 1px solid var(--glass-border);
  transition:
    background-color 180ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 180ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-switch--md .ui-switch__track {
  width: 40px;
  height: 22px;
  padding: 2px;
}

.ui-switch--sm .ui-switch__track {
  width: 34px;
  height: 19px;
  padding: 2px;
}

.ui-switch__thumb {
  display: block;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
  transition:
    transform 180ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    width 130ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-switch--md .ui-switch__thumb {
  width: 16px;
  height: 16px;
}

.ui-switch--sm .ui-switch__thumb {
  width: 13px;
  height: 13px;
}

.ui-switch:hover:not(:disabled) .ui-switch__track {
  background: var(--track-bg-hover);
}

.ui-switch.is-checked .ui-switch__track {
  background: var(--accent);
  border-color: transparent;
}

.ui-switch.is-checked .ui-switch__thumb {
  background: var(--accent-fg, #ffffff);
}

.ui-switch.is-checked:hover:not(:disabled) .ui-switch__track {
  background: var(--accent-hover);
}

.ui-switch--md.is-checked .ui-switch__thumb {
  transform: translateX(18px);
}

.ui-switch--sm.is-checked .ui-switch__thumb {
  transform: translateX(15px);
}

.ui-switch:active:not(:disabled) .ui-switch--md .ui-switch__thumb,
.ui-switch--md:active:not(:disabled) .ui-switch__thumb {
  width: 19px;
}

.ui-switch--md.is-checked:active:not(:disabled) .ui-switch__thumb {
  transform: translateX(15px);
}

.ui-switch__label {
  white-space: nowrap;
}
</style>
