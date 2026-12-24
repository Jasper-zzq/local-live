import assert from "node:assert/strict";
import test from "node:test";
import { levelInterval } from "../shared/listening.js";
import type { Listener } from "../shared/room.js";
import {
  activeLightboxCard,
  bindAvatarRoomContext,
  closeAvatarLightbox,
  openAvatarLightbox,
  resolveAvatarCardData,
  type AvatarRoomSnapshot,
} from "../src/avatar-inspector.js";

function sampleUsers(): Listener[] {
  return [
    {
      id: "me-1",
      name: "阿狸",
      avatar: 2,
      avatarUrl: "/api/session/avatar/0123456789abcdef-0123456789abcdef0123",
      level: 15,
      exp: 51200,
      multiplier: 2.5,
      publicKey: "pk-me",
      hostId: null,
      listeners: 2,
      title: "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】",
      artist: "JLRS-LeoFM",
      playing: true,
      uploading: false,
      unattended: false,
      hideTitle: false,
    },
    {
      id: "host-hidden",
      name: "神秘电台",
      avatar: 5,
      level: 50,
      exp: 176500,
      multiplier: 3,
      publicKey: "pk-host",
      hostId: null,
      listeners: 3,
      title: "歌名已隐藏",
      artist: "",
      playing: true,
      uploading: false,
      unattended: true,
      hideTitle: true,
    },
    {
      id: "fan-1",
      name: "小北",
      avatar: 7,
      level: 5,
      exp: 15200,
      multiplier: 2.5,
      publicKey: "pk-fan",
      hostId: "me-1",
      listeners: 0,
      title: null,
      artist: "",
      playing: false,
      uploading: false,
      unattended: false,
      hideTitle: false,
    },
  ];
}

test("resolveAvatarCardData 解析本人与他人的实时收听曲目、等级称号、经验进度与隐藏歌名隐私", () => {
  const users = sampleUsers();
  const snapshot: AvatarRoomSnapshot = {
    me: {
      id: "me-1",
      name: "阿狸",
      avatar: 2,
      avatarUrl: users[0].avatarUrl,
      level: 15,
      exp: 51200,
    },
    users,
    listenedMs: levelInterval * 14 + 800_000, // Lv.15, 本级 800 EXP, 累计 51200 EXP
    expMultiplier: 2.5,
    currentTrack: {
      title: "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】",
      artist: "JLRS-LeoFM",
    },
    playing: true,
    following: null,
    roomTrack: null,
  };

  // 1. 本人悬浮卡：实时曲目精简《》、等级称号、累计与本级经验、跟听人数
  const meCard = resolveAvatarCardData({ id: "me-1", name: "阿狸", avatar: 2 }, snapshot);
  assert.equal(meCard.isMe, true);
  assert.equal(meCard.level, 15);
  assert.equal(meCard.levelTitle, "狂热乐迷");
  assert.equal(meCard.exp, 51200);
  assert.equal(meCard.levelCurrentExp, 800);
  assert.equal(meCard.levelRemainingExp, 2800);
  assert.equal(meCard.statusBadge, "我 · 2人跟听");
  assert.equal(meCard.rateText, "共鸣 2.5×");
  assert.equal(meCard.listeningState.kind, "playing");
  assert.equal(meCard.listeningState.label, "正在收听");
  assert.equal(meCard.listeningState.detail, "够钟 - JLRS-LeoFM");

  // 2. 跟听中的其他成员：自动反查所跟听主播正在放的歌名与歌手
  const fanCard = resolveAvatarCardData({ id: "fan-1", name: "小北", avatar: 7 }, snapshot);
  assert.equal(fanCard.isMe, false);
  assert.equal(fanCard.level, 5);
  assert.equal(fanCard.levelTitle, "音乐爱好者");
  assert.equal(fanCard.exp, 15200);
  assert.equal(fanCard.listeningState.kind, "following");
  assert.equal(fanCard.listeningState.label, "正在跟听 阿狸");
  assert.equal(fanCard.listeningState.detail, "够钟 - JLRS-LeoFM");

  // 3. 开启隐藏歌名的主播：绝不泄露曲名
  const hiddenCard = resolveAvatarCardData({ id: "host-hidden", name: "神秘电台", avatar: 5 }, snapshot);
  assert.equal(hiddenCard.level, 50);
  assert.equal(hiddenCard.levelTitle, "音乐家");
  assert.equal(hiddenCard.statusBadge, "无人值守 · 3人跟听");
  assert.equal(hiddenCard.listeningState.label, "无人值守广播");
  assert.equal(hiddenCard.listeningState.detail, "歌名已隐藏");

  // 4. 排行榜离线成员：展示离线状态与排行名次、准确经验进度
  const offlineEntry = resolveAvatarCardData(
    {
      rank: 3,
      name: "远方乐迷",
      avatar: 4,
      level: 30,
      exp: 105400,
      progress: 1000 / 3600,
      online: false,
      listening: false,
      multiplier: 0,
      mine: false,
    },
    snapshot,
  );
  assert.equal(offlineEntry.online, false);
  assert.equal(offlineEntry.rank, 3);
  assert.equal(offlineEntry.level, 30);
  assert.equal(offlineEntry.exp, 105400);
  assert.equal(offlineEntry.listeningState.kind, "offline");
  assert.equal(offlineEntry.listeningState.detail, "当前离线");
});

test("openAvatarLightbox 仅允许上传过自定义头像的用户打开大图预览，预置头像点击不触发", () => {
  const users = sampleUsers();
  const unbind = bindAvatarRoomContext(() => ({
    me: { id: "me-1", name: "阿狸", avatar: 2, avatarUrl: users[0].avatarUrl, level: 15, exp: 51200 },
    users,
    listenedMs: levelInterval * 14 + 800_000,
    expMultiplier: 2,
    currentTrack: null,
    playing: false,
    following: null,
    roomTrack: null,
  }));

  try {
    closeAvatarLightbox();
    const readLightbox = () => activeLightboxCard.value;
    // 未上传头像（仅预置头像）的用户：拒绝打开大图弹窗
    assert.equal(openAvatarLightbox({ id: "fan-1", name: "小北", avatar: 7 }), false);
    assert.equal(readLightbox(), null);

    // 已上传自定义头像的用户（即使历史消息快照未带 avatarUrl，也能从实时在线状态自动补全并打开大图）
    assert.equal(openAvatarLightbox({ id: "me-1", name: "阿狸", avatar: 2 }), true);
    const opened = readLightbox();
    assert.ok(opened);
    assert.equal(opened.name, "阿狸");
    assert.equal(opened.previewSrc, users[0].avatarUrl);

    closeAvatarLightbox();
    assert.equal(readLightbox(), null);
  } finally {
    closeAvatarLightbox();
    unbind();
  }
});

test("resolveAvatarCardData 解析用户今日最常听歌曲签名（如 X5 与我无关）并严格保护隐藏歌名隐私", () => {
  const users = sampleUsers();
  users[0].todayTopSong = {
    title: "阿冗《与我无关》【Hi-Res】",
    artist: "阿冗",
    plays: 5,
    track: {
      source: "netease",
      id: "1413585838",
      title: "与我无关",
      artist: "阿冗",
    },
  };
  users[1].todayTopSong = {
    title: "秘密曲目",
    plays: 12,
  };

  const snapshot: AvatarRoomSnapshot = {
    me: { id: "me-1", name: "阿狸", avatar: 2, level: 15, exp: 51200 },
    users,
    listenedMs: levelInterval * 14,
    expMultiplier: 2,
    currentTrack: null,
    playing: false,
    following: null,
    roomTrack: null,
  };

  // 1. 正常公开用户：自动精简书名号并携带今日播放次数与可播曲目快照
  const card = resolveAvatarCardData({ id: "me-1", name: "阿狸", avatar: 2 }, snapshot);
  assert.ok(card.todayTopSong);
  assert.equal(card.todayTopSong.title, "与我无关");
  assert.equal(card.todayTopSong.plays, 5);
  assert.equal(card.todayTopSong.track?.id, "1413585838");

  // 2. 开启 hideTitle 的其他用户：即使历史消息携带 todayTopSong，也绝不外露
  const hiddenPeerCard = resolveAvatarCardData(
    {
      id: "host-hidden",
      name: "神秘电台",
      avatar: 5,
      todayTopSong: { title: "不该泄露的歌", plays: 9 },
    },
    snapshot,
  );
  assert.equal(hiddenPeerCard.todayTopSong, null);

  // 3. 今日暂未听歌的用户：返回 null，前端自动隐藏状态气泡
  const emptyPeerCard = resolveAvatarCardData({ id: "fan-1", name: "小北", avatar: 7 }, snapshot);
  assert.equal(emptyPeerCard.todayTopSong, null);
});
