import test from "node:test";
import assert from "node:assert/strict";
import { defaultLyricSources } from "../shared/lyric-sources.js";

class FakeAudio extends EventTarget {
  src = "";
  volume = 0.7;
  preload = "";
  currentTime = 0;
  duration = 100;
  error = null;
  plays = 0;
  pause() {
    this.dispatchEvent(new Event("pause"));
  }
  play() {
    this.plays++;
    this.dispatchEvent(new Event("playing"));
    return Promise.resolve();
  }
  load() {
    this.currentTime = 0;
  }
  getAttribute(name: string) {
    return name === "src" ? this.src : null;
  }
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
}
Object.defineProperty(globalThis, "Audio", { value: FakeAudio });
Object.defineProperty(globalThis, "navigator", { value: {} });
const storage = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  },
});
const player = await import("../src/player.js");
const { library } = await import("../src/store.js");
const first = { id: "1", source: "tx", title: "First" };
const second = { id: "2", source: "tx", title: "Second" };

test("快速切歌时，迟到的旧请求不会覆盖当前歌曲或错误状态", async () => {
  const original = globalThis.fetch;
  const replies: ((response: Response) => void)[] = [];
  globalThis.fetch = () => new Promise((resolve) => replies.push(resolve));
  try {
    const a = player.playTrack(first);
    const b = player.playTrack(second);
    replies[1](Response.json({ url: "https://example.com/second.mp3" }));
    await b;
    replies[0](Response.json({ error: "旧歌曲失败" }, { status: 502 }));
    await a;
    assert.equal(player.audio.src, "https://example.com/second.mp3");
    assert.equal(player.current.value?.id, "2");
    assert.equal(player.playbackError.value, "");
    assert.equal(player.playing.value, true);
    assert.equal(player.loading.value, false);
  } finally {
    globalThis.fetch = original;
    player.stop();
  }
});
test("取消加载后，尚未完成的解析不能重新启动播放", async () => {
  const original = globalThis.fetch;
  let reply!: (response: Response) => void;
  globalThis.fetch = () => new Promise((resolve) => (reply = resolve));
  try {
    const pending = player.playTrack(first);
    await player.togglePlay();
    reply(Response.json({ url: "https://example.com/first.mp3" }));
    await pending;
    assert.equal(player.audio.src, "");
    assert.equal(player.playing.value, false);
    assert.equal(player.loading.value, false);
  } finally {
    globalThis.fetch = original;
    player.stop();
  }
});
test("下一首插入不会重复当前曲目，顺序播放结束后不自动重启", async () => {
  library.queue = [first, second];
  player.current.value = first;
  player.queueNext(second);
  assert.deepEqual(
    library.queue.map((t) => t.id),
    ["1", "2"],
  );
  player.queueNext(first);
  assert.deepEqual(
    library.queue.map((t) => t.id),
    ["1", "2"],
  );
  player.current.value = second;
  library.mode = "sequence";
  await player.next(true);
  assert.equal(player.playing.value, false);
});

test("歌词支持多时间戳并随播放时间切换当前行", () => {
  player.lyric.value =
    "[00:00.00]开场\n[00:03.50][00:08.00]重复歌词\n[00:12.00]结束";
  assert.deepEqual(
    player.lyricLines.value.map((line) => line.time),
    [0, 3.5, 8, 12],
  );
  player.time.value = 4;
  assert.equal(player.activeLyric.value, 1);
  player.time.value = 9;
  assert.equal(player.activeLyric.value, 2);
  player.time.value = 1;
  assert.equal(player.activeLyric.value, 0);
});

test("手动应用歌词后，较晚完成的自动匹配不会覆盖选择", async () => {
  const original = globalThis.fetch;
  const replies: ((response: Response) => void)[] = [];
  globalThis.fetch = () => new Promise((resolve) => replies.push(resolve));
  player.current.value = {
    id: "lyrics-race",
    source: "bilibili",
    title: "示例歌曲",
    artist: "示例歌手",
  };
  try {
    const pending = player.fetchLyric({ native: false, forceFallback: true });
    player.applyMatchedLyric("[00:01]手动选择", "geciwang", "手动版");
    const result = {
      data: {
        data: [{ id: "candidate", title: "示例歌曲", artist: "示例歌手" }],
      },
    };
    replies.forEach((reply) => reply(Response.json(result)));
    await pending;
    assert.equal(player.lyric.value, "[00:01]手动选择");
    assert.equal(player.lyricSource.value, "geciwang");
    assert.equal(player.lyricLoading.value, false);
    assert.equal(replies.length, defaultLyricSources.length);
  } finally {
    globalThis.fetch = original;
    player.stop();
  }
});
test("歌词请求在切歌后返回，不会覆盖新歌曲", async () => {
  const original = globalThis.fetch;
  const replies: ((response: Response) => void)[] = [];
  globalThis.fetch = () => new Promise((resolve) => replies.push(resolve));
  player.current.value = { ...first, id: "lyric-old" };
  try {
    const pending = player.chooseLyricCandidate({
      id: "candidate-old",
      source: "geciwang",
      title: "旧歌词",
      score: 100,
      exactMatch: true,
    });
    const playback = player.playTrack(second);
    replies[1](Response.json({ url: "https://example.com/second.mp3" }));
    await playback;
    replies[0](Response.json({ data: { rawLrc: "[00:01]旧歌词" } }));
    await pending;
    assert.equal(player.current.value?.id, second.id);
    assert.equal(player.lyric.value, "");
    assert.equal(player.lyricLoading.value, false);
  } finally {
    globalThis.fetch = original;
    player.stop();
  }
});
test("歌词偏移改变高亮和跳转时间，不会切换或重新播放歌曲", () => {
  player.current.value = second;
  player.duration.value = 100;
  player.applyMatchedLyric("[00:00]一\n[00:05]二", "geciwang", "示例歌曲");
  player.time.value = 4.8;
  player.lyricOffset.value = 0.5;
  assert.equal(player.activeLyric.value, 1);
  player.seekLyric(5);
  assert.equal(player.audio.currentTime, 4.5);
  assert.equal(player.current.value?.id, second.id);
  player.stop();
});

test("选择下一首时立即停止正在播放的歌曲并撤销旧解析请求", async () => {
  const original = globalThis.fetch;
  const signals: AbortSignal[] = [];
  let resolveNext!: (response: Response) => void;
  let count = 0;
  globalThis.fetch = async (_url, init) => {
    signals.push(init?.signal as AbortSignal);
    count++;
    if (count === 1)
      return Response.json({ url: "https://example.com/first.mp3" });
    return new Promise((resolve) => (resolveNext = resolve));
  };
  try {
    await player.playTrack(first);
    assert.equal(player.playing.value, true);
    const pending = player.playTrack(second);
    assert.equal(player.playing.value, false);
    assert.equal(player.audio.src, "");
    assert.equal(signals[0].aborted, true);
    resolveNext(Response.json({ url: "https://example.com/second.mp3" }));
    await pending;
    assert.equal(player.current.value?.id, second.id);
    assert.equal(player.playing.value, true);
  } finally {
    globalThis.fetch = original;
    player.stop();
  }
});


test("关联歌词保存正文与偏移，重新载入后优先于原源和会话缓存", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("关联命中不应发出网络请求"); };
  const track = { ...first, id: "persisted-lyric" };
  try {
    player.current.value = track;
    player.applyMatchedLyric("[00:01]关联版本", "lrclib", "关联歌曲");
    player.lyricOffset.value = 1.5;
    player.associateCurrentLyric();
    const { readLyricPreferences } = await import("../src/lyric-preferences.js");
    const restored = readLyricPreferences(storage.get("music-web:lyric-preferences:v1")!);
    assert.equal(restored.bindings["tx:persisted-lyric"].offset, 1.5);
    player.applyMatchedLyric("[00:02]仅本次版本", "geciwang", "临时版");
    await player.fetchLyric();
    assert.equal(player.lyric.value, "[00:01]关联版本");
    assert.equal(player.lyricOffset.value, 1.5);
    player.removeLyricAssociation();
    assert.equal(player.currentLyricBinding.value, undefined);
    assert.equal(Object.keys(readLyricPreferences(storage.get("music-web:lyric-preferences:v1")!).bindings).length, 0);
  } finally { player.stop(); globalThis.fetch = original; }
});

test("切歌时迟到的关联请求不得绑定到新歌曲", async () => {
  const original = globalThis.fetch;
  let finish!: (response: Response) => void;
  globalThis.fetch = () => new Promise((resolve) => { finish = resolve; });
  try {
    player.current.value = first;
    const pending = player.chooseLyricCandidate({ ...first, source: "geciwang", score: 1, exactMatch: false }, true);
    player.current.value = second;
    finish(Response.json({ data: { rawLrc: "[00:01]旧结果" } }));
    await pending;
    assert.equal(player.currentLyricBinding.value, undefined);
  } finally { player.stop(); globalThis.fetch = original; }
});


test("仅本次使用不写入会话缓存，返回歌曲时恢复原源歌词", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ data: { rawLrc: "[00:01]原源歌词" } }); };
  const track = { ...first, id: "temporary-only" };
  try {
    player.current.value = track;
    await player.chooseLyricCandidate({ ...track, source: "geciwang", score: 0, exactMatch: false }, false, "[00:01]临时歌词");
    assert.equal(player.lyric.value, "[00:01]临时歌词");
    player.stop();
    player.current.value = second;
    player.stop();
    player.current.value = track;
    await player.fetchLyric();
    assert.equal(player.lyric.value, "[00:01]原源歌词");
    assert.equal(calls, 1);
  } finally { player.stop(); globalThis.fetch = original; }
});

test("播放成功标记必须等待音频启动，解析成功但播放失败不能视为成功", async () => {
  const originalFetch = fetch;
  const originalPlay = player.audio.play;
  let release!: () => void;
  let entered = false;
  globalThis.fetch = async () => Response.json({ url: "https://example.com/audio.mp3" });
  player.audio.play = async () => {
    entered = true;
    await new Promise<void>((resolve) => { release = resolve; });
    await originalPlay.call(player.audio);
  };
  try {
    let finished = false;
    const pending = player.playTrack(first).then((result) => { finished = true; return result; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(entered, true);
    assert.equal(finished, false);
    assert.equal(player.loading.value, true);
    release();
    assert.equal(await pending, true);
    assert.equal(player.playing.value, true);
    player.audio.play = async () => { throw new DOMException("bad audio", "NotSupportedError"); };
    assert.equal(await player.playTrack(second), false);
    assert.equal(player.current.value?.id, second.id);
    assert.match(player.playbackError.value, /无法解码/);
  } finally { player.audio.play = originalPlay; globalThis.fetch = originalFetch; player.stop(); }
});

test("迟到的旧解析不能返回播放成功触发页面跳转", async () => {
  const original = fetch;
  let resolveOld!: (response: Response) => void;
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1
    ? new Promise((resolve) => { resolveOld = resolve; })
    : Response.json({ url: "https://example.com/second.mp3" });
  try {
    const old = player.playTrack(first);
    assert.equal(await player.playTrack(second), true);
    resolveOld(Response.json({ url: "https://example.com/first.mp3" }));
    assert.notEqual(await old, true);
    assert.equal(player.current.value?.id, second.id);
  } finally { globalThis.fetch = original; player.stop(); }
});

test("粘贴歌词按歌曲持久化，迟到的原源请求不会覆盖，校验失败保留上一版", async () => {
  const track = { ...first, id: "paste-test" };
  const { readLyricPreferences, lyricPreferencesKey } = await import("../src/lyric-preferences");
  const { trackKey } = await import("../src/library");
  const original = fetch;
  let reply!: (response: Response) => void;
  globalThis.fetch = () => new Promise((resolve) => { reply = resolve; });
  try {
    player.current.value = track;
    const pending = player.fetchLyric();
    player.savePastedLyrics("第一行\r\n第二行");
    reply(Response.json({ data: { rawLrc: "[00:01]旧歌词" } }));
    await pending;
    assert.equal(player.lyric.value, "第一行\n第二行");
    assert.equal(player.lyricTimed.value, false);
    assert.throws(() => player.savePastedLyrics("  "), /正文/);
    const saved = readLyricPreferences(storage.get(lyricPreferencesKey)!);
    assert.equal(saved.bindings[trackKey(track)].raw, "第一行\n第二行");
    player.savePastedLyrics("[00:01.00]第一行\n[00:03.00]第二行");
    player.stop();
    player.current.value = track;
    await player.fetchLyric();
    assert.equal(player.lyricSourceLabel.value, "手动导入");
    assert.equal(player.lyricTimed.value, true);
    player.time.value = 3;
    assert.equal(player.activeLyric.value, 1);
  } finally { globalThis.fetch = original; player.stop(); }
});

test("退出跟听后恢复个人曲目与暂停位置，继续播放不会重建队列", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ url: "https://example.com/resume.mp3" });
  const host = { id: "room-a", avatar: 1, name: "房主" };
  try {
    await player.playTrack(second, [first, second]);
    player.audio.currentTime = 26;
    player.audio.dispatchEvent(new Event("timeupdate"));
    player.audio.dispatchEvent(new Event("durationchange"));
    player.receiveBroadcast(host, null);
    player.receiveBroadcast({ ...host, id: "room-b" }, null);
    player.leaveRoom();
    player.audio.dispatchEvent(new Event("timeupdate"));
    assert.equal(player.current.value?.id, second.id);
    assert.equal(player.time.value, 26);
    assert.equal(player.playing.value, false);
    assert.deepEqual(library.queue, [first, second]);
    player.seek(30);
    await player.togglePlay();
    assert.equal(player.audio.currentTime, 30);
    assert.equal(player.playing.value, true);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});

test("连续切歌取消延迟搜索，手动关联立即终止旧歌词请求并保留新版本", async () => {
  const original = globalThis.fetch;
  const requests: AbortSignal[] = [];
  globalThis.fetch = async (_url, init) => {
    const signal = init!.signal!;
    requests.push(signal);
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  };
  try {
    player.current.value = { ...first, id: "skip-search" };
    const skipped = player.fetchLyric({ native: false, defer: true });
    player.stop();
    await skipped;
    assert.equal(requests.length, 0);
    player.current.value = { ...second, id: "choose-fast" };
    const pending = player.fetchLyric({ native: false });
    assert.equal(requests.length, defaultLyricSources.length);
    const item = { id: 8, title: "已选版本", source: "lrclib" };
    assert.equal(await player.chooseLyricCandidate(item, true, "[00:01]已选正文"), true);
    assert.ok(requests.every((signal) => signal.aborted));
    await pending;
    assert.equal(player.currentLyricBinding.value?.raw, "[00:01]已选正文");
    assert.equal(player.lyricLoading.value, false);
    player.removeLyricAssociation();
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});

test("歌词正文无效或浏览器存储不足时，保留原关联和当前显示", async () => {
  const item = { source: "lrclib", id: 8, title: "新版本" };
  const original = localStorage.setItem;
  try {
    player.current.value = { ...second, id: "binding-error" };
    player.savePastedLyrics("[00:01]原版");
    assert.equal(await player.chooseLyricCandidate(item, true, ""), false);
    localStorage.setItem = () => { throw new Error("quota"); };
    assert.equal(await player.chooseLyricCandidate(item, true, "[00:01]新版"), false);
    assert.match(player.lyricError.value, /存储/);
    assert.equal(player.lyric.value, "[00:01]原版");
    assert.equal(player.currentLyricBinding.value?.raw, "[00:01]原版");
  } finally {
    localStorage.setItem = original;
    player.removeLyricAssociation();
    player.stop();
  }
});

test("歌词定位在重复时间、纯文本和歌词偏移下仍选中正确的一行", () => {
  player.lyric.value = "说明\n[00:01]第一句\n[00:01]同一秒\n[00:05]下一句";
  player.time.value = 0;
  assert.equal(player.activeLyric.value, -1);
  player.time.value = 1;
  assert.equal(player.activeLyric.value, 2);
  player.lyricOffset.value = 4;
  assert.equal(player.activeLyric.value, 3);
  player.lyric.value = "纯文本";
  assert.equal(player.activeLyric.value, -1);
  player.stop();
});

test("主持人播放点歌时保留个人队列，结束后继续原来的下一首", async () => {
  const original = fetch;
  globalThis.fetch = async () => Response.json({ url: "/api/media/abc-123" });
  try {
    const third = { ...first, id: "third" };
    library.mode = "list";
    await player.playTrack(second, [first, second, third]);
    const card = { source: "request", id: "card", title: "点歌",
      requestUrl: "/api/room/audio/abc-123", requestHls: false };
    assert.equal(await player.playTrack(card), true);
    assert.equal(player.audio.src, card.requestUrl);
    assert.equal(player.broadcastSource.value?.media, card.requestUrl);
    assert.deepEqual(library.queue.map((t) => t.id), [first.id, second.id, third.id]);
    assert.ok(!JSON.stringify(library).includes("requestUrl"));
    await player.next(true);
    assert.equal(player.current.value?.id, third.id);
  } finally {
    player.stop();
    globalThis.fetch = original;
  }
});

test("自动匹配的歌词下次直接读取，取消关联后不再自动写回", async () => {
  const original = globalThis.fetch;
  const track = { ...first, id: "matched-persist", title: "示例歌曲", artist: "示例歌手" };
  let requests = 0;
  globalThis.fetch = async (_, init) => {
    requests++;
    const { method } = JSON.parse(String(init?.body));
    const data = method === "search" ? { data: [{ ...track, id: 33, synced: true }] } : { rawLrc: "[00:03.00]匹配版本" };
    return Response.json({ data });
  };
  try {
    player.current.value = track;
    await player.fetchLyric({ native: false });
    assert.equal(player.currentLyricBinding.value?.automatic, true);
    const count = requests;
    player.stop();
    player.current.value = track;
    await player.fetchLyric({ native: true });
    assert.equal(requests, count);
    assert.equal(player.lyric.value, "[00:03.00]匹配版本");
    player.removeLyricAssociation();
    await player.fetchLyric({ native: false });
    assert.equal(player.currentLyricBinding.value, undefined);
  } finally { player.stop(); globalThis.fetch = original; }
});
