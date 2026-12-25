<script setup lang="ts">
import { computed } from "vue";
import {
  listeningChapter,
  listeningTier,
  listeningTierName,
  listeningTierTint,
  listeningTitle,
} from "../shared/listening";

const props = withDefaults(
  defineProps<{
    level?: number;
    showTitle?: boolean;
    size?: "sm" | "md";
  }>(),
  {
    level: 1,
    showTitle: true,
    size: "sm",
  },
);

const lv = computed(() => Math.max(1, Math.floor(props.level || 1)));
const tier = computed(() => listeningTier(lv.value));
const chapter = computed(() => listeningChapter(lv.value));
const title = computed(() => listeningTitle(lv.value));
const tierName = computed(() => listeningTierName(lv.value));
const tint = computed(() => listeningTierTint(lv.value));
</script>

<template>
  <span
    class="listening-level"
    :class="[
      `tier-${tier}`,
      `chapter-${chapter}`,
      `size-${props.size}`,
      {
        'with-title': props.showTitle,
        'has-wing': props.showTitle && chapter >= 3,
        'has-shimmer': tier >= 20,
      },
    ]"
    :style="{ '--t-color': tint }"
    :title="`Lv.${lv} · ${title}（第 ${tier} 阶 · ${tierName}）`"
    :aria-label="`等级 ${lv} ${title}`"
  >
    <span v-if="tier >= 20" class="badge-shimmer" aria-hidden="true"></span>
    <span class="badge-disc" aria-hidden="true"></span>
    <span class="badge-text">
      <span class="badge-lv">Lv.{{ lv }}</span>
      <template v-if="props.showTitle">
        <span class="badge-dot" aria-hidden="true">·</span>
        <span class="badge-title">{{ title }}</span>
      </template>
    </span>
    <span v-if="props.showTitle && chapter >= 3" class="badge-wing" aria-hidden="true">
      <svg
        :width="props.size === 'md' ? 12.5 : 11"
        :height="props.size === 'md' ? 12.5 : 11"
        viewBox="0 0 24 24"
        fill="currentColor"
      >
        <path d="M21 3c-6 1-10 4-13 9 3-1 6-1 8 0-3 2-5 4-6 7 5-2 9-7 11-16z" />
      </svg>
    </span>
  </span>
</template>

<style scoped>
.listening-level {
  --t-color: #93c5fd;
  --t-ink: color-mix(in srgb, var(--t-color) 72%, #ffffff);
  --t-surface: color-mix(in srgb, var(--t-color) 20%, rgba(255, 255, 255, 0.06));
  --t-rim: color-mix(in srgb, var(--t-color) 48%, rgba(255, 255, 255, 0.16));
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 4.5px;
  vertical-align: middle;
  white-space: nowrap;
  border-radius: 999px;
  background: var(--t-surface);
  border: 1px solid var(--t-rim);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
  overflow: hidden;
  user-select: none;
  line-height: 1;
}

.size-sm {
  height: 20px;
  padding: 0 7px 0 3px;
}

.size-md {
  height: 23px;
  padding: 0 9px 0 4px;
  gap: 5px;
}

.chapter-3,
.chapter-4 {
  border-color: color-mix(in srgb, var(--t-color) 56%, #f59e0b);
}

.chapter-5 {
  border-color: color-mix(in srgb, var(--t-color) 52%, #fbbf24);
  background: linear-gradient(
    120deg,
    color-mix(in srgb, var(--t-color) 28%, rgba(255, 255, 255, 0.08)) 0%,
    color-mix(in srgb, #f6c467 20%, rgba(255, 255, 255, 0.06)) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    0 1px 4px rgba(0, 0, 0, 0.14);
}

/* 黑胶金盘左章 */
.badge-disc {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  flex-shrink: 0;
  position: relative;
  z-index: 1;
  background: radial-gradient(
    circle,
    var(--t-color) 0 26%,
    #1e2330 28% 64%,
    color-mix(in srgb, var(--t-color) 62%, #1e2330) 66% 100%
  );
  border: 1px solid rgba(255, 255, 255, 0.46);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
}

.size-md .badge-disc {
  width: 16px;
  height: 16px;
}

.chapter-3 .badge-disc,
.chapter-4 .badge-disc,
.chapter-5 .badge-disc {
  border-color: rgba(253, 224, 71, 0.78);
}

.badge-text {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 3.5px;
  color: var(--t-ink);
  font-size: 11px;
  font-weight: 680;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.size-md .badge-text {
  font-size: 12px;
  gap: 4px;
}

.badge-lv {
  display: inline-flex;
  align-items: center;
  line-height: 1;
  font-size: 12px;
  font-family: "Barlow Condensed", -apple-system, BlinkMacSystemFont, sans-serif;
  font-weight: 760;
  letter-spacing: 0.03em;
  transform: translateY(-0.5px);
}

.size-md .badge-lv {
  font-size: 13px;
}

.badge-dot {
  display: inline-flex;
  align-items: center;
  line-height: 1;
  opacity: 0.72;
}

.badge-title {
  display: inline-flex;
  align-items: center;
  line-height: 1;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-weight: 660;
  letter-spacing: 0.015em;
}

/* 15 阶起解锁鎏金音羽尾翼 */
.badge-wing {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  color: color-mix(in srgb, var(--t-ink) 68%, #f59e0b);
  margin-left: -1px;
}

/* 20 阶起解锁低频柔和光学扫光 */
.badge-shimmer {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  z-index: 0;
}

.badge-shimmer::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  width: 46%;
  left: -60%;
  background: linear-gradient(
    105deg,
    transparent 0%,
    rgba(255, 255, 255, 0.34) 50%,
    transparent 100%
  );
  animation: gentle-badge-sheen 4.6s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}

@keyframes gentle-badge-sheen {
  0%,
  64% {
    transform: translateX(0);
    opacity: 0;
  }
  72% {
    opacity: 1;
  }
  100% {
    transform: translateX(380%);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .badge-shimmer::after {
    animation: none;
    display: none;
  }
}

/* 浅色液态玻璃主题（冰透云白 / 天光雾银）高对比度宝石墨色适配 */
:global(html[data-theme="frost"]) .listening-level,
:global(html[data-theme="sky"]) .listening-level,
:global(html[data-theme-mode="light"]) .listening-level {
  --t-ink: color-mix(in srgb, var(--t-color) 36%, #0f172a);
  --t-surface: color-mix(in srgb, var(--t-color) 20%, rgba(255, 255, 255, 0.88));
  --t-rim: color-mix(in srgb, var(--t-color) 56%, rgba(15, 23, 42, 0.14));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.92);
}

:global(html[data-theme="frost"]) .listening-level.chapter-5,
:global(html[data-theme="sky"]) .listening-level.chapter-5,
:global(html[data-theme-mode="light"]) .listening-level.chapter-5 {
  background: linear-gradient(
    120deg,
    color-mix(in srgb, var(--t-color) 24%, rgba(255, 255, 255, 0.9)) 0%,
    color-mix(in srgb, #f6c467 22%, rgba(255, 255, 255, 0.88)) 100%
  );
}
</style>
