import assert from "node:assert/strict";
import test from "node:test";
import { generateVAPIDKeys, generateRequestDetails } from "web-push";
import { randomBytes } from "node:crypto";
import { notifyOffline, subscription } from "../server/push.js";
import type { Session } from "../server/session.js";
import { app } from "../server/app.js";

const endpoint = "https://fcm.googleapis.com/fcm/send/test";
const keys = { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString("base64url") };
function listener(): Session {
  return { voter: Symbol(), owner: "test", listenedMs: 0, expires: Date.now() + 60000, user: { name: "测试", avatar: 2 },
    controller: new AbortController(), push: { endpoint, keys } };
}

test("推送订阅需要登录，只接受指定浏览器的 HTTPS 推送地址和有效格式的订阅", async () => {
  for (const url of ["/api/session/push", "/api/session/push?x=2"]) {
    const res = await app.request("http://localhost" + url);
    assert.equal(res.status, 401);
  }
  assert.equal(subscription({ endpoint, keys })?.endpoint, endpoint);
  assert.equal(subscription({ endpoint, keys: { ...keys, auth: "bad" } }), undefined);
  for (const url of ["http://localhost:3210/", "https://example.org/push", "http://fcm.googleapis.com/fcm/send/test",
    "https://fcm.googleapis.com:9000/fcm/send/test", "https://fcm.googleapis.com.example.org/fcm/send/test"]) {
    assert.equal(subscription({ endpoint: url, keys }), undefined);
  }
  const request = generateRequestDetails({ endpoint, keys }, "song", {
    TTL: 90, topic: "music-room", vapidDetails: { ...generateVAPIDKeys(), subject: "https://music.test:3210" },
  });
  assert.ok(request.body && request.body.length > 4);
});

test("关页推送跳过在线、已退出及过期会话，30 秒去重，失效订阅自动移除", async () => {
  const live = listener(), closed = listener(), revoked = listener(), old = listener();
  revoked.controller.abort();
  old.expires = 0;
  const all = [live, closed, revoked, old];
  let saves = 0;
  const sent: string[] = [];
  const publish = () => notifyOffline(all, new Set([live]), "song", () => saves++, async (target, kind) => {
    assert.equal(target, closed.push);
    sent.push(kind);
    throw { statusCode: 410 };
  });
  publish();
  publish();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, ["song"]);
  assert.equal(closed.push, undefined);
  assert.equal(saves, 1);
});
