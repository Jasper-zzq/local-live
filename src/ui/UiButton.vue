<script setup lang="ts">
import { ref } from "vue";
import { LoaderCircle } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    variant?: "default" | "primary" | "subtle" | "ghost" | "danger" | "icon";
    size?: "xs" | "sm" | "md" | "lg";
    type?: "button" | "submit" | "reset";
    loading?: boolean;
    disabled?: boolean;
    active?: boolean;
    pill?: boolean;
    block?: boolean;
  }>(),
  {
    variant: "default",
    size: "md",
    type: "button",
    loading: false,
    disabled: false,
    active: undefined,
    pill: false,
    block: false,
  },
);

const buttonRef = ref<HTMLButtonElement>();
defineExpose({
  el: buttonRef,
  focus: () => buttonRef.value?.focus(),
});
</script>

<template>
  <button
    ref="buttonRef"
    :type="props.type"
    class="ui-btn"
    :class="[
      `ui-btn--${props.variant}`,
      `ui-btn--${props.size}`,
      {
        'is-loading': props.loading,
        'is-active': props.active,
        'is-pill': props.pill,
        'is-block': props.block,
      },
    ]"
    :disabled="props.disabled || props.loading"
    :aria-busy="props.loading ? 'true' : undefined"
    :aria-pressed="props.active !== undefined ? props.active : undefined"
  >
    <LoaderCircle
      v-if="props.loading"
      class="spin ui-btn__spinner"
      :size="props.size === 'xs' ? 13 : props.size === 'sm' ? 14 : 16"
    />
    <slot />
  </button>
</template>

<style scoped>
.ui-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border-radius: var(--radius-md, 8px);
  font-family: inherit;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  user-select: none;
  cursor: pointer;
  touch-action: manipulation;
  border: 1px solid transparent;
  transition:
    background-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    border-color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    color 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    box-shadow 150ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 130ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}

.ui-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.ui-btn:disabled {
  opacity: 0.44;
  cursor: not-allowed;
}

.ui-btn.is-pill {
  border-radius: 999px;
}

.ui-btn.is-block {
  width: 100%;
}

/* Sizes */
.ui-btn--xs {
  min-height: 28px;
  padding: 0 10px;
  font-size: 12px;
  gap: 5px;
  border-radius: var(--radius-sm, 6px);
}

.ui-btn--sm {
  min-height: 32px;
  padding: 0 12px;
  font-size: 12px;
  gap: 6px;
}

.ui-btn--md {
  min-height: 36px;
  padding: 0 14px;
  font-size: 13px;
}

.ui-btn--lg {
  min-height: 44px;
  padding: 0 18px;
  font-size: 14px;
  gap: 8px;
}

/* Variants */
.ui-btn--default {
  background: var(--glass-control);
  border-color: var(--glass-border);
  color: var(--fg);
  box-shadow: var(--glass-specular);
}

.ui-btn--default:hover:not(:disabled) {
  background: var(--glass-control-hover);
  border-color: var(--glass-border-strong);
  color: var(--fg-strong);
}

.ui-btn--default.is-active {
  background: var(--glass-active);
  border-color: var(--glass-active-border);
  color: var(--fg-strong);
  box-shadow: var(--glass-active-shadow);
}

.ui-btn--primary {
  background: var(--accent);
  border-color: rgba(255, 255, 255, 0.22);
  color: var(--accent-fg);
  font-weight: 600;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.32),
    0 5px 14px rgba(0, 0, 0, 0.16);
}

.ui-btn--primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: rgba(255, 255, 255, 0.3);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    0 7px 18px rgba(0, 0, 0, 0.2);
}

.ui-btn--subtle {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--highlight);
  box-shadow: var(--glass-specular);
}

.ui-btn--subtle:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  border-color: color-mix(in srgb, var(--accent) 38%, transparent);
  color: var(--highlight);
}

.ui-btn--subtle.is-active {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  color: var(--highlight);
}

.ui-btn--ghost {
  background: transparent;
  border-color: transparent;
  color: var(--muted);
  padding-inline: 10px;
}

.ui-btn--ghost:hover:not(:disabled) {
  background: var(--glass-control);
  color: var(--fg);
}

.ui-btn--ghost.is-active {
  background: var(--glass-active);
  color: var(--fg-strong);
  box-shadow: var(--glass-active-shadow);
}

.ui-btn--danger {
  background: #dc2626;
  border-color: rgba(255, 255, 255, 0.2);
  color: #ffffff;
  font-weight: 600;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
}

.ui-btn--danger:hover:not(:disabled) {
  background: #ef4444;
}

/* Icon-only variant */
.ui-btn--icon {
  background: transparent;
  border-color: transparent;
  color: var(--metal);
  padding: 0;
}

.ui-btn--icon.ui-btn--xs {
  width: 28px;
  min-height: 28px;
}

.ui-btn--icon.ui-btn--sm {
  width: 32px;
  min-height: 32px;
}

.ui-btn--icon.ui-btn--md {
  width: 36px;
  min-height: 36px;
}

.ui-btn--icon.ui-btn--lg {
  width: 42px;
  min-height: 42px;
}

.ui-btn--icon:hover:not(:disabled) {
  background: var(--glass-control);
  color: var(--fg-strong);
}

.ui-btn--icon:active:not(:disabled) {
  transform: scale(0.92);
}

.ui-btn--icon.is-active {
  background: var(--accent-soft);
  color: var(--accent);
}

@media (max-width: 760px) {
  .ui-btn--xs {
    min-height: 32px;
  }
  .ui-btn--sm {
    min-height: 35px;
  }
  .ui-btn--md {
    min-height: 38px;
  }
  .ui-btn--icon.ui-btn--xs {
    width: 30px;
    min-height: 30px;
  }
  .ui-btn--icon.ui-btn--sm {
    width: 34px;
    min-height: 34px;
  }
  .ui-btn--icon.ui-btn--md {
    width: 38px;
    min-height: 38px;
  }
}
</style>
