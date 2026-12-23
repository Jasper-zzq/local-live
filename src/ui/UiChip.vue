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
  border: 1px solid var(--glass-border);
  background: var(--glass-card);
  color: var(--metal);
  box-shadow: var(--glass-specular);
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
    box-shadow 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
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
  background: var(--glass-card-hover);
  border-color: var(--glass-border-strong);
  color: var(--fg-strong);
}

.ui-chip:active:not(:disabled) {
  transform: scale(0.96);
}

.ui-chip:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ui-chip--error {
  color: var(--status-bad-fg);
  border-color: var(--status-bad-border);
  background: var(--status-bad-bg);
}

.ui-chip.is-active {
  background: var(--glass-active);
  border-color: var(--accent-border);
  color: var(--highlight);
  font-weight: 590;
  box-shadow: var(--glass-active-shadow);
}

.ui-chip.is-active:hover:not(:disabled) {
  background: var(--glass-card-hover);
  border-color: var(--accent);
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
