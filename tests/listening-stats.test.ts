import assert from "node:assert/strict";
import test from "node:test";
import { app } from "../server/app.js";
import {
  clearOwnerListeningStatsForTest,
  createListeningStatsSampler,
  mergeOwnerListeningStats,
  queryOwnerListeningStats,
  queryOwnerTodayTopSong,
  querySiteSongLeaderboard,
} from "../server/listening-stats.js";
import { getSession } from "../server/session.js";
import {
  buildSiteSongTitleKey,
  buildStatsSongKey,
  canonicalSongTitle,
  computePeriodWindow,
  formatStatsDuration,
  maxStatSongs,
  type ListeningSongInput,
  type SiteSongLeaderboardResponse,
} from "../shared/listening-stats.js";
import { testPasscode } from "./session-helper.js";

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
  song?: ListeningSongInput,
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

test("本站歌曲播放榜：严格以歌名维度聚合多用户、跨音源与不同UP主/歌手标签的同曲播放", () => {
  clearOwnerListeningStatsForTest();

  assert.equal(canonicalSongTitle("在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】"), "够钟");
  assert.equal(canonicalSongTitle("【Hi-Res无损音质】 | 《IF YOU》 - BIGBANG -"), "IF YOU");
  assert.equal(canonicalSongTitle("电影《头文字D》插曲《一路向北》"), "一路向北");
  assert.equal(canonicalSongTitle("【循环歌单】我不难过"), "我不难过");
  assert.equal(canonicalSongTitle("夜曲【Hi-Res无损】"), "夜曲");
  assert.equal(canonicalSongTitle("歌名已隐藏"), "");
  assert.equal(buildSiteSongTitleKey("【Hi-Res无损音质】 | 《IF YOU》 - BIGBANG -"), "if you");
  assert.equal(buildSiteSongTitleKey("if you"), "if you");

  const user1 = "site-board-u1";
  const user2 = "site-board-u2";
  const user3 = "site-board-u3";
  const s1 = createListeningStatsSampler(() => user1);
  const s2 = createListeningStatsSampler(() => user2);
  const s3 = createListeningStatsSampler(() => user3);

  // User 1 在 B站听 UP主 发布的《够钟》（昨日 1 次，今日 1 次）
  const biliGouZhong = {
    source: "bilibili",
    id: "BV1gz",
    title: "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】",
    artist: "JLRS-LeoFM",
    track: {
      source: "bilibili",
      id: "BV1gz",
      title: "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】",
      artist: "JLRS-LeoFM",
    },
  };
  simulatePlay(s1, tueEvening, 20, biliGouZhong, "u1-bili-1");
  simulatePlay(s1, wedNoon - 180_000, 25, biliGouZhong, "u1-bili-2");

  // User 2 在网易云听《够钟》（今日 2 次）+ 听《晴天》（今日 2 次）
  const neteaseGouZhong = {
    source: "netease",
    id: "27591651",
    title: "够钟",
    artist: "周柏豪",
    artwork: "https://p1.music.126.net/gouzhong.jpg",
    track: {
      source: "netease",
      id: "27591651",
      title: "够钟",
      artist: "周柏豪",
      artwork: "https://p1.music.126.net/gouzhong.jpg",
    },
  };
  const qingTian = {
    source: "netease",
    id: "186016",
    title: "周杰伦《晴天》",
    artist: "周杰伦",
    track: { source: "netease", id: "186016", title: "晴天", artist: "周杰伦" },
  };
  simulatePlay(s2, wedNoon - 150_000, 30, neteaseGouZhong, "u2-ne-1");
  simulatePlay(s2, wedNoon - 110_000, 30, neteaseGouZhong, "u2-ne-2");
  simulatePlay(s2, wedNoon - 70_000, 20, qingTian, "u2-qt-1");
  simulatePlay(s2, wedNoon - 40_000, 20, qingTian, "u2-qt-2");

  // User 3 用本地音频听《【无损】够钟》（上月 1 次）+ 隐藏歌名电台（今日 1 次，不应上榜）
  const localGouZhong = {
    source: "local",
    id: "local-gz",
    title: "【无损】够钟",
    artist: "本地音频",
  };
  simulatePlay(s3, prevMonth, 20, localGouZhong, "u3-local-1");
  simulatePlay(s3, wedNoon - 30_000, 15, undefined, "u3-hidden-1");

  const board = querySiteSongLeaderboard(user1, wedNoon, -480);

  // 总榜：够钟 = u1(2) + u2(2) + u3(1) = 5 次，3 位听众，3 个版本聚合；晴天 = 2 次，1 位听众
  assert.equal(board.periods.all.uniqueSongs, 2);
  assert.equal(board.periods.all.totalPlays, 7);
  assert.equal(board.periods.all.activeListeners, 3);

  const top1 = board.periods.all.songs[0];
  assert.equal(top1.rank, 1);
  assert.equal(top1.key, "够钟");
  assert.equal(top1.title, "够钟");
  assert.equal(top1.artist, "周柏豪");
  assert.equal(top1.plays, 5);
  assert.equal(top1.listeners, 3);
  assert.equal(top1.myPlays, 2); // viewer = user1
  assert.equal(top1.variantCount, 3);
  assert.equal(top1.track?.source, "netease");
  assert.equal(top1.artwork, "https://p1.music.126.net/gouzhong.jpg");

  const top2 = board.periods.all.songs[1];
  assert.equal(top2.rank, 2);
  assert.equal(top2.title, "晴天");
  assert.equal(top2.plays, 2);
  assert.equal(top2.listeners, 1);
  assert.equal(top2.myPlays, 0);

  // 今日榜（周三）：够钟 = u1(1) + u2(2) = 3 次（2 人）；晴天 = u2(2) = 2 次（1 人）
  assert.equal(board.periods.today.totalPlays, 5);
  assert.equal(board.periods.today.activeListeners, 2);
  assert.deepEqual(
    board.periods.today.songs.map((s) => [s.title, s.plays, s.listeners]),
    [
      ["够钟", 3, 2],
      ["晴天", 2, 1],
    ],
  );

  clearOwnerListeningStatsForTest();
});

test("GET /api/song-leaderboard 未登录拦截且登录后返回按歌名聚合的全站播放榜", async () => {
  clearOwnerListeningStatsForTest();

  const unauth = await app.request("http://localhost/api/song-leaderboard");
  assert.equal(unauth.status, 401);

  const login = await app.request("http://localhost/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "播放榜测试员",
      passcode: testPasscode,
      pin: "1357",
    }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers
    .getSetCookie()
    .map((item) => item.split(";")[0])
    .join("; ");
  const session = getSession(cookie);
  assert.ok(session);

  const sampler = createListeningStatsSampler(() => session.owner);
  simulatePlay(
    sampler,
    Date.now() - 30_000,
    18,
    {
      source: "bilibili",
      id: "BV1test",
      title: "孙燕姿《我不难过》现场版",
      artist: "华纳音乐",
      track: {
        source: "bilibili",
        id: "BV1test",
        title: "孙燕姿《我不难过》现场版",
        artist: "华纳音乐",
      },
    },
    "http-route-play-1",
  );

  const res = await app.request("http://localhost/api/song-leaderboard?tz=-480", {
    headers: { cookie },
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as SiteSongLeaderboardResponse;
  assert.equal(body.periods.all.songs.length, 1);
  assert.equal(body.periods.all.songs[0].title, "我不难过");
  assert.equal(body.periods.all.songs[0].plays, 1);
  assert.equal(body.periods.all.songs[0].myPlays, 1);

  const topToday = queryOwnerTodayTopSong(session.owner, Date.now(), -480);
  assert.ok(topToday);
  assert.equal(topToday.title, "我不难过");
  assert.equal(topToday.plays, 1);

  const lbRes = await app.request("http://localhost/api/session/leaderboard?tz=-480", {
    headers: { cookie },
  });
  assert.equal(lbRes.status, 200);
  const lbBody = (await lbRes.json()) as { items: Array<{ mine: boolean; todayTopSong?: { title: string; plays: number } }> };
  const myRow = lbBody.items.find((r) => r.mine);
  assert.ok(myRow?.todayTopSong);
  assert.equal(myRow.todayTopSong.title, "我不难过");
  assert.equal(myRow.todayTopSong.plays, 1);

  clearOwnerListeningStatsForTest();
});

test("queryOwnerTodayTopSong 按歌名合并当日跨平台同曲播放次数，隔日或未满播放次数时不返回", () => {
  clearOwnerListeningStatsForTest();
  const owner = "owner-top-song-b";
  const sampler = createListeningStatsSampler(() => owner);

  // 昨日听了 10 次《晴天》不应计入今日签名
  for (let i = 0; i < 4; i++) {
    simulatePlay(
      sampler,
      tueEvening + i * 60_000,
      20,
      { source: "netease", id: "186016", title: "晴天", artist: "周杰伦" },
      `yday-${i}`,
    );
  }
  assert.equal(queryOwnerTodayTopSong(owner, wedNoon, -480), null);

  // 今日跨平台听了 3 次 B站版《与我无关》+ 2 次网易云版《与我无关》 => X5 与我无关
  for (let i = 0; i < 3; i++) {
    simulatePlay(
      sampler,
      wedNoon + i * 60_000,
      16,
      {
        source: "bilibili",
        id: "BV1ywg",
        title: "【Hi-Res】阿冗《与我无关》录音棚版",
        artist: "音乐频道",
        track: { source: "bilibili", id: "BV1ywg", title: "阿冗《与我无关》", artist: "音乐频道" },
      },
      `today-bili-${i}`,
    );
  }
  for (let i = 0; i < 2; i++) {
    simulatePlay(
      sampler,
      wedNoon + 300_000 + i * 60_000,
      16,
      {
        source: "netease",
        id: "1413585838",
        title: "与我无关",
        artist: "阿冗",
        track: { source: "netease", id: "1413585838", title: "与我无关", artist: "阿冗" },
      },
      `today-ne-${i}`,
    );
  }
  // 今日另一首歌只听了 2 次
  for (let i = 0; i < 2; i++) {
    simulatePlay(
      sampler,
      wedNoon + 600_000 + i * 60_000,
      16,
      { source: "qq", id: "001", title: "晴天", artist: "周杰伦" },
      `today-other-${i}`,
    );
  }

  const top = queryOwnerTodayTopSong(owner, wedNoon + 900_000, -480);
  assert.ok(top);
  assert.equal(top.title, "与我无关");
  assert.equal(top.artist, "阿冗");
  assert.equal(top.plays, 5);
  // 优先挑出专业音乐平台可直播曲目快照
  assert.equal(top.track?.source, "netease");
  assert.equal(top.track?.id, "1413585838");

  clearOwnerListeningStatsForTest();
});
