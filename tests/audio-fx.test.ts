import assert from "node:assert/strict";
import test from "node:test";

class FakeParam {
  value = 0;
  cancelScheduledValues() {}
  setTargetAtTime(val: number) {
    this.value = val;
  }
}

class FakeNode {
  connections = new Set<unknown>();
  connect(dest: unknown) {
    this.connections.add(dest);
    return dest;
  }
  disconnect() {
    this.connections.clear();
  }
}

class FakeGainNode extends FakeNode {
  gain = new FakeParam();
}

class FakeFilterNode extends FakeNode {
  type = "peaking";
  frequency = new FakeParam();
  Q = new FakeParam();
  gain = new FakeParam();
}

class FakeDelayNode extends FakeNode {
  delayTime = new FakeParam();
}

class FakeConvolverNode extends FakeNode {
  buffer: unknown = null;
}

class FakeCompressorNode extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeWaveShaperNode extends FakeNode {
  curve: Float32Array | null = null;
  oversample = "none";
}

class FakeOscillatorNode extends FakeNode {
  type = "sine";
  frequency = new FakeParam();
  periodicWave: unknown = null;
  started = false;
  setPeriodicWave(wave: unknown) {
    this.periodicWave = wave;
  }
  start() {
    this.started = true;
  }
}

class FakePannerNode extends FakeNode {
  panningModel = "HRTF";
  distanceModel = "inverse";
  refDistance = 1;
  rolloffFactor = 1;
  positionX = new FakeParam();
  positionY = new FakeParam();
  positionZ = new FakeParam();
}

let createdContexts = 0;
let closedContexts = 0;
let createdBuffers = 0;
let lastPanner: FakePannerNode | null = null;
const oscillators: FakeOscillatorNode[] = [];

class FakeAudioContext {
  sampleRate = 48000;
  currentTime = 0;
  state: "running" | "suspended" | "closed" = "running";
  destination = new FakeNode();
  constructor() {
    createdContexts++;
  }
  createMediaElementSource() {
    return new FakeNode();
  }
  createBiquadFilter() {
    return new FakeFilterNode();
  }
  createChannelSplitter() {
    return new FakeNode();
  }
  createChannelMerger() {
    return new FakeNode();
  }
  createGain() {
    return new FakeGainNode();
  }
  createDelay() {
    return new FakeDelayNode();
  }
  createConvolver() {
    return new FakeConvolverNode();
  }
  createDynamicsCompressor() {
    return new FakeCompressorNode();
  }
  createWaveShaper() {
    return new FakeWaveShaperNode();
  }
  createOscillator() {
    const osc = new FakeOscillatorNode();
    oscillators.push(osc);
    return osc;
  }
  createPeriodicWave(real: Float32Array, imag: Float32Array) {
    return { real, imag };
  }
  createPanner() {
    lastPanner = new FakePannerNode();
    return lastPanner;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    createdBuffers++;
    const chData = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: (c: number) => chData[c],
    };
  }
  async resume() {
    this.state = "running";
  }
  async close() {
    this.state = "closed";
    closedContexts++;
  }
}

(globalThis as Record<string, unknown>).AudioContext = FakeAudioContext;

const {
  SPATIAL_PRESETS,
  audioFxActive,
  audioFxIntensity,
  audioFxOrbitSpeed,
  audioFxPreset,
  audioFxSupported,
  bindAudioFx,
  clampFxIntensity,
  computeSpatialParams,
  disposeAudioFx,
  normalizePresetId,
  resetSpatialFx,
  selectSpatialPreset,
  setOrbitSpeed,
  setSpatialIntensity,
} = await import("../src/audio-fx.js");

test("computeSpatialParams 精准求解鲸云级 7 大音效与旧预设平滑迁移", () => {
  assert.equal(audioFxSupported, true);
  assert.equal(SPATIAL_PRESETS.length, 8);
  assert.equal(normalizePresetId("unknown"), "off");
  assert.equal(normalizePresetId("livehouse"), "concert");
  assert.equal(normalizePresetId("hall"), "concert");
  assert.equal(clampFxIntensity(150), 100);
  assert.equal(clampFxIntensity(2), 10);

  const bypass = computeSpatialParams("off", 80);
  assert.equal(bypass.bypass, true);
  assert.equal(bypass.orbitMix, 0);
  assert.equal(bypass.reverbSendGain, 0);

  // 1. 3D 脑放环绕：启用 HRTF 360° 轨迹半径、低频锚定与穹顶混响，支持慢/标/快三档转速
  const orbitSlow = computeSpatialParams("surround3d", 80, "slow");
  const orbitFast = computeSpatialParams("surround3d", 80, "fast");
  assert.ok(orbitSlow.orbitMix > 0.9);
  assert.ok(orbitSlow.orbitRadiusX > 2);
  assert.ok(orbitFast.orbitHz > orbitSlow.orbitHz);
  assert.equal(orbitSlow.reverbKind, "dome");

  // 2. 全景宽声场：不旋转（orbitMix = 0），大幅提升 M/S 侧声道与单声道伪立体声展宽
  const panoramic = computeSpatialParams("panoramic", 80);
  assert.equal(panoramic.orbitMix, 0);
  assert.ok(panoramic.sideGain > 0.7);
  assert.ok(panoramic.pseudoStereoGain > 0.25);
  assert.equal(panoramic.reverbKind, "cinema");

  // 3. 超重低音：强力低频架式增益 + 谐波低音激励 + 中低频去浑浊削减
  const bass = computeSpatialParams("superbass", 80);
  assert.ok(bass.subBassDb > 8);
  assert.ok(bass.bassDriveGain > 0.35);
  assert.ok(bass.mudCutDb < -2);

  // 4. 万人演唱会：高混响发送量 + 干声后退营造场馆纵深
  const concert = computeSpatialParams("concert", 80);
  assert.equal(concert.reverbKind, "stadium");
  assert.ok(concert.reverbSendGain > 0.6);
  assert.ok(concert.dryChannelGain < 0.8);

  // 5. 清澈人声：削减伴奏浑浊度 + 强力抬升 2.5kHz 人声频段与高频气息感
  const vocal = computeSpatialParams("vocal", 80);
  assert.ok(vocal.vocalPresenceDb > 5.5);
  assert.ok(vocal.airShelfDb > 5);
  assert.ok(vocal.mudCutDb < -3.5);
  assert.equal(vocal.reverbKind, "vocalPlate");

  // 6. 复古黑胶：电子管谐波染色 + 模拟唱头高频滚降 + 唱盘微颤
  const vinyl = computeSpatialParams("vinyl", 80);
  assert.ok(vinyl.tubeDriveMix > 0.35);
  assert.ok(vinyl.lowpassCutoffHz < 7000);
  assert.ok(vinyl.wowDepthSec > 0);

  // 7. 护耳模式：强交叉馈送 + 刺耳高频衰减
  const earcare = computeSpatialParams("earcare", 80);
  assert.ok(earcare.crossGain > 0.3);
  assert.ok(earcare.airShelfDb < -4);
});

test("原生音频图惰性初始化、360° 正交振荡器 HRTF 环绕驱动、脉冲缓存与原声旁路", () => {
  createdContexts = 0;
  closedContexts = 0;
  createdBuffers = 0;
  oscillators.length = 0;
  lastPanner = null as FakePannerNode | null;

  const fakeMedia = {
    paused: false,
    addEventListener() {},
    removeEventListener() {},
  } as unknown as HTMLMediaElement;

  resetSpatialFx();
  bindAudioFx(fakeMedia);
  assert.equal(createdContexts, 0);

  // 开启 3D 脑放环绕：构建 HRTF Panner + 正交双 LFO + 穹顶脉冲缓存
  selectSpatialPreset("surround3d");
  assert.equal(createdContexts, 1);
  assert.equal(createdBuffers, 1);
  const panner = lastPanner as FakePannerNode | null;
  assert.ok(panner);
  assert.equal(panner.panningModel, "HRTF");
  assert.ok(oscillators.length >= 3); // wowLfo + lfoCos + lfoSin

  setOrbitSpeed("fast");
  assert.equal(audioFxOrbitSpeed.value, "fast");
  setSpatialIntensity(90);
  assert.equal(audioFxIntensity.value, 90);

  // 切换演唱会、人声、全景声分别按需缓存各自的立体声 IR，重复切换不重新生成
  selectSpatialPreset("concert");
  assert.equal(createdBuffers, 2);
  selectSpatialPreset("vocal");
  assert.equal(createdBuffers, 3);
  selectSpatialPreset("panoramic");
  assert.equal(createdBuffers, 4);
  selectSpatialPreset("concert");
  assert.equal(createdBuffers, 4);

  // 超重低音与黑胶无需新增 IR
  selectSpatialPreset("superbass");
  selectSpatialPreset("vinyl");
  assert.equal(createdBuffers, 4);

  // 切回原声直通
  resetSpatialFx();
  assert.equal(audioFxPreset.value, "off");
  assert.equal(audioFxActive.value, false);

  disposeAudioFx();
  assert.equal(closedContexts, 1);
});
