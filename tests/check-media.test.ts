import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { authenticatedRequest } from "./session-helper.js";
import { providers } from "../server/providers.js";
import { checkMedia } from "../server/check-media.js";
import { registerMedia } from "../server/media.js";

test("收藏检查读取音频首块、HLS首分片与密钥，拒绝失效和伪音频", async () => {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    const path = req.url!; requests.push(path);
    assert.equal(req.headers.referer, "https://example.com/");
    if (path === "/deny") { res.writeHead(403); res.end(); return; }
    if (path === "/html") { res.setHeader("Content-Type", "audio/mpeg"); res.end("<html>login required</html>"); return; }
    if (path === "/master") { res.setHeader("Content-Type", "application/vnd.apple.mpegurl"); res.end('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=128000\n/index'); return; }
    if (path === "/index") { res.setHeader("Content-Type", "application/vnd.apple.mpegurl"); res.end('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="/key"\n#EXTINF:10,\n/segment'); return; }
    if (path === "/protected") { res.setHeader("Content-Type", "application/vnd.apple.mpegurl"); res.end('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,KEYFORMAT="com.apple.streamingkeydelivery",URI="skd://x"\n/segment'); return; }
    res.setHeader("Content-Type", path === "/key" ? "application/octet-stream" : "audio/mpeg");
    res.end(path === "/empty" ? "" : Buffer.from([0xff, 0xfb, 0x90, 0, 1, 2, 3, 4]));
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const original = providers.bilibili.plugin.getMediaSource;
  const port = (server.address() as any).port;
  let path = "/audio";
  providers.bilibili.plugin.getMediaSource = async () => ({ url: `http://127.0.0.1:${port}${path}`, headers: { Referer: "https://example.com/" } });
  const check = () => authenticatedRequest("http://localhost/api/check-track", { method: "POST", body: JSON.stringify({ source: "bilibili", item: { id: "1" }, quality: "320k" }) });
  try {
    assert.equal((await check()).status, 200);
    path = "/master";
    assert.equal((await check()).status, 200);
    assert.ok(requests.includes("/index") && requests.includes("/segment") && requests.includes("/key"));
    for (const invalid of ["/deny", "/html", "/empty", "/protected"]) {
      path = invalid;
      assert.equal((await check()).status, 502, invalid);
    }
    const aborted = new AbortController(); aborted.abort();
    const media = registerMedia("bilibili", { url: `http://127.0.0.1:${port}/audio` });
    await assert.rejects(checkMedia(media, aborted.signal));
    await assert.rejects(checkMedia("https://example.com", AbortSignal.timeout(100)), /地址无效/);
  } finally {
    providers.bilibili.plugin.getMediaSource = original;
    server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
