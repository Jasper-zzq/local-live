import test from "node:test";
import assert from "node:assert/strict";
import { verifyRanking } from "../src/playable-ranking.js";
const tracks = [1, 2, 3, 4].map((id) => ({ id, source: "bilibili", title: String(id) }));
test("榜单最多同时检查两首，仅保留通过项并维持原排名顺序", async () => {
  let active = 0, max = 0;
  let final: number[] = [], total = 0, failed = 0;
  await verifyRanking(tracks, async (track) => {
    active++; max = Math.max(max, active);
    await new Promise((resolve) => setTimeout(resolve, track.id === 1 ? 20 : 1));
    active--;
    if (track.id === 2) throw new Error("不可用");
  }, () => true, (passed, count, errors) => { final = passed.map((t) => Number(t.id)); total = count; failed = errors; });
  assert.equal(max, 2);
  assert.deepEqual(final, [1, 3, 4]);
  assert.equal(total, 4); assert.equal(failed, 1);
});
test("离开榜单后不再发起后续请求或写入旧结果", async () => {
  let current = true, calls = 0, updates = 0;
  await verifyRanking(tracks, async () => { calls++; current = false; }, () => current, () => { updates++; });
  assert.equal(calls, 1); assert.equal(updates, 0);
});

test("歌单曲目按可播放性过滤，不可听曲目全部移除并保持原歌单顺序", async () => {
  const sheetTracks = [
    { id: "101", source: "netease-sheet", title: "可听一" },
    { id: "102", source: "netease-sheet", title: "不可听A" },
    { id: "103", source: "qq-sheet", title: "可听二" },
    { id: "104", source: "qianqian-sheet", title: "不可听B" },
    { id: "105", source: "maoerfm", title: "可听三" },
  ];
  let playable: string[] = [], removed = 0;
  await verifyRanking(
    sheetTracks,
    async (track) => {
      if (track.title.startsWith("不可听")) throw new Error("无法取得播放地址");
    },
    () => true,
    (passed, _checked, failed) => {
      playable = passed.map((t) => t.title);
      removed = failed;
    },
  );
  assert.deepEqual(playable, ["可听一", "可听二", "可听三"]);
  assert.equal(removed, 2);
});

test("支持指定 4 路并发加速长歌单连续检测，同时保持原曲目顺序", async () => {
  const manyTracks = Array.from({ length: 10 }, (_, i) => ({
    id: String(i + 1),
    source: "qq-sheet",
    title: `Song-${i + 1}`,
  }));
  let active = 0;
  let peak = 0;
  let finalIds: string[] = [];
  await verifyRanking(
    manyTracks,
    async (track) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 12));
      active--;
      if (Number(track.id) % 4 === 0) throw new Error("不可听");
    },
    () => true,
    (passed) => {
      finalIds = passed.map((t) => String(t.id));
    },
    4,
  );
  assert.equal(peak, 4);
  assert.deepEqual(finalIds, ["1", "2", "3", "5", "6", "7", "9", "10"]);
});
