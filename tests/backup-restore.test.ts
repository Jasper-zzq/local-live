import test from "node:test";
import assert from "node:assert/strict";
import { nextTick } from "vue";
import { emptyLibrary } from "../src/library";
const storage = new Map<string, string>();
let failKey = "";
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem(key: string, value: string) { if (key === failKey) throw new Error("quota"); storage.set(key, value); },
  removeItem(key: string) { storage.delete(key); },
} });
const { library, applyImportedLibrary, storageKey } = await import("../src/store");
const { lyricBindings, lyricPreferencesKey, selectedLyricSources, readLyricPreferences } = await import("../src/lyric-preferences");
const a = { raw: "[00:01]版本A", title: "版本A", source: "geciwang", offset: 1 };
const b = { ...a, raw: "[00:02]版本B", title: "版本B", offset: -2 };

test("导入保存关联，整库恢复替换关联，旧备份保留当前关联与选源", async () => {
  const next = emptyLibrary(); next.playlists[0].tracks = [{ id: "one", source: "bilibili", title: "歌曲" }];
  const sources = [...selectedLyricSources.value];
  applyImportedLibrary(next, { "bilibili:one": a });
  applyImportedLibrary(next, { ...lyricBindings.value, "bilibili:one": b, "local:two": a });
  assert.equal(lyricBindings.value["bilibili:one"].offset, -2);
  assert.equal(Object.keys(lyricBindings.value).length, 2);
  applyImportedLibrary(emptyLibrary());
  assert.equal(Object.keys(lyricBindings.value).length, 2);
  assert.deepEqual(selectedLyricSources.value, sources);
  const saved = readLyricPreferences(storage.get(lyricPreferencesKey)!);
  assert.deepEqual(saved.bindings["bilibili:one"], b);
  applyImportedLibrary(next, {});
  await nextTick();
  assert.equal(Object.keys(lyricBindings.value).length, 0);
  assert.equal(JSON.parse(storage.get(storageKey)!).playlists[0].tracks.length, 1);
});
test("歌词保存失败时回滚歌单存储，不留下半份导入", async () => {
  applyImportedLibrary(emptyLibrary(), { "bilibili:one": a });
  await nextTick();
  const previous = storage.get(storageKey);
  const next = emptyLibrary(); next.playlists.push({ id: "new", name: "新歌单", tracks: [] });
  failKey = lyricPreferencesKey;
  try {
    assert.throws(() => applyImportedLibrary(next, { "bilibili:one": b }), /当前数据未替换/);
    assert.equal(storage.get(storageKey), previous);
    assert.equal(library.playlists.length, 1);
    assert.deepEqual(lyricBindings.value["bilibili:one"], a);
  } finally { failKey = ""; }
});
