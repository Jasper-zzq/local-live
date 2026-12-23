import { ref } from "vue";
import type { ExpGainKind } from "../shared/room";

export type FloatVisualTier = "tick" | "double" | "resonance" | "bonus" | "crit" | "levelup";

export interface ExpFloatItem {
  id: number;
  text: string;
  subtext?: string;
  tier: FloatVisualTier;
  xOffset: number;
  yOffset: number;
  durationMs: number;
}

export const expFloats = ref<ExpFloatItem[]>([]);
export const avatarPulse = ref<"" | "pulse-bonus" | "pulse-crit" | "pulse-levelup">("");

let seq = 0;
let pulseTimer = 0;
let initialized = false;
let lastTrackedExp = 0;
let suppressedTickExp = 0;

// Deterministic alternating fan-out offsets so combo hits never overlap directly.
const laneOffsets = [-10, 11, -4, 15, -15, 5];

function triggerPulse(kind: "pulse-bonus" | "pulse-crit" | "pulse-levelup", duration = 700) {
  avatarPulse.value = "";
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      avatarPulse.value = kind;
    });
  } else {
    avatarPulse.value = kind;
  }
  if (typeof window !== "undefined") {
    window.clearTimeout(pulseTimer);
    pulseTimer = window.setTimeout(() => {
      avatarPulse.value = "";
    }, duration);
  }
}

export function pushExpFloat(input: {
  text: string;
  subtext?: string;
  tier: FloatVisualTier;
}) {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
  const id = ++seq;
  const lane = laneOffsets[id % laneOffsets.length];
  const activeCount = expFloats.value.length;
  const durationMs =
    input.tier === "levelup"
      ? 1850
      : input.tier === "crit"
        ? 1450
        : input.tier === "bonus" || input.tier === "resonance"
          ? 1220
          : 980;

  const item: ExpFloatItem = {
    id,
    text: input.text,
    subtext: input.subtext,
    tier: input.tier,
    xOffset: lane,
    yOffset: -Math.min(3, activeCount) * 9,
    durationMs,
  };

  expFloats.value = [...expFloats.value.slice(-5), item];

  if (input.tier === "levelup") triggerPulse("pulse-levelup", 1100);
  else if (input.tier === "crit") triggerPulse("pulse-crit", 820);
  else if (input.tier === "bonus" || input.tier === "resonance") triggerPulse("pulse-bonus", 560);

  if (typeof window !== "undefined") {
    window.setTimeout(() => {
      expFloats.value = expFloats.value.filter((entry) => entry.id !== id);
    }, durationMs + 60);
  }
}

export function resetExpTracker(initialMs: number) {
  initialized = true;
  lastTrackedExp = Math.floor(Math.max(0, initialMs) / 1000);
  suppressedTickExp = 0;
}

/**
 * Handles continuous `listenedMs` updates and spawns RPG-style `+EXP` numbers
 * whenever integer EXP increases (excluding amounts already shown by instant bonus popups).
 */
export function trackContinuousExp(nextMs: number, multiplier = 1) {
  const nextExp = Math.floor(Math.max(0, nextMs) / 1000);
  if (!initialized) {
    initialized = true;
    lastTrackedExp = nextExp;
    return;
  }
  let delta = nextExp - lastTrackedExp;
  lastTrackedExp = nextExp;
  if (delta <= 0) return;

  if (suppressedTickExp > 0) {
    const absorbed = Math.min(delta, suppressedTickExp);
    delta -= absorbed;
    suppressedTickExp -= absorbed;
  }
  // Ignore huge initial hydration jumps (> 120 EXP in one tick).
  if (delta <= 0 || delta > 120) return;

  const tier: FloatVisualTier =
    multiplier >= 2.5 ? "resonance" : multiplier >= 1.8 ? "double" : "tick";
  const prefix = tier === "resonance" ? "🔥+" : tier === "double" ? "⚡+" : "+";
  pushExpFloat({
    text: `${prefix}${delta}`,
    subtext: tier === "resonance" ? `${multiplier}×` : undefined,
    tier,
  });
}

/**
 * Spawns an immediate RPG skill/crit/level-up popup for interactive room events.
 */
export function triggerInteractiveExp(
  amount: number,
  reason: string,
  kind: ExpGainKind,
  totalMs: number,
) {
  if (!initialized) {
    initialized = true;
    lastTrackedExp = Math.floor(Math.max(0, totalMs) / 1000);
  } else {
    const nextExp = Math.floor(Math.max(0, totalMs) / 1000);
    if (amount > 0) {
      // If `totalMs` hasn't arrived via `online`/`listening` yet or arrives right here,
      // prevent `trackContinuousExp` from double-popping the same delta.
      const unapplied = Math.max(0, amount - Math.max(0, nextExp - lastTrackedExp));
      lastTrackedExp = Math.max(lastTrackedExp, nextExp);
      suppressedTickExp += unapplied;
    }
  }

  if (kind === "levelup") {
    pushExpFloat({
      text: "LEVEL UP!",
      subtext: reason,
      tier: "levelup",
    });
    return;
  }

  pushExpFloat({
    text: kind === "crit" ? `✦ +${amount}` : `+${amount}`,
    subtext: reason,
    tier: kind === "crit" ? "crit" : "bonus",
  });
}
