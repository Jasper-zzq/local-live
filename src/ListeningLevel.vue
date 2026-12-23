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
  --tier-tint: #7dd3fc;
  --badge-bg: color-mix(in srgb, var(--tier-tint) 18%, rgba(255, 255, 255, 0.05));
  --badge-border: color-mix(in srgb, var(--tier-tint) 38%, rgba(255, 255, 255, 0.12));
  --badge-num-bg: color-mix(in srgb, var(--tier-tint) 26%, rgba(255, 255, 255, 0.08));
  --badge-num-fg: color-mix(in srgb, var(--tier-tint) 75%, #ffffff);
  --badge-title-fg: color-mix(in srgb, var(--tier-tint) 62%, #ffffff);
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
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2);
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

/* ── Apple Liquid Glass 宝石通透单色阶材质 (Tiers 1–30) ── */
/* 第一篇：晴空与翡翠 (Tiers 1–6) */
.tier-1 { --tier-tint: #93c5fd; }
.tier-2 { --tier-tint: #67e8f9; }
.tier-3 { --tier-tint: #6ee7b7; }
.tier-4 { --tier-tint: #5eead4; }
.tier-5 { --tier-tint: #fcd34d; }
.tier-6 { --tier-tint: #fbbf24; }

/* 第二篇：珊瑚与琉璃紫 (Tiers 7–14) */
.tier-7 { --tier-tint: #fda4af; }
.tier-8 { --tier-tint: #fdba74; }
.tier-9 { --tier-tint: #38bdf8; }
.tier-10 { --tier-tint: #60a5fa; }
.tier-11 { --tier-tint: #818cf8; }
.tier-12 { --tier-tint: #a78bfa; }
.tier-13 { --tier-tint: #c084fc; }
.tier-14 { --tier-tint: #fb7185; }

/* 第三篇：流金与玫瑰绯红 (Tiers 15–19) */
.tier-15 { --tier-tint: #7dd3fc; }
.tier-16 { --tier-tint: #f6c467; }
.tier-17 { --tier-tint: #f472b6; }
.tier-18 { --tier-tint: #c084fc; }
.tier-19 { --tier-tint: #ff6b81; }

/* 第四篇：碧玉与丹霞 (Tiers 20–25) */
.tier-20 { --tier-tint: #6ee7b7; }
.tier-21 { --tier-tint: #5eead4; }
.tier-22 { --tier-tint: #7dd3fc; }
.tier-23 { --tier-tint: #f9a8d4; }
.tier-24 { --tier-tint: #fb923c; }
.tier-25 { --tier-tint: #fcd37d; }

/* 第五篇：鎏金香槟与皇家绯钻 (Tiers 26–30) */
.tier-26,
.tier-27,
.tier-28,
.tier-29,
.tier-30 {
  --badge-bg: color-mix(in srgb, var(--tier-tint) 24%, rgba(255, 255, 255, 0.07));
  --badge-border: color-mix(in srgb, var(--tier-tint) 48%, rgba(255, 255, 255, 0.18));
  --badge-num-bg: color-mix(in srgb, var(--tier-tint) 34%, rgba(255, 255, 255, 0.1));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
}
.tier-26 { --tier-tint: #f472b6; }
.tier-27 { --tier-tint: #f6c467; }
.tier-28 { --tier-tint: #93c5fd; }
.tier-29 { --tier-tint: #d8b4fe; }
.tier-30 { --tier-tint: #ff647c; }

.has-sheen::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.09) 0%, transparent 60%);
  pointer-events: none;
}

:global(html[data-theme="frost"]) .listening-level,
:global(html[data-theme="sky"]) .listening-level {
  --badge-bg: color-mix(in srgb, var(--tier-tint) 20%, rgba(255, 255, 255, 0.76));
  --badge-border: color-mix(in srgb, var(--tier-tint) 52%, rgba(15, 23, 42, 0.12));
  --badge-num-bg: color-mix(in srgb, var(--tier-tint) 32%, rgba(255, 255, 255, 0.78));
  --badge-num-fg: color-mix(in srgb, var(--tier-tint) 38%, #0f172a);
  --badge-title-fg: color-mix(in srgb, var(--tier-tint) 32%, #111827);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.88);
}
</style>
