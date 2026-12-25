import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test, type TestContext } from "node:test";
import { getRequestListener } from "@hono/node-server";
import { WebSocket } from "ws";
import { login, testPasscode } from "./session-helper.js";
import { app } from "../server/app.js";
import { getSession } from "../server/session.js";
import { levelInterval } from "../shared/listening.js";
import { attachRoom } from "../server/room.js";
import { registerMedia } from "../server/media.js";
import { createChatKeys } from "../src/chat-crypto.js";
import type { Broadcast, RoomCommand, RoomEvent } from "../shared/room.js";

async function fixture(t: TestContext) {
  const server = createServer(getRequestListener(app.fetch));
  attachRoom(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const url = origin.replace("http:", "ws:") + "/api/room/ws";
  const sockets: WebSocket[] = [];
  t.after(() => {
    for (const socket of sockets) socket.terminate();
    server.close();
  });
  async function connect(name = "听众" + sockets.length, previousCookie?: string, resumeId?: string) {
    const cookie = previousCookie || await login(name);
    const socket = new WebSocket(resumeId ? url + "?resume=" + resumeId : url, { origin, headers: { cookie } });
    sockets.push(socket);
    const events: RoomEvent[] = [];
    socket.on("message", (data) => events.push(JSON.parse(data.toString())));
    async function take<T extends RoomEvent["type"]>(type: T) {
      const signal = AbortSignal.timeout(3000);
      while (true) {
        const index = events.findIndex((event) => event.type === type);
        if (index >= 0) return events.splice(index, 1)[0] as Extract<RoomEvent, { type: T }>;
        await once(socket, "message", { signal });
      }
    }
    const { me, resume, reloadKey } = await take("welcome");
    const send = (command: RoomCommand) => socket.send(JSON.stringify(command));
    return { socket, cookie, me, resume, reloadKey, events, take, send };
  }
  return { origin, url, connect };
}

const track: Broadcast = {
  id: "one", title: "歌名甲", artist: "歌手甲", lyrics: "[ti:歌名甲]\n[00:00]第一句歌词",
  offset: 0, hls: false, url: "local", hideTitle: false, hideLyrics: false,
  position: 13, playing: true, queue: ["歌名甲", "歌名乙"], queueStart: 0, index: 0, total: 2,
};

test("改昵称只更新当前登录的所有标签页，重名自动编号，演播厅和跟听连接保持不变", async t => {
  const { connect, origin } = await fixture(t);
  const host = await connect("主持人"), listener = await connect("小北");
  const tab = await connect("", host.cookie);
  const rename = (name: string, cookie = host.cookie) => fetch(origin + "/api/session/nickname", {
    method: "POST", headers: { origin, cookie, "content-type": "application/json" },
    body: JSON.stringify({ name, id: listener.me.id }),
  });
  assert.equal((await rename("改名", "")).status, 401);
  for (const invalid of ["  ", "\u200b", "测试\n昵称", "字".repeat(21)])
    assert.equal((await rename(invalid)).status, 400);
  host.send({ type: "publish", track: { ...track, url: registerMedia("bilibili", { url: "https://example.org/a.mp3" }) } });
  while (!(await listener.take("online")).users.some(user => user.title === track.title)) { /* wait for publish */ }
  listener.send({ type: "join", hostId: host.me.id });
  await listener.take("broadcast");
  const reply = await rename(" 小北  ");
  assert.equal(reply.status, 200);
  assert.deepEqual((await reply.json()).user, { name: "小北", avatar: host.me.avatar });
  for (const peer of [listener, host, tab]) {
    let online = await peer.take("online");
    while (!online.users.some(user => user.name === "小北 (3)")) online = await peer.take("online");
    const users = online.users;
    assert.equal(users.find(u => u.id === host.me.id)?.name, "小北 (2)");
    assert.equal(users.find(u => u.id === tab.me.id)?.name, "小北 (3)");
    assert.equal(users.find(u => u.id === listener.me.id)?.name, "小北");
    assert.equal(users.find(u => u.id === listener.me.id)?.hostId, host.me.id);
  }
  host.send({ type: "clock", clock: { position: 51, playing: false } });
  assert.equal((await listener.take("clock")).clock.position, 51);
  assert.ok(listener.events.every(e => e.type !== "ended" && e.type !== "broadcast"));
  assert.equal((await (await fetch(origin + "/api/session", { headers: { cookie: host.cookie } })).json()).user.name, "小北");
});

test("听众跟听升级时全员看到新等级，只有本人收到精确时长", async t => {
  const { connect } = await fixture(t);
  const host = await connect("主持人"), listener = await connect("听众");
  const source = registerMedia("bilibili", { url: "https://example.org/level.mp3" });
  host.send({ type: "publish", track: { ...track, url: source } });
  while (!(await listener.take("online")).users.some(user => user.title === track.title)) { /* wait for publish */ }
  listener.send({ type: "join", hostId: host.me.id });
  await listener.take("broadcast");
  getSession(listener.cookie)!.listenedMs = levelInterval - 1;
  listener.send({ type: "listening", position: 13, active: true });
  listener.send({ type: "key", publicKey: createChatKeys().publicKey });
  while (!(await listener.take("online")).users.some(user => user.id === listener.me.id && user.publicKey)) { /* sample received */ }
  await new Promise(resolve => setTimeout(resolve, 10));
  listener.send({ type: "listening", position: 13.05, active: true });
  for (const peer of [host, listener]) {
    let online = await peer.take("online");
    while (!online.users.some(user => user.id === listener.me.id && user.level === 2))
      online = await peer.take("online");
    assert.ok(online.users.every(user => !("listenedMs" in user)));
    if (peer === listener) assert.ok(online.listenedMs >= levelInterval);
    else assert.equal(online.listenedMs, 0);
  }
});

test("仅接受同源房间连接，在线名单不含 IP，拒绝自己跟听和任意媒体地址", async (t) => {
  const { connect, url } = await fixture(t);
  const other = new WebSocket(url, { origin: "http://example.org" });
  const [error] = await once(other, "error");
  assert.match(error.message, /403/);
  const a = await connect("小北"), b = await connect("小南");
  assert.equal(a.me.name, "小北");
  assert.notEqual(a.me.id, b.me.id);
  assert.notEqual(a.me.name, b.me.name);
  assert.equal(a.me.ip, "127.0.0.1");
  assert.ok(Number.isInteger(a.me.avatar));
  const { users } = await b.take("online");
  assert.equal(users.length, 2);
  assert.ok(users.every((user) => !("ip" in user)));
  a.send({ type: "join", hostId: a.me.id });
  assert.match((await a.take("error")).message, /无法|没有/);
  a.send({ type: "publish", track: { ...track, url: "https://example.org/file.mp3" } });
  assert.match((await a.take("error")).message, /无法共享/);
});

test("公共消息仅转发各在线成员自己的密文，不能冒名，新加入者没有历史正文", async (t) => {
  const { connect } = await fixture(t);
  const a = await connect(), b = await connect();
  const sender = createChatKeys(), recipient = createChatKeys();
  a.send({ type: "key", publicKey: sender.publicKey });
  b.send({ type: "key", publicKey: recipient.publicKey });
  while (!(await a.take("online")).users.every((user) => user.publicKey)) { /* wait for both keys */ }
  const text = "你好，来一起听歌 🎧";
  a.socket.send(JSON.stringify({ type: "chat", text, author: b.me }));
  const boxes = {
    [a.me.id]: sender.seal(text, sender.publicKey),
    [b.me.id]: sender.seal(text, recipient.publicKey),
  };
  a.socket.send(JSON.stringify({ type: "chat", boxes, author: b.me }));
  const echo = await a.take("message");
  const received = await b.take("message");
  assert.equal(received.message.author.id, a.me.id);
  assert.deepEqual(received.box, boxes[b.me.id]);
  assert.deepEqual(echo.box, boxes[a.me.id]);
  assert.equal(JSON.stringify(received).includes(text), false);
  assert.equal(JSON.stringify(received).includes(a.me.ip), false);
  assert.equal(recipient.open(received.box, sender.publicKey), text);
  assert.equal(sender.open(echo.box, sender.publicKey), text);
  const c = await connect();
  await c.take("online");
  assert.ok(!c.events.some((event) => event.type === "message"));
});

test("在线音源同步播放、暂停、换歌及独立隐藏设置，其他听众不收到媒体和歌词", async (t) => {
  const { connect } = await fixture(t);
  const a = await connect(), b = await connect(), c = await connect();
  const url = registerMedia("bilibili", { url: "https://example.org/music.mp3" });
  const artwork = "https://i0.hdslb.com/bfs/test/cover.jpg";
  const shared = { ...track, url, artwork, hideTitle: true, index: 42, total: 103, queueStart: 41 };
  a.send({ type: "publish", track: shared });
  while (!(await b.take("online")).users.some((user) => user.title === "歌名已隐藏")) { /* await publish */ }
  b.send({ type: "join", hostId: a.me.id });
  const joined = await b.take("broadcast");
  assert.equal(joined.track?.url, url);
  assert.equal(joined.track?.playing, true);
  assert.equal(joined.track?.artwork, undefined);
  assert.ok(!JSON.stringify(joined).includes(artwork));
  assert.ok(joined.track!.position >= 13);
  assert.ok(!/歌名甲|歌手甲|歌名乙/.test(JSON.stringify(joined)));
  assert.match(joined.track!.lyrics, /第一句歌词/);
  assert.deepEqual(joined.track!.queue, []);
  assert.equal(joined.track!.total, 0);
  assert.equal(joined.track!.queueStart, 0);
  assert.equal(joined.track!.index, -1);
  a.send({ type: "clock", clock: { position: 42, playing: false } });
  assert.deepEqual((await b.take("clock")).clock, { position: 42, playing: false });
  a.send({ type: "publish", track: { ...shared, id: "two", hideTitle: false, hideLyrics: true } });
  const next = await b.take("broadcast");
  assert.equal(next.track?.id, "two");
  assert.equal(next.track?.title, "歌名甲");
  assert.equal(next.track?.artwork, artwork);
  assert.equal(next.track?.lyrics, "");
  assert.deepEqual(next.track?.queue, track.queue);
  assert.equal(next.track?.index, 42);
  assert.equal(next.track?.total, 103);
  assert.ok(!JSON.stringify(c.events).includes(url));
  assert.ok(!JSON.stringify(c.events).includes("第一句歌词"));
  assert.ok(!JSON.stringify(c.events).includes(artwork));
  a.send({ type: "publish", track: { ...shared, hideTitle: false, artwork: "https://127.0.0.1/image" } });
  assert.equal((await b.take("broadcast")).track?.artwork, undefined);
  c.send({ type: "join", hostId: b.me.id });
  await c.take("error");
  b.events.length = 0;
  b.send({ type: "leave" });
  assert.equal((await b.take("online")).users.find((user) => user.id === b.me.id)?.hostId, null);
  b.send({ type: "join", hostId: a.me.id });
  await b.take("broadcast");
  a.socket.close();
  assert.match((await b.take("ended")).reason, /离线/);
});

test("本地上传凭证一次有效，支持 Range、暂停后加入及切歌清理", async (t) => {
  const { origin, connect } = await fixture(t);
  const a = await connect(), b = await connect();
  a.send({ type: "publish", track: { ...track, playing: false } });
  const { token } = await a.take("upload");
  b.send({ type: "join", hostId: a.me.id });
  const pending = await b.take("broadcast");
  assert.equal(pending.track?.url, "");
  assert.ok(!JSON.stringify(pending).includes(token));
  const upload = (key: string) => fetch(origin + "/api/room/audio", {
    method: "PUT", body: new Uint8Array([1, 2, 3, 4, 5]),
    headers: { cookie: a.cookie, origin, Authorization: "Bearer " + key, "Content-Type": "audio/wav" },
  });
  assert.equal((await upload(b.me.id)).status, 403);
  assert.equal((await upload(token)).status, 204);
  assert.equal((await upload(token)).status, 403);
  const { track: ready } = await b.take("broadcast");
  assert.equal(ready?.position, 13);
  assert.equal(ready?.playing, false);
  const url = origin + ready!.url;
  assert.equal((await fetch(url)).status, 401);
  const read = (address: string, range?: string) => fetch(address, {
    headers: { cookie: b.cookie, ...(range ? { Range: range } : {}) },
  });
  const partial = await read(url, "bytes=2-3");
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("Content-Range"), "bytes 2-3/5");
  assert.deepEqual([...new Uint8Array(await partial.arrayBuffer())], [3, 4]);
  assert.equal((await read(url, "bytes=8-")).status, 416);
  a.send({ type: "publish", track: { ...track, hideTitle: true, hideLyrics: true } });
  assert.equal((await b.take("broadcast")).track?.url, ready?.url);
  a.send({ type: "publish", track: { ...track, id: "two" } });
  const second = await a.take("upload");
  assert.equal((await read(url)).status, 410);
  assert.equal((await upload(second.token)).status, 204);
  await b.take("broadcast");
  const lastUrl = (await b.take("broadcast")).track!.url;
  a.socket.close();
  await b.take("ended");
  assert.equal((await read(origin + lastUrl)).status, 410);
});

test("登录前拦截 API、音频和 WS，登录昵称用于房间，退出后会话立即失效", async (t) => {
  const { origin, url, connect } = await fixture(t);
  for (const path of ["providers", "media/test", "room/audio/test", "menu-lyrics", "providers/events"]) {
    assert.equal((await fetch(origin + "/api/" + path)).status, 401);
  }
  const ws = new WebSocket(url, { origin });
  const [error] = await once(ws, "error");
  assert.match(error.message, /401/);
  const enter = (name: string, passcode: string, site = origin) => fetch(origin + "/api/session", {
    method: "POST", headers: { "Content-Type": "application/json", origin: site },
    body: JSON.stringify({ name, passcode }),
  });
  assert.equal((await enter("  ", testPasscode)).status, 400);
  assert.equal((await enter("小北", "0000")).status, 401);
  assert.equal((await enter("小北", testPasscode, "https://example.org")).status, 403);
  const session = await enter("  测试  ", testPasscode);
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.name, "测试");
  const header = session.headers.get("set-cookie")!;
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=Strict/i);
  assert.match(header, /Max-Age=2592000/);
  const member = await connect("音乐爱好者");
  const headers = { cookie: member.cookie };
  const profile = (await (await fetch(origin + "/api/session", { headers })).json()).user;
  assert.equal(profile.name, member.me.name);
  assert.equal(profile.avatar, member.me.avatar);
  assert.equal((await fetch(origin + "/api/providers", { headers })).status, 200);
  const closed = once(member.socket, "close");
  assert.equal((await fetch(origin + "/api/session", { method: "DELETE", headers })).status, 200);
  assert.equal((await closed)[0], 4001);
  assert.equal((await fetch(origin + "/api/providers", { headers })).status, 401);
});

async function requestFixture(t: TestContext) {
  const { origin, connect } = await fixture(t);
  const host = await connect("主持人"), fan = await connect("点歌人"), other = await connect("旁观者");
  const sender = createChatKeys(), receiver = createChatKeys(), audience = createChatKeys();
  other.send({ type: "key", publicKey: audience.publicKey });
  host.send({ type: "key", publicKey: receiver.publicKey });
  fan.send({ type: "key", publicKey: sender.publicKey });
  const original = registerMedia("bilibili", { url: "https://example.org/original.mp3" });
  host.send({ type: "publish", track: { ...track, url: original } });
  while (!(await fan.take("online")).users.some((u) => u.id === host.me.id && u.title && u.publicKey)) { /* ready */ }
  while (!(await other.take("online")).users.every(u => u.publicKey)) { /* ready */ }
  const body = JSON.stringify({ title: "点歌的歌名", artist: "歌手", source: "测试" });
  const boxes = {
    [host.me.id]: sender.seal(body, receiver.publicKey),
    [fan.me.id]: sender.seal(body, sender.publicKey),
    [other.me.id]: sender.seal(body, audience.publicKey),
  };
  const command = { type: "request-song" as const, hostId: host.me.id, boxes, url: "local", hls: false };
  return { origin, host, fan, other, sender, receiver, audience, original, body, command, connect };
}

test("听众只能给自己的主持人点歌，全群收到各自密文，只有主持人获得点歌地址且不打断原曲", async (t) => {
  const { host, fan, other, sender, receiver, audience, original, body, command } = await requestFixture(t);
  const url = registerMedia("youtube", { url: "https://example.org/request.mp3" });
  fan.send({ ...command, url });
  assert.match((await fan.take("request-error")).message, /加入/);
  fan.send({ type: "join", hostId: host.me.id });
  assert.equal((await fan.take("broadcast")).track?.url, original);
  fan.send({ ...command, url, hostId: other.me.id });
  await fan.take("request-error");
  fan.send({ ...command, url: "https://example.org/arbitrary" });
  assert.match((await fan.take("request-error")).message, /无效/);
  fan.send({ ...command, url });
  const received = await host.take("song"), echo = await fan.take("song");
  assert.equal(received.message.author.id, fan.me.id);
  assert.equal(received.host.id, host.me.id);
  assert.equal(received.url, url);
  assert.equal(receiver.open(received.box, sender.publicKey), body);
  assert.equal(sender.open(echo.box, sender.publicKey), body);
  assert.ok(!JSON.stringify(received).includes("点歌的歌名"));
  fan.send({ ...command, url });
  assert.match((await fan.take("request-error")).message, /太快/);
  other.send({ type: "join", hostId: host.me.id });
  assert.equal((await other.take("broadcast")).track?.url, original);
  const publicCard = await other.take("song");
  assert.equal(audience.open(publicCard.box, sender.publicKey), body);
  assert.equal(publicCard.message.id, received.message.id);
  assert.equal(receiver.open(publicCard.box, sender.publicKey), null);
  assert.ok(!JSON.stringify(publicCard).includes(url) && !JSON.stringify(echo).includes(url));
  host.send({ type: "publish", track: { ...track, id: "new", url } });
  assert.equal((await fan.take("broadcast")).track?.url, url);
  assert.equal((await other.take("broadcast")).track?.url, url);
});

test("本地点歌上传完成后再发卡片，其他房主不可引用，房主离线清理音频", async (t) => {
  const { host, fan, other, origin, command } = await requestFixture(t);
  fan.send({ type: "join", hostId: host.me.id });
  await fan.take("broadcast");
  fan.send(command);
  const { token } = await fan.take("request-upload");
  assert.ok(!host.events.some((e) => e.type === "song"));
  const response = await fetch(origin + "/api/room/audio", {
    method: "PUT", body: new Uint8Array([1, 2, 3, 4]),
    headers: { cookie: fan.cookie, origin, Authorization: "Bearer " + token, "Content-Type": "audio/wav" },
  });
  assert.equal(response.status, 204);
  const { url } = await host.take("song");
  assert.match(url, /^\/api\/room\/audio\//);
  assert.equal((await other.take("song")).url, "");
  other.send({ type: "publish", track: { ...track, url } });
  await other.take("error");
  host.send({ type: "publish", track: { ...track, url } });
  assert.equal((await fan.take("broadcast")).track?.url, url);
  const read = () => fetch(origin + url, { headers: { cookie: fan.cookie } });
  assert.equal((await read()).status, 200);
  host.socket.close();
  await fan.take("ended");
  assert.equal((await read()).status, 410);
});

test("房间协议必须与连接匹配，明文连接不能使用 HTTPS 来源", async (t) => {
  const { origin, url } = await fixture(t);
  const ws = new WebSocket(url, { origin: origin.replace("http:", "https:"), headers: { cookie: await login() } });
  const [error] = await once(ws, "error");
  assert.match(error.message, /403/);
});

test("点歌投票按登录会话同步，支持改选、撤票，不接受重复票和未收到卡片的会话", async t => {
  const { host, fan, other, command, connect } = await requestFixture(t);
  fan.send({ type: "join", hostId: host.me.id });
  await fan.take("broadcast");
  const url = registerMedia("youtube", { url: "https://example.org/vote.mp3" });
  fan.send({ ...command, url });
  const { message: { id } } = await other.take("song");
  const extra = await connect("同一会话", other.cookie);
  const late = await connect("新来的人");
  late.send({ type: "vote", id, choice: "up" });
  assert.match((await late.take("error")).message, /投票/);
  other.send({ type: "vote", id, choice: "up" });
  assert.deepEqual((await host.take("votes")).votes, { up: 1, down: 0, mine: null });
  assert.deepEqual((await extra.take("votes")).votes, { up: 1, down: 0, mine: "up" });
  extra.send({ type: "vote", id, choice: "up" });
  host.send({ type: "vote", id, choice: "down" });
  assert.deepEqual((await host.take("votes")).votes, { up: 1, down: 1, mine: "down" });
  await new Promise(resolve => setTimeout(resolve, 170));
  extra.send({ type: "vote", id, choice: "down" });
  assert.deepEqual((await host.take("votes")).votes, { up: 0, down: 2, mine: "down" });
  host.send({ type: "vote", id, choice: null });
  assert.deepEqual((await host.take("votes")).votes, { up: 0, down: 1, mine: null });
  assert.ok(!late.events.some(e => e.type === "song" || e.type === "votes"));
  assert.ok(!other.events.some(e => e.type === "message"));
});

test("隐藏期间只向主持人发送点歌曲名，群成员仍可投票，恢复后同一首歌的队列重新可见", async t => {
  const { host, fan, other, sender, receiver, original, body, command } = await requestFixture(t);
  fan.send({ type: "join", hostId: host.me.id });
  assert.deepEqual((await fan.take("broadcast")).track?.queue, track.queue);
  host.send({ type: "publish", track: { ...track, url: original, hideTitle: true } });
  const hidden = (await fan.take("broadcast")).track!;
  assert.equal(hidden.url, original);
  assert.equal(hidden.hideTitle, true);
  assert.deepEqual(hidden.queue, []);
  fan.send({ ...command, url: registerMedia("youtube", { url: "https://example.org/hidden.mp3" }) });
  const privateCard = await host.take("song");
  assert.equal(receiver.open(privateCard.box, sender.publicKey), body);
  const id = privateCard.message.id;
  for (const user of [fan, other]) {
    const masked = await user.take("hidden-song");
    assert.equal(masked.message.id, id);
    assert.ok(!("box" in masked) && !("url" in masked));
    assert.ok(!user.events.some(e => e.type === "song"));
  }
  other.send({ type: "vote", id, choice: "up" });
  assert.equal((await host.take("votes")).votes.up, 1);
  host.send({ type: "publish", track: { ...track, url: original } });
  const visible = (await fan.take("broadcast")).track!;
  assert.equal(visible.url, original);
  assert.deepEqual(visible.queue, track.queue);
});

test("刷新仅允许同一登录接回断开的房间，保留跟听、时钟和隐私设置", async t => {
  const { connect } = await fixture(t);
  const host = await connect("主持人"), listener = await connect("听众");
  const url = registerMedia("bilibili", { url: "https://example.org/resume.mp3" });
  host.send({ type: "publish", track: { ...track, url, hideTitle: true, playing: false } });
  listener.send({ type: "join", hostId: host.me.id });
  assert.equal((await listener.take("broadcast")).track?.position, 13);
  const duplicate = await connect("", host.cookie, host.me.id);
  assert.notEqual(duplicate.me.id, host.me.id);
  assert.ok(!duplicate.resume);
  host.socket.close(4002);
  await once(host.socket, "close");
  const stranger = await connect("其他用户", undefined, host.me.id);
  assert.notEqual(stranger.me.id, host.me.id);
  assert.notEqual(stranger.reloadKey, host.reloadKey);
  const back = await connect("", host.cookie, host.me.id);
  assert.equal(back.me.id, host.me.id);
  assert.equal(back.reloadKey, host.reloadKey);
  assert.equal(back.resume?.source?.url, url);
  assert.equal(back.resume?.source?.playing, false);
  assert.ok(!listener.events.some(e => e.type === "ended"));
  back.send({ type: "clock", clock: { position: 46, playing: false } });
  assert.equal((await listener.take("clock")).clock.position, 46);
  listener.socket.close(4002);
  await once(listener.socket, "close");
  const fan = await connect("", listener.cookie, listener.me.id);
  assert.equal(fan.resume?.hostId, host.me.id);
  const resumed = (await fan.take("broadcast")).track;
  assert.equal(resumed?.position, 46);
  assert.deepEqual(resumed?.queue, []);
  assert.equal(resumed?.hideTitle, true);
  back.socket.close(1000);
  await fan.take("ended");
});

test("礼物在群中同步，连击复用同一事件，计数与收礼身份由服务端决定", async t => {
  const { connect } = await fixture(t);
  const a = await connect(), b = await connect(), c = await connect();
  for (const user of [a, b, c]) user.send({ type: "key", publicKey: createChatKeys().publicKey });
  while (!(await a.take("online")).users.every(u => !!u.publicKey)) { /* wait for registration */ }
  const gift = { type: "gift", kind: "rocket", targetId: b.me.id } as const;
  a.send({ ...gift, targetId: a.me.id });
  assert.match((await a.take("error")).message, /在线成员/);
  a.socket.send(JSON.stringify({ ...gift, kind: "../file" }));
  a.socket.send(JSON.stringify({ ...gift, count: 900, author: c.me }));
  const first = (await c.take("gift")).message;
  assert.equal(first.author.id, a.me.id);
  assert.equal(first.gift.kind, "rocket");
  assert.equal(first.gift.count, 1);
  assert.equal(first.gift.recipient?.id, b.me.id);
  assert.equal((await b.take("gift")).message.id, first.id);
  assert.equal((await a.take("gift")).message.id, first.id);
  await new Promise(resolve => setTimeout(resolve, 80));
  a.send(gift);
  for (const user of [a, b, c]) {
    const hit = (await user.take("gift")).message;
    assert.equal(hit.id, first.id);
    assert.equal(hit.gift.count, 2);
  }
  await new Promise(resolve => setTimeout(resolve, 460));
  a.send({ ...gift, kind: "phoenix", targetId: null });
  const other = (await c.take("gift")).message;
  assert.notEqual(other.id, first.id);
  assert.equal(other.gift.kind, "phoenix");
  assert.equal(other.gift.count, 1);
  assert.equal(other.gift.recipient, null);
});

test("独立演播厅忽略设备暂停和元数据回写，只有主持人的明确操作能改变时钟", async t => {
  const { connect } = await fixture(t);
  const host = await connect(), fan = await connect();
  const url = registerMedia("youtube", { url: "https://example.org/studio.mp3" });
  const studio = { slot: "first", duration: 240, unattended: false };
  host.send({ type: "publish", studio, track: { ...track, url } });
  await host.take("studio-clock");
  fan.send({ type: "join", hostId: host.me.id });
  await fan.take("broadcast");
  host.send({ type: "clock", clock: { position: 0, playing: false } });
  fan.send({ type: "studio-control", id: track.id, action: "pause" });
  host.send({ type: "publish", studio, track: { ...track, url, hideTitle: true, playing: false, position: 0 } });
  const current = (await fan.take("broadcast")).track!;
  assert.equal(current.playing, true);
  assert.ok(current.position >= track.position);
  host.send({ type: "studio-control", id: track.id, action: "pause" });
  const paused = (await fan.take("clock")).clock;
  assert.equal(paused.playing, false);
  assert.ok(paused.position >= track.position);
  host.send({ type: "studio-control", id: track.id, action: "seek", position: 55 });
  assert.deepEqual((await fan.take("clock")).clock, { position: 55, playing: false });
  host.send({ type: "studio-control", id: track.id, action: "play" });
  assert.equal((await fan.take("clock")).clock.playing, true);
});

test("主持人离线后依次播放预存本地音频和按需解析的在线歌曲，原会话可重新接管", async t => {
  const { providers } = await import("../server/providers.js");
  let calls = 0;
  t.mock.method(providers.youtube.plugin, "getMediaSource", async () => {
    calls++;
    return { url: "https://example.org/remote.mp3" };
  });
  const { connect, origin } = await fixture(t);
  const host = await connect(), fan = await connect();
  const url = registerMedia("youtube", { url: "https://example.org/start.mp3" });
  const studio = { slot: "first", duration: 120, unattended: true };
  host.send({ type: "publish", studio, track: { ...track, url, hideTitle: true, hideLyrics: true } });
  await host.take("studio-clock");
  host.send({ type: "studio-queue", id: track.id, plan: {
    items: [
      { slot: "second", title: "本地曲目", artist: "", duration: 0 },
      { slot: "third", title: "在线曲目", artist: "", duration: 180, online: { source: "youtube", item: { id: "third" } } },
    ], quality: "best", mode: "sequence", cursor: -1,
  } });
  const { token, slot } = await host.take("studio-upload");
  host.send({ type: "studio-file", slot, token, duration: 0.7 });
  const put = await fetch(origin + "/api/room/audio", {
    method: "PUT", body: new Uint8Array([1, 2, 3, 4]),
    headers: { cookie: host.cookie, origin, Authorization: "Bearer " + token, "Content-Type": "audio/wav" },
  });
  assert.equal(put.status, 204);
  while (!(await host.take("studio-status")).ready) { /* upload acknowledged */ }
  fan.send({ type: "join", hostId: host.me.id });
  await fan.take("broadcast");
  host.send({ type: "studio-control", action: "seek", position: 119.7, id: track.id });
  host.socket.close(4002);
  await once(host.socket, "close");
  const local = (await fan.take("broadcast")).track!;
  assert.match(local.url, /^\/api\/room\/audio\//);
  assert.equal(local.title, "歌名已隐藏");
  assert.deepEqual(local.queue, []);
  assert.equal(calls, 0);
  const remote = (await fan.take("broadcast")).track!;
  assert.match(remote.url, /^\/api\/media\//);
  assert.equal(calls, 1);
  assert.deepEqual(remote.queue, []);
  const back = await connect("主人", host.cookie);
  assert.equal(back.me.id, host.me.id);
  assert.equal(back.resume?.studio?.source.id, remote.id);
  assert.equal(back.resume?.studio?.slot, "third");
  assert.equal(back.resume?.studio?.hideTitle, true);
  const read = () => fetch(origin + local.url, { headers: { cookie: fan.cookie } });
  assert.equal((await read()).status, 200);
  await fetch(origin + "/api/session", { method: "DELETE", headers: { cookie: host.cookie } });
  await fan.take("ended");
  assert.equal((await read()).status, 410);
});

test("无人值守从最后一位听众离开开始计时，10 分钟后释放演播厅与本地文件", async t => {
  const realNow = Date.now;
  let jump = 0;
  t.mock.method(Date, "now", () => realNow() + jump);
  const { connect, origin } = await fixture(t);
  const host = await connect(), fan = await connect();
  host.send({ type: "publish", studio: { slot: "single", duration: 5000, unattended: true }, track });
  const { token } = await host.take("upload");
  const put = await fetch(origin + "/api/room/audio", {
    method: "PUT", body: new Uint8Array([1, 2]),
    headers: { cookie: host.cookie, origin, Authorization: "Bearer " + token, "Content-Type": "audio/wav" },
  });
  assert.equal(put.status, 204);
  fan.send({ type: "join", hostId: host.me.id });
  const url = (await fan.take("broadcast")).track!.url;
  host.socket.close();
  while (!(await fan.take("online")).users.some(user => user.unattended)) { /* wait for detachment */ }
  jump += 660000;
  await new Promise(resolve => setTimeout(resolve, 260));
  const read = () => fetch(origin + url, { headers: { cookie: fan.cookie } });
  assert.equal((await read()).status, 200);
  fan.events.length = 0;
  fan.send({ type: "leave" });
  await fan.take("online");
  jump += 601000;
  assert.equal((await fan.take("online")).users.length, 1);
  assert.equal((await read()).status, 410);
});

test("关闭浏览器或标签页后立即重进（无 resume 参数）清理旧暂留连接，不会变成 科学家 (2)", async t => {
  const { connect } = await fixture(t);
  const first = await connect("科学家");
  assert.equal(first.me.name, "科学家");
  await first.take("online");

  // 模拟关闭浏览器或标签页（触发 pagehide 4002 / 1001 暂留 20s reloadGrace，且客户端 sessionStorage 清空无 resumeId）
  const closed = once(first.socket, "close");
  first.socket.close(4002);
  await closed;

  // 立即重新打开浏览器连接（不带 resumeId）
  const reopened = await connect("科学家", first.cookie);
  assert.equal(reopened.me.name, "科学家");
  const online = await reopened.take("online");
  assert.deepEqual(
    online.users.map((u) => u.name),
    ["科学家"],
  );

  // 同时打开第二个标签页时，第二个标签页为 科学家 (2)，关闭第一个标签页后第二个标签页自动恢复为 科学家
  const secondTab = await connect("科学家", reopened.cookie);
  assert.equal(secondTab.me.name, "科学家 (2)");
  await secondTab.take("online");

  reopened.socket.close(1000);
  let afterClose = await secondTab.take("online");
  while (afterClose.users.length !== 1) {
    afterClose = await secondTab.take("online");
  }
  assert.equal(afterClose.users[0].name, "科学家");
});

test("聊天室支持上传截图并通过端到端加密转发最多 4 张图片与长配文", async t => {
  const { connect, origin } = await fixture(t);
  const alice = await connect("爱丽丝");
  const bob = await connect("鲍勃");
  const aliceKeys = createChatKeys();
  const bobKeys = createChatKeys();

  alice.send({ type: "key", publicKey: aliceKeys.publicKey });
  bob.send({ type: "key", publicKey: bobKeys.publicKey });
  while (!(await alice.take("online")).users.every((user) => user.publicKey)) {
    /* wait for both keys */
  }

  const pngBytes = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89,
  ]);
  const up = await fetch(origin + "/api/room/image", {
    method: "POST",
    headers: { cookie: alice.cookie, "content-type": "image/png" },
    body: pngBytes,
  });
  assert.equal(up.status, 200);
  const { url } = (await up.json()) as { url: string };

  const images = [
    { url, width: 1920, height: 1080 },
    { url, width: 1170, height: 2532 },
    { url, width: 800, height: 600 },
    { url, width: 640, height: 640 },
  ];
  const caption = "@鲍勃 " + "这张歌单截图太好看了！".repeat(25);
  alice.send({
    type: "chat",
    boxes: {
      [alice.me.id]: aliceKeys.sealRich({ text: caption, images }, aliceKeys.publicKey),
      [bob.me.id]: aliceKeys.sealRich({ text: caption, images }, bobKeys.publicKey),
    },
  });

  const delivered = await bob.take("message");
  assert.equal(delivered.message.author.id, alice.me.id);
  const opened = bobKeys.openRich(delivered.box, aliceKeys.publicKey);
  assert.deepEqual(opened, { text: caption, images });

  const imgRes = await fetch(origin + url, { headers: { cookie: bob.cookie } });
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get("content-type"), "image/png");
});

test("房主同步自定义背景与壁纸给在线成员，并自动剥离伪造外链壁纸地址", async t => {
  const { connect, origin } = await fixture(t);
  const hostA = await connect("房主A");
  const listenerB = await connect("听众B");
  await hostA.take("online");
  await listenerB.take("online");

  const pngBytes = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  ]);
  const wpRes = await fetch(origin + "/api/room/wallpaper", {
    method: "PUT",
    headers: { cookie: hostA.cookie, "content-type": "image/png" },
    body: pngBytes,
  });
  assert.equal(wpRes.status, 200);
  const { url: wpUrl } = (await wpRes.json()) as { url: string };

  // Forged external URL must be stripped so listener IPs never leak
  hostA.send({
    type: "backdrop",
    backdrop: {
      theme: "custom",
      accent: "#FF5C7C",
      canvasColor: "#2A1724",
      mode: "dark",
      glassOpacity: 62,
      wallpaperMode: "original",
      blurAmount: 48,
      dimAmount: 22,
      wallpaperUrl: "https://evil.example/spy.png",
    },
  });
  const forgedOnline = await listenerB.take("online");
  const forgedHost = forgedOnline.users.find((u) => u.id === hostA.me.id);
  assert.equal(forgedHost?.backdrop?.accent, "#ff5c7c");
  assert.equal(forgedHost?.backdrop?.wallpaperUrl, undefined);

  // Valid uploaded room wallpaper URL is preserved and readable by followers
  hostA.send({
    type: "backdrop",
    backdrop: {
      theme: "custom",
      accent: "#8b5cf6",
      canvasColor: "#1d1830",
      mode: "dark",
      glassOpacity: 68,
      wallpaperMode: "blur",
      blurAmount: 60,
      dimAmount: 26,
      wallpaperUrl: wpUrl,
    },
  });
  const validOnline = await listenerB.take("online");
  const liveHost = validOnline.users.find((u) => u.id === hostA.me.id);
  assert.equal(liveHost?.backdrop?.wallpaperUrl, wpUrl);
  assert.equal(liveHost?.backdrop?.wallpaperMode, "blur");

  const readByFollower = await fetch(origin + wpUrl, { headers: { cookie: listenerB.cookie } });
  assert.equal(readByFollower.status, 200);
});
