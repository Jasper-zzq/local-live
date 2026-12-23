<script setup lang="ts">
import { ref } from "vue";
import { X } from "lucide-vue-next";
import UiButton from "./UiButton.vue";

const props = withDefaults(
  defineProps<{
    title: string;
    closeDisabled?: boolean;
    width?: string;
  }>(),
  {
    closeDisabled: false,
    width: "436px",
  },
);

const emit = defineEmits<{
  close: [];
}>();

const dialogRef = ref<HTMLDialogElement>();

function requestClose() {
  if (props.closeDisabled) return;
  emit("close");
}

function showModal() {
  dialogRef.value?.showModal();
}

function close() {
  dialogRef.value?.close();
}

defineExpose({
  el: dialogRef,
  showModal,
  close,
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="ui-modal"
    :style="{ '--modal-width': props.width }"
    :aria-label="props.title"
    @cancel.prevent="requestClose"
    @click.self="requestClose"
  >
    <div class="ui-modal__surface">
      <header class="ui-modal__header">
        <h2>{{ props.title }}</h2>
        <UiButton
          variant="icon"
          size="sm"
          :disabled="props.closeDisabled"
          aria-label="关闭对话框"
          @click="requestClose"
        >
          <X :size="18" />
        </UiButton>
      </header>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.ui-modal {
  padding: 0;
  width: var(--modal-width, 436px);
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 36px);
  max-height: calc(100dvh - 36px);
  background: var(--glass-floating, rgba(28, 30, 37, 0.74));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  color: var(--fg, #f5f5f7);
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  border-radius: 20px;
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  overflow-y: auto;
  overscroll-behavior: contain;
  transition:
    opacity 170ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 170ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    overlay 170ms allow-discrete,
    display 170ms allow-discrete;
}

.ui-modal[open] {
  opacity: 1;
  transform: none;
}

@media (max-width: 760px) {
  .ui-modal {
    max-width: calc(100vw - 24px);
    border-radius: 16px;
  }
  .ui-modal__surface {
    padding: 18px 18px 20px;
  }
  .ui-modal__header {
    margin-bottom: 14px;
  }
  .ui-modal__header h2 {
    font-size: 16.5px;
  }
}

@starting-style {
  .ui-modal[open] {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
}

.ui-modal::backdrop {
  background: var(--backdrop-scrim);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  transition:
    opacity 170ms ease,
    overlay 170ms allow-discrete,
    display 170ms allow-discrete;
}

@starting-style {
  .ui-modal[open]::backdrop {
    opacity: 0;
  }
}

.ui-modal__surface {
  padding: 22px 24px 24px;
}

.ui-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.ui-modal__header h2 {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
</style>
