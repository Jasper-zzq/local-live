import test from "node:test";
import assert from "node:assert/strict";
import { emptyLibrary } from "../src/library";
import { mergePlaylists, parsePlaylistJson, serializePlaylists, parsePlaylistBundle,
  parseLibraryBackup, serializeLibraryBackup, validateLyricBindings } from "../src/playlist-json";

const song = { id: "1", source: "tx", title: "歌曲", songmid: "mid-1" };
test("单歌单与收藏 JSON 可往返，保留来源与插件字段", () => {
  for (const id of ["favorites", "my-list"]) {
    const lists = [{ id, name: id === "favorites" ? "我爱听的" : "我的歌单", tracks: [song] }];
    assert.deepEqual(parsePlaylistJson(serializePlaylists(lists)), lists);
  }
});
test("旧版整库备份导入仅合并歌单，重复导入不增加歌曲或歌单", () => {
  const existing = emptyLibrary();
  existing.queue = [song];
  const incoming = emptyLibrary();
  incoming.playlists[0].tracks = [song];
  incoming.playlists.push({ id: "other", name: "新歌单", tracks: [song] });
  const snapshot = structuredClone(existing);
  const lists = parsePlaylistJson(JSON.stringify(incoming));
  const merged = mergePlaylists(existing.playlists, lists);
  assert.deepEqual(mergePlaylists(merged, lists), merged);
  assert.equal(merged[0].tracks.length, 1);
  assert.equal(merged.length, 2);
  assert.deepEqual(existing, snapshot);
});
test("无 ID 的普通歌单可导入，BOM 被忽略，同名不同 ID 不覆盖", () => {
  const [list] = parsePlaylistJson('\uFEFF' + JSON.stringify({ name: "歌单", tracks: [song, song] }));
  assert.ok(list.id);
  assert.equal(list.tracks.length, 1);
  assert.equal(mergePlaylists([{ id: "old", name: "歌单", tracks: [] }], [list]).length, 2);
});
test("损坏数据、未知版本、未知来源及重复歌单 ID 拒绝导入", () => {
  for (const value of [null, {}, { version: 2, playlists: [] },
    { name: "错误", tracks: [{ ...song, source: "unknown" }] },
    { playlists: [null] },
    { playlists: [{ id: "same", name: "a", tracks: [] }, { id: "same", name: "b", tracks: [] }] },
  ]) assert.throws(() => parsePlaylistJson(JSON.stringify(value)));
  assert.throws(() => parsePlaylistJson("{broken"), /JSON 文件无法解析/);
});

const binding = { raw: "[00:01.20]关联歌词\n[00:05.00]下一行", title: "手动版", source: "geciwang", offset: -1.5 };
test("单歌单与收藏导出仅带所属歌曲的关联，songmid及偏移可往返", () => {
  for (const id of ["favorites", "custom"]) {
    const playlists = [{ id, name: id === "favorites" ? "我爱听的" : "歌单", tracks: [song] }];
    const json = serializePlaylists(playlists, { "tx:mid-1": binding, "bilibili:other": binding });
    const parsed = parsePlaylistBundle(json);
    assert.deepEqual(Object.keys(parsed.lyricBindings!), ["tx:mid-1"]);
    assert.deepEqual(parsed.lyricBindings!["tx:mid-1"], binding);
    assert.deepEqual(parsed.playlists, playlists);
    assert.deepEqual(parsePlaylistJson(json), playlists, "旧版歌单读取兼容新增字段");
  }
});
test("整库备份带全部关联，旧备份缺字段与明确空关联可区分", () => {
  const library = emptyLibrary(); library.queue = [song];
  const all = { "tx:mid-1": binding, "bilibili:orphan": binding };
  const restored = parseLibraryBackup(serializeLibraryBackup(library, all));
  assert.deepEqual(restored.library, library);
  assert.deepEqual({ ...restored.lyricBindings }, all);
  assert.equal(parseLibraryBackup(JSON.stringify(library)).lyricBindings, undefined);
  assert.equal(Object.keys(parseLibraryBackup(serializeLibraryBackup(library, {})).lyricBindings!).length, 0);
  assert.equal(parsePlaylistBundle(JSON.stringify({ name: "旧歌单", tracks: [song] })).lyricBindings, undefined);
});
test("导入歌单过滤不属于该文件歌曲的关联，损坏关联拒绝导入", () => {
  const input = { version: 1, playlists: [{ id: "p", name: "歌单", tracks: [song] }],
    lyricBindings: { "tx:mid-1": binding, "bilibili:unrelated": binding } };
  assert.deepEqual(Object.keys(parsePlaylistBundle(JSON.stringify(input)).lyricBindings!), ["tx:mid-1"]);
  for (const invalid of [null, [], { key: binding }, { "tx:mid-1": { ...binding, offset: 31 } },
    { "tx:mid-1": { ...binding, raw: "暂无歌词" } }]) {
    assert.throws(() => parsePlaylistBundle(JSON.stringify({ ...input, lyricBindings: invalid })), /歌词关联/);
  }
  assert.throws(() => validateLyricBindings(Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`local:${i}`, binding]))), /300/);
});

test("歌单自定义封面与红心歌单改名在导出、整库备份与合并中完整保留，非法封面自动剔除", () => {
  const samplePng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const lists = [
    { id: "favorites", name: "我的红心私藏", cover: samplePng, tracks: [song] },
    { id: "roadtrip", name: "公路旅行", cover: "https://p1.music.126.net/cover.jpg", tracks: [song] },
  ];
  assert.deepEqual(parsePlaylistJson(serializePlaylists(lists)), lists);
  const lib = emptyLibrary();
  lib.playlists = lists;
  assert.deepEqual(parseLibraryBackup(serializeLibraryBackup(lib, {})).library.playlists, lists);

  const merged = mergePlaylists(
    [{ id: "roadtrip", name: "公路旅行", tracks: [] }],
    [{ id: "roadtrip", name: "新名字", cover: samplePng, tracks: [song] }],
  );
  assert.equal(merged[0].cover, samplePng);
  assert.equal(merged[0].name, "公路旅行");

  const stripped = parsePlaylistJson(
    JSON.stringify({ id: "bad-cover", name: "过滤非法封面", cover: "javascript:alert(1)", tracks: [song] }),
  );
  assert.equal("cover" in stripped[0], false);
});
