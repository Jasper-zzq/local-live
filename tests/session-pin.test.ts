import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import test from "node:test";
import { app } from "../server/app.js";
import {
  getSession,
  parseAndMigrateSavedEntries,
  serializeSavedEntries,
  type SavedSession,
} from "../server/session.js";
import { testPasscode } from "./session-helper.js";

function extractSessionCookie(res: Response): string {
  const cookies = res.headers.getSetCookie().map((item) => item.split(";")[0]);
  return cookies.join("; ");
}

function jsonReq(path: string, method: string, body?: object, cookie = "") {
  return app.request(`http://localhost${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("昵称 + 房间口令 + 个人 PIN 跨不同浏览器共享同一 owner、等级经验与头像，排行榜无重复身份", async () => {
  // 浏览器 A 首次登录注册专属 PIN
  const loginA = await jsonReq("/api/session", "POST", {
    name: "跨端乐迷",
    passcode: testPasscode,
    pin: "6688",
  });
  assert.equal(loginA.status, 200);
  const bodyA = await loginA.json();
  assert.equal(bodyA.hasPin, true);
  assert.equal(bodyA.user.name, "跨端乐迷");
  const cookieA = extractSessionCookie(loginA);

  const sessionA = getSession(cookieA)!;
  sessionA.listenedMs = 36_000_000;
  const setAvatar = await jsonReq("/api/session/avatar", "POST", { avatar: 7 }, cookieA);
  assert.equal(setAvatar.status, 200);

  // 其他人在无 PIN 或错误 PIN 下无法顶号
  const noPinRes = await jsonReq("/api/session", "POST", {
    name: "跨端乐迷",
    passcode: testPasscode,
  });
  assert.equal(noPinRes.status, 401);

  const wrongPinRes = await jsonReq("/api/session", "POST", {
    name: "跨端乐迷",
    passcode: testPasscode,
    pin: "1234",
  });
  assert.equal(wrongPinRes.status, 401);

  // 浏览器 B（完全独立的空白 Cookie）输入相同昵称 + 房间口令 + 个人 PIN 登录
  const loginB = await jsonReq("/api/session", "POST", {
    name: "跨端乐迷",
    passcode: testPasscode,
    pin: "6688",
  });
  assert.equal(loginB.status, 200);
  const cookieB = extractSessionCookie(loginB);
  const sessionB = getSession(cookieB)!;

  assert.equal(sessionB.owner, sessionA.owner);
  assert.equal(sessionB.listenedMs, 36_000_000);
  assert.equal(sessionB.user.avatar, 7);

  // 排行榜中该昵称仅出现一条记录
  const boardRes = await jsonReq("/api/session/leaderboard", "GET", undefined, cookieB);
  assert.equal(boardRes.status, 200);
  const board = await boardRes.json();
  assert.equal(board.items.filter((row: { name: string }) => row.name === "跨端乐迷").length, 1);

  // 浏览器 A 退出登录不影响浏览器 B 在线状态；全部退出后在浏览器 C 仍可凭 PIN 完整找回
  assert.equal((await jsonReq("/api/session", "DELETE", undefined, cookieA)).status, 200);
  assert.equal((await jsonReq("/api/providers", "GET", undefined, cookieA)).status, 401);
  assert.equal((await jsonReq("/api/providers", "GET", undefined, cookieB)).status, 200);

  // 在浏览器 B 修改个人 PIN 与昵称
  assert.equal(
    (await jsonReq("/api/session/pin", "POST", { currentPin: "0000", newPin: "2468" }, cookieB)).status,
    401,
  );
  assert.equal(
    (await jsonReq("/api/session/pin", "POST", { currentPin: "6688", newPin: "2468" }, cookieB)).status,
    200,
  );
  assert.equal(
    (await jsonReq("/api/session/nickname", "POST", { name: "跨端大师" }, cookieB)).status,
    200,
  );

  assert.equal((await jsonReq("/api/session", "DELETE", undefined, cookieB)).status, 200);

  // 旧 PIN 已失效，新昵称 + 新 PIN 在全新浏览器 C 完整恢复同一身份与经验
  assert.equal(
    (await jsonReq("/api/session", "POST", { name: "跨端大师", passcode: testPasscode, pin: "6688" })).status,
    401,
  );
  const loginC = await jsonReq("/api/session", "POST", {
    name: "跨端大师",
    passcode: testPasscode,
    pin: "2468",
  });
  assert.equal(loginC.status, 200);
  const cookieC = extractSessionCookie(loginC);
  const sessionC = getSession(cookieC)!;
  assert.equal(sessionC.owner, sessionA.owner);
  assert.equal(sessionC.listenedMs, 36_000_000);
  assert.equal(sessionC.user.avatar, 7);
});

test("旧账号使用迁移时配置的初始 PIN，同名账号独立编号并在重启后保留", () => {
  const now = 1_700_000_000_000;
  const future = now + 86400_000;
  const customAvatar = "/api/session/avatar/0123456789abcdef-0123456789abcdef0123";

  const legacyEntries: SavedSession[] = [
    ["sid-chrome", { name: "老听众", avatar: 2 }, future, null, 36_000, "owner-chrome", "dev-chrome"],
    [
      "sid-safari",
      { name: "老听众", avatar: 5, avatarUrl: customAvatar },
      future,
      null,
      14_000,
      "owner-safari",
      "dev-safari",
    ],
  ];

  const firstLoad = parseAndMigrateSavedEntries(legacyEntries, now);
  assert.equal(firstLoad.migrated, true);
  assert.equal(firstLoad.accounts.size, 2);
  const first = firstLoad.accounts.get("owner-chrome")!;
  const second = firstLoad.accounts.get("owner-safari")!;
  assert.equal(first.user.name, "老听众");
  assert.equal(first.listenedMs, 36_000);
  assert.equal(first.user.avatarUrl, undefined);
  assert.equal(second.user.name, "老听众 (2)");
  assert.equal(second.user.avatarUrl, customAvatar);
  assert.equal(second.listenedMs, 14_000);
  assert.deepEqual(firstLoad.activeRows.map(row => row.owner), ["owner-chrome", "owner-safari"]);
  const derivedPin = scryptSync(testPasscode, first.pinSalt!, first.pinVerifier!.length);
  assert.deepEqual(derivedPin, first.pinVerifier);
  const saved = serializeSavedEntries([], firstLoad.accounts.values());
  const reloaded = parseAndMigrateSavedEntries(saved, now);
  assert.equal(reloaded.migrated, false);
  assert.deepEqual(serializeSavedEntries([], reloaded.accounts.values()), saved);
});

test("旧账号编号跳过已用昵称，保护已绑定用户和长昵称，同一账号多会话只计一次", () => {
  const name = "音".repeat(15) + "🎵长名字";
  const pin = "ab".repeat(16) + ":" + "cd".repeat(32);
  const rows: SavedSession[] = [
    [null, { name, avatar: 1 }, 0, null, 70, "a"],
    [null, { name, avatar: 2 }, 0, null, 20, "b", "device", pin],
    [null, { name: "音".repeat(15) + " (2)", avatar: 3 }, 0, null, 30, "c"],
    [null, { name, avatar: 1 }, 0, null, 50, "a"],
  ];
  const { accounts } = parseAndMigrateSavedEntries(rows);
  assert.equal(accounts.size, 3);
  assert.equal(accounts.get("a")?.user.name, "音".repeat(15) + " (3)");
  assert.equal(accounts.get("a")?.listenedMs, 70);
  assert.equal(accounts.get("b")?.user.name, name);
  assert.equal(accounts.get("c")?.user.name, "音".repeat(15) + " (2)");
});
