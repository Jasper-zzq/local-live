import test from "node:test";
import assert from "node:assert/strict";

class FakeAudio extends EventTarget {
  src = "";
  preload = "";
  volume = 0.7;
  currentTime = 0;
  duration = 10;
  paused = true;
  error: { code: number } | null = null;
  rejectMode = "";
  rejected = 0;
  play() {
    if (this.rejectMode === "permission")
      return Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
    if (this.rejectMode === "decode" && this.src.endsWith("/b.mp3")) {
      this.rejected++;
      this.fail();
      return Promise.reject(
        new DOMException("Cannot decode", "NotSupportedError"),
      );
    }
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  load() {
    this.currentTime = 0;
    this.error = null;
  }
  getAttribute(name: string) {
    return name === "src" ? this.src : null;
  }
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
  finish() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
    this.dispatchEvent(new Event("ended"));
  }
  fail() {
    this.error = { code: 3 };
    this.paused = true;
    this.dispatchEvent(new Event("error"));
  }
}
Object.defineProperty(globalThis, "Audio", { value: FakeAudio });
Object.defineProperty(globalThis, "navigator", { value: {} });
const data = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  },
});
const player = await import("../src/player.js");
const { library } = await import("../src/store.js");
const a = { source: "tx", id: "a", title: "A" },
  b = { source: "tx", id: "b", title: "B" },
  c = { source: "tx", id: "c", title: "C" };
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
async function until(condition: () => boolean) {
  const deadline = Date.now() + 2200;
  while (!condition()) {
    if (Date.now() > deadline) assert.fail("自动续播未完成");
    await tick();
  }
}

test("列表点播支持单曲循环，切换歌单循环不打断当前歌曲且末尾回到首曲", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const id = JSON.parse(String(init?.body)).item.id;
    requests.push(id);
    return Response.json({ url: `https://example.com/${id}.mp3` });
  };
  try {
    library.mode = "single";
    await player.playTrack(b, [a, b, c]);
    (player.audio as unknown as FakeAudio).finish();
    await until(() => requests.length === 2 && !player.loading.value);
    assert.deepEqual(requests, ["b", "b"]);
    assert.equal(player.current.value?.id, "b");
    player.audio.currentTime = 4;
    library.mode = "list";
    assert.equal(player.audio.currentTime, 4);
    assert.equal(requests.length, 2);
    (player.audio as unknown as FakeAudio).finish();
    await until(() => player.current.value?.id === "c" && !player.loading.value);
    (player.audio as unknown as FakeAudio).finish();
    await until(() => player.current.value?.id === "a" && !player.loading.value);
    assert.deepEqual(requests, ["b", "b", "c", "a"]);
    assert.deepEqual(library.queue.map((track) => track.id), ["a", "b", "c"]);
  } finally { player.stop(); globalThis.fetch = original; }
});

test("歌曲结束后自动跳过不可播放的下一首，并循环剩余可播放歌曲", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const id = JSON.parse(String(init?.body)).item.id;
    requests.push(id);
    return id === "b"
      ? Response.json({ error: "歌曲不可播放" }, { status: 502 })
      : Response.json({ url: `https://example.com/${id}.mp3` });
  };
  try {
    library.mode = "list";
    await player.playTrack(a, [a, b, c]);
    (player.audio as unknown as FakeAudio).finish();
    await until(() => player.current.value?.id === "c" && player.playing.value);
    assert.deepEqual(requests, ["a", "b", "c"]);
    (player.audio as unknown as FakeAudio).finish();
    await until(() => player.current.value?.id === "a" && player.playing.value);
    (player.audio as unknown as FakeAudio).finish();
    await until(() => player.current.value?.id === "c" && player.playing.value);
    assert.deepEqual(requests, ["a", "b", "c", "a", "c"]);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});

test("只有一首可播放时仍然循环该歌曲", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return Response.json({ url: "https://example.com/a.mp3" });
  };
  try {
    library.mode = "list";
    await player.playTrack(a, [a]);
    (player.audio as unknown as FakeAudio).finish();
    await until(
      () => requests === 2 && player.playing.value && !player.loading.value,
    );
    assert.equal(player.current.value?.id, "a");
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});
test("整轮均失败时停止，不无限重试；手动选择后允许重试", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)).item.id);
    return Response.json({ error: "歌曲失效" }, { status: 502 });
  };
  try {
    library.mode = "list";
    await player.playTrack(a, [a, b, c], { skipOnFailure: true });
    await until(
      () => !player.loading.value && /一轮/.test(player.playbackError.value),
    );
    assert.deepEqual(requests, ["a", "b", "c"]);
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(requests.length, 3);
    await player.playTrack(a, [a]);
    assert.deepEqual(requests, ["a", "b", "c", "a"]);
    assert.equal(player.playing.value, false);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});
test("播放中发生媒体错误也能自动切换，重复错误不会跳过两首", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  const audio = player.audio as unknown as FakeAudio;
  globalThis.fetch = async (_url, init) => {
    const id = JSON.parse(String(init?.body)).item.id;
    requests.push(id);
    return Response.json({ url: `https://example.com/${id}.mp3` });
  };
  try {
    library.mode = "list";
    audio.rejectMode = "decode";
    await player.playTrack(a, [a, b, c]);
    audio.finish();
    await until(() => player.current.value?.id === "c" && player.playing.value);
    assert.deepEqual(requests, ["a", "b", "c"]);
    assert.equal(audio.rejected, 1);
    audio.fail();
    await until(() => player.current.value?.id === "a" && player.playing.value);
    assert.deepEqual(requests, ["a", "b", "c", "a"]);
  } finally {
    audio.rejectMode = "";
    audio.rejected = 0;
    player.stop();
    globalThis.fetch = original;
  }
});
test("跳过失败曲目的等待期间按暂停，不会稍后自行恢复", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const id = JSON.parse(String(init?.body)).item.id;
    requests.push(id);
    return id === "a"
      ? Response.json({ error: "失败" }, { status: 502 })
      : Response.json({ url: "https://example.com/b.mp3" });
  };
  try {
    library.mode = "list";
    await player.playTrack(a, [a, b], { skipOnFailure: true });
    assert.equal(player.loading.value, true);
    await player.togglePlay();
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(requests, ["a"]);
    assert.equal(player.loading.value, false);
    assert.equal(player.playing.value, false);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});
test("等待自动跳过时手动选歌，旧续播任务不会覆盖新选择", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const id = JSON.parse(String(init?.body)).item.id;
    requests.push(id);
    return id === "a"
      ? Response.json({ error: "失败" }, { status: 502 })
      : Response.json({ url: `https://example.com/${id}.mp3` });
  };
  try {
    library.mode = "list";
    await player.playTrack(a, [a, b, c], { skipOnFailure: true });
    await player.playTrack(c);
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(requests, ["a", "c"]);
    assert.equal(player.current.value?.id, "c");
    assert.equal(player.playing.value, true);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});
test("浏览器拒绝自动播放时等待用户操作，不轮询整个歌单", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  const audio = player.audio as unknown as FakeAudio;
  globalThis.fetch = async () => {
    requests++;
    return Response.json({ url: "https://example.com/a.mp3" });
  };
  try {
    audio.rejectMode = "permission";
    library.mode = "list";
    await player.playTrack(a, [a, b, c], { skipOnFailure: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(requests, 1);
    assert.match(player.playbackError.value, /点击播放/);
  } finally {
    audio.rejectMode = "";
    player.stop();
    globalThis.fetch = original;
  }
});
test("来源明确限流时跳过同源歌曲，继续尝试其他来源", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  const alternate = { ...c, source: "bilibili" };
  globalThis.fetch = async (_url, init) => {
    const item = JSON.parse(String(init?.body)).item;
    requests.push(item.id);
    return item.source === "tx"
      ? Response.json({ error: "请求过于频繁" }, { status: 429 })
      : Response.json({ url: "https://example.com/c.mp3" });
  };
  try {
    library.mode = "list";
    await player.playTrack(a, [a, b, alternate], { skipOnFailure: true });
    await until(() => player.current.value?.id === "c" && player.playing.value);
    assert.deepEqual(requests, ["a", "c"]);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});


test("手动选择失败歌曲保留当前选择，不自动请求队列其他歌曲，允许手动重试", async () => {
  const original = fetch;
  const requests: string[] = [];
  let available = false;
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)).item.id);
    return available ? Response.json({ url: "https://example.com/b.mp3" })
      : Response.json({ error: "资源失效" }, { status: 502 });
  };
  try {
    library.mode = "list";
    await player.playTrack(b, [a, b, c]);
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(requests, ["b"]);
    assert.equal(player.current.value?.id, "b");
    assert.equal(player.loading.value, false);
    assert.equal(player.playing.value, false);
    assert.match(player.playbackError.value, /资源失效/);
    assert.doesNotMatch(player.playbackError.value, /正在跳过/);
    available = true;
    await player.togglePlay();
    assert.deepEqual(requests, ["b", "b"]);
    assert.equal(player.playing.value, true);
  } finally { player.stop(); globalThis.fetch = original; }
});

test("手动选择解码失败不自动换歌", async () => {
  const original = fetch;
  const requests: string[] = [];
  const audio = player.audio as unknown as FakeAudio;
  globalThis.fetch = async (_url, init) => {
    const id = JSON.parse(String(init?.body)).item.id;
    requests.push(id); return Response.json({ url: `https://example.com/${id}.mp3` });
  };
  try {
    audio.rejectMode = "decode";
    await player.playTrack(b, [a, b, c]);
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(requests, ["b"]);
    assert.equal(player.current.value?.id, "b");
    assert.equal(player.playing.value, false);
    assert.equal(player.loading.value, false);
  } finally { audio.rejectMode = ""; audio.rejected = 0; player.stop(); globalThis.fetch = original; }
});

test("自动跳过等待期间手动选中另一首失败歌曲，取消旧续播且停留在手动选择", async () => {
  const original = fetch;
  const requests: string[] = [];
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)).item.id);
    return Response.json({ error: "无法播放" }, { status: 502 });
  };
  try {
    await player.playTrack(a, [a, b, c], { skipOnFailure: true });
    assert.equal(player.loading.value, true);
    await player.playTrack(c);
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.deepEqual(requests, ["a", "c"]);
    assert.equal(player.current.value?.id, "c");
    assert.equal(player.loading.value, false);
  } finally { player.stop(); globalThis.fetch = original; }
});

test("跟听等待房主换曲，保留个人队列并按房主进度同步，退出后忽略迟到的进度", async () => {
  const audio = player.audio as unknown as FakeAudio;
  const host = { id: "host-1", avatar: 5, name: "房主" };
  const shared = {
    id: "track-1", title: "第一首", artist: "测试", url: "/api/room/audio/first", hls: false,
    queue: ["第一首", "第二首"], index: 0, total: 2, queueStart: 0, hideTitle: false,
    hideLyrics: false, lyrics: "[00:01]第一句", offset: 0.5, playing: false, position: 3,
  };
  library.queue = [a, b, c];
  try {
    player.receiveBroadcast(host, shared);
    await tick();
    assert.equal(audio.paused, true);
    assert.equal(audio.currentTime, 3);
    assert.equal(player.activeLyric.value, 0);
    player.receiveClock({ position: 6, playing: true });
    await until(() => player.playing.value && !player.loading.value);
    assert.ok(Math.abs(audio.currentTime - 6) < 0.5);
    assert.equal(player.broadcastSource.value, null);
    player.receiveClock({ position: 8, playing: false });
    assert.equal(audio.paused, true);
    assert.equal(audio.currentTime, 8);
    player.receiveBroadcast(host, { ...shared, hideLyrics: true, lyrics: "", title: "歌名已隐藏", hideTitle: true });
    assert.equal(player.lyric.value, "");
    assert.equal(player.current.value?.title, "歌名已隐藏");
    audio.finish();
    await tick();
    assert.equal(player.current.value?.id, "track-1");
    player.receiveBroadcast(host, null);
    assert.equal(audio.src, "");
    assert.equal(player.following.value?.id, host.id);
    player.receiveBroadcast(host, { ...shared, id: "track-2", index: 1, url: "/api/room/audio/second", playing: true });
    await until(() => player.playing.value);
    assert.equal(audio.src, "/api/room/audio/second");
    player.stop();
    player.receiveClock({ position: 1, playing: true });
    await tick();
    assert.equal(audio.paused, true);
    assert.equal(player.current.value, null);
    assert.deepEqual(library.queue, [a, b, c]);
  } finally { player.stop(); }
});

test("首档解码失败只降一级，播放中再次失败保留进度，所有档位用尽才报错", async () => {
  const original = fetch;
  const audio = player.audio as unknown as FakeAudio;
  const { streamQuality } = await import("../src/stream-quality.js");
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({
      url: "https://example.com/b.mp3", format: "audio", bitrate: 320000, codec: "MP3",
      fallbacks: [
        { url: "https://example.com/medium", format: "audio", bitrate: 192000, codec: "AAC" },
        { url: "https://example.com/low", format: "audio", bitrate: 96000, codec: "Opus" },
      ],
    });
  };
  try {
    audio.rejectMode = "decode";
    assert.equal(await player.playTrack(a, [a, b]), true);
    assert.equal(audio.src, "https://example.com/medium");
    assert.deepEqual(streamQuality.value, { bitrate: 192000, codec: "AAC" });
    audio.currentTime = 6;
    audio.fail();
    await until(() => audio.src.endsWith("/low") && player.playing.value);
    assert.equal(audio.currentTime, 6);
    assert.equal(player.broadcastSource.value?.media, audio.src);
    assert.equal(player.current.value?.id, a.id);
    assert.equal(streamQuality.value.codec, "Opus");
    assert.equal(calls, 1);
    audio.fail();
    await until(() => !!player.playbackError.value);
    assert.equal(player.current.value?.id, a.id);
    assert.deepEqual(streamQuality.value, {});
    assert.equal(calls, 1);
  } finally { audio.rejectMode = ""; player.stop(); globalThis.fetch = original; }
});

test("浏览器禁止自动播放时不尝试低音质，手动切歌不会被旧的降档覆盖", async () => {
  const original = fetch;
  const audio = player.audio as unknown as FakeAudio;
  const { streamQuality } = await import("../src/stream-quality.js");
  globalThis.fetch = async (_, opts) => {
    const id = JSON.parse(String(opts?.body)).item.id;
    return Response.json({ url: "https://example.com/" + id, format: "audio", bitrate: 256000,
      codec: "AAC", fallbacks: [{ url: "https://example.com/backup", format: "audio" }] });
  };
  try {
    audio.rejectMode = "permission";
    assert.equal(await player.playTrack(a), false);
    assert.match(player.playbackError.value, /自动播放/);
    audio.rejectMode = "";
    await player.playTrack(a);
    audio.fail();
    await player.playTrack(b);
    await tick();
    assert.equal(player.current.value?.id, b.id);
    assert.equal(audio.src, "https://example.com/b");
    assert.equal(streamQuality.value.bitrate, 256000);
  } finally { audio.rejectMode = ""; player.stop(); globalThis.fetch = original; }
});

test("跟听播放失败只切换本地音质并同步时钟，保持跟听关系和个人队列", async () => {
  const original = fetch;
  const audio = player.audio as unknown as FakeAudio;
  const { streamQuality } = await import("../src/stream-quality.js");
  const host = { id: "host", name: "主持人", avatar: 0 };
  const shared = {
    id: "room-song", title: "播放中", artist: "测试", url: "/api/media/aaa", hls: false,
    queue: [], index: 0, total: 1, queueStart: 0, hideTitle: false, hideLyrics: true, lyrics: "",
    offset: 0, playing: true, position: 4,
  };
  globalThis.fetch = async () => Response.json({
    bitrate: 256000, codec: "AAC", fallbacks: [{ url: "/api/media/bbb", format: "audio", bitrate: 96000, codec: "Opus" }],
  });
  try {
    library.queue = [a];
    player.receiveBroadcast(host, shared);
    await until(() => player.playing.value);
    audio.dispatchEvent(new Event("loadedmetadata"));
    await until(() => streamQuality.value.bitrate === 256000);
    audio.fail();
    await until(() => audio.src.endsWith("bbb") && player.playing.value);
    assert.equal(streamQuality.value.codec, "Opus");
    assert.deepEqual(library.queue, [a]);
    assert.equal(player.following.value?.id, host.id);
    assert.equal(player.broadcastSource.value, null);
    player.receiveClock({ position: 7, playing: false });
    assert.equal(audio.currentTime, 7);
  } finally { player.stop(); globalThis.fetch = original; }
});
