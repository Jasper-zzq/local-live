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
  --tier-tint: #cbd5e1;
  --badge-bg: color-mix(in srgb, var(--tier-tint) 10%, rgba(255, 255, 255, 0.048));
  --badge-border: color-mix(in srgb, var(--tier-tint) 24%, rgba(255, 255, 255, 0.1));
  --badge-num-bg: color-mix(in srgb, var(--tier-tint) 14%, rgba(255, 255, 255, 0.07));
  --badge-num-fg: color-mix(in srgb, var(--tier-tint) 65%, #ffffff);
  --badge-title-fg: color-mix(in srgb, var(--tier-tint) 48%, #f5f5f7);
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
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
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

/* ── Apple Liquid Glass 阳极氧化低饱和材质色阶 (Tiers 1–30) ── */
/* 第一篇：石墨与冰银 (Tiers 1–6) */
.tier-1 { --tier-tint: #94a3b8; }
.tier-2 { --tier-tint: #a8b8cc; }
.tier-3 { --tier-tint: #9cc5c9; }
.tier-4 { --tier-tint: #93c5d8; }
.tier-5 { --tier-tint: #cbb89d; }
.tier-6 { --tier-tint: #d6c49e; }

/* 第二篇：钛蓝与雾紫 (Tiers 7–14) */
.tier-7 { --tier-tint: #d9a7b0; }
.tier-8 { --tier-tint: #deb499; }
.tier-9 { --tier-tint: #9acbe0; }
.tier-10 { --tier-tint: #9eb8e8; }
.tier-11 { --tier-tint: #aeb6eb; }
.tier-12 { --tier-tint: #bfb2e8; }
.tier-13 { --tier-tint: #d0b2e6; }
.tier-14 { --tier-tint: #d9aebc; }

/* 第三篇：香槟与玫瑰金 (Tiers 15–19) */
.tier-15 { --tier-tint: #a6cde8; }
.tier-16 { --tier-tint: #e2c999; }
.tier-17 { --tier-tint: #e3b2c6; }
.tier-18 { --tier-tint: #cbb8e8; }
.tier-19 { --tier-tint: #e6b3a8; }

/* 第四篇：青玉与月白 (Tiers 20–25) */
.tier-20 { --tier-tint: #a8d5c5; }
.tier-21 { --tier-tint: #a3d6d4; }
.tier-22 { --tier-tint: #add2e6; }
.tier-23 { --tier-tint: #dfbdd4; }
.tier-24 { --tier-tint: #e5bfa6; }
.tier-25 { --tier-tint: #d9cfa8; }

/* 第五篇：星光钛金与珍珠母贝 (Tiers 26–30) */
.tier-26,
.tier-27,
.tier-28,
.tier-29,
.tier-30 {
  --badge-bg: color-mix(in srgb, var(--tier-tint) 15%, rgba(255, 255, 255, 0.068));
  --badge-border: color-mix(in srgb, var(--tier-tint) 34%, rgba(255, 255, 255, 0.16));
  --badge-num-bg: color-mix(in srgb, var(--tier-tint) 20%, rgba(255, 255, 255, 0.1));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24);
}
.tier-26 { --tier-tint: #dfc2dc; }
.tier-27 { --tier-tint: #ebd2a4; }
.tier-28 { --tier-tint: #c7d9f0; }
.tier-29 { --tier-tint: #dcd3f0; }
.tier-30 { --tier-tint: #f0dbb0; }

.has-sheen::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.09) 0%, transparent 60%);
  pointer-events: none;
}
</style>
