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
  border: 1px solid var(--line, #35383e);
  background: rgba(255, 255, 255, 0.03);
  color: var(--muted, #a4a7ac);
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
  background: rgba(255, 255, 255, 0.07);
  border-color: #4c5058;
  color: var(--fg, #ecebe7);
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
  background: rgba(240, 90, 70, 0.16);
  border-color: rgba(240, 90, 70, 0.52);
  color: #ffcabf;
}

.ui-chip.is-active:hover:not(:disabled) {
  background: rgba(240, 90, 70, 0.23);
  border-color: rgba(240, 90, 70, 0.68);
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
