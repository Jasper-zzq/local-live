<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { X } from "lucide-vue-next";
import { gifts, comboWindow } from "../shared/gifts";
import { following } from "./player";
import type { Room } from "./room";
import { UiButton, UiSelect, type SelectOption } from "./ui";

const props = defineProps<{ room: Room }>();
defineEmits<{ close: [] }>();
const target = ref(following.value?.id || "");
const choices = [...gifts.filter(gift => "scene" in gift), ...gifts.filter(gift => !("scene" in gift))];
const selected = ref<(typeof gifts)[number]>();
const available = computed(() => props.room.others.filter(user => user.publicKey));
const valid = computed(() => !target.value || available.value.some(user => user.id === target.value));
const recipientOptions = computed<SelectOption[]>(() => [
  { value: "", label: "全场" },
  ...(!valid.value ? [{ value: target.value, label: "对方已离线", disabled: true }] : []),
  ...available.value.map((user) => ({ value: user.id, label: user.name })),
]);
const canGive = computed(() => !!selected.value && props.room.chatReady && valid.value);
function give() {
  if (canGive.value && selected.value) props.room.give(selected.value.id, target.value || null);
}
function choose(item: (typeof gifts)[number]) {
  if (selected.value?.id === item.id) give();
  else selected.value = item;
}

const hot = ref(false);
const combo = computed(() => {
  const gift = props.room.combo?.gift;
  return hot.value && gift && gift.kind === selected.value?.id && (gift.recipient?.id || "") === target.value ? gift.count : 0;
});
let timeout = 0;
watch(() => props.room.combo, () => {
  hot.value = true;
  clearTimeout(timeout);
  timeout = window.setTimeout(() => hot.value = false, comboWindow);
});
onUnmounted(() => clearTimeout(timeout));
</script>

<template>
  <section class="gift-tray" aria-label="赠送礼物" @keydown.esc.stop="$emit('close')">
    <header>
      <span class="target-label">送给</span>
      <UiSelect
        v-model="target"
        class="target-select"
        :options="recipientOptions"
        size="sm"
        aria-label="赠送对象"
      />
      <a href="/gifts/credits.txt" target="_blank" rel="noopener">素材来源</a>
      <UiButton variant="icon" size="xs" aria-label="关闭礼物" @click="$emit('close')">
        <X :size="16" />
      </UiButton>
    </header>
    <div class="choices">
      <button v-for="item in choices" :key="item.id" type="button" :aria-pressed="selected?.id === item.id"
        :title="selected?.id === item.id ? '再次点击赠送' : item.name"
        :class="{ scene: 'scene' in item }"
        :style="{ '--tint': item.color }" @click="choose(item)">
        <img :src="'/gifts/' + item.id + '.png'" alt="" draggable="false" />{{ item.name }}
      </button>
    </div>
    <footer>
      <span v-if="!selected">免费 · 点选后再点一次赠送</span>
      <span v-else-if="room.giftQueue.length > 1">排队中 {{ room.giftQueue.length - 1 }} 组</span>
      <span v-else-if="combo">2 秒内再点可连击</span>
      <span v-else>{{ 'scene' in selected ? '大场景' : '已选中' }} · 再点图标赠送</span>
      <UiButton variant="primary" size="sm" class="give" :disabled="!canGive" @click="give">
        {{ combo ? '连击 ×' + combo : '赠送' }}
        <i v-if="combo" :key="combo" :style="{ animationDuration: comboWindow + 'ms' }" />
      </UiButton>
    </footer>
  </section>
</template>

<style scoped>
.gift-tray {
  position: absolute;
  bottom: 4px;
  left: 10px;
  right: 10px;
  z-index: 3;
  padding: 12px;
  border-radius: 16px;
  background: var(--glass-floating, rgba(28, 30, 37, 0.76));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  display: flex;
  flex-direction: column;
  max-height: 100%;
  overflow: hidden;
  transform-origin: left bottom;
  transition: opacity 180ms ease, transform 180ms cubic-bezier(0.23, 1, 0.32, 1);
}
@starting-style { .gift-tray { opacity: 0; transform: scale(.95); } }
header, footer { flex: none; display: flex; align-items: center; gap: 9px; font-size: 12px; }
.target-label { color: var(--muted); }
.target-select { flex: 1; min-width: 0; }
a { color: var(--muted); text-underline-offset: 3px; }
.choices {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
  margin: 10px 0 12px;
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
}
.choices button {
  padding: 7px 2px;
  font-size: 11px;
  border-radius: 11px;
  white-space: nowrap;
  display: grid;
  justify-items: center;
  gap: 5px;
  border: 1px solid transparent;
  background: var(--glass-subtle);
  color: var(--metal);
}
.choices img { display: block; width: clamp(34px, 4vw, 46px); aspect-ratio: 1; }
.choices .scene {
  color: var(--fg);
  background: var(--glass-card);
  border-color: var(--glass-border);
}
.scene img { width: min(100%, 52px); }
.choices button[aria-pressed=true] {
  color: var(--fg-strong);
  font-weight: 600;
  border-color: var(--accent);
  background: var(--glass-active);
  box-shadow: var(--glass-active-shadow);
}
footer { justify-content: space-between; color: var(--muted); }
.give { min-width: 104px; position: relative; overflow: hidden; }
.give, .choices button {
  touch-action: manipulation; user-select: none;
  transition: transform 125ms cubic-bezier(0.23, 1, 0.32, 1); }
.give:active, .choices button:active { transform: scale(.96); }
i { position: absolute; inset: auto 0 0; height: 3px; background: white; transform-origin: left; animation: combo linear; }
@keyframes combo { to { transform: scaleX(0); } }
@media (max-width: 760px) {
  .gift-tray {
    padding: 8px;
    max-height: min(100%, max(184px, 100vh - 188px - 84vw));
    max-height: min(100%, max(184px, 100dvh - 188px - 84vw));
  }
  .choices { margin: 7px 0 9px; }
  .choices button { gap: 2px; padding: 3px 0; line-height: 15px; }
  .choices img { width: min(100%, 40px); }
  .give { min-width: 94px; }
}
@media (hover: hover) and (pointer: fine) {
  .choices button:hover {
    background: var(--glass-control);
    border-color: var(--glass-border);
  }
}
@media (prefers-reduced-motion: reduce) {
  i { display: none; }
  .give:active, .choices button:active, .gift-tray { transform: none; transition: opacity 150ms ease; }
}
</style>
