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
  background: var(--glass-control, rgba(255, 255, 255, 0.068));
  border-color: var(--glass-border, rgba(255, 255, 255, 0.11));
  color: var(--fg, #f5f5f7);
  box-shadow: var(--glass-specular, inset 0 1px 0 rgba(255, 255, 255, 0.16));
}

.ui-btn--default:hover:not(:disabled) {
  background: var(--glass-control-hover, rgba(255, 255, 255, 0.118));
  border-color: var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  color: #fff;
}

.ui-btn--default.is-active {
  background: var(--accent-soft, rgba(250, 45, 72, 0.18));
  border-color: var(--accent-border, rgba(255, 108, 128, 0.44));
  color: #ffe8ec;
  box-shadow: var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
}

.ui-btn--primary {
  background: linear-gradient(180deg, #ff4760 0%, #fa2d48 100%);
  border-color: rgba(255, 178, 188, 0.36);
  color: #ffffff;
  font-weight: 600;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 6px 16px rgba(8, 10, 22, 0.3);
}

.ui-btn--primary:hover:not(:disabled) {
  background: linear-gradient(180deg, #ff5c72 0%, #ff3853 100%);
  border-color: rgba(255, 196, 204, 0.48);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.38),
    0 8px 20px rgba(8, 10, 22, 0.36);
}

.ui-btn--subtle {
  background: var(--accent-soft, rgba(250, 45, 72, 0.16));
  border-color: var(--accent-border, rgba(255, 102, 124, 0.36));
  color: #ff8597;
  box-shadow: var(--glass-specular, inset 0 1px 0 rgba(255, 255, 255, 0.16));
}

.ui-btn--subtle:hover:not(:disabled) {
  background: rgba(250, 45, 72, 0.24);
  border-color: rgba(255, 118, 138, 0.52);
  color: #ffb3be;
}

.ui-btn--subtle.is-active {
  background: rgba(250, 45, 72, 0.28);
  border-color: rgba(255, 128, 146, 0.58);
  color: #ffd5dc;
}

.ui-btn--ghost {
  background: transparent;
  border-color: transparent;
  color: var(--muted, rgba(235, 235, 245, 0.56));
  padding-inline: 10px;
}

.ui-btn--ghost:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.068);
  color: var(--fg, #f5f5f7);
}

.ui-btn--ghost.is-active {
  background: rgba(255, 255, 255, 0.11);
  color: #ffffff;
}

.ui-btn--danger {
  background: #d94436;
  border-color: rgba(255, 145, 133, 0.32);
  color: #fff7f5;
  font-weight: 600;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
}

.ui-btn--danger:hover:not(:disabled) {
  background: #eb5344;
}

/* Icon-only variant */
.ui-btn--icon {
  background: transparent;
  border-color: transparent;
  color: #cfd1d4;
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
  background: rgba(255, 255, 255, 0.075);
  color: #fff;
}

.ui-btn--icon:active:not(:disabled) {
  transform: scale(0.92);
}

.ui-btn--icon.is-active {
  background: rgba(240, 90, 70, 0.16);
  color: var(--highlight, #ff8a78);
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
