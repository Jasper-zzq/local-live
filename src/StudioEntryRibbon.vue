<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";
import {
  listeningChapter,
  listeningEntryKicker,
  listeningTierTint,
} from "../shared/listening";
import type { StudioEntryNotice } from "../shared/room";
import ListeningLevel from "./ListeningLevel.vue";
import RoomAvatar from "./RoomAvatar.vue";

const props = withDefaults(
  defineProps<{
    entry: StudioEntryNotice;
    myId?: string;
    waiting?: number;
    placement?: "chat" | "panel" | "floating";
  }>(),
  {
    myId: undefined,
    waiting: 0,
    placement: "chat",
  },
);

const emit = defineEmits<{ done: [] }>();

const entrantLevel = computed(() =>
  Math.max(1, Math.floor(props.entry.entrant.level || 1)),
);
const chapter = computed(() => listeningChapter(entrantLevel.value));
const tint = computed(() => listeningTierTint(entrantLevel.value));
const kicker = computed(() => listeningEntryKicker(entrantLevel.value));
const hasNotes = computed(() => entrantLevel.value >= 25);
const hasSweep = computed(() => entrantLevel.value >= 50);

const notes = computed(() => {
  if (!hasNotes.value) return [];
  const base = [
    { id: "n1", sym: "♪", right: "22px", delay: "140ms", gold: false },
    { id: "n2", sym: "♫", right: "54px", delay: "300ms", gold: chapter.value >= 4 },
    { id: "n3", sym: "✦", right: "38px", delay: "460ms", gold: true },
  ];
  if (chapter.value >= 4) {
    base.push(
      { id: "n4", sym: "♪", right: "76px", delay: "220ms", gold: false },
      { id: "n5", sym: "✦", right: "14px", delay: "560ms", gold: true },
    );
  }
  return base;
});

const actionCopy = computed(() => {
  if (props.myId && props.entry.host.id === props.myId) {
    return "踏着旋律进入了你的演播厅";
  }
  if (props.myId && props.entry.entrant.id === props.myId) {
    return `踏着旋律进入了 ${props.entry.host.name} 的演播厅`;
  }
  return "踏着旋律进入了演播厅";
});

const durationMs = computed(() => (props.waiting > 0 ? 2150 : 2900));

let timer = 0;
onMounted(() => {
  timer = window.setTimeout(() => {
    emit("done");
  }, durationMs.value);
});

onUnmounted(() => {
  window.clearTimeout(timer);
});
</script>

<template>
  <aside
    class="studio-entry-wrap"
    :class="[
      `studio-entry-wrap--${props.placement}`,
      `studio-entry-wrap--ch-${chapter}`,
    ]"
    :style="{
      '--fx-tint': tint,
      '--fx-dur': `${durationMs}ms`,
    }"
    role="status"
    aria-live="polite"
  >
    <span
      v-for="note in notes"
      :key="note.id"
      class="floating-note"
      :class="{ 'is-gold': note.gold }"
      :style="{ right: note.right, animationDelay: note.delay }"
      aria-hidden="true"
    >
      {{ note.sym }}
    </span>

    <div class="fx-ribbon">
      <span v-if="hasSweep" class="fx-sweep" aria-hidden="true"></span>
      <RoomAvatar
        :avatar="props.entry.entrant.avatar"
        :src="props.entry.entrant.avatarUrl"
        :user="props.entry.entrant"
        :level="entrantLevel"
        :show-eq="false"
        :previewable="false"
        size="sm"
        class="fx-ribbon__avatar"
      />
      <div class="fx-ribbon__content">
        <div class="fx-ribbon__kicker">{{ kicker }}</div>
        <div class="fx-ribbon__main">
          <ListeningLevel :level="entrantLevel" size="sm" />
          <span class="fx-ribbon__copy">
            <strong>{{ props.entry.entrant.name }}</strong>
            {{ actionCopy }}
          </span>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.studio-entry-wrap {
  --fx-tint: #93c5fd;
  --fx-dur: 2900ms;
  --fx-card: rgba(36, 41, 54, 0.86);
  --fx-kicker: color-mix(in srgb, var(--fx-tint) 72%, #ffffff);
  pointer-events: none;
  user-select: none;
  z-index: 9;
  transition: bottom 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

:global(html[data-theme="frost"]) .studio-entry-wrap,
:global(html[data-theme="sky"]) .studio-entry-wrap {
  --fx-card: rgba(255, 255, 255, 0.9);
  --fx-kicker: color-mix(in srgb, var(--fx-tint) 42%, #0f172a);
}

.studio-entry-wrap--chat {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 98px;
}

.studio-entry-wrap--panel {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 14px;
}

.studio-entry-wrap--floating {
  position: fixed;
  right: 16px;
  bottom: calc(var(--footer, 64px) + var(--tabs, 0px) + 14px);
  width: min(376px, calc(100vw - 28px));
  z-index: 11;
}

.fx-ribbon {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 13px 8px 10px;
  border-radius: 13px;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--fx-tint) 28%, var(--fx-card)) 0%,
    color-mix(in srgb, var(--fx-tint) 9%, var(--fx-card)) 74%,
    color-mix(in srgb, var(--fx-card) 86%, transparent) 100%
  );
  -webkit-backdrop-filter: blur(24px) saturate(185%);
  backdrop-filter: blur(24px) saturate(185%);
  border: 1px solid color-mix(in srgb, var(--fx-tint) 48%, var(--glass-border));
  border-left: 3.5px solid var(--fx-tint);
  box-shadow:
    var(--glass-specular),
    0 10px 26px rgba(0, 0, 0, 0.2);
  overflow: hidden;
  animation: ribbon-choreography var(--fx-dur) cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.studio-entry-wrap--ch-4 .fx-ribbon,
.studio-entry-wrap--ch-5 .fx-ribbon {
  border-color: color-mix(in srgb, var(--fx-tint) 52%, #fbbf24);
  border-left-color: color-mix(in srgb, var(--fx-tint) 68%, #fbbf24);
}

@keyframes ribbon-choreography {
  0% {
    opacity: 0;
    transform: translateX(-32px);
  }
  14%,
  83% {
    opacity: 1;
    transform: translateX(0);
  }
  100% {
    opacity: 0;
    transform: translateX(22px);
  }
}

.fx-ribbon__avatar {
  flex-shrink: 0;
}

.fx-ribbon__content {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2.5px;
}

.fx-ribbon__kicker {
  font-size: 10px;
  font-weight: 760;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--fx-kicker);
  line-height: 1.2;
}

.fx-ribbon__main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--fg);
}

.fx-ribbon__copy {
  min-width: 0;
  font-weight: 580;
}

.fx-ribbon__copy strong {
  color: var(--fg-strong);
  font-weight: 720;
  margin-right: 2px;
}

.fx-sweep {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    105deg,
    transparent 20%,
    rgba(255, 255, 255, 0.38) 50%,
    transparent 80%
  );
  transform: translateX(-125%);
  pointer-events: none;
  animation: ribbon-sweep 960ms 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes ribbon-sweep {
  to {
    transform: translateX(140%);
  }
}

.floating-note {
  position: absolute;
  bottom: 30px;
  font-size: 14px;
  font-weight: 700;
  color: var(--fx-tint);
  opacity: 0;
  pointer-events: none;
  z-index: 2;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
  animation: note-float-arc 1550ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.floating-note.is-gold {
  color: #fbbf24;
}

@keyframes note-float-arc {
  0% {
    opacity: 0;
    transform: translateY(8px) scale(0.72) rotate(-8deg);
  }
  24% {
    opacity: 0.96;
  }
  100% {
    opacity: 0;
    transform: translateY(-44px) translateX(12px) scale(1.14) rotate(14deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .fx-ribbon {
    animation: ribbon-fade-reduced var(--fx-dur) ease forwards;
  }
  .floating-note,
  .fx-sweep {
    display: none;
  }
}

@keyframes ribbon-fade-reduced {
  0% {
    opacity: 0;
  }
  12%,
  86% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
</style>
