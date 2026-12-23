import assert from "node:assert/strict";
import test from "node:test";
import {
  clearOwnerListeningStatsForTest,
  createListeningStatsSampler,
  mergeOwnerListeningStats,
  queryOwnerListeningStats,
} from "../server/listening-stats.js";
import {
  buildStatsSongKey,
  computePeriodWindow,
  formatStatsDuration,
  maxStatSongs,
} from "../shared/listening-stats.js";

// 固定北京时间 2026-12-23（周三）12:00:00 (UTC+8 => tzOffsetMinutes = -480)
const wedNoon = Date.parse("2026-12-23T12:00:00+08:00");
const tueEvening = Date.parse("2026-12-22T20:00:00+08:00"); // 昨日 & 本周 & 本月
const monMorning = Date.parse("2026-12-21T09:00:00+08:00"); // 本周一 & 本月（非昨日）
const earlierDec = Date.parse("2026-12-05T15:00:00+08:00"); // 本月（非本周、非昨日）
const prevMonth = Date.parse("2026-11-18T15:00:00+08:00"); // 上月（仅计入全部）

function simulatePlay(
  sampler: ReturnType<typeof createListeningStatsSampler>,
  startAt: number,
  seconds: number,
  song?: { source?: string; id?: string | number; title: string; artist?: string },
  instanceId?: string,
) {
  const stepSec = 3;
  sampler({
    instanceId,
    active: true,
    position: 0,
    now: startAt,
    song,
    tzOffsetMinutes: -480,
  });
  let elapsedSec = 0;
  while (elapsedSec < seconds) {
    const nextSec = Math.min(seconds, elapsedSec + stepSec);
    sampler({
      instanceId,
      active: true,
      position: nextSec,
      now: startAt + nextSec * 1000,
      song,
      tzOffsetMinutes: -480,
    });
    elapsedSec = nextSec;
  }
}

test("昨日、本周（周一起）、本月、全部 四个维度准确聚合听歌总时长与单曲次数", () => {
  const owner = "stats-owner-periods";
  clearOwnerListeningStatsForTest(owner);

  const win = computePeriodWindow(wedNoon, -480);
  assert.equal(win.todayKey, "2026-12-23");
  assert.equal(win.yesterdayKey, "2026-12-22");
  assert.equal(win.weekStartKey, "2026-12-21");
  assert.equal(win.monthPrefix, "2026-12");

  const sampler = createListeningStatsSampler(() => owner);
  const songA = {
    source: "netease",
    id: "186016",
    title: "周杰伦《晴天》【无损】",
    artist: "周杰伦",
    track: { source: "netease", id: "186016", title: "晴天", artist: "周杰伦" },
  };
  const songB = {
    source: "bilibili",
    id: "BV1abc",
    title: "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】",
    artist: "JLRS-LeoFM",
  };
  const songC = {
    source: "netease",
    id: "2001",
    title: "夜曲",
    artist: "周杰伦",
  };

  // 11 月（仅全部）：夜曲 播放 1 次（20s）
  simulatePlay(sampler, prevMonth, 20, songC, "p-nov-1");
  // 12 月 5 日（本月 + 全部）：夜曲 播放 1 次（30s）
  simulatePlay(sampler, earlierDec, 30, songC, "p-dec5-1");
  // 本周一 12 月 21 日（本周 + 本月 + 全部）：晴天 播放 1 次（25s）
  simulatePlay(sampler, monMorning, 25, songA, "p-mon-1");
  // 昨日 12 月 22 日（昨日 + 本周 + 本月 + 全部）：够钟 播放 2 次（每次 15s），晴天 播放 1 次（20s）
  simulatePlay(sampler, tueEvening, 15, songB, "p-tue-1");
  simulatePlay(sampler, tueEvening + 40_000, 15, songB, "p-tue-2");
  simulatePlay(sampler, tueEvening + 90_000, 20, songA, "p-tue-3");
  // 今日 12 月 23 日（本周 + 本月 + 全部，不计入昨日）：晴天 播放 1 次（30s）
  simulatePlay(sampler, wedNoon - 120_000, 30, songA, "p-wed-1");

  const res = queryOwnerListeningStats(owner, wedNoon, -480);

  // 昨日：够钟 2 次(30s) 排第 1，晴天 1 次(20s) 排第 2，总时长 50s，总次数 3
  assert.equal(res.periods.yesterday.totalPlays, 3);
  assert.equal(res.periods.yesterday.totalDurationMs, 50_000);
  assert.deepEqual(
    res.periods.yesterday.songs.map((s) => [s.rank, buildStatsSongKey(s), s.plays, s.durationMs]),
    [
      [1, "song:够钟\tjlrs-leofm", 2, 30_000],
      [2, "song:晴天\t周杰伦", 1, 20_000],
    ],
  );

  // 本周（周一~周三）：晴天 3 次(75s) 排第 1，够钟 2 次(30s) 排第 2，总时长 105s，总次数 5
  assert.equal(res.periods.week.totalPlays, 5);
  assert.equal(res.periods.week.totalDurationMs, 105_000);
  assert.equal(res.periods.week.songs[0].plays, 3);
  assert.equal(res.periods.week.songs[0].track?.id, "186016");
  assert.equal(res.periods.week.songs[1].plays, 2);

  // 本月（12月）：晴天 3 次(75s)、够钟 2 次(30s)、夜曲 1 次(30s)，总时长 135s，总次数 6
  assert.equal(res.periods.month.totalPlays, 6);
  assert.equal(res.periods.month.totalDurationMs, 135_000);
  assert.equal(res.periods.month.songs.length, 3);

  // 全部（含 11 月）：晴天 3 次(75s)、够钟 2 次(30s)、夜曲 2 次(50s -> 同为 2 次但时长 50s > 30s 排第 2！)
  assert.equal(res.periods.all.totalPlays, 7);
  assert.equal(res.periods.all.totalDurationMs, 155_000);
  assert.deepEqual(
    res.periods.all.songs.map((s) => [s.title, s.plays, s.durationMs]),
    [
      ["周杰伦《晴天》【无损】", 3, 75_000],
      ["夜曲", 2, 50_000],
      ["在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】", 2, 30_000],
    ],
  );

  assert.equal(formatStatsDuration(0), "0 分钟");
  assert.equal(formatStatsDuration(45_000), "45 秒");
  assert.equal(formatStatsDuration(155_000), "2 分 35 秒");
  assert.equal(formatStatsDuration(7_380_000), "2 小时 3 分");

  clearOwnerListeningStatsForTest(owner);
});

test("防刷校验：秒切不计次、拖动进度不虚增时长、单曲循环正常累加次数、多标签页并发去重与隐藏歌名保护", () => {
  const owner = "stats-owner-guards";
  clearOwnerListeningStatsForTest(owner);

  const tab1 = createListeningStatsSampler(() => owner);
  const tab2 = createListeningStatsSampler(() => owner);
  const song = { source: "netease", id: "88", title: "七里香", artist: "周杰伦" };

  // 1. 秒切（仅听 6 秒 < 10 秒）：计入真实收听时长 6s，但不计播放次数、不污染常听榜
  simulatePlay(tab1, wedNoon, 6, { source: "netease", id: "skip", title: "路过曲", artist: "甲" }, "skip-1");
  let snap = queryOwnerListeningStats(owner, wedNoon, -480);
  assert.equal(snap.periods.all.totalDurationMs, 6_000);
  assert.equal(snap.periods.all.totalPlays, 0);
  assert.equal(snap.periods.all.songs.length, 0);

  // 2. 单曲循环：第一遍播 30 秒计 1 次，回到 1 秒重播满 12 秒计第 2 次
  const t0 = wedNoon + 20_000;
  simulatePlay(tab1, t0, 30, song, "loop-same-id");
  // 循环跳回开头 position = 1s
  tab1({ instanceId: "loop-same-id", active: true, position: 1, now: t0 + 31_000, song, tzOffsetMinutes: -480 });
  tab1({ instanceId: "loop-same-id", active: true, position: 7, now: t0 + 37_000, song, tzOffsetMinutes: -480 });
  tab1({ instanceId: "loop-same-id", active: true, position: 13, now: t0 + 43_000, song, tzOffsetMinutes: -480 });

  // 3. 拖动进度条（position 从 13 跳到 220，真实时间仅过 200ms）：不计虚假时长
  tab1({ instanceId: "loop-same-id", active: true, position: 220, now: t0 + 43_200, song, tzOffsetMinutes: -480 });

  // 4. 多标签页并发上报同一时间段：被 playedThrough 水位拦截，不双倍累加
  tab2({ instanceId: "tab2-id", active: true, position: 0, now: t0 + 37_000, song, tzOffsetMinutes: -480 });
  tab2({ instanceId: "tab2-id", active: true, position: 6, now: t0 + 43_000, song, tzOffsetMinutes: -480 });

  // 5. 跟听开启「隐藏歌名」的电台（无 song 元数据）：时长与总次数照计，不泄露任何单曲记录
  simulatePlay(tab1, t0 + 60_000, 12, undefined, "room:mystery-host:track1");

  snap = queryOwnerListeningStats(owner, t0 + 80_000, -480);
  // 七里香播了 30s + 12s = 42s（共 2 次），加上秒切 6s + 隐藏电台 12s = 60s，总次数 = 2 + 1 = 3
  assert.equal(snap.periods.all.totalDurationMs, 60_000);
  assert.equal(snap.periods.all.totalPlays, 3);
  assert.equal(snap.periods.all.songs.length, 1);
  assert.equal(snap.periods.all.songs[0].title, "七里香");
  assert.equal(snap.periods.all.songs[0].plays, 2);
  assert.equal(snap.periods.all.songs[0].durationMs, 42_000);

  clearOwnerListeningStatsForTest(owner);
});

test("常听歌曲榜单严格限制最多返回前 100 首，且跨端账号合并时自动合并四维度统计", () => {
  const ownerA = "stats-cap-a";
  const ownerB = "stats-cap-b";
  clearOwnerListeningStatsForTest(ownerA);
  clearOwnerListeningStatsForTest(ownerB);

  const samplerA = createListeningStatsSampler(() => ownerA);
  const samplerB = createListeningStatsSampler(() => ownerB);

  let cursor = wedNoon - 3_600_000;
  for (let i = 1; i <= 115; i++) {
    const song = { source: "netease", id: String(i), title: `测试曲目${i}`, artist: "歌手" };
    // 第 115 首连播 3 次，确保能冲进前 100 榜首
    const repeats = i === 115 ? 3 : 1;
    for (let r = 0; r < repeats; r++) {
      simulatePlay(samplerA, cursor, 12, song, `s-${i}-${r}`);
      cursor += 15_000;
    }
  }

  simulatePlay(
    samplerB,
    cursor,
    18,
    { source: "netease", id: "115", title: "测试曲目115", artist: "歌手" },
    "b-115",
  );

  mergeOwnerListeningStats(ownerB, ownerA);
  const merged = queryOwnerListeningStats(ownerA, cursor + 30_000, -480);

  assert.equal(maxStatSongs, 100);
  assert.equal(merged.periods.all.songs.length, 100);
  assert.equal(merged.periods.all.songs[0].title, "测试曲目115");
  assert.equal(merged.periods.all.songs[0].plays, 4);

  clearOwnerListeningStatsForTest(ownerA);
  clearOwnerListeningStatsForTest(ownerB);
});
