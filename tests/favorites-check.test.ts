import test from "node:test";
import assert from "node:assert/strict";
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {} } });
const { library, liked, toggleLike, checkingLike, notification, addTracks } = await import("../src/store.js");
const track = { id: "favorite-probe", source: "bilibili", title: "待检查歌曲" };

test("喜欢前等待资源检查，重复点击只发一次，通过后才加入", async () => {
  const original = fetch;
  let resolve!: (response: Response) => void;
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/check-track");
    assert.equal(JSON.parse(String(options?.body)).source, "bilibili");
    calls++;
    return new Promise((r) => { resolve = r; });
  };
  try {
    const pending = toggleLike(track);
    assert.equal(checkingLike(track), true);
    assert.equal(liked(track), false);
    await toggleLike(track);
    assert.equal(calls, 1);
    resolve(Response.json({ ok: true }));
    await pending;
    assert.equal(liked(track), true);
    assert.equal(checkingLike(track), false);
    await toggleLike(track);
    assert.equal(liked(track), false);
    assert.equal(calls, 1, "取消收藏不应重新检查");
  } finally { globalThis.fetch = original; library.playlists[0].tracks = []; }
});

test("资源失败或源已移除不加入，加入歌单入口不能绕过收藏检查", async () => {
  const original = fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ error: "音频服务返回 HTTP 403" }, { status: 502 }); };
  try {
    await toggleLike(track);
    assert.equal(liked(track), false);
    assert.match(notification.value, /未收藏.*403/);
    const retired = { ...track, source: "tx" };
    await toggleLike(retired);
    assert.equal(calls, 1);
    assert.match(notification.value, /已移除/);
    await addTracks("favorites", [track, track]);
    assert.equal(calls, 2);
    assert.equal(liked(track), false);
    library.playlists[0].tracks.push(retired);
    await toggleLike(retired);
    assert.equal(liked(retired), false);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; library.playlists[0].tracks = []; }
});

test("取消批量收藏会中止当前请求和后续检查，保留已经加入的歌曲", async () => {
  const original = fetch;
  let calls = 0;
  const controller = new AbortController();
  const tracks = [1, 2, 3].map((id) => ({ ...track, id: `batch-${id}` }));
  globalThis.fetch = async (_url, options) => {
    calls++;
    if (calls === 1) return Response.json({ ok: true });
    return new Promise((_resolve, reject) => options?.signal?.addEventListener("abort", () => reject(new Error("cancelled")), { once: true }));
  };
  try {
    const pending = addTracks("favorites", tracks, { signal: controller.signal });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 2);
    assert.equal(liked(tracks[0]), true);
    controller.abort();
    await pending;
    assert.equal(calls, 2);
    assert.equal(liked(tracks[1]), false);
    assert.equal(checkingLike(tracks[1]), false);
    assert.equal(liked(tracks[0]), true);
  } finally { globalThis.fetch = original; library.playlists[0].tracks = []; }
});
