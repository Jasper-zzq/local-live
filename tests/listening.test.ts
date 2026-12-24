import assert from "node:assert/strict";
import test from "node:test";
import { creditOnline, listeningMeter } from "../server/listening.js";
import {
  calcExpMultiplier,
  levelCurrentExp,
  levelInterval,
  levelRemainingExp,
  levelTitles,
  listeningChapter,
  listeningEntryKicker,
  listeningExp,
  listeningHonorRibbon,
  listeningLevel,
  listeningTier,
  listeningTierName,
  listeningTierTint,
  listeningTime,
  listeningTitle,
  maxLevel,
  maxTier,
  nextListeningTitle,
  tierNames,
  tierTints,
} from "../shared/listening.js";

test("每满 3600 EXP 升一级，覆盖 30 大阶位与 150 个不重样递增称号", () => {
  assert.equal(maxTier, 30);
  assert.equal(maxLevel, 150);
  assert.equal(tierNames.length, 30);
  assert.equal(new Set(tierNames).size, 30);
  assert.equal(levelTitles.length, 150);
  assert.equal(new Set(levelTitles).size, 150);
  assert.equal(listeningLevel(0), 1);
  assert.equal(listeningTitle(1), "音乐小白");
  assert.equal(listeningTitle(5), "音乐爱好者");
  assert.equal(listeningTitle(15), "狂热乐迷");
  assert.equal(listeningTitle(30), "音乐鉴赏家");
  assert.equal(listeningTitle(50), "音乐家");
  assert.equal(listeningTitle(65), "交响指挥家");
  assert.equal(listeningTitle(85), "乐坛天王");
  assert.equal(listeningTitle(110), "大音希声");
  assert.equal(listeningTitle(135), "钧天广乐");
  assert.equal(listeningTitle(150), "音乐之神");
  assert.equal(listeningTitle(300), "音乐之神");
  assert.equal(nextListeningTitle(1), "听歌萌新");
  assert.equal(listeningTier(1), 1);
  assert.equal(listeningTier(5), 1);
  assert.equal(listeningTier(6), 2);
  assert.equal(listeningTier(50), 10);
  assert.equal(listeningTier(150), 30);
  assert.equal(listeningTier(999), 30);
  assert.equal(listeningTierName(150), "永恒");

  assert.equal(listeningLevel(levelInterval - 1), 1);
  assert.equal(listeningLevel(levelInterval), 2);
  assert.equal(listeningLevel(levelInterval * 100000), 100001);
  assert.equal(listeningExp(15900), 15);
  assert.equal(levelCurrentExp(levelInterval + 25000), 25);
  assert.equal(levelRemainingExp(levelInterval + 25000), 3575);
  assert.equal(listeningTime(7261000), "2 小时 1 分 1 秒");
});

test("挂着在线自动涨 1 倍经验，听歌状态涨 2 倍经验，拖动进度和设备休眠不能刷双倍加成", () => {
  const idleAccount = { listenedMs: 0 };
  const idleSample = listeningMeter(idleAccount);
  idleSample(undefined, false, 0, 0);
  idleSample(undefined, false, 0, 3000);
  idleSample("a", false, 12, 6000);
  assert.equal(idleAccount.listenedMs, 6000);

  const playAccount = { listenedMs: 0 };
  const playSample = listeningMeter(playAccount);
  playSample("a", true, 0, 0);
  // 真实播放 3 秒：在线 3000 + 听歌加成 3000 = 6000（双倍经验）
  playSample("a", true, 3, 3000);
  assert.equal(playAccount.listenedMs, 6000);

  // 暂停期间仅涨 1 倍在线经验（3000 -> 5000 = +2000）
  playSample("a", false, 3, 5000);
  assert.equal(playAccount.listenedMs, 8000);

  // 拖动进度条（position 从 3 跳到 150，经过 100ms）：仅计 100ms 在线经验，不给假播放加成
  playSample("a", true, 3, 5100);
  playSample("a", true, 150, 5200);
  assert.equal(playAccount.listenedMs, 8200);

  // 设备休眠超过 75 秒：既不补在线经验也不补听歌经验
  playSample("a", true, 250, 105200);
  assert.equal(playAccount.listenedMs, 8200);
});

test("同一用户多标签页并发在线与播放时按双水位去重，最高不超过真实时间 2 倍", () => {
  const account = { listenedMs: 0 };
  const tab1 = listeningMeter(account);
  const tab2 = listeningMeter(account);

  tab1("a", true, 0, 0);
  tab2(undefined, false, 0, 1000);
  // 后台服务端在线心跳先结算到 2000ms
  creditOnline(account, 0, 2000);
  assert.equal(account.listenedMs, 2000);

  // tab1 在 3000ms 上报 3 秒播放：在线补齐 [2000,3000]=1000，听歌加成结算 [0,3000]=3000，总计 6000
  tab1("a", true, 3.8, 3000);
  assert.equal(account.listenedMs, 6000);

  // tab2 在 3000ms 上报挂机：与 tab1 完全重叠，不再重复累加
  tab2(undefined, false, 0, 3000);
  assert.equal(account.listenedMs, 6000);
});

test("演播厅人数共振倍率计算与高倍率播放经验结算", () => {
  assert.equal(calcExpMultiplier({ listening: false, followers: 5, isHost: true }), 1);
  assert.equal(calcExpMultiplier({ listening: true, followers: 0, isHost: false }), 2);
  // 1 位跟听者：听众 2.5×，房主 3.0×（额外 +0.5× 开播激励）
  assert.equal(calcExpMultiplier({ listening: true, followers: 1, isHost: false }), 2.5);
  assert.equal(calcExpMultiplier({ listening: true, followers: 1, isHost: true }), 3);
  // 3 位跟听者：听众 3.5×，房主 4.0×
  assert.equal(calcExpMultiplier({ listening: true, followers: 3, isHost: false }), 3.5);
  assert.equal(calcExpMultiplier({ listening: true, followers: 3, isHost: true }), 4);
  // 上限封顶 5.0×
  assert.equal(calcExpMultiplier({ listening: true, followers: 8, isHost: false }), 5);
  assert.equal(calcExpMultiplier({ listening: true, followers: 8, isHost: true }), 5);

  const resonanceAccount = { listenedMs: 0 };
  const meter = listeningMeter(resonanceAccount);
  meter("song-1", true, 0, 0, 3.5);
  // 3 秒真实播放 @ 3.5× = 3000 在线 + 7500 共鸣加成 = 10500 ms
  meter("song-1", true, 3, 3000, 3.5);
  assert.equal(resonanceAccount.listenedMs, 10500);
});

test("五大篇章色盘、双层冠冕气泡特权顶栏与演播厅迎宾丝带眉标按阶位递进解锁", () => {
  assert.equal(tierTints.length, maxTier);
  for (const hex of tierTints) {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
  }

  // 五大篇章边界核对
  assert.equal(listeningChapter(1), 1);
  assert.equal(listeningChapter(30), 1);
  assert.equal(listeningChapter(31), 2);
  assert.equal(listeningChapter(70), 2);
  assert.equal(listeningChapter(71), 3);
  assert.equal(listeningChapter(95), 3);
  assert.equal(listeningChapter(96), 4);
  assert.equal(listeningChapter(125), 4);
  assert.equal(listeningChapter(126), 5);
  assert.equal(listeningChapter(150), 5);

  assert.equal(listeningTierTint(1), "#93c5fd");
  assert.equal(listeningTierTint(85), "#f472b6");
  assert.equal(listeningTierTint(150), "#ff647c");

  // 2C 双层冠冕气泡：Lv.1–15 不展示顶栏，Lv.16 起逐篇解锁专属荣誉席位顶栏
  assert.equal(listeningHonorRibbon(1), null);
  assert.equal(listeningHonorRibbon(15), null);
  assert.equal(listeningHonorRibbon(16), "· 拾音同行 · 寻音席位");
  assert.equal(listeningHonorRibbon(25), "· 拾音同行 · 发烧席位");
  assert.equal(listeningHonorRibbon(65), "♪ 创作首席 · 殿堂铭牌");
  assert.equal(listeningHonorRibbon(85), "✦ 荣耀殿堂 · 天王巨星");
  assert.equal(listeningHonorRibbon(120), "❖ 知音雅集 · 绝响琴席");
  assert.equal(listeningHonorRibbon(150), "👑 永恒神境 · 永恒席位");

  // 3B 演播厅迎宾丝带眉标分层
  assert.equal(listeningEntryKicker(10), "♪ 同步跟听 · LIVE STUDIO");
  assert.equal(listeningEntryKicker(85), "✦ 荣耀巨星入场 · LIVE STUDIO");
  assert.equal(listeningEntryKicker(120), "✦ 尊享知音入席 · LIVE STUDIO");
  assert.equal(listeningEntryKicker(150), "✦ 尊享知音入席 · LIVE STUDIO");
});
