<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { AudioLines, Flame, Headphones, Pause, Radio, Sparkles, X, Zap, ZoomIn } from "lucide-vue-next";
import { levelExpInterval } from "../shared/listening";
import {
  activeHoverAnchor,
  activeHoverCard,
  activeLightboxCard,
  closeAvatarHoverImmediate,
  closeAvatarLightbox,
  keepAvatarHoverOpen,
  openAvatarLightbox,
  refreshHoveredAvatarRect,
  scheduleCloseAvatarHover,
} from "./avatar-inspector";
import ListeningLevel from "./ListeningLevel.vue";
import RoomAvatar from "./RoomAvatar.vue";
import { UiButton } from "./ui";

const cardEl = ref<HTMLElement | null>(null);
const cardHeight = ref(208);
const cardWidth = ref(288);
const placement = ref<"bottom" | "top">("bottom");
const coords = ref({ left: 16, top: 16 });

function updatePosition() {
  const anchor = activeHoverAnchor.value;
  if (!anchor || typeof window === "undefined") return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = cardEl.value?.offsetWidth || cardWidth.value || 288;
  const height = cardEl.value?.offsetHeight || cardHeight.value || 208;
  cardWidth.value = width;
  cardHeight.value = height;

  const gap = 10;
  const margin = 12;
  const centerX = anchor.left + anchor.width / 2;
  const clampedLeft = Math.min(Math.max(margin, Math.round(centerX - width / 2)), Math.max(margin, vw - width - margin));

  const spaceBelow = vh - anchor.bottom - gap - margin;
  const spaceAbove = anchor.top - gap - margin;
  const showAbove = spaceBelow < height && spaceAbove > spaceBelow;
  placement.value = showAbove ? "top" : "bottom";

  const rawTop = showAbove ? anchor.top - height - gap : anchor.bottom + gap;
  const clampedTop = Math.min(Math.max(margin, Math.round(rawTop)), Math.max(margin, vh - height - margin));
  coords.value = { left: clampedLeft, top: clampedTop };
}

function onViewportChange() {
  if (!activeHoverCard.value) return;
  refreshHoveredAvatarRect();
  const anchor = activeHoverAnchor.value;
  if (!anchor || typeof window === "undefined") return;
  if (
    anchor.bottom < 0 ||
    anchor.top > window.innerHeight ||
    anchor.right < 0 ||
    anchor.left > window.innerWidth
  ) {
    closeAvatarHoverImmediate();
    return;
  }
  updatePosition();
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === "Escape" && activeHoverCard.value && !activeLightboxCard.value) {
    closeAvatarHoverImmediate();
  }
}

let listenersBound = false;
function bindViewportListeners() {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;
  window.addEventListener("scroll", onViewportChange, { capture: true, passive: true });
  window.addEventListener("resize", onViewportChange, { passive: true });
  window.addEventListener("keydown", onKeyDown);
}

function unbindViewportListeners() {
  if (!listenersBound || typeof window === "undefined") return;
  listenersBound = false;
  window.removeEventListener("scroll", onViewportChange, { capture: true });
  window.removeEventListener("resize", onViewportChange);
  window.removeEventListener("keydown", onKeyDown);
}

watch(
  [activeHoverCard, activeHoverAnchor],
  async ([card]) => {
    if (!card) {
      unbindViewportListeners();
      return;
    }
    bindViewportListeners();
    updatePosition();
    await nextTick();
    updatePosition();
  },
  { immediate: true },
);

const lightboxDialog = ref<HTMLDialogElement | null>(null);
const lightboxImgFailed = ref(false);

watch(activeLightboxCard, async (next) => {
  lightboxImgFailed.value = false;
  await nextTick();
  const dialog = lightboxDialog.value;
  if (!dialog) return;
  if (next) {
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }
  } else if (dialog.open) {
    dialog.close();
  }
});

function previewFromCard() {
  const card = activeHoverCard.value;
  if (!card?.avatarUrl) return;
  openAvatarLightbox(
    {
      id: card.id,
      name: card.name,
      avatar: card.avatar,
      avatarUrl: card.avatarUrl,
      level: card.level,
      exp: card.exp,
      mine: card.isMe,
      online: card.online,
      rank: card.rank,
    },
    card.avatarUrl,
  );
}

const hoverStyle = computed(() => ({
  left: `${coords.value.left}px`,
  top: `${coords.value.top}px`,
}));

onBeforeUnmount(() => {
  unbindViewportListeners();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="avatar-pop">
      <aside
        v-if="activeHoverCard"
        ref="cardEl"
        class="avatar-hover-card"
        :class="`is-${placement}`"
        :style="hoverStyle"
        role="tooltip"
        :aria-label="`${activeHoverCard.name} 的个人资料卡`"
        @pointerenter="keepAvatarHoverOpen"
        @pointerleave="scheduleCloseAvatarHover()"
      >
        <div class="avatar-hover-card__glow" aria-hidden="true"></div>

        <header class="avatar-hover-card__head">
          <button
            v-if="activeHoverCard.avatarUrl"
            type="button"
            class="avatar-hover-card__zoom-avatar"
            title="点击查看头像大图"
            aria-label="查看头像大图"
            @click="previewFromCard"
          >
            <RoomAvatar
              :avatar="activeHoverCard.avatar"
              :src="activeHoverCard.avatarUrl"
              :previewable="false"
              size="lg"
            />
            <span class="avatar-hover-card__zoom-badge" aria-hidden="true">
              <ZoomIn :size="11" />
            </span>
          </button>
          <RoomAvatar
            v-else
            :avatar="activeHoverCard.avatar"
            :previewable="false"
            size="lg"
          />

          <div class="avatar-hover-card__identity">
            <div class="avatar-hover-card__name-row">
              <strong class="truncate">{{ activeHoverCard.name }}</strong>
              <span v-if="activeHoverCard.rank" class="avatar-hover-card__rank">
                #{{ activeHoverCard.rank }}
              </span>
              <span
                class="avatar-hover-card__status"
                :class="{
                  'is-me': activeHoverCard.isMe,
                  'is-live': activeHoverCard.online && !activeHoverCard.isMe,
                  'is-offline': !activeHoverCard.online,
                }"
              >
                {{ activeHoverCard.statusBadge }}
              </span>
            </div>
            <div class="avatar-hover-card__level-row">
              <ListeningLevel :level="activeHoverCard.level" size="md" />
              <span class="avatar-hover-card__tier">
                第 {{ activeHoverCard.tier }} 阶 · {{ activeHoverCard.tierName }}
              </span>
            </div>
          </div>
        </header>

        <div
          class="avatar-hover-card__listening"
          :class="`is-${activeHoverCard.listeningState.kind}`"
        >
          <span class="avatar-hover-card__listen-icon" aria-hidden="true">
            <AudioLines v-if="activeHoverCard.listeningState.kind === 'playing'" :size="15" />
            <Headphones v-else-if="activeHoverCard.listeningState.kind === 'following'" :size="15" />
            <Pause v-else-if="activeHoverCard.listeningState.kind === 'paused'" :size="14" />
            <Radio v-else :size="14" />
          </span>
          <div class="avatar-hover-card__listen-copy">
            <small>{{ activeHoverCard.listeningState.label }}</small>
            <strong class="truncate">{{ activeHoverCard.listeningState.detail }}</strong>
          </div>
        </div>

        <div class="avatar-hover-card__exp">
          <div class="avatar-hover-card__exp-top">
            <span class="avatar-hover-card__exp-total">
              累计 <b>{{ activeHoverCard.exp.toLocaleString("zh-CN") }}</b> EXP
            </span>
            <span
              v-if="activeHoverCard.online"
              class="avatar-hover-card__rate"
              :class="{
                'is-resonance': activeHoverCard.multiplier >= 2.5,
                'is-double': activeHoverCard.multiplier >= 1.8 && activeHoverCard.multiplier < 2.5,
              }"
            >
              <Flame v-if="activeHoverCard.multiplier >= 2.5" :size="11" fill="currentColor" />
              <Zap v-else-if="activeHoverCard.multiplier >= 1.8" :size="11" fill="currentColor" />
              <Sparkles v-else :size="11" />
              {{ activeHoverCard.rateText }}
            </span>
          </div>
          <div class="avatar-hover-card__track" aria-hidden="true">
            <i :style="{ width: `${activeHoverCard.progressPct}%` }"></i>
          </div>
          <div class="avatar-hover-card__exp-sub">
            <span>本级 {{ activeHoverCard.levelCurrentExp }} / {{ levelExpInterval }}</span>
            <span v-if="!activeHoverCard.atMaxTitle" class="truncate">
              距「{{ activeHoverCard.nextTitle }}」差 {{ activeHoverCard.levelRemainingExp }} EXP
            </span>
            <span v-else class="truncate">
              距 Lv.{{ activeHoverCard.level + 1 }} 差 {{ activeHoverCard.levelRemainingExp }} EXP
            </span>
          </div>
        </div>

        <button
          v-if="activeHoverCard.avatarUrl"
          type="button"
          class="avatar-hover-card__zoom-hint"
          @click="previewFromCard"
        >
          <ZoomIn :size="12" />
          <span>点击头像查看大图</span>
        </button>
      </aside>
    </Transition>

    <dialog
      ref="lightboxDialog"
      class="avatar-lightbox"
      :aria-label="activeLightboxCard ? `${activeLightboxCard.name} 的头像大图` : '头像大图预览'"
      @cancel.prevent="closeAvatarLightbox"
      @click.self="closeAvatarLightbox"
    >
      <div v-if="activeLightboxCard" class="avatar-lightbox__surface">
        <header class="avatar-lightbox__header">
          <div class="avatar-lightbox__title">
            <strong class="truncate">{{ activeLightboxCard.name }}</strong>
            <ListeningLevel :level="activeLightboxCard.level" size="md" />
          </div>
          <UiButton
            variant="icon"
            size="sm"
            aria-label="关闭头像大图"
            @click="closeAvatarLightbox"
          >
            <X :size="18" />
          </UiButton>
        </header>

        <div class="avatar-lightbox__frame">
          <img
            v-if="!lightboxImgFailed"
            :src="activeLightboxCard.previewSrc"
            :alt="`${activeLightboxCard.name} 的自定义头像`"
            class="avatar-lightbox__img"
            @error="lightboxImgFailed = true"
          />
          <p v-else class="avatar-lightbox__error">头像图片加载失败</p>
        </div>

        <footer class="avatar-lightbox__footer">
          <div class="avatar-lightbox__meta">
            <span>累计 <b>{{ activeLightboxCard.exp.toLocaleString("zh-CN") }}</b> EXP</span>
            <span class="avatar-lightbox__dot">·</span>
            <span class="truncate">
              {{ activeLightboxCard.listeningState.label }}：{{ activeLightboxCard.listeningState.detail }}
            </span>
          </div>
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.avatar-hover-card {
  position: fixed;
  z-index: 9500;
  width: 288px;
  max-width: calc(100vw - 24px);
  padding: 13px 14px;
  border-radius: 18px;
  background: var(--glass-floating, rgba(28, 30, 37, 0.76));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  color: #f5f5f7;
  box-shadow:
    var(--glass-shadow, 0 22px 56px rgba(0, 0, 0, 0.5)),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  overflow: hidden;
  pointer-events: auto;
  user-select: none;
}

.avatar-hover-card__glow {
  display: none;
}

.avatar-pop-enter-active,
.avatar-pop-leave-active {
  transition:
    opacity 150ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.avatar-pop-enter-from,
.avatar-pop-leave-to {
  opacity: 0;
  transform: translateY(5px) scale(0.97);
}

.avatar-hover-card.is-top.avatar-pop-enter-from,
.avatar-hover-card.is-top.avatar-pop-leave-to {
  transform: translateY(-5px) scale(0.97);
}

.avatar-hover-card__head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
}

.avatar-hover-card__zoom-avatar {
  position: relative;
  padding: 0;
  border: 0;
  background: none;
  border-radius: 50%;
  cursor: zoom-in;
  flex-shrink: 0;
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.avatar-hover-card__zoom-avatar:hover {
  transform: scale(1.06);
}

.avatar-hover-card__zoom-badge {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(24, 27, 36, 0.94);
  color: #ffd59e;
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
}

.avatar-hover-card__identity {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.avatar-hover-card__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.avatar-hover-card__name-row strong {
  font-size: 14.5px;
  font-weight: 700;
  color: #fff;
  line-height: 1.25;
}

.avatar-hover-card__rank {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
  color: #ffe4a8;
  background: rgba(246, 196, 103, 0.16);
  border: 1px solid rgba(246, 196, 103, 0.32);
}

.avatar-hover-card__status {
  flex-shrink: 0;
  margin-left: auto;
  padding: 1.5px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 560;
  color: rgba(240, 242, 247, 0.82);
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.avatar-hover-card__status.is-me {
  color: #ffe4e8;
  background: rgba(250, 45, 72, 0.2);
  border-color: rgba(255, 108, 128, 0.36);
}

.avatar-hover-card__status.is-live {
  color: #d6f2e2;
  background: rgba(56, 217, 150, 0.12);
  border-color: rgba(56, 217, 150, 0.24);
}

.avatar-hover-card__status.is-offline {
  color: rgba(186, 191, 204, 0.65);
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.08);
}

.avatar-hover-card__level-row {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.avatar-hover-card__tier {
  font-size: 11px;
  color: rgba(220, 223, 234, 0.66);
}

.avatar-hover-card__listening {
  margin-top: 11px;
  padding: 8px 10px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  gap: 9px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.075);
}

.avatar-hover-card__listening.is-playing,
.avatar-hover-card__listening.is-following {
  background: rgba(255, 255, 255, 0.078);
  border-color: rgba(255, 255, 255, 0.15);
}

.avatar-hover-card__listen-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.07);
  color: rgba(230, 232, 240, 0.78);
}

.avatar-hover-card__listening.is-playing .avatar-hover-card__listen-icon,
.avatar-hover-card__listening.is-following .avatar-hover-card__listen-icon {
  background: rgba(255, 255, 255, 0.13);
  color: #ffffff;
}

.avatar-hover-card__listen-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.avatar-hover-card__listen-copy small {
  font-size: 10.5px;
  color: rgba(216, 220, 232, 0.64);
  line-height: 1.25;
}

.avatar-hover-card__listen-copy strong {
  font-size: 12.5px;
  font-weight: 600;
  color: #f6f5f2;
  line-height: 1.35;
}

.avatar-hover-card__exp {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.avatar-hover-card__exp-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
}

.avatar-hover-card__exp-total {
  color: rgba(230, 232, 240, 0.82);
}

.avatar-hover-card__exp-total b {
  color: #fff;
  font-variant-numeric: tabular-nums;
}

.avatar-hover-card__rate {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: rgba(224, 228, 238, 0.82);
  background: rgba(255, 255, 255, 0.07);
}

.avatar-hover-card__rate.is-double {
  color: #ffd5dc;
  background: rgba(250, 45, 72, 0.18);
}

.avatar-hover-card__rate.is-resonance {
  color: #ffe8b3;
  background: rgba(246, 196, 103, 0.2);
}

.avatar-hover-card__track {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}

.avatar-hover-card__track > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #fa2d48 0%, #ff785a 60%, #f6c467 100%);
  transition: width 240ms ease;
}

.avatar-hover-card__exp-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 10.5px;
  color: rgba(206, 211, 224, 0.62);
  font-variant-numeric: tabular-nums;
}

.avatar-hover-card__zoom-hint {
  margin-top: 9px;
  width: 100%;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px dashed rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.03);
  color: rgba(235, 225, 210, 0.82);
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: zoom-in;
  transition:
    background 140ms ease,
    border-color 140ms ease,
    color 140ms ease;
}

.avatar-hover-card__zoom-hint:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.25);
  color: #fff;
}

.avatar-lightbox {
  padding: 0;
  width: min(408px, calc(100vw - 28px));
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  border-radius: 22px;
  border: 1px solid var(--glass-border-strong, rgba(255, 255, 255, 0.18));
  background: var(--glass-floating, rgba(28, 30, 37, 0.78));
  backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  -webkit-backdrop-filter: var(--glass-blur-heavy, blur(42px) saturate(190%));
  color: #f5f5f7;
  box-shadow:
    0 32px 80px rgba(0, 0, 0, 0.65),
    var(--glass-specular-strong, inset 0 1px 0 rgba(255, 255, 255, 0.24));
  overflow: hidden;
  transition:
    opacity 170ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    overlay 170ms allow-discrete,
    display 170ms allow-discrete;
}

.avatar-lightbox::backdrop {
  background: rgba(6, 8, 12, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

@starting-style {
  .avatar-lightbox[open] {
    opacity: 0;
    transform: scale(0.95) translateY(8px);
  }
}

.avatar-lightbox__surface {
  padding: 16px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.avatar-lightbox__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.avatar-lightbox__title {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.avatar-lightbox__title strong {
  font-size: 16px;
  font-weight: 700;
  color: #fff;
}

.avatar-lightbox__frame {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 18px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.1);
  display: grid;
  place-items: center;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
}

.avatar-lightbox__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.avatar-lightbox__error {
  margin: 0;
  font-size: 13px;
  color: rgba(220, 224, 235, 0.68);
}

.avatar-lightbox__footer {
  padding-top: 2px;
}

.avatar-lightbox__meta {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-size: 12.5px;
  color: rgba(222, 225, 236, 0.78);
}

.avatar-lightbox__meta b {
  color: #fff;
  font-variant-numeric: tabular-nums;
}

.avatar-lightbox__dot {
  opacity: 0.45;
  flex-shrink: 0;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
