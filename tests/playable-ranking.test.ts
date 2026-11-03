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
