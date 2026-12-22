import test from "node:test";
import assert from "node:assert/strict";
import { readLyricPreferences, saveLyricBinding, lyricBindings, setLyricSources, selectedLyricSources } from "../src/lyric-preferences.js";

test("歌词偏好过滤未知源和损坏关联，明确空选择保持关闭", () => {
  const state = readLyricPreferences(JSON.stringify({ version: 1, sources: ["lrclib", "lrclib", "wy", "bad"],
    bindings: { good: { raw: "[00:01]歌词", title: "版本", source: "wy", offset: 99 },
      bad: { raw: "暂无歌词", offset: 0 }, broken: null } }));
  assert.deepEqual(state.sources, ["lrclib"]);
  assert.deepEqual(Object.keys(state.bindings), ["good"]);
  assert.equal(state.bindings.good.offset, 30);
  assert.deepEqual(readLyricPreferences('{"version":1,"sources":[]}').sources, []);
  assert.ok(readLyricPreferences("invalid").sources.length);
  const upgraded = readLyricPreferences('{"version":1,"sources":["geciwang","geciqianxun","lrclib"]}');
  assert.ok(upgraded.sources.includes("netease") && upgraded.sources.includes("qq-lyric"));
});

test("存储失败不会误报保存成功或覆盖现有内存配置", () => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    setItem() { throw new Error("QuotaExceededError"); },
  } });
  const before = [...selectedLyricSources.value];
  assert.throws(() => setLyricSources(["wy"]), /保存失败/);
  assert.deepEqual(selectedLyricSources.value, before);
  assert.throws(() => saveLyricBinding({ id: "1", source: "local", title: "测试" }, {
    raw: "[00:01]歌词", source: "wy", title: "版本", offset: 0,
  }), /保存失败/);
  assert.equal(lyricBindings.value["local:1"], undefined);
});
