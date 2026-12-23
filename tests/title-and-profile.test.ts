import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { getRequestListener } from "@hono/node-server";
import { WebSocket } from "ws";
import { compactSongTitle } from "../shared/title.js";
import { normalizeAvatarIndex, presetAvatarCount, presetAvatars } from "../shared/avatars.js";
import { levelInterval } from "../shared/listening.js";
import { app } from "../server/app.js";
import { getSession } from "../server/session.js";
import { attachRoom } from "../server/room.js";
import { login } from "./session-helper.js";

test("歌名包含《》时自动精简提取核心曲名，识别影视/专辑前缀与串烧并保留普通标题", () => {
  assert.equal(compactSongTitle("【Hi-Res无损音质】 | 《IF YOU》 - BIGBANG -"), "IF YOU");
  assert.equal(compactSongTitle("【Hi-Res·无损音质】《开不了口》-周杰伦-“就是开不了口让她知道”"), "开不了口");
  assert.equal(compactSongTitle("在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】"), "够钟");
  assert.equal(compactSongTitle("在百万豪装录音棚大声听 陶喆《爱我还是他》【Hi-res】"), "爱我还是他");
  assert.equal(compactSongTitle("何洁《你是我的风景》百万豪装录音棚大声听【Hi-res】"), "你是我的风景");
  assert.equal(compactSongTitle("薛之谦《像风一样》百万豪装录音棚大声听【Hi-res】"), "像风一样");
  assert.equal(compactSongTitle("电影《头文字D》插曲《一路向北》"), "一路向北");
  assert.equal(compactSongTitle("电视剧《繁花》主题曲《再回首》"), "再回首");
  assert.equal(compactSongTitle("周杰伦《晴天》《七里香》经典串烧"), "晴天 / 七里香");
  assert.equal(compactSongTitle("【BANG BANG BANG重低音】 BIGBANG"), "【BANG BANG BANG重低音】 BIGBANG");
  assert.equal(compactSongTitle("《   》"), "《   》");
  assert.equal(compactSongTitle(""), "");
});

test("10 款预置头像索引兼容旧存档，支持切换预置、随机头像、上传本地头像与等级排行榜查询", async (t: TestContext) => {
  assert.equal(presetAvatarCount, 10);
  assert.equal(presetAvatars.length, 10);
  assert.equal(normalizeAvatarIndex(0), 0);
  assert.equal(normalizeAvatarIndex(9), 9);
  assert.equal(normalizeAvatarIndex(37), 7);

  const server = createServer(getRequestListener(app.fetch));
  attachRoom(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const origin = `http://127.0.0.1:${addr.port}`;

  const aliceCookie = await login("阿狸");
  const bobCookie = await login("小北");

  // 初始预置头像在 0..9 范围内
  const aliceSession = getSession(aliceCookie)!;
  const bobSession = getSession(bobCookie)!;
  assert.ok(aliceSession.user.avatar >= 0 && aliceSession.user.avatar < 10);

  // 切换指定预置头像
  const setPreset = await fetch(`${origin}/api/session/avatar`, {
    method: "POST",
    headers: { origin, cookie: aliceCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ avatar: 6 }),
  });
  assert.equal(setPreset.status, 200);
  assert.deepEqual((await setPreset.json()).user, { name: "阿狸", avatar: 6 });

  // 随机更换预置头像（必定在 0..9 且与当前 6 不同）
  const setRandom = await fetch(`${origin}/api/session/avatar`, {
    method: "POST",
    headers: { origin, cookie: aliceCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ random: true }),
  });
  assert.equal(setRandom.status, 200);
  const randomUser = (await setRandom.json()).user;
  assert.ok(randomUser.avatar >= 0 && randomUser.avatar < 10 && randomUser.avatar !== 6);

  // 上传 1x1 合法 PNG 本地头像并验证鉴权读取
  const png1x1Base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const uploadRes = await fetch(`${origin}/api/session/avatar`, {
    method: "POST",
    headers: { origin, cookie: aliceCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl: `data:image/png;base64,${png1x1Base64}` }),
  });
  assert.equal(uploadRes.status, 200);
  const uploadedUser = (await uploadRes.json()).user;
  assert.match(uploadedUser.avatarUrl, /^\/api\/session\/avatar\/[a-f0-9]{16}-[a-f0-9]{20}$/);

  // 未登录不可拉取自定义头像，已登录其他成员可正常查看
  assert.equal((await fetch(`${origin}${uploadedUser.avatarUrl}`)).status, 401);
  const avatarImg = await fetch(`${origin}${uploadedUser.avatarUrl}`, {
    headers: { cookie: bobCookie },
  });
  assert.equal(avatarImg.status, 200);
  assert.equal(avatarImg.headers.get("content-type"), "image/png");

  // 伪造非图片字节被拒绝
  const fakeRes = await fetch(`${origin}/api/session/avatar`, {
    method: "POST",
    headers: { origin, cookie: aliceCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl: "data:image/png;base64,SGVsbG9Xb3JsZA==" }),
  });
  assert.equal(fakeRes.status, 400);

  // 等级排行榜排序与实时在线状态
  aliceSession.listenedMs = levelInterval * 49 + 120_000; // Lv.50 音乐家
  bobSession.listenedMs = levelInterval * 4 + 30_000; // Lv.5 音乐爱好者

  const ws = new WebSocket(`${origin.replace("http:", "ws:")}/api/room/ws`, {
    origin,
    headers: { cookie: aliceCookie },
  });
  t.after(() => ws.terminate());
  await once(ws, "message");

  const boardRes = await fetch(`${origin}/api/session/leaderboard`, {
    headers: { cookie: bobCookie },
  });
  assert.equal(boardRes.status, 200);
  const { items } = await boardRes.json();
  const aliceRow = items.find((item: any) => item.name === "阿狸");
  const bobRow = items.find((item: any) => item.name === "小北");
  assert.ok(aliceRow && bobRow);
  assert.ok(aliceRow.rank < bobRow.rank);
  assert.equal(aliceRow.level, 50);
  assert.equal(aliceRow.title, "音乐家");
  assert.equal(aliceRow.online, true);
  assert.equal(aliceRow.avatarUrl, uploadedUser.avatarUrl);
  assert.equal(bobRow.level, 5);
  assert.equal(bobRow.title, "音乐爱好者");
  assert.equal(bobRow.mine, true);
});

test("演播厅人数共振倍率、全员排行榜展示与礼物经验雨/公聊联动飘字事件", async (t: TestContext) => {
  const server = createServer(getRequestListener(app.fetch));
  attachRoom(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const origin = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `${origin.replace("http:", "ws:")}/api/room/ws`;

  const hostCookie = await login("共振房主");
  const guestCookie = await login("共振听众");
  const hostSession = getSession(hostCookie)!;
  const guestSession = getSession(guestCookie)!;
  const hostBaseMs = hostSession.listenedMs;
  const guestBaseMs = guestSession.listenedMs;

  const hostEvents: any[] = [];
  const guestEvents: any[] = [];

  const hostWs = new WebSocket(wsUrl, { origin, headers: { cookie: hostCookie } });
  const guestWs = new WebSocket(wsUrl, { origin, headers: { cookie: guestCookie } });
  t.after(() => {
    hostWs.terminate();
    guestWs.terminate();
  });

  hostWs.on("message", (raw) => hostEvents.push(JSON.parse(String(raw))));
  guestWs.on("message", (raw) => guestEvents.push(JSON.parse(String(raw))));

  await Promise.all([once(hostWs, "message"), once(guestWs, "message")]);
  const hostWelcome = hostEvents.find((e) => e.type === "welcome");
  const guestWelcome = guestEvents.find((e) => e.type === "welcome");
  assert.ok(hostWelcome && guestWelcome);

  const pubKey = `${"A".repeat(43)}=`;
  hostWs.send(JSON.stringify({ type: "key", publicKey: pubKey }));
  guestWs.send(JSON.stringify({ type: "key", publicKey: pubKey }));

  // 房主开启播放广播，听众加入演播厅
  hostWs.send(
    JSON.stringify({
      type: "publish",
      track: {
        id: "studio-track-1",
        url: "local",
        hls: false,
        title: "晴天",
        artist: "周杰伦",
        hideTitle: false,
        hideLyrics: false,
        lyrics: "",
        offset: 0,
        queue: ["晴天"],
        index: 0,
        total: 1,
        queueStart: 0,
        position: 0,
        playing: true,
      },
    }),
  );

  // 等待广播就绪后听众加入
  await new Promise((r) => setTimeout(r, 40));
  guestWs.send(JSON.stringify({ type: "join", hostId: hostWelcome.me.id }));
  await new Promise((r) => setTimeout(r, 40));

  // 验证排行榜返回所有用户以及实时演播厅共振倍率（1 位跟听 -> 房主 3.0×、听众 2.5×，共鸣 2 人）
  const boardRes = await fetch(`${origin}/api/session/leaderboard`, {
    headers: { cookie: hostCookie },
  });
  assert.equal(boardRes.status, 200);
  const { items } = await boardRes.json();
  const hostRow = items.find((item: any) => item.name === "共振房主");
  const guestRow = items.find((item: any) => item.name === "共振听众");
  assert.ok(hostRow && guestRow);
  assert.equal(hostRow.multiplier, 3);
  assert.equal(hostRow.studioPeers, 2);
  assert.equal(guestRow.multiplier, 2.5);
  assert.equal(guestRow.studioPeers, 2);

  // 公聊互动 +8 EXP，且收到 exp-gain 飘字事件
  const validChatBox = { nonce: "A".repeat(32), body: "B".repeat(32) };
  hostWs.send(
    JSON.stringify({
      type: "chat",
      boxes: {
        [hostWelcome.me.id]: validChatBox,
        [guestWelcome.me.id]: validChatBox,
      },
    }),
  );
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(hostSession.listenedMs - hostBaseMs, 8_000);
  assert.ok(
    hostEvents.some(
      (e) => e.type === "exp-gain" && e.amount === 8 && e.reason === "畅聊互动" && e.kind === "bonus",
    ),
  );

  // 全场大型场景礼物触发「召唤经验雨 (+25)」与「全场经验雨 (+15)」暴击飘字
  guestWs.send(JSON.stringify({ type: "gift", kind: "whale", targetId: null }));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(guestSession.listenedMs - guestBaseMs, 25_000);
  assert.equal(hostSession.listenedMs - hostBaseMs, 8_000 + 15_000);
  assert.ok(
    guestEvents.some(
      (e) => e.type === "exp-gain" && e.amount === 25 && e.reason === "召唤经验雨" && e.kind === "crit",
    ),
  );
  assert.ok(
    hostEvents.some(
      (e) => e.type === "exp-gain" && e.amount === 15 && e.reason === "全场经验雨" && e.kind === "crit",
    ),
  );
});

test("用户等级排行榜最多只返回并展示前 10 名，未进前 10 的用户仍可获知真实排名", async (t: TestContext) => {
  const server = createServer(getRequestListener(app.fetch));
  attachRoom(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const origin = `http://127.0.0.1:${addr.port}`;

  const cookies: string[] = [];
  for (let i = 1; i <= 12; i++) {
    const cookie = await login(`冲榜成员${i}`);
    cookies.push(cookie);
    getSession(cookie)!.listenedMs = (13 - i) * 100_000;
  }
  const tailCookie = await login("榜外萌新");
  getSession(tailCookie)!.listenedMs = 0;

  const res = await fetch(`${origin}/api/session/leaderboard`, {
    headers: { cookie: tailCookie },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 10);
  assert.deepEqual(
    body.items.map((item: any) => item.rank),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.ok(body.total >= 13);
  assert.ok(body.myRank > 10);
  assert.equal(body.items.some((item: any) => item.name === "榜外萌新"), false);
});
