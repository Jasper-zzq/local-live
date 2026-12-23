<script setup lang="ts">
import { computed } from "vue";
import { Check } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    modelValue?: boolean;
    checked?: boolean;
    disabled?: boolean;
    ariaLabel?: string;
  }>(),
  {
    modelValue: undefined,
    checked: false,
    disabled: false,
    ariaLabel: undefined,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  change: [event: Event];
}>();

const isChecked = computed(() =>
  props.modelValue !== undefined ? props.modelValue : props.checked,
);

function onChange(event: Event) {
  const target = event.target as HTMLInputElement;
  emit("update:modelValue", target.checked);
  emit("change", event);
}
</script>

<template>
  <label
    class="ui-checkbox"
    :class="{ 'is-checked': isChecked, 'is-disabled': props.disabled }"
  >
    <input
      type="checkbox"
      class="ui-checkbox__native"
      :checked="isChecked"
      :disabled="props.disabled"
      :aria-label="props.ariaLabel"
      @change="onChange"
    />
    <span class="ui-checkbox__box" aria-hidden="true">
      <Check :size="12" :stroke-width="3" class="ui-checkbox__icon" />
    </span>
    <span v-if="$slots.default" class="ui-checkbox__label">
      <slot />
    </span>
  </label>
</template>

<style scoped>
.ui-checkbox {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  font-size: 13px;
  color: var(--fg, #ecebe7);
}

.ui-checkbox.is-disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ui-checkbox__native {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  margin: 0;
  pointer-events: none;
}

.ui-checkbox__box {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  background: var(--glass-input);
  border: 1px solid var(--glass-border-strong);
  color: var(--accent-fg);
  box-shadow: var(--glass-specular);
  transition:
    background-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 120ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    box-shadow 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-checkbox:hover:not(.is-disabled) .ui-checkbox__box {
  border-color: var(--accent-border);
  background: var(--glass-input-hover);
}

.ui-checkbox:active:not(.is-disabled) .ui-checkbox__box {
  transform: scale(0.92);
}

.ui-checkbox.is-checked .ui-checkbox__box {
  background: var(--accent, #f05a46);
  border-color: var(--accent, #f05a46);
}

.ui-checkbox.is-checked:hover:not(.is-disabled) .ui-checkbox__box {
  background: var(--accent-hover, #ff6d59);
  border-color: var(--accent-hover, #ff6d59);
}

.ui-checkbox__native:focus-visible + .ui-checkbox__box {
  outline: 2px solid var(--accent, #f05a46);
  outline-offset: 2px;
}

.ui-checkbox__icon {
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 130ms ease,
    transform 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-checkbox.is-checked .ui-checkbox__icon {
  opacity: 1;
  transform: scale(1);
}

.ui-checkbox__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
</style>
