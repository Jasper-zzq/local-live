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

let createdContexts = 0;
let closedContexts = 0;
let createdBuffers = 0;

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
  audioFxPreset,
  audioFxSupported,
  bindAudioFx,
  clampFxIntensity,
  computeSpatialParams,
  disposeAudioFx,
  normalizePresetId,
  resetSpatialFx,
  selectSpatialPreset,
  setSpatialIntensity,
} = await import("../src/audio-fx.js");

test("computeSpatialParams 精确区分原声直通、3D 环绕、现场、音乐厅与护耳交叉馈送声学特征", () => {
  assert.equal(audioFxSupported, true);
  assert.equal(SPATIAL_PRESETS.length, 5);
  assert.equal(normalizePresetId("unknown"), "off");
  assert.equal(clampFxIntensity(150), 100);
  assert.equal(clampFxIntensity(2), 10);

  const bypass = computeSpatialParams("off", 80);
  assert.equal(bypass.bypass, true);
  assert.equal(bypass.sideGain, 0);
  assert.equal(bypass.reverbSendGain, 0);
  assert.equal(bypass.outputTrim, 1);

  const surroundLow = computeSpatialParams("surround3d", 30);
  const surroundHigh = computeSpatialParams("surround3d", 90);
  assert.equal(surroundHigh.bypass, false);
  assert.ok(surroundHigh.sideGain > surroundLow.sideGain);
  assert.ok(surroundHigh.airShelfDb > surroundLow.airShelfDb);
  assert.ok(surroundHigh.outputTrim <= 1);

  const hall = computeSpatialParams("hall", 70);
  const live = computeSpatialParams("livehouse", 70);
  assert.ok(hall.reverbSendGain > live.reverbSendGain);
  assert.equal(hall.reverbKind, "hall");
  assert.equal(live.reverbKind, "livehouse");

  const earcare = computeSpatialParams("earcare", 75);
  assert.equal(earcare.sideGain, 0);
  assert.equal(earcare.reverbKind, "none");
  assert.ok(earcare.crossGain > 0);
  assert.ok(earcare.airShelfDb < 0);
  assert.ok(earcare.presenceDb < 0);
});

test("原声直通零开销惰性挂载，开启空间预设按需合成并缓存脉冲响应，切回原声彻底旁路", () => {
  createdContexts = 0;
  closedContexts = 0;
  createdBuffers = 0;

  const listeners = new Map<string, Set<() => void>>();
  const fakeMedia = {
    paused: false,
    addEventListener(evt: string, fn: () => void) {
      if (!listeners.has(evt)) listeners.set(evt, new Set());
      listeners.get(evt)!.add(fn);
    },
    removeEventListener(evt: string, fn: () => void) {
      listeners.get(evt)?.delete(fn);
    },
  } as unknown as HTMLMediaElement;

  resetSpatialFx();
  bindAudioFx(fakeMedia);
  // 默认 off 原声直通时不创建任何 AudioContext
  assert.equal(createdContexts, 0);
  assert.equal(audioFxActive.value, false);

  // 切换到 3D 环绕：仅创建 1 个 AudioContext 和 1 份立体声脉冲缓存
  selectSpatialPreset("surround3d");
  assert.equal(createdContexts, 1);
  assert.equal(createdBuffers, 1);
  assert.equal(audioFxActive.value, true);

  // 调节强度不会重复重建 AudioContext 或 IR Buffer
  setSpatialIntensity(85);
  assert.equal(audioFxIntensity.value, 85);
  assert.equal(createdContexts, 1);
  assert.equal(createdBuffers, 1);

  // 切换到音乐厅生成音乐厅 IR，再次切回 3D 环绕直接命中缓存不重复合成
  selectSpatialPreset("hall");
  assert.equal(createdBuffers, 2);
  selectSpatialPreset("surround3d");
  assert.equal(createdBuffers, 2);

  // 护耳模式无需混响卷积，不生成新 IR
  selectSpatialPreset("earcare");
  assert.equal(createdBuffers, 2);

  // 切回原声直通保持单实例旁路，销毁时正常关闭上下文
  resetSpatialFx();
  assert.equal(audioFxPreset.value, "off");
  assert.equal(audioFxActive.value, false);

  disposeAudioFx();
  assert.equal(closedContexts, 1);
});
