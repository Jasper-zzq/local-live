import assert from "node:assert/strict";
import test from "node:test";
import { listeningMeter } from "../server/listening.js";
import { levelInterval, listeningLevel, listeningTime } from "../shared/listening.js";

test("每满一小时升一级，长时间收听没有等级上限", () => {
  assert.equal(listeningLevel(0), 1);
  assert.equal(listeningLevel(levelInterval - 1), 1);
  assert.equal(listeningLevel(levelInterval), 2);
  assert.equal(listeningLevel(levelInterval * 100000), 100001);
  assert.equal(listeningTime(7261000), "2 小时 1 分 1 秒");
});

test("仅累计实际播放进度，暂停、切歌、拖动和休眠都不能补时", () => {
  const account = { listenedMs: 0 };
  const sample = listeningMeter(account);
  sample("a", true, 0, 0);
  sample("a", true, 3, 3000);
  sample("a", false, 3.5, 3500);
  sample("a", false, 3.5, 5000);
  sample("a", true, 3.5, 10000);
  sample("a", false, 150, 10100);
  sample("a", true, 150, 10150);
  sample("a", true, 150, 12150);
  sample("b", true, 151, 13150);
  sample("b", true, 251, 113150);
  sample("b", true, NaN, 116150);
  sample(undefined, true, 260, 120150);
  assert.equal(account.listenedMs, 3500);
});

test("同一用户同时播放时按时间区间去重，快进度不能超过真实时间", () => {
  const account = { listenedMs: 0 };
  const first = listeningMeter(account), second = listeningMeter(account);
  first("a", true, 0, 0);
  second("b", true, 10, 1000);
  first("a", true, 3.8, 3000);
  second("b", true, 13, 4000);
  first("a", true, 6.8, 6000);
  second("b", false, 15, 6000);
  assert.equal(account.listenedMs, 6000);
});
