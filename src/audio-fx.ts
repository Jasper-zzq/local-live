import { computed, ref, watch } from "vue";

export type SpatialPresetId =
  | "off"
  | "surround3d"
  | "panoramic"
  | "superbass"
  | "concert"
  | "vocal"
  | "vinyl"
  | "earcare";

export type OrbitSpeedId = "slow" | "normal" | "fast";

export interface SpatialPresetMeta {
  id: SpatialPresetId;
  name: string;
  shortLabel: string;
  badge: string;
  subtitle: string;
  defaultIntensity: number;
  accent: string;
}

export const ORBIT_SPEEDS: readonly { id: OrbitSpeedId; label: string; hz: number }[] = [
  { id: "slow", label: "舒缓 14s", hz: 0.072 },
  { id: "normal", label: "标准 9s", hz: 0.112 },
  { id: "fast", label: "动感 5.5s", hz: 0.182 },
] as const;

export const SPATIAL_PRESETS: readonly SpatialPresetMeta[] = [
  {
    id: "off",
    name: "原声直通",
    shortLabel: "原声",
    badge: "无损直出",
    subtitle: "物理断开音效链路 · 零染色母带原声",
    defaultIntensity: 75,
    accent: "#cbd5e1",
  },
  {
    id: "surround3d",
    name: "3D 脑放环绕",
    shortLabel: "3D 环绕",
    badge: "360° 旋转",
    subtitle: "HRTF 双耳空间定位 · 声音围绕脑海 360° 流动",
    defaultIntensity: 78,
    accent: "#e2e8f0",
  },
  {
    id: "panoramic",
    name: "全景宽声场",
    shortLabel: "全景声",
    badge: "影院宽域",
    subtitle: "人声居中 · 伴奏 180° 影院级立体展宽与空气感",
    defaultIntensity: 78,
    accent: "#d8dee9",
  },
  {
    id: "superbass",
    name: "超重低音",
    shortLabel: "重低音",
    badge: "低音炮",
    subtitle: "深潜低频倍频谐波激励 · 鼓点澎湃不浑浊",
    defaultIntensity: 76,
    accent: "#e5d5c0",
  },
  {
    id: "concert",
    name: "万人演唱会",
    shortLabel: "演唱会",
    badge: "体育场混响",
    subtitle: "大型场馆多级回响与舞台低频轰鸣 · 置身现场",
    defaultIntensity: 75,
    accent: "#ead0d6",
  },
  {
    id: "vocal",
    name: "清澈人声",
    shortLabel: "清澈人声",
    badge: "贴耳毒音",
    subtitle: "削减伴奏浑浊频段 · 显著提亮人声唇齿与气息细节",
    defaultIntensity: 76,
    accent: "#cce3e0",
  },
  {
    id: "vinyl",
    name: "复古黑胶",
    shortLabel: "黑胶",
    badge: "模拟胆味",
    subtitle: "电子管偶次谐波染色 + 模拟唱针温暖高频滚降",
    defaultIntensity: 74,
    accent: "#e6dabf",
  },
  {
    id: "earcare",
    name: "护耳模式",
    shortLabel: "护耳",
    badge: "音箱馈送",
    subtitle: "模拟前方音箱交叉声场 · 柔化刺耳高频久听不累",
    defaultIntensity: 75,
    accent: "#cde0d6",
  },
] as const;

export const audioFxStorageKey = "music-web:audio-fx:v1";

const validPresetIds = new Set<string>(SPATIAL_PRESETS.map((p) => p.id));
const legacyPresetAliases: Record<string, SpatialPresetId> = {
  livehouse: "concert",
  hall: "concert",
};

export function normalizePresetId(value: unknown): SpatialPresetId {
  if (typeof value !== "string") return "off";
  if (validPresetIds.has(value)) return value as SpatialPresetId;
  return legacyPresetAliases[value] ?? "off";
}

export function normalizeOrbitSpeed(value: unknown): OrbitSpeedId {
  return value === "slow" || value === "normal" || value === "fast" ? value : "normal";
}

export function clampFxIntensity(value: unknown, fallback = 75): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(10, Math.min(100, Math.round(n)));
}

function readStoredFx(): { preset: SpatialPresetId; intensity: number; orbitSpeed: OrbitSpeedId } {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(audioFxStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          preset?: unknown;
          intensity?: unknown;
          orbitSpeed?: unknown;
        };
        return {
          preset: normalizePresetId(parsed?.preset),
          intensity: clampFxIntensity(parsed?.intensity, 75),
          orbitSpeed: normalizeOrbitSpeed(parsed?.orbitSpeed),
        };
      }
    }
  } catch {
    /* Ignore unavailable or malformed storage. */
  }
  return { preset: "off", intensity: 75, orbitSpeed: "normal" };
}

const initialFx = readStoredFx();

export const audioFxPreset = ref<SpatialPresetId>(initialFx.preset);
export const audioFxIntensity = ref<number>(initialFx.intensity);
export const audioFxOrbitSpeed = ref<OrbitSpeedId>(initialFx.orbitSpeed);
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

export type ImpulseKind = "none" | "dome" | "cinema" | "stadium" | "vocalPlate";

export interface SpatialTuningParams {
  bypass: boolean;
  // Multi-band sculpting EQ
  subBassDb: number;
  mudCutDb: number;
  vocalPresenceDb: number;
  airShelfDb: number;
  lowpassCutoffHz: number;
  // Harmonic exciter / saturation
  bassDriveGain: number;
  tubeDriveMix: number;
  // Stereo & Haas spatializer
  dryChannelGain: number;
  sideGain: number;
  pseudoStereoGain: number;
  crossDelayL: number;
  crossDelayR: number;
  crossLowpassHz: number;
  crossGain: number;
  // 360° HRTF Orbit & Sub-bass anchor
  orbitMix: number;
  directMix: number;
  orbitSubAnchorGain: number;
  orbitRadiusX: number;
  orbitRadiusZ: number;
  orbitHz: number;
  // Analog tape wow modulation
  wowDepthSec: number;
  // Acoustic space convolver
  reverbSendGain: number;
  reverbKind: ImpulseKind;
  // Headroom trim
  outputTrim: number;
}

/**
 * Pure acoustic & psychoacoustic parameter solver (unit-testable in Node without DOM).
 * Tuned to NetEase Cloud Music "鲸云音效" perceptual intensity curves so every preset
 * produces an unmistakable, musical transformation immediately on click.
 */
export function computeSpatialParams(
  preset: SpatialPresetId,
  rawIntensity: number,
  orbitSpeed: OrbitSpeedId = "normal",
): SpatialTuningParams {
  const orbitHz = ORBIT_SPEEDS.find((s) => s.id === orbitSpeed)?.hz ?? 0.112;

  const base: SpatialTuningParams = {
    bypass: preset === "off",
    subBassDb: 0,
    mudCutDb: 0,
    vocalPresenceDb: 0,
    airShelfDb: 0,
    lowpassCutoffHz: 20000,
    bassDriveGain: 0,
    tubeDriveMix: 0,
    dryChannelGain: 1,
    sideGain: 0,
    pseudoStereoGain: 0,
    crossDelayL: 0.00034,
    crossDelayR: 0.00034,
    crossLowpassHz: 1200,
    crossGain: 0,
    orbitMix: 0,
    directMix: 1,
    orbitSubAnchorGain: 0,
    orbitRadiusX: 0,
    orbitRadiusZ: 0,
    orbitHz,
    wowDepthSec: 0,
    reverbSendGain: 0,
    reverbKind: "none",
    outputTrim: 1,
  };

  if (preset === "off") return base;

  // Map 10..100% slider onto 0.28..1.22 perceptual curve (75% -> ~0.95 strong signature feel).
  const norm = clampFxIntensity(rawIntensity) / 100;
  const k = +(0.2 + norm * 1.02).toFixed(4);

  switch (preset) {
    case "surround3d":
      // 360° Binaural HRTF Orbit + Centered Sub-Bass Anchor + Spacious Dome Reverb
      return {
        ...base,
        subBassDb: +(3.2 * Math.min(1, norm + 0.15)).toFixed(2),
        mudCutDb: +(-1.8 * norm).toFixed(2),
        vocalPresenceDb: +(1.5 * norm).toFixed(2),
        airShelfDb: +(3.8 * norm).toFixed(2),
        directMix: +(Math.max(0.08, 0.35 - 0.27 * norm)).toFixed(4),
        orbitMix: +(Math.min(1.32, 0.88 + 0.42 * norm)).toFixed(4),
        orbitSubAnchorGain: +(0.52 * norm).toFixed(4),
        orbitRadiusX: +(1.4 + 1.55 * norm).toFixed(3),
        orbitRadiusZ: +(1.15 + 1.35 * norm).toFixed(3),
        reverbSendGain: +(0.26 + 0.26 * norm).toFixed(4),
        reverbKind: "dome",
        outputTrim: 0.94,
      };

    case "panoramic":
      // Cinema 180° Wide Soundstage: Strong M/S Expansion + Mono-to-Stereo Haas Decorrelator + Sub & Air
      return {
        ...base,
        subBassDb: +(4.6 * k).toFixed(2),
        mudCutDb: +(-2.4 * norm).toFixed(2),
        vocalPresenceDb: +(1.8 * norm).toFixed(2),
        airShelfDb: +(5.2 * k).toFixed(2),
        dryChannelGain: +(0.96 - 0.08 * norm).toFixed(4),
        // Expands stereo width up to ~2.7x while keeping <150Hz centered!
        sideGain: +(0.86 * k).toFixed(4),
        // Turns even narrow/mono Bilibili tracks into wide panoramic stereo via 13ms opposite-phase Haas spread.
        pseudoStereoGain: +(0.34 * k).toFixed(4),
        crossDelayL: 0.012,
        crossDelayR: 0.0165,
        crossLowpassHz: 5200,
        crossGain: +(-0.18 * norm).toFixed(4),
        reverbSendGain: +(0.28 * k).toFixed(4),
        reverbKind: "cinema",
        outputTrim: +(0.88 - 0.05 * norm).toFixed(4),
      };

    case "superbass":
      // Whale-Cloud Dynamic Subwoofer: Deep 72Hz Boost + Sub Harmonic Saturation + 300Hz Mud Cut + Crisp Hi-Hat
      return {
        ...base,
        subBassDb: +(9.6 * k).toFixed(2),
        mudCutDb: +(-3.6 * norm).toFixed(2),
        vocalPresenceDb: +(1.6 * norm).toFixed(2),
        airShelfDb: +(3.4 * norm).toFixed(2),
        bassDriveGain: +(0.48 * k).toFixed(4),
        sideGain: +(0.22 * norm).toFixed(4),
        outputTrim: +(0.78 - 0.08 * norm).toFixed(4),
      };

    case "concert":
      // 50,000-Seat Stadium Live: Rich Stereo Arena Reverb + Slapback + Live PA Sub Thump + Distanced Dry Stage
      return {
        ...base,
        subBassDb: +(4.8 * k).toFixed(2),
        mudCutDb: +(-2.2 * norm).toFixed(2),
        vocalPresenceDb: +(2.6 * norm).toFixed(2),
        airShelfDb: +(2.2 * norm).toFixed(2),
        // Step dry signal slightly back onto the stage as stadium ambience rises so you feel INSIDE the venue!
        dryChannelGain: +(0.92 - 0.26 * norm).toFixed(4),
        sideGain: +(0.42 * norm).toFixed(4),
        pseudoStereoGain: +(0.2 * norm).toFixed(4),
        reverbSendGain: +(0.34 + 0.44 * norm).toFixed(4),
        reverbKind: "stadium",
        outputTrim: +(0.88 - 0.04 * norm).toFixed(4),
      };

    case "vocal":
      // Hi-Fi Crystal Vocal Booth: Accompaniment Mud Cut + Lead Vocal Presence & Breath Exciter + Silky Plate
      return {
        ...base,
        subBassDb: +(-1.6 * norm).toFixed(2),
        mudCutDb: +(-4.5 * k).toFixed(2),
        vocalPresenceDb: +(6.2 * k).toFixed(2),
        airShelfDb: +(5.8 * k).toFixed(2),
        tubeDriveMix: +(0.18 * norm).toFixed(4),
        sideGain: +(0.18 * norm).toFixed(4),
        reverbSendGain: +(0.2 * norm).toFixed(4),
        reverbKind: "vocalPlate",
        outputTrim: +(0.86 - 0.05 * norm).toFixed(4),
      };

    case "vinyl":
      // Vintage Warm Vinyl & Tube: Analog Warmth + High-Cut Cartridge Roll-off + Tube Saturation + Tape Micro-Wow
      return {
        ...base,
        subBassDb: +(4.2 * norm).toFixed(2),
        mudCutDb: +(1.8 * norm).toFixed(2),
        vocalPresenceDb: +(2.2 * norm).toFixed(2),
        airShelfDb: +(-8.5 * norm).toFixed(2),
        lowpassCutoffHz: Math.round(13500 - 9300 * norm), // Down to ~4200 Hz warm vintage vinyl contour!
        tubeDriveMix: +(0.42 * k).toFixed(4),
        dryChannelGain: +(0.96 - 0.08 * norm).toFixed(4),
        // Subtle 0.55 Hz analog turntable pitch micro-wow
        wowDepthSec: +(0.00055 * norm).toFixed(6),
        crossDelayL: 0.0004,
        crossDelayR: 0.0004,
        crossLowpassHz: 1800,
        crossGain: +(0.16 * norm).toFixed(4),
        outputTrim: 0.9,
      };

    case "earcare":
      // Studio Monitor Crossfeed: Relieves Headphone Super-Stereo Fatigue & Harsh Treble Sibilance
      return {
        ...base,
        subBassDb: +(1.4 * norm).toFixed(2),
        mudCutDb: 0,
        vocalPresenceDb: +(-2.6 * k).toFixed(2),
        airShelfDb: +(-5.2 * k).toFixed(2),
        lowpassCutoffHz: Math.round(17000 - 6500 * norm),
        dryChannelGain: +(0.92 - 0.18 * norm).toFixed(4),
        crossDelayL: 0.00034,
        crossDelayR: 0.00034,
        crossLowpassHz: 1150,
        crossGain: +(0.42 * norm).toFixed(4),
        outputTrim: 0.96,
      };
  }
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
}

/**
 * Generates warm asymmetric soft-saturation curve (adds rich musical 2nd & 3rd harmonics).
 */
function buildWarmSaturationCurve(drive = 2.4): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight even-harmonic asymmetry like a triode vacuum tube
    const shifted = x + 0.06 * x * x;
    curve[i] = Math.tanh(shifted * drive) / norm;
  }
  return curve;
}

/**
 * Synthesizes dense, lush, true-stereo acoustic Impulse Responses without harsh Dirac spikes
 * so `ConvolverNode` (`normalize = true`) delivers rich, natural venue ambience.
 */
function buildImpulseBuffer(ctx: AudioContext, kind: Exclude<ImpulseKind, "none">): AudioBuffer {
  const rate = ctx.sampleRate;
  const spec =
    kind === "stadium"
      ? {
          duration: 2.35,
          preDelay: 0.024,
          decay: 2.65,
          damp: 0.36,
          clusters: [
            { at: 0.036, gain: 0.55 },
            { at: 0.068, gain: 0.44 },
            { at: 0.108, gain: 0.34 },
            { at: 0.156, gain: 0.24 },
          ],
        }
      : kind === "dome"
        ? {
            duration: 1.45,
            preDelay: 0.016,
            decay: 3.6,
            damp: 0.28,
            clusters: [
              { at: 0.022, gain: 0.45 },
              { at: 0.045, gain: 0.32 },
              { at: 0.074, gain: 0.22 },
            ],
          }
        : kind === "cinema"
          ? {
              duration: 1.15,
              preDelay: 0.015,
              decay: 4.4,
              damp: 0.25,
              clusters: [
                { at: 0.019, gain: 0.48 },
                { at: 0.037, gain: 0.34 },
                { at: 0.059, gain: 0.22 },
              ],
            }
          : {
              // vocalPlate: silky, airy 0.58s studio plate reverb
              duration: 0.58,
              preDelay: 0.012,
              decay: 6.8,
              damp: 0.14,
              clusters: [
                { at: 0.015, gain: 0.38 },
                { at: 0.028, gain: 0.26 },
              ],
            };

  const length = Math.max(256, Math.floor(rate * spec.duration));
  const preSamples = Math.floor(rate * spec.preDelay);
  const buffer = ctx.createBuffer(2, length, rate);
  const burstLen = Math.max(8, Math.floor(rate * 0.0045));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rand = createSeededRandom(ch === 0 ? 0x9e3779b9 : 0x85ebca6b);
    let lp = 0;
    const tailLen = Math.max(1, length - preSamples);

    for (let i = preSamples; i < length; i++) {
      const t = (i - preSamples) / tailLen;
      const attack = Math.min(1, (i - preSamples) / Math.max(1, rate * 0.014));
      const envelope = Math.exp(-spec.decay * t) * attack;
      const white = rand();
      const alpha = Math.min(0.88, spec.damp + t * 0.42);
      lp = lp * alpha + white * (1 - alpha);
      data[i] = lp * envelope * 0.5;
    }

    // Smooth diffused reflection clusters (4.5ms micro-bursts instead of 1-sample clicks!)
    spec.clusters.forEach((cluster, idx) => {
      const start = Math.floor(rate * (cluster.at + (ch === 1 ? 0.0034 * (idx + 1) : 0)));
      for (let j = 0; j < burstLen && start + j < length; j++) {
        const win = Math.sin((Math.PI * (j + 0.5)) / burstLen);
        data[start + j] += rand() * win * cluster.gain * 0.45;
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
  // Tone & Vinyl Tape Wow
  wowDelay: DelayNode;
  wowDepthGain: GainNode;
  subBassFilter: BiquadFilterNode;
  mudCutFilter: BiquadFilterNode;
  vocalFilter: BiquadFilterNode;
  airShelfFilter: BiquadFilterNode;
  highCutFilter: BiquadFilterNode;
  // Harmonic Exciters
  bassDriveSend: GainNode;
  tubeDriveSend: GainNode;
  cleanToneGain: GainNode;
  // Spatial M/S + Pseudo-Stereo + Crossfeed
  dryL: GainNode;
  dryR: GainNode;
  sideToL: GainNode;
  sideToR: GainNode;
  pseudoToL: GainNode;
  pseudoToR: GainNode;
  crossDelayL: DelayNode;
  crossDelayR: DelayNode;
  crossFilterL: BiquadFilterNode;
  crossFilterR: BiquadFilterNode;
  crossGainLtoR: GainNode;
  crossGainRtoL: GainNode;
  // Direct vs 360° HRTF Orbit Bus
  directBusGain: GainNode;
  orbitBusGain: GainNode;
  orbitSubAnchorGain: GainNode;
  lfoCos?: OscillatorNode;
  lfoSin?: OscillatorNode;
  orbitXGain?: GainNode;
  orbitZGain?: GainNode;
  // Reverb Convolver
  reverbSend: GainNode;
  convolver: ConvolverNode;
  // Master Trim & Limiter
  outputTrim: GainNode;
  limiter: DynamicsCompressorNode;
  irCache: Partial<Record<Exclude<ImpulseKind, "none">, AudioBuffer>>;
  currentIrKind: ImpulseKind;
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

  const bypassGain = ctx.createGain();
  bypassGain.gain.value = 1;
  const fxInputGain = ctx.createGain();
  fxInputGain.gain.value = 1;

  // 1. Tape / Vinyl Wow Micro-Modulation Delay (0.55 Hz LFO in C++ audio thread)
  const wowDelay = ctx.createDelay(0.02);
  wowDelay.delayTime.value = 0.002;
  const wowDepthGain = ctx.createGain();
  wowDepthGain.gain.value = 0;
  if (typeof ctx.createOscillator === "function") {
    try {
      const wowLfo = ctx.createOscillator();
      wowLfo.type = "sine";
      wowLfo.frequency.value = 0.55;
      wowLfo.connect(wowDepthGain);
      wowDepthGain.connect(wowDelay.delayTime);
      wowLfo.start();
    } catch {
      /* Optional modulation skipped in minimal test mocks. */
    }
  }

  // 2. Sculpting Multi-Band EQ Chain
  const subBassFilter = ctx.createBiquadFilter();
  subBassFilter.type = "lowshelf";
  subBassFilter.frequency.value = 85;

  const mudCutFilter = ctx.createBiquadFilter();
  mudCutFilter.type = "peaking";
  mudCutFilter.frequency.value = 290;
  mudCutFilter.Q.value = 0.85;

  const vocalFilter = ctx.createBiquadFilter();
  vocalFilter.type = "peaking";
  vocalFilter.frequency.value = 2550;
  vocalFilter.Q.value = 0.9;

  const airShelfFilter = ctx.createBiquadFilter();
  airShelfFilter.type = "highshelf";
  airShelfFilter.frequency.value = 8800;

  const highCutFilter = ctx.createBiquadFilter();
  highCutFilter.type = "lowpass";
  highCutFilter.frequency.value = 20000;
  highCutFilter.Q.value = 0.65;

  // 3. Sub-Bass & Analog Tube Harmonic Exciters (WaveShaperNode)
  const toneBus = ctx.createGain();
  const cleanToneGain = ctx.createGain();
  cleanToneGain.gain.value = 1;
  const bassDriveSend = ctx.createGain();
  bassDriveSend.gain.value = 0;
  const tubeDriveSend = ctx.createGain();
  tubeDriveSend.gain.value = 0;

  highCutFilter.connect(cleanToneGain);
  cleanToneGain.connect(toneBus);

  if (typeof ctx.createWaveShaper === "function") {
    const bassLp = ctx.createBiquadFilter();
    bassLp.type = "lowpass";
    bassLp.frequency.value = 165;
    const bassShaper = ctx.createWaveShaper();
    bassShaper.curve = buildWarmSaturationCurve(3.1);
    bassShaper.oversample = "2x";
    const bassPostLp = ctx.createBiquadFilter();
    bassPostLp.type = "lowpass";
    bassPostLp.frequency.value = 260;

    highCutFilter.connect(bassDriveSend);
    bassDriveSend.connect(bassLp);
    bassLp.connect(bassShaper);
    bassShaper.connect(bassPostLp);
    bassPostLp.connect(toneBus);

    const tubeShaper = ctx.createWaveShaper();
    tubeShaper.curve = buildWarmSaturationCurve(2.1);
    tubeShaper.oversample = "2x";
    highCutFilter.connect(tubeDriveSend);
    tubeDriveSend.connect(tubeShaper);
    tubeShaper.connect(toneBus);
  }

  // 4. Stereo Spatializer: M/S Width + Mono-to-Stereo Haas Spread + Crossfeed
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);

  const dryL = ctx.createGain();
  const dryR = ctx.createGain();

  const sideDiffL = ctx.createGain();
  sideDiffL.gain.value = 1;
  const sideDiffR = ctx.createGain();
  sideDiffR.gain.value = -1;
  const sideHighPass = ctx.createBiquadFilter();
  sideHighPass.type = "highpass";
  sideHighPass.frequency.value = 150;
  sideHighPass.Q.value = 0.707;
  const sideToL = ctx.createGain();
  const sideToR = ctx.createGain();

  // Haas Pseudo-Stereo Decorrelator (makes even mono Bilibili videos sound wide!)
  const midSumGain = ctx.createGain();
  midSumGain.gain.value = 0.5;
  const pseudoHp = ctx.createBiquadFilter();
  pseudoHp.type = "highpass";
  pseudoHp.frequency.value = 240;
  const pseudoDelay = ctx.createDelay(0.04);
  pseudoDelay.delayTime.value = 0.0135;
  const pseudoToL = ctx.createGain();
  pseudoToL.gain.value = 0;
  const pseudoToR = ctx.createGain();
  pseudoToR.gain.value = 0;

  // Crossfeed / Haas lateral branch
  const crossDelayL = ctx.createDelay(0.05);
  const crossDelayR = ctx.createDelay(0.05);
  const crossFilterL = ctx.createBiquadFilter();
  crossFilterL.type = "lowpass";
  crossFilterL.frequency.value = 1200;
  const crossFilterR = ctx.createBiquadFilter();
  crossFilterR.type = "lowpass";
  crossFilterR.frequency.value = 1200;
  const crossGainLtoR = ctx.createGain();
  const crossGainRtoL = ctx.createGain();

  const directBusGain = ctx.createGain();
  directBusGain.gain.value = 1;

  // 5. 360° Binaural HRTF Orbit Branch (100% Native C++ Quadrature Oscillators — 0% JS RAF!)
  const orbitBusGain = ctx.createGain();
  orbitBusGain.gain.value = 0;
  const orbitSubAnchorLp = ctx.createBiquadFilter();
  orbitSubAnchorLp.type = "lowpass";
  orbitSubAnchorLp.frequency.value = 135;
  const orbitSubAnchorGain = ctx.createGain();
  orbitSubAnchorGain.gain.value = 0;
  const orbitBodyHp = ctx.createBiquadFilter();
  orbitBodyHp.type = "highpass";
  orbitBodyHp.frequency.value = 125;

  let lfoCos: OscillatorNode | undefined;
  let lfoSin: OscillatorNode | undefined;
  let orbitXGain: GainNode | undefined;
  let orbitZGain: GainNode | undefined;

  const outputTrim = ctx.createGain();
  outputTrim.gain.value = 0.94;

  // Phase-safe stereo-to-HRTF feed: 2.8ms micro-delay on right channel prevents L=-R cancellation
  const orbitFeedBus = ctx.createGain();
  const orbitFeedL = ctx.createGain();
  orbitFeedL.gain.value = 0.62;
  const orbitFeedR = ctx.createGain();
  orbitFeedR.gain.value = 0.56;
  const orbitPhaseDelayR = ctx.createDelay(0.01);
  orbitPhaseDelayR.delayTime.value = 0.0028;
  splitter.connect(orbitFeedL, 0);
  orbitFeedL.connect(orbitFeedBus);
  splitter.connect(orbitPhaseDelayR, 1);
  orbitPhaseDelayR.connect(orbitFeedR);
  orbitFeedR.connect(orbitFeedBus);
  orbitFeedBus.connect(orbitBodyHp);

  if (typeof ctx.createPanner === "function" && typeof ctx.createOscillator === "function") {
    try {
      const panner = ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = 1.75;
      panner.rolloffFactor = 0.25;
      if (panner.positionY) panner.positionY.value = 0.12;
      if (panner.positionZ) panner.positionZ.value = -0.24;

      orbitXGain = ctx.createGain();
      orbitXGain.gain.value = 0;
      orbitZGain = ctx.createGain();
      orbitZGain.gain.value = 0;

      lfoCos = ctx.createOscillator();
      lfoSin = ctx.createOscillator();
      if (typeof ctx.createPeriodicWave === "function") {
        const cosWave = ctx.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0]));
        const sinWave = ctx.createPeriodicWave(new Float32Array([0, 0]), new Float32Array([0, 1]));
        lfoCos.setPeriodicWave(cosWave);
        lfoSin.setPeriodicWave(sinWave);
      }
      lfoCos.frequency.value = 0.112;
      lfoSin.frequency.value = 0.112;

      if (panner.positionX && panner.positionZ) {
        lfoCos.connect(orbitXGain);
        orbitXGain.connect(panner.positionX);
        lfoSin.connect(orbitZGain);
        orbitZGain.connect(panner.positionZ);
        const startAt = ctx.currentTime;
        lfoCos.start(startAt);
        lfoSin.start(startAt);

        orbitBodyHp.connect(panner);
        panner.connect(orbitBusGain);
        orbitBusGain.connect(outputTrim);
      } else if (typeof ctx.createStereoPanner === "function") {
        const stereo = ctx.createStereoPanner();
        lfoCos.connect(orbitXGain);
        orbitXGain.connect(stereo.pan);
        lfoCos.start();
        orbitBodyHp.connect(stereo);
        stereo.connect(orbitBusGain);
        orbitBusGain.connect(outputTrim);
      }
    } catch {
      /* Fallback gracefully if HRTF panner unavailable. */
    }
  } else if (typeof ctx.createStereoPanner === "function" && typeof ctx.createOscillator === "function") {
    try {
      const stereo = ctx.createStereoPanner();
      orbitXGain = ctx.createGain();
      orbitXGain.gain.value = 0;
      lfoCos = ctx.createOscillator();
      lfoCos.frequency.value = 0.112;
      lfoCos.connect(orbitXGain);
      orbitXGain.connect(stereo.pan);
      lfoCos.start();
      orbitBodyHp.connect(stereo);
      stereo.connect(orbitBusGain);
      orbitBusGain.connect(outputTrim);
    } catch {
      /* Ignore in minimal mock environments. */
    }
  }

  // Keep centered sub-bass punch during 3D orbit
  toneBus.connect(orbitSubAnchorLp);
  orbitSubAnchorLp.connect(orbitSubAnchorGain);
  orbitSubAnchorGain.connect(outputTrim);

  // 6. True-Stereo Venue Convolver Branch
  const reverbHighPass = ctx.createBiquadFilter();
  reverbHighPass.type = "highpass";
  reverbHighPass.frequency.value = 175;
  const convolver = ctx.createConvolver();
  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 0;

  // 7. Mastering Safety Limiter
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.6;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.14;

  // Connect static internal FX topology
  fxInputGain.connect(wowDelay);
  wowDelay.connect(subBassFilter);
  subBassFilter.connect(mudCutFilter);
  mudCutFilter.connect(vocalFilter);
  vocalFilter.connect(airShelfFilter);
  airShelfFilter.connect(highCutFilter);

  toneBus.connect(splitter);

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

  splitter.connect(midSumGain, 0);
  splitter.connect(midSumGain, 1);
  midSumGain.connect(pseudoHp);
  pseudoHp.connect(pseudoDelay);
  pseudoDelay.connect(pseudoToL);
  pseudoDelay.connect(pseudoToR);
  pseudoToL.connect(merger, 0, 0);
  pseudoToR.connect(merger, 0, 1);

  splitter.connect(crossDelayL, 0);
  crossDelayL.connect(crossFilterL);
  crossFilterL.connect(crossGainLtoR);
  crossGainLtoR.connect(merger, 0, 1);

  splitter.connect(crossDelayR, 1);
  crossDelayR.connect(crossFilterR);
  crossFilterR.connect(crossGainRtoL);
  crossGainRtoL.connect(merger, 0, 0);

  merger.connect(directBusGain);
  directBusGain.connect(outputTrim);

  // Feed convolver from BOTH spatialized bus and orbiting signal so 3D rotation excites room reflections!
  directBusGain.connect(reverbHighPass);
  orbitBusGain.connect(reverbHighPass);
  reverbHighPass.connect(reverbSend);
  reverbSend.connect(convolver);
  convolver.connect(outputTrim);

  outputTrim.connect(limiter);

  source.connect(bypassGain);
  source.connect(fxInputGain);
  // Start in pure zero-overhead bypass
  fxInputGain.disconnect();
  bypassGain.connect(ctx.destination);

  return {
    ctx,
    source,
    bypassGain,
    fxInputGain,
    bypassConnected: true,
    fxConnected: false,
    wowDelay,
    wowDepthGain,
    subBassFilter,
    mudCutFilter,
    vocalFilter,
    airShelfFilter,
    highCutFilter,
    bassDriveSend,
    tubeDriveSend,
    cleanToneGain,
    dryL,
    dryR,
    sideToL,
    sideToR,
    pseudoToL,
    pseudoToR,
    crossDelayL,
    crossDelayR,
    crossFilterL,
    crossFilterR,
    crossGainLtoR,
    crossGainRtoL,
    directBusGain,
    orbitBusGain,
    orbitSubAnchorGain,
    lfoCos,
    lfoSin,
    orbitXGain,
    orbitZGain,
    reverbSend,
    convolver,
    outputTrim,
    limiter,
    irCache: {},
    currentIrKind: "none",
  };
}

function setSmooth(param: AudioParam | undefined, value: number, now: number, tau = 0.028) {
  if (!param) return;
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
    g.fxInputGain.connect(g.wowDelay);
    g.limiter.connect(g.ctx.destination);
    g.fxConnected = true;
  }
  if (g.bypassConnected) {
    g.bypassGain.disconnect();
    g.bypassConnected = false;
  }

  const now = g.ctx.currentTime;
  setSmooth(g.wowDepthGain.gain, params.wowDepthSec, now);
  setSmooth(g.subBassFilter.gain, params.subBassDb, now);
  setSmooth(g.mudCutFilter.gain, params.mudCutDb, now);
  setSmooth(g.vocalFilter.gain, params.vocalPresenceDb, now);
  setSmooth(g.airShelfFilter.gain, params.airShelfDb, now);
  setSmooth(g.highCutFilter.frequency, params.lowpassCutoffHz, now);

  setSmooth(g.bassDriveSend.gain, params.bassDriveGain, now);
  setSmooth(g.tubeDriveSend.gain, params.tubeDriveMix, now);
  setSmooth(g.cleanToneGain.gain, Math.max(0.55, 1 - params.tubeDriveMix * 0.65), now);

  setSmooth(g.dryL.gain, params.dryChannelGain, now);
  setSmooth(g.dryR.gain, params.dryChannelGain, now);
  setSmooth(g.sideToL.gain, params.sideGain, now);
  setSmooth(g.sideToR.gain, -params.sideGain, now);
  setSmooth(g.pseudoToL.gain, params.pseudoStereoGain, now);
  setSmooth(g.pseudoToR.gain, -params.pseudoStereoGain, now);

  setSmooth(g.crossDelayL.delayTime, params.crossDelayL, now, 0.015);
  setSmooth(g.crossDelayR.delayTime, params.crossDelayR, now, 0.015);
  setSmooth(g.crossFilterL.frequency, params.crossLowpassHz, now);
  setSmooth(g.crossFilterR.frequency, params.crossLowpassHz, now);
  setSmooth(g.crossGainLtoR.gain, params.crossGain, now);
  setSmooth(g.crossGainRtoL.gain, params.crossGain, now);

  // If HRTF orbit branch couldn't initialize on an ancient browser, keep directBusGain audible.
  const hasOrbit = Boolean(g.orbitXGain);
  setSmooth(g.directBusGain.gain, hasOrbit ? params.directMix : 1, now);
  setSmooth(g.orbitBusGain.gain, hasOrbit ? params.orbitMix : 0, now);
  setSmooth(g.orbitSubAnchorGain.gain, hasOrbit ? params.orbitSubAnchorGain : 0, now);
  setSmooth(g.orbitXGain?.gain, g.orbitZGain ? params.orbitRadiusX : Math.min(0.95, params.orbitRadiusX / 3), now);
  setSmooth(g.orbitZGain?.gain, params.orbitRadiusZ, now);
  setSmooth(g.lfoCos?.frequency, params.orbitHz, now);
  setSmooth(g.lfoSin?.frequency, params.orbitHz, now);

  setSmooth(g.reverbSend.gain, params.reverbSendGain, now);
  setSmooth(g.outputTrim.gain, params.outputTrim, now);
}

function ensureGraphAndApply() {
  if (!boundAudio) return;
  const preset = audioFxPreset.value;
  if (preset === "off" && !graph) return;
  if (!graph) {
    if (!userInteracted && boundAudio.paused) return;
    graph = buildGraph(boundAudio);
  }
  if (!graph) return;
  applyGraphParams(
    graph,
    computeSpatialParams(preset, audioFxIntensity.value, audioFxOrbitSpeed.value),
  );
}

export function selectSpatialPreset(id: SpatialPresetId) {
  userInteracted = true;
  audioFxPreset.value = normalizePresetId(id);
  ensureGraphAndApply();
}

export function setSpatialIntensity(value: number) {
  userInteracted = true;
  audioFxIntensity.value = clampFxIntensity(value, audioFxIntensity.value);
  ensureGraphAndApply();
}

export function setOrbitSpeed(speed: OrbitSpeedId) {
  userInteracted = true;
  audioFxOrbitSpeed.value = normalizeOrbitSpeed(speed);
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
          orbitSpeed: audioFxOrbitSpeed.value,
        }),
      );
    }
  } catch {
    /* Session only. */
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
watch([audioFxPreset, audioFxOrbitSpeed], () => {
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
    try {
      gStop(oldCtx);
    } finally {
      void oldCtx.close().catch(() => {});
    }
  }
}

function gStop(_ctx: AudioContext) {
  /* Oscillators close automatically with AudioContext.close(). */
}
