import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { NextTrackCache } from "../src/next-track.js";

const track = { source: "bilibili", id: 123, title: "夜航" };
const stream = { format: "audio", url: "/api/media/ab-cd" };
const signal = new AbortController().signal;

test("同一首、同一音质只准备一次，切歌可直接使用内存里的音频", async t => {
  const cache = new NextTrackCache();
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    urls.push(url);
    if (url === "/api/play-url") {
      assert.equal(JSON.parse(String(options.body)).preload, true);
      return Response.json(stream);
    }
    return new Response("audio", { headers: { "Content-Type": "audio/mpeg", "Content-Length": "5" } });
  });
  cache.prepare(track, "best");
  cache.prepare({ ...track }, "best");
  await setImmediate();
  assert.equal(cache.take(track, "128k", signal), undefined);
  const result = await cache.take(track, "best", signal);
  assert.deepEqual(urls, ["/api/play-url", stream.url]);
  assert.deepEqual(result?.stream, stream);
  assert.equal(await result?.file?.text(), "audio");
  assert.equal(cache.take(track, "best", signal), undefined);
});

test("提前切歌能立即拿到已解析的地址，取消未完成的下载和旧队列的请求", async t => {
  const cache = new NextTrackCache();
  const requests: AbortSignal[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "/api/play-url") return Response.json(stream);
    const request = options.signal!;
    requests.push(request);
    return new Promise<Response>((_, reject) => request.addEventListener("abort", () => reject(request.reason)));
  });
  cache.prepare(track, "best");
  await setImmediate();
  cache.prepare(track, "128k");
  await setImmediate();
  assert.ok(requests[0].aborted);
  const result = await cache.take(track, "128k", signal);
  assert.deepEqual(result, { stream });
  assert.ok(requests[1].aborted);
  cache.prepare(track, "best");
  await setImmediate();
  cache.clear();
  assert.ok(requests[2].aborted);
  assert.equal(cache.take(track, "best", signal), undefined);
});

test("分段流与过大音频只复用地址，失败的预请求不妨碍正常播放", async t => {
  const cache = new NextTrackCache();
  let format = "hls", downloads = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/api/play-url") return format ? Response.json({ ...stream, format }) : Response.error();
    downloads++;
    return new Response("large", { headers: { "Content-Length": "18000000" } });
  });
  cache.prepare(track, "best");
  await setImmediate();
  assert.equal((await cache.take(track, "best", signal))?.stream?.format, "hls");
  assert.equal(downloads, 0);
  format = "audio";
  cache.prepare(track, "best");
  await setImmediate();
  const result = await cache.take(track, "best", signal);
  assert.equal(downloads, 1);
  assert.equal(result?.file, undefined);
  assert.deepEqual(result?.stream, stream);
  format = "";
  cache.prepare(track, "best");
  assert.equal(await cache.take(track, "best", signal), undefined);
});
