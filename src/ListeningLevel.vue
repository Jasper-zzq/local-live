<script setup lang="ts">
import { computed } from "vue";
import {
  AudioWaveform,
  Award,
  Bell,
  Compass,
  Crown,
  Disc3,
  Feather,
  Flame,
  Gem,
  Guitar,
  Headphones,
  Heart,
  Infinity as InfinityIcon,
  Medal,
  MicVocal,
  Moon,
  Mountain,
  Music2,
  Orbit,
  PenTool,
  Radio,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trophy,
  Volume2,
  Waves,
  Zap,
} from "lucide-vue-next";
import { listeningTier, listeningTierName, listeningTitle } from "../shared/listening";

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
const title = computed(() => listeningTitle(lv.value));
const tierName = computed(() => listeningTierName(lv.value));

const emblems = [
  Disc3,            // 1  初闻
  Headphones,       // 2  随行
  Heart,            // 3  沉醉
  Compass,          // 4  寻音
  Volume2,          // 5  发烧
  AudioWaveform,    // 6  品鉴
  MicVocal,         // 7  登台
  Guitar,           // 8  锋芒
  Zap,              // 9  律动
  Music2,           // 10 独行
  PenTool,          // 11 匠心
  SlidersHorizontal,// 12 创作
  Award,            // 13 殿堂
  Bell,             // 14 国乐
  Star,             // 15 星途
  Medal,            // 16 成名
  Trophy,           // 17 天王
  Shield,           // 18 宗师
  Flame,            // 19 传奇
  Feather,          // 20 雅律
  Moon,             // 21 清音
  Waves,            // 22 意境
  Radio,            // 23 诗魂
  Sparkles,         // 24 绝响
  Mountain,         // 25 山河
  Sun,              // 26 仙韶
  Gem,              // 27 天籁
  Orbit,            // 28 星汉
  InfinityIcon,     // 29 太初
  Crown,            // 30 永恒
] as const;
const emblem = computed(() => emblems[Math.min(emblems.length - 1, tier.value - 1)]);
</script>

<template>
  <span
    class="listening-level"
    :class="[
      `tier-${tier}`,
      `size-${props.size}`,
      { 'with-title': props.showTitle, 'has-sheen': tier >= 20 },
    ]"
    :title="`Lv.${lv} · ${title}（第 ${tier} 阶 · ${tierName}）`"
    :aria-label="`等级 ${lv} ${title}`"
  >
    <span class="level-num">
      <component
        :is="emblem"
        :size="props.size === 'md' ? 11 : 9.5"
        :stroke-width="2.25"
        class="level-emblem"
        aria-hidden="true"
      />
      Lv.{{ lv }}
    </span>
    <span v-if="props.showTitle" class="level-title">{{ title }}</span>
  </span>
</template>

<style scoped>
.listening-level {
  --badge-bg: rgba(148, 163, 184, 0.14);
  --badge-border: rgba(203, 213, 225, 0.26);
  --badge-num-bg: rgba(255, 255, 255, 0.1);
  --badge-num-fg: #e2e8f0;
  --badge-title-fg: #cbd5e1;
  --badge-glow: transparent;
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  vertical-align: middle;
  white-space: nowrap;
  border-radius: 999px;
  padding: 1px;
  background: var(--badge-bg);
  border: 1px solid var(--badge-border);
  box-shadow:
    0 2px 10px var(--badge-glow),
    inset 0 1px 0 rgba(255, 255, 255, 0.14);
  overflow: hidden;
  user-select: none;
}

.size-sm {
  height: 19px;
}

.size-md {
  height: 23px;
}

.level-num {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 100%;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--badge-num-bg);
  color: var(--badge-num-fg);
  font: 700 10.5px/1 "Barlow Condensed", -apple-system, sans-serif;
  letter-spacing: 0.45px;
}

.size-md .level-num {
  padding: 0 8px;
  font-size: 12px;
}

.level-emblem {
  flex: none;
  opacity: 0.92;
}

.level-title {
  padding: 0 7px 0 5px;
  color: var(--badge-title-fg);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
}

.size-md .level-title {
  padding: 0 9px 0 6px;
  font-size: 11.5px;
}

/* ── 第一篇：听众与乐迷 (Tiers 1–6) ── */
.tier-1 {
  --badge-bg: linear-gradient(120deg, rgba(148, 163, 184, 0.16), rgba(100, 116, 139, 0.12));
  --badge-border: rgba(203, 213, 225, 0.25);
  --badge-num-bg: rgba(226, 232, 240, 0.13);
  --badge-num-fg: #f1f5f9;
  --badge-title-fg: #d6dde8;
}
.tier-2 {
  --badge-bg: linear-gradient(120deg, rgba(125, 211, 252, 0.16), rgba(56, 189, 248, 0.11));
  --badge-border: rgba(125, 211, 252, 0.3);
  --badge-num-bg: rgba(56, 189, 248, 0.2);
  --badge-num-fg: #e0f2fe;
  --badge-title-fg: #bae6fd;
}
.tier-3 {
  --badge-bg: linear-gradient(120deg, rgba(16, 185, 129, 0.18), rgba(20, 184, 166, 0.12));
  --badge-border: rgba(52, 211, 153, 0.36);
  --badge-num-bg: rgba(16, 185, 129, 0.24);
  --badge-num-fg: #a7f3d0;
  --badge-title-fg: #d1fae5;
  --badge-glow: rgba(16, 185, 129, 0.12);
}
.tier-4 {
  --badge-bg: linear-gradient(120deg, rgba(45, 212, 191, 0.19), rgba(6, 182, 212, 0.14));
  --badge-border: rgba(45, 212, 191, 0.4);
  --badge-num-bg: rgba(20, 184, 166, 0.26);
  --badge-num-fg: #ccfbf1;
  --badge-title-fg: #99f6e4;
  --badge-glow: rgba(20, 184, 166, 0.14);
}
.tier-5 {
  --badge-bg: linear-gradient(120deg, rgba(217, 119, 6, 0.2), rgba(180, 83, 9, 0.14));
  --badge-border: rgba(245, 158, 11, 0.4);
  --badge-num-bg: rgba(217, 119, 6, 0.28);
  --badge-num-fg: #fef3c7;
  --badge-title-fg: #fde68a;
  --badge-glow: rgba(217, 119, 6, 0.15);
}
.tier-6 {
  --badge-bg: linear-gradient(120deg, rgba(234, 179, 8, 0.22), rgba(202, 138, 4, 0.15));
  --badge-border: rgba(250, 204, 21, 0.44);
  --badge-num-bg: rgba(234, 179, 8, 0.3);
  --badge-num-fg: #fef9c3;
  --badge-title-fg: #fef08a;
  --badge-glow: rgba(234, 179, 8, 0.17);
}

/* ── 第二篇：舞台与流派 (Tiers 7–14) ── */
.tier-7 {
  --badge-bg: linear-gradient(120deg, rgba(251, 113, 133, 0.2), rgba(244, 63, 94, 0.14));
  --badge-border: rgba(251, 113, 133, 0.42);
  --badge-num-bg: rgba(244, 63, 94, 0.28);
  --badge-num-fg: #ffe4e6;
  --badge-title-fg: #fecdd3;
  --badge-glow: rgba(244, 63, 94, 0.16);
}
.tier-8 {
  --badge-bg: linear-gradient(120deg, rgba(249, 115, 22, 0.22), rgba(239, 68, 68, 0.16));
  --badge-border: rgba(251, 146, 60, 0.46);
  --badge-num-bg: rgba(234, 88, 12, 0.32);
  --badge-num-fg: #ffedd5;
  --badge-title-fg: #fed7aa;
  --badge-glow: rgba(249, 115, 22, 0.18);
}
.tier-9 {
  --badge-bg: linear-gradient(120deg, rgba(6, 182, 212, 0.23), rgba(59, 130, 246, 0.18));
  --badge-border: rgba(34, 211, 238, 0.48);
  --badge-num-bg: rgba(6, 182, 212, 0.32);
  --badge-num-fg: #cffafe;
  --badge-title-fg: #a5f3fc;
  --badge-glow: rgba(6, 182, 212, 0.2);
}
.tier-10 {
  --badge-bg: linear-gradient(120deg, rgba(59, 130, 246, 0.24), rgba(99, 102, 241, 0.18));
  --badge-border: rgba(96, 165, 250, 0.48);
  --badge-num-bg: rgba(59, 130, 246, 0.32);
  --badge-num-fg: #dbeafe;
  --badge-title-fg: #bfdbfe;
  --badge-glow: rgba(59, 130, 246, 0.2);
}
.tier-11 {
  --badge-bg: linear-gradient(120deg, rgba(99, 102, 241, 0.25), rgba(129, 140, 248, 0.18));
  --badge-border: rgba(129, 140, 248, 0.5);
  --badge-num-bg: rgba(99, 102, 241, 0.34);
  --badge-num-fg: #e0e7ff;
  --badge-title-fg: #c7d2fe;
  --badge-glow: rgba(99, 102, 241, 0.22);
}
.tier-12 {
  --badge-bg: linear-gradient(120deg, rgba(139, 92, 246, 0.26), rgba(168, 85, 247, 0.18));
  --badge-border: rgba(167, 139, 250, 0.52);
  --badge-num-bg: rgba(139, 92, 246, 0.34);
  --badge-num-fg: #ede9fe;
  --badge-title-fg: #ddd6fe;
  --badge-glow: rgba(139, 92, 246, 0.23);
}
.tier-13 {
  --badge-bg: linear-gradient(120deg, rgba(168, 85, 247, 0.26), rgba(217, 70, 239, 0.19));
  --badge-border: rgba(192, 132, 252, 0.52);
  --badge-num-bg: rgba(168, 85, 247, 0.36);
  --badge-num-fg: #f3e8ff;
  --badge-title-fg: #f5d0fe;
  --badge-glow: rgba(168, 85, 247, 0.24);
}
.tier-14 {
  --badge-bg: linear-gradient(120deg, rgba(225, 29, 72, 0.25), rgba(16, 185, 129, 0.18));
  --badge-border: rgba(251, 113, 133, 0.5);
  --badge-num-bg: rgba(225, 29, 72, 0.34);
  --badge-num-fg: #ffe4e6;
  --badge-title-fg: #fde68a;
  --badge-glow: rgba(225, 29, 72, 0.22);
}

/* ── 第三篇：星光与传奇 (Tiers 15–19) ── */
.tier-15 {
  --badge-bg: linear-gradient(120deg, rgba(56, 189, 248, 0.26), rgba(129, 140, 248, 0.22));
  --badge-border: rgba(125, 211, 252, 0.55);
  --badge-num-bg: linear-gradient(135deg, rgba(14, 165, 233, 0.4), rgba(99, 102, 241, 0.38));
  --badge-num-fg: #f0f9ff;
  --badge-title-fg: #e0f2fe;
  --badge-glow: rgba(56, 189, 248, 0.25);
}
.tier-16 {
  --badge-bg: linear-gradient(120deg, rgba(245, 158, 11, 0.27), rgba(251, 191, 36, 0.19));
  --badge-border: rgba(252, 211, 77, 0.56);
  --badge-num-bg: linear-gradient(135deg, rgba(245, 158, 11, 0.42), rgba(217, 119, 6, 0.38));
  --badge-num-fg: #fffbeb;
  --badge-title-fg: #fde68a;
  --badge-glow: rgba(245, 158, 11, 0.26);
}
.tier-17 {
  --badge-bg: linear-gradient(120deg, rgba(236, 72, 153, 0.28), rgba(245, 158, 11, 0.22));
  --badge-border: rgba(244, 114, 182, 0.58);
  --badge-num-bg: linear-gradient(135deg, rgba(219, 39, 119, 0.44), rgba(234, 88, 12, 0.38));
  --badge-num-fg: #fdf2f8;
  --badge-title-fg: #fbcfe8;
  --badge-glow: rgba(236, 72, 153, 0.28);
}
.tier-18 {
  --badge-bg: linear-gradient(120deg, rgba(168, 85, 247, 0.28), rgba(245, 158, 11, 0.22));
  --badge-border: rgba(216, 180, 254, 0.58);
  --badge-num-bg: linear-gradient(135deg, rgba(147, 51, 234, 0.45), rgba(217, 119, 6, 0.4));
  --badge-num-fg: #faf5ff;
  --badge-title-fg: #fde68a;
  --badge-glow: rgba(168, 85, 247, 0.28);
}
.tier-19 {
  --badge-bg: linear-gradient(120deg, rgba(239, 68, 68, 0.3), rgba(245, 158, 11, 0.24));
  --badge-border: rgba(252, 165, 165, 0.6);
  --badge-num-bg: linear-gradient(135deg, rgba(220, 38, 38, 0.48), rgba(217, 119, 6, 0.44));
  --badge-num-fg: #fef2f2;
  --badge-title-fg: #fed7aa;
  --badge-glow: rgba(239, 68, 68, 0.3);
}

/* ── 第四篇：国风雅韵与山水诗境 (Tiers 20–25) ── */
.tier-20 {
  --badge-bg: linear-gradient(115deg, rgba(52, 211, 153, 0.26), rgba(148, 163, 184, 0.22));
  --badge-border: rgba(110, 231, 183, 0.56);
  --badge-num-bg: linear-gradient(135deg, rgba(5, 150, 105, 0.44), rgba(71, 85, 105, 0.42));
  --badge-num-fg: #ecfdf5;
  --badge-title-fg: #a7f3d0;
  --badge-glow: rgba(16, 185, 129, 0.26);
}
.tier-21 {
  --badge-bg: linear-gradient(115deg, rgba(45, 212, 191, 0.27), rgba(56, 189, 248, 0.24));
  --badge-border: rgba(94, 234, 212, 0.58);
  --badge-num-bg: linear-gradient(135deg, rgba(13, 148, 136, 0.45), rgba(2, 132, 199, 0.44));
  --badge-num-fg: #f0fdfa;
  --badge-title-fg: #ccfbf1;
  --badge-glow: rgba(45, 212, 191, 0.28);
}
.tier-22 {
  --badge-bg: linear-gradient(115deg, rgba(56, 189, 248, 0.28), rgba(167, 243, 208, 0.22));
  --badge-border: rgba(125, 211, 252, 0.6);
  --badge-num-bg: linear-gradient(135deg, rgba(2, 132, 199, 0.46), rgba(16, 185, 129, 0.42));
  --badge-num-fg: #f0f9ff;
  --badge-title-fg: #d1fae5;
  --badge-glow: rgba(56, 189, 248, 0.28);
}
.tier-23 {
  --badge-bg: linear-gradient(115deg, rgba(244, 114, 182, 0.28), rgba(192, 132, 252, 0.25));
  --badge-border: rgba(249, 168, 212, 0.6);
  --badge-num-bg: linear-gradient(135deg, rgba(219, 39, 119, 0.46), rgba(147, 51, 234, 0.44));
  --badge-num-fg: #fdf2f8;
  --badge-title-fg: #fce7f3;
  --badge-glow: rgba(236, 72, 153, 0.29);
}
.tier-24 {
  --badge-bg: linear-gradient(115deg, rgba(251, 146, 60, 0.3), rgba(225, 29, 72, 0.26));
  --badge-border: rgba(253, 186, 116, 0.62);
  --badge-num-bg: linear-gradient(135deg, rgba(234, 88, 12, 0.48), rgba(190, 18, 60, 0.46));
  --badge-num-fg: #fff7ed;
  --badge-title-fg: #fed7aa;
  --badge-glow: rgba(249, 115, 22, 0.3);
}
.tier-25 {
  --badge-bg: linear-gradient(115deg, rgba(20, 184, 166, 0.29), rgba(245, 158, 11, 0.26));
  --badge-border: rgba(94, 234, 212, 0.62);
  --badge-num-bg: linear-gradient(135deg, rgba(13, 148, 136, 0.48), rgba(217, 119, 6, 0.46));
  --badge-num-fg: #f0fdfa;
  --badge-title-fg: #fef08a;
  --badge-glow: rgba(20, 184, 166, 0.3);
}

/* ── 第五篇：仙乐神话与永恒大道 (Tiers 26–30) ── */
.tier-26 {
  --badge-bg: linear-gradient(115deg, rgba(236, 72, 153, 0.3), rgba(139, 92, 246, 0.28) 52%, rgba(6, 182, 212, 0.26));
  --badge-border: rgba(244, 114, 182, 0.64);
  --badge-num-bg: linear-gradient(135deg, rgba(236, 72, 153, 0.5), rgba(139, 92, 246, 0.48));
  --badge-num-fg: #fdf2f8;
  --badge-title-fg: #fbcfe8;
  --badge-glow: rgba(217, 70, 239, 0.32);
}
.tier-27 {
  --badge-bg: linear-gradient(115deg, rgba(251, 191, 36, 0.3), rgba(244, 63, 94, 0.27) 52%, rgba(236, 72, 153, 0.28));
  --badge-border: rgba(253, 224, 71, 0.66);
  --badge-num-bg: linear-gradient(135deg, rgba(245, 158, 11, 0.54), rgba(225, 29, 72, 0.5));
  --badge-num-fg: #fffbeb;
  --badge-title-fg: #fde68a;
  --badge-glow: rgba(245, 158, 11, 0.34);
}
.tier-28 {
  --badge-bg: linear-gradient(110deg, rgba(56, 189, 248, 0.32), rgba(139, 92, 246, 0.32) 50%, rgba(236, 72, 153, 0.28));
  --badge-border: rgba(165, 243, 252, 0.68);
  --badge-num-bg: linear-gradient(135deg, #0284c7 0%, #7c3aed 55%, #db2777 100%);
  --badge-num-fg: #ffffff;
  --badge-title-fg: #e0f2fe;
  --badge-glow: rgba(56, 189, 248, 0.35);
}
.tier-29 {
  --badge-bg: linear-gradient(110deg, rgba(45, 212, 191, 0.32), rgba(168, 85, 247, 0.32) 48%, rgba(251, 191, 36, 0.3));
  --badge-border: rgba(196, 181, 253, 0.72);
  --badge-num-bg: linear-gradient(135deg, #0d9488 0%, #9333ea 52%, #d97706 100%);
  --badge-num-fg: #ffffff;
  --badge-title-fg: #fef9c3;
  --badge-glow: rgba(168, 85, 247, 0.36);
}
.tier-30 {
  --badge-bg: linear-gradient(115deg, rgba(251, 191, 36, 0.35), rgba(244, 63, 94, 0.32) 50%, rgba(168, 85, 247, 0.35));
  --badge-border: rgba(253, 224, 71, 0.78);
  --badge-num-bg: linear-gradient(135deg, #f59e0b 0%, #e11d48 52%, #9333ea 100%);
  --badge-num-fg: #fffbeb;
  --badge-title-fg: #fef08a;
  --badge-glow: rgba(251, 191, 36, 0.4);
}

.has-sheen::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: -120%;
  width: 75%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.24), transparent);
  transform: skewX(-22deg);
  pointer-events: none;
  animation: badge-sheen 4.8s ease-in-out infinite;
}

@keyframes badge-sheen {
  0%,
  65% {
    left: -120%;
  }
  100% {
    left: 160%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .has-sheen::after {
    animation: none;
    display: none;
  }
}
</style>
