<script setup lang="ts">
import { avatarPulse, expFloats } from "./exp-float";
</script>

<template>
  <span class="avatar-exp-stage" :class="avatarPulse">
    <span class="avatar-shockwave" aria-hidden="true"></span>
    <slot />
    <span class="avatar-exp-layer" aria-hidden="true">
      <span
        v-for="item in expFloats"
        :key="item.id"
        class="exp-dmg"
        :class="`exp-dmg--${item.tier}`"
        :style="{
          '--dx': `${item.xOffset}px`,
          '--dy': `${item.yOffset}px`,
          '--dur': `${item.durationMs}ms`,
        }"
      >
        <b class="exp-dmg__num">{{ item.text }}</b>
        <small v-if="item.subtext" class="exp-dmg__sub">{{ item.subtext }}</small>
      </span>
    </span>
  </span>
</template>

<style scoped>
.avatar-exp-stage {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  overflow: visible;
}

.avatar-shockwave {
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  pointer-events: none;
  opacity: 0;
  border: 2px solid transparent;
}

.pulse-bonus .avatar-shockwave {
  border-color: rgba(56, 189, 248, 0.85);
  animation: avatar-ring-burst 540ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.pulse-crit .avatar-shockwave {
  border-color: rgba(251, 191, 36, 0.95);
  box-shadow: 0 0 14px rgba(249, 115, 22, 0.65);
  animation: avatar-ring-burst 760ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.pulse-levelup .avatar-shockwave {
  border-color: rgba(253, 224, 71, 1);
  box-shadow:
    0 0 20px rgba(251, 191, 36, 0.85),
    inset 0 0 10px rgba(244, 63, 94, 0.6);
  animation: avatar-ring-burst 1020ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

@keyframes avatar-ring-burst {
  0% {
    opacity: 0.95;
    transform: scale(0.88);
  }
  100% {
    opacity: 0;
    transform: scale(1.58);
  }
}

.avatar-exp-layer {
  position: absolute;
  left: 50%;
  top: 2px;
  width: 0;
  height: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 30;
}

.exp-dmg {
  position: absolute;
  left: 0;
  bottom: 0;
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
  will-change: transform, opacity;
  transform: translate3d(calc(-50% + var(--dx, 0px)), var(--dy, 0px), 0);
  animation: dmg-float-normal var(--dur, 980ms) cubic-bezier(0.18, 0.88, 0.32, 1) forwards;
}

.exp-dmg__num {
  font-family: "Barlow Condensed", -apple-system, BlinkMacSystemFont, sans-serif;
  font-style: italic;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1;
  text-shadow:
    0 1.5px 0 rgba(7, 9, 14, 0.96),
    0 -1px 0 rgba(7, 9, 14, 0.92),
    1.5px 0 0 rgba(7, 9, 14, 0.92),
    -1.5px 0 0 rgba(7, 9, 14, 0.92),
    0 4px 10px rgba(0, 0, 0, 0.65);
}

.exp-dmg__sub {
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.01em;
  text-shadow:
    0 1px 0 rgba(7, 9, 14, 0.96),
    1px 0 0 rgba(7, 9, 14, 0.92),
    -1px 0 0 rgba(7, 9, 14, 0.92),
    0 3px 8px rgba(0, 0, 0, 0.65);
}

/* 1. Normal online tick (+1x) */
.exp-dmg--tick .exp-dmg__num {
  font-size: 14.5px;
  color: #6ee7b7;
}

/* 2. Double listening tick (2x) */
.exp-dmg--double {
  animation-name: dmg-float-pop;
}
.exp-dmg--double .exp-dmg__num {
  font-size: 16.5px;
  color: #fcd34d;
}

/* 3. Studio multiplayer resonance (2.5x - 5.0x) */
.exp-dmg--resonance {
  animation-name: dmg-float-crit;
}
.exp-dmg--resonance .exp-dmg__num {
  font-size: 18px;
  color: #fb923c;
}
.exp-dmg--resonance .exp-dmg__sub {
  color: #fde68a;
}

/* 4. Interactive skill bonus (chat / vote / gift / request) */
.exp-dmg--bonus {
  animation-name: dmg-float-pop;
}
.exp-dmg--bonus .exp-dmg__num {
  font-size: 18px;
  color: #38bdf8;
}
.exp-dmg--bonus .exp-dmg__sub {
  color: #bae6fd;
}

/* 5. Big critical hit (request played / scene EXP rain / playlist share) */
.exp-dmg--crit {
  animation-name: dmg-float-crit;
}
.exp-dmg--crit .exp-dmg__num {
  font-size: 21px;
  color: #fde047;
  filter: drop-shadow(0 0 8px rgba(249, 115, 22, 0.65));
}
.exp-dmg--crit .exp-dmg__sub {
  font-size: 11px;
  color: #fed7aa;
}

/* 6. Level up banner */
.exp-dmg--levelup {
  flex-direction: column;
  align-items: center;
  gap: 2px;
  animation-name: dmg-float-levelup;
}
.exp-dmg--levelup .exp-dmg__num {
  font-size: 20px;
  color: #fef08a;
  letter-spacing: 0.06em;
  filter: drop-shadow(0 0 10px rgba(250, 204, 21, 0.8));
}
.exp-dmg--levelup .exp-dmg__sub {
  font-size: 11px;
  color: #fbcfe8;
}

@keyframes dmg-float-normal {
  0% {
    opacity: 0;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) + 6px), 0) scale(0.65);
  }
  18% {
    opacity: 1;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 5px), 0) scale(1.06);
  }
  32% {
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 10px), 0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 30px), 0) scale(0.94);
  }
}

@keyframes dmg-float-pop {
  0% {
    opacity: 0;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) + 8px), 0) scale(0.42);
  }
  16% {
    opacity: 1;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 6px), 0) scale(1.24);
  }
  30% {
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 11px), 0) scale(0.98);
  }
  72% {
    opacity: 0.95;
  }
  100% {
    opacity: 0;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 36px), 0) scale(0.95);
  }
}

@keyframes dmg-float-crit {
  0% {
    opacity: 0;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) + 10px), 0) scale(0.28);
  }
  14% {
    opacity: 1;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 8px), 0) scale(1.42);
  }
  26% {
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 11px), 0) scale(1.04);
  }
  75% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate3d(calc(-50% + var(--dx, 0px)), calc(var(--dy, 0px) - 42px), 0) scale(1);
  }
}

@keyframes dmg-float-levelup {
  0% {
    opacity: 0;
    transform: translate3d(-50%, 8px, 0) scale(0.35);
  }
  15% {
    opacity: 1;
    transform: translate3d(-50%, -10px, 0) scale(1.32);
  }
  28% {
    transform: translate3d(-50%, -14px, 0) scale(1.05);
  }
  80% {
    opacity: 1;
    transform: translate3d(-50%, -32px, 0) scale(1.05);
  }
  100% {
    opacity: 0;
    transform: translate3d(-50%, -48px, 0) scale(0.98);
  }
}

@media (prefers-reduced-motion: reduce) {
  .avatar-shockwave {
    display: none;
  }
  .exp-dmg {
    animation: dmg-fade-reduced 900ms ease forwards !important;
    transform: translate3d(-50%, -12px, 0) !important;
  }
  @keyframes dmg-fade-reduced {
    0% {
      opacity: 0;
    }
    20%,
    75% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
}
</style>
