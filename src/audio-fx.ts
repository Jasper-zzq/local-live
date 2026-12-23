import { computed, ref, watch } from "vue";

export type SpatialPresetId = "off" | "surround3d" | "livehouse" | "hall" | "earcare";

export interface SpatialPresetMeta {
  id: SpatialPresetId;
  name: string;
  shortLabel: string;
  subtitle: string;
  defaultIntensity: number;
}

export const SPATIAL_PRESETS: readonly SpatialPresetMeta[] = [
  {
    id: "off",
    name: "原声直通",
    shortLabel: "原声",
    subtitle: "零染色直出 · 还原录音母带本色",
    defaultIntensity: 65,
  },
  {
    id: "surround3d",
    name: "3D 环绕",
    shortLabel: "3D 环绕",
    subtitle: "中侧声道拓宽 · 沉浸立体包裹",
    defaultIntensity: 68,
  },
  {
    id: "livehouse",
    name: "Livehouse",
    shortLabel: "现场",
    subtitle: "近场舞台反射 · 鼓点人声临场感",
    defaultIntensity: 62,
  },
  {
    id: "hall",
    name: "交响音乐厅",
    shortLabel: "音乐厅",
    subtitle: "开阔堂音尾韵 · 适合纯乐与抒情",
    defaultIntensity: 60,
  },
  {
    id: "earcare",
    name: "护耳模式",
    shortLabel: "护耳",
    subtitle: "音箱交叉馈送 · 柔化齿音久听不累",
    defaultIntensity: 65,
  },
] as const;

export const audioFxStorageKey = "music-web:audio-fx:v1";

const validPresetIds = new Set<string>(SPATIAL_PRESETS.map((p) => p.id));

export function normalizePresetId(value: unknown): SpatialPresetId {
  return typeof value === "string" && validPresetIds.has(value)
    ? (value as SpatialPresetId)
    : "off";
}

export function clampFxIntensity(value: unknown, fallback = 65): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(10, Math.min(100, Math.round(n)));
}

function readStoredFx(): { preset: SpatialPresetId; intensity: number } {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(audioFxStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { preset?: unknown; intensity?: unknown };
        const preset = normalizePresetId(parsed?.preset);
        const intensity = clampFxIntensity(parsed?.intensity, 65);
        return { preset, intensity };
      }
    }
  } catch {
    /* Ignore unavailable or malformed storage. */
  }
  return { preset: "off", intensity: 65 };
}

const initialFx = readStoredFx();

export const audioFxPreset = ref<SpatialPresetId>(initialFx.preset);
export const audioFxIntensity = ref<number>(initialFx.intensity);
export const audioFxActive = computed(() => audioFxPreset.value !== "off");
export const currentAudioFxMeta = computed(
  () => SPATIAL_PRESETS.find((item) => item.id === audioFxPreset.value) ?? SPATIAL_PRESETS[0],
);

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | undefined {
  if (typeof globalThis === "undefined") return undefined;
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

export const audioFxSupported = Boolean(resolveAudioContextCtor());

export interface SpatialTuningParams {
  bypass: boolean;
  lowShelfDb: number;
  presenceDb: number;
  airShelfDb: number;
  sideGain: number;
  dryChannelGain: number;
  crossDelayL: number;
  crossDelayR: number;
  crossLowpassHz: number;
  crossGain: number;
  reverbSendGain: number;
  reverbKind: "none" | "surround3d" | "livehouse" | "hall";
  outputTrim: number;
}

/**
 * Pure acoustic parameter solver so DSP math is unit-testable in Node without DOM/AudioContext.
 */
export function computeSpatialParams(preset: SpatialPresetId, rawIntensity: number): SpatialTuningParams {
  if (preset === "off") {
    return {
      bypass: true,
      lowShelfDb: 0,
      presenceDb: 0,
      airShelfDb: 0,
      sideGain: 0,
      dryChannelGain: 1,
      crossDelayL: 0.00032,
      crossDelayR: 0.00032,
      crossLowpassHz: 1200,
      crossGain: 0,
      reverbSendGain: 0,
      reverbKind: "none",
      outputTrim: 1,
    };
  }

  const k = clampFxIntensity(rawIntensity) / 100;

  switch (preset) {
    case "surround3d":
      return {
        bypass: false,
        lowShelfDb: +(1.3 * k).toFixed(3),
        presenceDb: +(0.65 * k).toFixed(3),
        airShelfDb: +(2.3 * k).toFixed(3),
        // M/S stereo width expansion w = 1 + 2 * sideGain (up to ~1.96x above 150 Hz).
        sideGain: +(0.48 * k).toFixed(4),
        dryChannelGain: +(1 - 0.06 * k).toFixed(4),
        crossDelayL: 0.0115,
        crossDelayR: 0.0148,
        crossLowpassHz: 4600,
        crossGain: +(-0.135 * k).toFixed(4),
        reverbSendGain: +(0.13 * k).toFixed(4),
        reverbKind: "surround3d",
        outputTrim: +(0.95 - 0.06 * k).toFixed(4),
      };
    case "livehouse":
      return {
        bypass: false,
        lowShelfDb: +(2.2 * k).toFixed(3),
        presenceDb: +(1.4 * k).toFixed(3),
        airShelfDb: +(0.85 * k).toFixed(3),
        sideGain: +(0.22 * k).toFixed(4),
        dryChannelGain: +(1 - 0.08 * k).toFixed(4),
        crossDelayL: 0.009,
        crossDelayR: 0.012,
        crossLowpassHz: 3800,
        crossGain: +(-0.06 * k).toFixed(4),
        reverbSendGain: +(0.27 * k).toFixed(4),
        reverbKind: "livehouse",
        outputTrim: +(0.94 - 0.05 * k).toFixed(4),
      };
    case "hall":
      return {
        bypass: false,
        lowShelfDb: +(1.05 * k).toFixed(3),
        presenceDb: +(-0.45 * k).toFixed(3),
        airShelfDb: +(0.7 * k).toFixed(3),
        sideGain: +(0.3 * k).toFixed(4),
        dryChannelGain: +(1 - 0.1 * k).toFixed(4),
        crossDelayL: 0.016,
        crossDelayR: 0.021,
        crossLowpassHz: 3400,
        crossGain: +(0.05 * k).toFixed(4),
        reverbSendGain: +(0.35 * k).toFixed(4),
        reverbKind: "hall",
        outputTrim: +(0.93 - 0.05 * k).toFixed(4),
      };
    case "earcare":
      return {
        bypass: false,
        lowShelfDb: +(0.55 * k).toFixed(3),
        presenceDb: +(-1.25 * k).toFixed(3),
        airShelfDb: +(-1.9 * k).toFixed(3),
        sideGain: 0,
        // Bauer speaker crossfeed keeps center loudness constant while softening hard L/R split.
        dryChannelGain: +(1 - 0.14 * k).toFixed(4),
        crossDelayL: 0.00032,
        crossDelayR: 0.00032,
        crossLowpassHz: 950,
        crossGain: +(0.27 * k).toFixed(4),
        reverbSendGain: 0,
        reverbKind: "none",
        outputTrim: 0.98,
      };
  }
}

/**
 * Deterministic xorshift32 PRNG for clean, reproducible stereo room impulse synthesis.
 */
function createSeededRandom(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
}

function buildImpulseBuffer(
  ctx: AudioContext,
  kind: "surround3d" | "livehouse" | "hall",
): AudioBuffer {
  const rate = ctx.sampleRate;
  const spec =
    kind === "hall"
      ? { duration: 1.9, preDelay: 0.025, decay: 3.1, damp: 0.34, taps: [0.028, 0.043, 0.061, 0.084] }
      : kind === "livehouse"
        ? { duration: 0.76, preDelay: 0.014, decay: 5.4, damp: 0.24, taps: [0.016, 0.027, 0.039, 0.053] }
        : { duration: 0.3, preDelay: 0.009, decay: 10.5, damp: 0.16, taps: [0.011, 0.019, 0.029] };

  const length = Math.max(128, Math.floor(rate * spec.duration));
  const preSamples = Math.floor(rate * spec.preDelay);
  const buffer = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rand = createSeededRandom(ch === 0 ? 0x9e3779b9 : 0x85ebca6b);
    let lp = 0;
    const tailLen = Math.max(1, length - preSamples);

    for (let i = preSamples; i < length; i++) {
      const t = (i - preSamples) / tailLen;
      const fadeIn = Math.min(1, (i - preSamples) / Math.max(1, rate * 0.008));
      const envelope = Math.exp(-spec.decay * t) * fadeIn;
      const white = rand();
      // Progressive high-frequency air absorption as reverb decays.
      const alpha = Math.min(0.86, spec.damp + t * 0.38);
      lp = lp * alpha + white * (1 - alpha);
      data[i] = lp * envelope * 0.38;
    }

    // Distinct early boundary reflections for realistic stage & room localization.
    spec.taps.forEach((tapSec, idx) => {
      const offset = Math.floor(rate * (tapSec + (ch === 1 ? 0.0023 : 0)));
      if (offset < length) {
        const sign = (idx + ch) % 2 === 0 ? 1 : -0.82;
        data[offset] += sign * (0.42 / (1 + idx * 0.45));
      }
    });
  }

  return buffer;
}

interface FxGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  bypassGain: GainNode;
  fxInputGain: GainNode;
  bypassConnected: boolean;
  fxConnected: boolean;
  lowShelf: BiquadFilterNode;
  presencePeak: BiquadFilterNode;
  airShelf: BiquadFilterNode;
  dryL: GainNode;
  dryR: GainNode;
  sideHighPass: BiquadFilterNode;
  sideToL: GainNode;
  sideToR: GainNode;
  crossDelayL: DelayNode;
  crossDelayR: DelayNode;
  crossFilterL: BiquadFilterNode;
  crossFilterR: BiquadFilterNode;
  crossGainLtoR: GainNode;
  crossGainRtoL: GainNode;
  reverbSend: GainNode;
  convolver: ConvolverNode;
  outputTrim: GainNode;
  limiter: DynamicsCompressorNode;
  irCache: Partial<Record<"surround3d" | "livehouse" | "hall", AudioBuffer>>;
  currentIrKind: "none" | "surround3d" | "livehouse" | "hall";
}

let boundAudio: HTMLMediaElement | null = null;
let graph: FxGraph | null = null;
let userInteracted = false;
let cleanupAudioListeners: (() => void) | null = null;

function markUserGesture() {
  userInteracted = true;
  if (audioFxPreset.value !== "off" && boundAudio) {
    ensureGraphAndApply();
  }
  if (graph && graph.ctx.state === "suspended") {
    void graph.ctx.resume().catch(() => {});
  }
}

if (typeof window !== "undefined") {
  const gestureEvents = ["pointerdown", "keydown", "touchstart"] as const;
  const onFirstGesture = () => {
    userInteracted = true;
    for (const evt of gestureEvents) {
      window.removeEventListener(evt, onFirstGesture, true);
    }
    markUserGesture();
  };
  for (const evt of gestureEvents) {
    window.addEventListener(evt, onFirstGesture, { capture: true, passive: true });
  }
}

function buildGraph(media: HTMLMediaElement): FxGraph | null {
  const Ctor = resolveAudioContextCtor();
  if (!Ctor) return null;
  let ctx: AudioContext;
  let source: MediaElementAudioSourceNode;
  try {
    ctx = new Ctor();
    source = ctx.createMediaElementSource(media);
  } catch {
    return null;
  }

  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = "lowshelf";
  lowShelf.frequency.value = 90;

  const presencePeak = ctx.createBiquadFilter();
  presencePeak.type = "peaking";
  presencePeak.frequency.value = 3000;
  presencePeak.Q.value = 0.9;

  const airShelf = ctx.createBiquadFilter();
  airShelf.type = "highshelf";
  airShelf.frequency.value = 9500;

  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);

  const dryL = ctx.createGain();
  const dryR = ctx.createGain();

  // Mid/Side difference extractor: (L - R) -> 150 Hz HPF -> +sideToL / -sideToR
  const sideDiffL = ctx.createGain();
  sideDiffL.gain.value = 1;
  const sideDiffR = ctx.createGain();
  sideDiffR.gain.value = -1;
  const sideHighPass = ctx.createBiquadFilter();
  sideHighPass.type = "highpass";
  sideHighPass.frequency.value = 150;
  sideHighPass.Q.value = 0.707;
  const sideToL = ctx.createGain();
  sideToL.gain.value = 0;
  const sideToR = ctx.createGain();
  sideToR.gain.value = 0;

  // Cross-channel acoustic delay & head-shadow filter: L -> R and R -> L
  const crossDelayL = ctx.createDelay(0.05);
  const crossDelayR = ctx.createDelay(0.05);
  const crossFilterL = ctx.createBiquadFilter();
  crossFilterL.type = "lowpass";
  crossFilterL.frequency.value = 1200;
  crossFilterL.Q.value = 0.7;
  const crossFilterR = ctx.createBiquadFilter();
  crossFilterR.type = "lowpass";
  crossFilterR.frequency.value = 1200;
  crossFilterR.Q.value = 0.7;
  const crossGainLtoR = ctx.createGain();
  crossGainLtoR.gain.value = 0;
  const crossGainRtoL = ctx.createGain();
  crossGainRtoL.gain.value = 0;

  // Stereo Acoustic Convolver Branch (180 Hz rumble cut -> Convolver -> outputTrim)
  const reverbHighPass = ctx.createBiquadFilter();
  reverbHighPass.type = "highpass";
  reverbHighPass.frequency.value = 180;
  reverbHighPass.Q.value = 0.707;
  const convolver = ctx.createConvolver();
  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 0;

  const outputTrim = ctx.createGain();
  outputTrim.gain.value = 0.96;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.8;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.14;

  // Wire static internal FX topology once.
  lowShelf.connect(presencePeak);
  presencePeak.connect(airShelf);
  airShelf.connect(splitter);

  splitter.connect(dryL, 0);
  splitter.connect(dryR, 1);
  dryL.connect(merger, 0, 0);
  dryR.connect(merger, 0, 1);

  splitter.connect(sideDiffL, 0);
  splitter.connect(sideDiffR, 1);
  sideDiffL.connect(sideHighPass);
  sideDiffR.connect(sideHighPass);
  sideHighPass.connect(sideToL);
  sideHighPass.connect(sideToR);
  sideToL.connect(merger, 0, 0);
  sideToR.connect(merger, 0, 1);

  splitter.connect(crossDelayL, 0);
  crossDelayL.connect(crossFilterL);
  crossFilterL.connect(crossGainLtoR);
  crossGainLtoR.connect(merger, 0, 1);

  splitter.connect(crossDelayR, 1);
  crossDelayR.connect(crossFilterR);
  crossFilterR.connect(crossGainRtoL);
  crossGainRtoL.connect(merger, 0, 0);

  merger.connect(outputTrim);

  airShelf.connect(reverbHighPass);
  reverbHighPass.connect(reverbSend);
  reverbSend.connect(convolver);
  convolver.connect(outputTrim);

  outputTrim.connect(limiter);

  const bypassGain = ctx.createGain();
  bypassGain.gain.value = 1;
  const fxInputGain = ctx.createGain();
  fxInputGain.gain.value = 1;

  source.connect(bypassGain);
  source.connect(fxInputGain);
  // Start in pure bypass: FX subgraph is completely detached from destination (0% pull CPU).
  bypassGain.connect(ctx.destination);

  return {
    ctx,
    source,
    bypassGain,
    fxInputGain,
    bypassConnected: true,
    fxConnected: false,
    lowShelf,
    presencePeak,
    airShelf,
    dryL,
    dryR,
    sideHighPass,
    sideToL,
    sideToR,
    crossDelayL,
    crossDelayR,
    crossFilterL,
    crossFilterR,
    crossGainLtoR,
    crossGainRtoL,
    reverbSend,
    convolver,
    outputTrim,
    limiter,
    irCache: {},
    currentIrKind: "none",
  };
}

function setSmooth(param: AudioParam, value: number, now: number, tau = 0.028) {
  try {
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, tau);
  } catch {
    param.value = value;
  }
}

function applyGraphParams(g: FxGraph, params: SpatialTuningParams) {
  if (params.bypass) {
    if (!g.bypassConnected) {
      g.bypassGain.connect(g.ctx.destination);
      g.bypassConnected = true;
    }
    if (g.fxConnected) {
      g.fxInputGain.disconnect();
      g.limiter.disconnect();
      g.fxConnected = false;
    }
    return;
  }

  if (g.ctx.state === "suspended") {
    void g.ctx.resume().catch(() => {});
  }

  if (params.reverbKind !== "none" && g.currentIrKind !== params.reverbKind) {
    let buffer = g.irCache[params.reverbKind];
    if (!buffer) {
      buffer = buildImpulseBuffer(g.ctx, params.reverbKind);
      g.irCache[params.reverbKind] = buffer;
    }
    g.convolver.buffer = buffer;
    g.currentIrKind = params.reverbKind;
  }

  if (!g.fxConnected) {
    g.fxInputGain.connect(g.lowShelf);
    g.limiter.connect(g.ctx.destination);
    g.fxConnected = true;
  }
  if (g.bypassConnected) {
    g.bypassGain.disconnect();
    g.bypassConnected = false;
  }

  const now = g.ctx.currentTime;
  setSmooth(g.lowShelf.gain, params.lowShelfDb, now);
  setSmooth(g.presencePeak.gain, params.presenceDb, now);
  setSmooth(g.airShelf.gain, params.airShelfDb, now);
  setSmooth(g.dryL.gain, params.dryChannelGain, now);
  setSmooth(g.dryR.gain, params.dryChannelGain, now);
  setSmooth(g.sideToL.gain, params.sideGain, now);
  setSmooth(g.sideToR.gain, -params.sideGain, now);
  setSmooth(g.crossDelayL.delayTime, params.crossDelayL, now, 0.015);
  setSmooth(g.crossDelayR.delayTime, params.crossDelayR, now, 0.015);
  setSmooth(g.crossFilterL.frequency, params.crossLowpassHz, now);
  setSmooth(g.crossFilterR.frequency, params.crossLowpassHz, now);
  setSmooth(g.crossGainLtoR.gain, params.crossGain, now);
  setSmooth(g.crossGainRtoL.gain, params.crossGain, now);
  setSmooth(g.reverbSend.gain, params.reverbSendGain, now);
  setSmooth(g.outputTrim.gain, params.outputTrim, now);
}

function ensureGraphAndApply() {
  if (!boundAudio) return;
  const preset = audioFxPreset.value;
  if (preset === "off" && !graph) return;
  if (!graph) {
    // Wait until a user gesture or active playback so AudioContext never starts stuck suspended.
    if (!userInteracted && boundAudio.paused) return;
    graph = buildGraph(boundAudio);
  }
  if (!graph) return;
  applyGraphParams(graph, computeSpatialParams(preset, audioFxIntensity.value));
}

export function selectSpatialPreset(id: SpatialPresetId) {
  userInteracted = true;
  const next = normalizePresetId(id);
  audioFxPreset.value = next;
  ensureGraphAndApply();
}

export function setSpatialIntensity(value: number) {
  userInteracted = true;
  audioFxIntensity.value = clampFxIntensity(value, audioFxIntensity.value);
  ensureGraphAndApply();
}

export function resetSpatialFx() {
  selectSpatialPreset("off");
}

function persistFxSettings() {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(
        audioFxStorageKey,
        JSON.stringify({
          preset: audioFxPreset.value,
          intensity: audioFxIntensity.value,
        }),
      );
    }
  } catch {
    /* Session only. */
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
watch(audioFxPreset, () => {
  ensureGraphAndApply();
  persistFxSettings();
});
watch(audioFxIntensity, () => {
  ensureGraphAndApply();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistFxSettings, 180);
});

export function bindAudioFx(media: HTMLMediaElement) {
  if (boundAudio === media) return;
  disposeAudioFx();
  boundAudio = media;

  const onPlay = () => {
    userInteracted = true;
    ensureGraphAndApply();
    if (graph && graph.ctx.state === "suspended") {
      void graph.ctx.resume().catch(() => {});
    }
  };
  media.addEventListener("play", onPlay);
  media.addEventListener("playing", onPlay);
  cleanupAudioListeners = () => {
    media.removeEventListener("play", onPlay);
    media.removeEventListener("playing", onPlay);
  };

  if (audioFxPreset.value !== "off" && (userInteracted || !media.paused)) {
    ensureGraphAndApply();
  }
}

export function disposeAudioFx() {
  cleanupAudioListeners?.();
  cleanupAudioListeners = null;
  boundAudio = null;
  if (graph) {
    const oldCtx = graph.ctx;
    graph = null;
    void oldCtx.close().catch(() => {});
  }
}
