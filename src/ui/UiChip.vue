<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    active?: boolean;
    tone?: "default" | "error";
    disabled?: boolean;
    size?: "sm" | "md";
  }>(),
  {
    active: undefined,
    tone: "default",
    disabled: false,
    size: "sm",
  },
);
</script>

<template>
  <button
    type="button"
    class="ui-chip"
    :class="[
      `ui-chip--${props.size}`,
      `ui-chip--${props.tone}`,
      { 'is-active': props.active },
    ]"
    :aria-pressed="props.active !== undefined ? props.active : undefined"
    :disabled="props.disabled"
  >
    <slot />
  </button>
</template>

<style scoped>
.ui-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 999px;
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.1));
  background: rgba(255, 255, 255, 0.045);
  color: var(--muted, rgba(235, 235, 245, 0.58));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  font-family: inherit;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  transition:
    background-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 120ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-chip--sm {
  min-height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.ui-chip--md {
  min-height: 32px;
  padding: 0 13px;
  font-size: 12.5px;
}

.ui-chip:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.088);
  border-color: var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  color: var(--fg, #f5f5f7);
}

.ui-chip:active:not(:disabled) {
  transform: scale(0.96);
}

.ui-chip:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ui-chip--error {
  color: #f3a99b;
  border-color: rgba(235, 111, 92, 0.35);
}

.ui-chip.is-active {
  background: rgba(255, 255, 255, 0.155);
  border-color: rgba(255, 255, 255, 0.28);
  color: #ffffff;
  box-shadow: var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
}

.ui-chip.is-active:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.34);
}

@media (max-width: 760px) {
  .ui-chip--sm {
    min-height: 34px;
    padding: 0 12px;
  }
  .ui-chip--md {
    min-height: 36px;
  }
}
</style>
