import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyLibrary,
  validateLibrary,
  uniqueTracks,
  trackKey,
  nextIndex,
} from "../src/library.js";
import { catalog, audioId } from "../server/providers.js";
import { authenticatedRequest } from "./session-helper.js";
const song = { id: "1", source: "tx", songmid: "mid-1", title: "Test" };
test("收藏按音源和稳定歌曲标识去重，不合并不同平台", () => {
  assert.equal(
    uniqueTracks([
      song,
      { ...song, title: "Updated" },
      { ...song, source: "wy" },
    ]).length,
    2,
  );
  assert.equal(trackKey(song), "tx:mid-1");
});
test("备份恢复保持默认歌单，拒绝损坏数据和重复歌单", () => {
  const library = emptyLibrary();
  library.playlists = [{ id: "x", name: "歌单", tracks: [song, song] }];
  const result = validateLibrary(library);
  assert.equal(result.playlists[0].id, "favorites");
  assert.equal(result.playlists[1].tracks.length, 1);
  assert.throws(() =>
    validateLibrary({
      version: 1,
      playlists: [{ id: "x", name: "x", tracks: [{}] }],
    }),
  );
  assert.throws(() =>
    validateLibrary({
      ...library,
      playlists: [library.playlists[0], library.playlists[0]],
    }),
  );
});
test("顺序结束、列表循环、单曲循环和随机播放的边界", () => {
  assert.equal(nextIndex(2, 3, "sequence", true), -1);
  assert.equal(nextIndex(2, 3, "list", true), 0);
  assert.equal(nextIndex(1, 3, "single", true), 1);
  assert.equal(nextIndex(1, 3, "single", false), 2);
  assert.equal(
    nextIndex(1, 3, "random", true, () => 0.9),
    2,
  );
  assert.equal(nextIndex(0, 0, "list", true), -1);
});
test("十七个插件能力和音频 ID 与仓库列表一致", () => {
  assert.equal(catalog().length, 17);
  assert.equal(catalog().filter((p) => p.loadError).length, 0);
  assert.equal(catalog().filter((p) => p.playable).length, 11);
  assert.equal(catalog().find((p) => p.id === "qq")?.playable, true);
  assert.equal(catalog().find((p) => p.id === "qq")?.configured, true);
  assert.equal(catalog().find((p) => p.id === "geciwang")?.playable, false);
  assert.equal(catalog().find((p) => p.id === "qq-lyric")?.playable, false);
  assert.equal(catalog().some((p) => ["tx", "wy", "kw", "kg", "mg"].includes(p.id)), false);
  assert.equal(audioId("tx", song), "mid-1");
  assert.equal(audioId("wy", song), "1");
  assert.throws(() => audioId("tx", { id: "1" }));
});
test("本地 API 拒绝跨站调用、无效音源及任意方法", async () => {
  let response = await authenticatedRequest("http://localhost/api/providers", {
    headers: { origin: "https://example.com" },
  });
  assert.equal(response.status, 403);
  response = await authenticatedRequest("http://localhost/api/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "tx", method: "constructor", args: [] }),
  });
  assert.equal(response.status, 400);
  response = await authenticatedRequest("http://localhost/api/play-url", {
    method: "POST",
    body: JSON.stringify({ source: "invalid", item: song, quality: "320k" }),
  });
  assert.equal(response.status, 400);
});
test("移除的五个音源不能再解析播放地址", async () => {
  for (const source of ["tx", "wy", "kw", "kg", "mg"]) {
    const response = await authenticatedRequest("http://localhost/api/play-url", {
      method: "POST", body: JSON.stringify({ source, item: song, quality: "320k" }),
    });
    assert.equal(response.status, 400);
  }
});
