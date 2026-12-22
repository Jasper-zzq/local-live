import { once } from "node:events";
import { get } from "node:https";
import { request as httpRequest } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { secureListener } from "../server/https.js";

test("HTTPS 与旧地址共用端口，HTTP 只允许迁移，缺少证书时拒绝启动", async t => {
  const dir = mkdtempSync(join(tmpdir(), "music-tls-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const make = (host = "music.test") => secureListener(host, "127.0.0.1", 3210, dir);
  assert.throws(() => make(), /ENOENT/);
  try {
    execFileSync("openssl", ["req", "-newkey", "rsa:2048", "-x509", "-nodes", "-days", "1",
      "-subj", "/CN=music.test", "-addext", "subjectAltName=DNS:music.test",
      "-keyout", "privkey.pem", "-out", "fullchain.pem"], { cwd: dir, stdio: "ignore" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return t.skip("openssl 不可用");
    throw error;
  }
  assert.throws(() => make("other.test"), /不匹配/);
  const { server, listener } = make();
  server.on("request", (_req, res) => res.end("TLS only"));
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  t.after(() => { listener.close(); });
  const addr = listener.address();
  assert.ok(addr && typeof addr !== "string");
  const port = addr.port;
  const body = await new Promise<string>((resolve, reject) => {
    get({ hostname: "127.0.0.1", port, servername: "music.test", agent: false,
      ca: readFileSync(join(dir, "fullchain.pem")) }, res => {
      let text = "";
      res.on("data", chunk => text += chunk);
      res.on("end", () => resolve(text));
    }).on("error", reject);
  });
  assert.equal(body, "TLS only");
  const request = (path: string, method = "GET") => {
    return new Promise<{ code: number; text: string }>((resolve, reject) => {
      httpRequest({ hostname: "127.0.0.1", port, method, path, headers: { Host: "127.0.0.1:3210" } }, res => {
        let text = "";
        res.on("data", chunk => text += chunk);
        res.on("end", () => resolve({ code: res.statusCode!, text }));
      }).on("error", reject).end();
    });
  };
  const backup = await request("/backup");
  assert.match(backup.text, /https:\/\/music\.test:3210\//);
  assert.match(backup.text, /导出旧歌单/);
  assert.equal((await request("/api/session", "POST")).code, 404);
  assert.equal((await request("/api/room/ws")).code, 404);
});
