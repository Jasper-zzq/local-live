import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("混合歌单只有传完才公开，按登录身份撤回，重新登录仍有等级与管理权", async t => {
  const dir = mkdtempSync(join(tmpdir(), "music-playlist-"));
  process.env.MUSIC_PLAYLIST_DIR = dir;
  t.after(() => {
    delete process.env.MUSIC_PLAYLIST_DIR;
    rmSync(dir, { recursive: true, force: true });
  });
  const { app } = await import("../server/app.js");
  const { login, testPasscode } = await import("./session-helper.js");
  const { getSession } = await import("../server/session.js");
  const { isRegisteredMedia } = await import("../server/media.js");
  const endpoint = "/api/shared-playlists";
  const request = (path: string, cookie = "", method = "GET", data?: object) => app.request(path, {
    method, headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(data),
  });
  const enter = async (name: string, profile = "") => {
    const response = await request("/api/session", profile, "POST", { name, passcode: testPasscode });
    assert.equal(response.status, 200);
    return response.headers.getSetCookie().map(cookie => cookie.split(";")[0]);
  };
  const [owner, device] = await enter("小南");
  const other = await login("小南");
  assert.ok(device.includes("_profile="));
  assert.equal((await request(endpoint)).status, 401);
  assert.equal((await request(endpoint, owner, "POST", { name: "空", tracks: [] })).status, 400);
  const create = await request(endpoint, owner, "POST", { name: "通勤", tracks: [
    { source: "netease", title: "在线音乐", id: 9, url: "private", headers: { token: "private" }, artwork: "http://localhost/cover" },
    { source: "local", title: "本地", id: "private", size: 6, lyrics: "private" },
  ] });
  assert.equal(create.status, 201);
  const { id } = await create.json();
  const path = endpoint + "/" + id;
  const upload = (cookie: string, type = "audio/mpeg") => app.request(path + "/audio/1", {
    method: "PUT", headers: { cookie, "Content-Type": type, "Content-Length": "6" }, body: "abcdef",
  });
  assert.deepEqual(await (await request(endpoint, other)).json(), []);
  assert.equal((await request(path, other)).status, 404);
  assert.equal((await upload(other)).status, 404);
  assert.equal((await upload(owner, "text/html")).status, 415);
  assert.equal((await upload(owner)).status, 204);
  const detail = await (await request(path, other)).json();
  assert.equal(detail.mine, false);
  assert.equal(detail.count, 2);
  assert.equal(JSON.stringify(detail).includes("private"), false);
  assert.equal(JSON.stringify(detail).includes("localhost"), false);
  assert.equal((await request(path, other, "DELETE")).status, 403);
  assert.equal((await request(path, other, "PATCH", { name: "篡改" })).status, 403);
  const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  assert.equal((await request(path, owner, "PATCH", { name: "   " })).status, 400);
  assert.equal((await request(path, owner, "PATCH", { cover: "https://evil.example/track.png" })).status, 400);
  const patched = await request(path, owner, "PATCH", { name: "晚风通勤精选", cover: tinyPng });
  assert.equal(patched.status, 200);
  const patchedBody = await patched.json();
  assert.equal(patchedBody.name, "晚风通勤精选");
  assert.equal(patchedBody.cover, tinyPng);
  const listedAfterPatch = await (await request(endpoint, other)).json();
  assert.equal(listedAfterPatch[0].name, "晚风通勤精选");
  assert.equal(listedAfterPatch[0].cover, tinyPng);
  const resetCover = await request(path, owner, "PATCH", { cover: "" });
  assert.equal(resetCover.status, 200);
  assert.equal((await resetCover.json()).cover, undefined);
  const item = detail.tracks[1];
  const play = () => request("/api/play-url", other, "POST", { source: item.source, item });
  const { url } = await (await play()).json();
  assert.ok(isRegisteredMedia(url));
  const read = (range: string) => app.request(url, { headers: { cookie: other, range } });
  assert.equal((await request(url)).status, 401);
  assert.equal(await (await request(url, other)).text(), "abcdef");
  const part = await read("bytes=1-3");
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 1-3/6");
  assert.equal(await part.text(), "bcd");
  assert.equal(await (await read("bytes=-2")).text(), "ef");
  assert.equal((await read("bytes=6-")).status, 416);

  getSession(owner)!.listenedMs = 7200000;
  assert.equal((await request("/api/session/nickname", owner, "POST", { name: "新昵称" })).status, 200);
  assert.equal((await (await request(path, other)).json()).author, "新昵称");
  await request("/api/session", owner, "DELETE");
  assert.equal((await request(path, owner)).status, 401);
  assert.equal((await request(path, device)).status, 401);
  const [different] = await enter("小南", device);
  assert.equal(getSession(different)?.listenedMs, 0);
  assert.equal((await request(path, different, "DELETE")).status, 403);
  await request("/api/session", different, "DELETE");
  const [back] = await enter("新昵称", device);
  assert.equal(getSession(back)?.listenedMs, 7200000);
  assert.equal((await (await request(path, back)).json()).mine, true);
  assert.equal((await request(path, back, "DELETE")).status, 200);
  assert.equal((await request(path, other)).status, 404);
  assert.equal((await play()).status, 410);
  assert.equal((await read("bytes=0-")).status, 410);
  assert.equal(isRegisteredMedia(url), false);
});
