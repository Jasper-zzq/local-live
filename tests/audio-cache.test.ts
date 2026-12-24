import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import axios from "axios";
import { registerMedia, streamMedia } from "../server/media.js";
import {
  archiveStreamToCache,
  audioCacheEnabled,
  audioCacheKey,
  audioCacheLimitMb,
  audioCacheStats,
  clearAudioCache,
  deleteCachedAudio,
  formatCacheBytes,
  planLruEvictions,
  readCachedAudio,
  setAudioCacheBackendForTests,
  writeCachedAudio,
  type AudioCacheBackend,
  type CachedAudioMeta,
} from "../src/audio-cache.js";
import { NextTrackCache } from "../src/next-track.js";
import type { Track } from "../src/types.js";

function createMemoryBackend(options: { failFirstPut?: boolean } = {}): AudioCacheBackend {
  const metas = new Map<string, CachedAudioMeta>();
  const blobs = new Map<string, Blob>();
  let shouldFailOnce = Boolean(options.failFirstPut);

  return {
    async get(key) {
      const meta = metas.get(key);
      const blob = blobs.get(key);
      if (!meta || !blob) return undefined;
      return { meta: { ...meta }, blob };
    },
    async touch(key, now) {
      const meta = metas.get(key);
      if (meta) metas.set(key, { ...meta, lastAccessedAt: now });
    },
    async listMeta() {
      return [...metas.values()].map((m) => ({ ...m }));
    },
    async put(meta, blob, removeKeys) {
      if (shouldFailOnce) {
        shouldFailOnce = false;
        throw new Error("QuotaExceededError");
      }
      for (const k of removeKeys) {
        if (k !== meta.key) {
          metas.delete(k);
          blobs.delete(k);
        }
      }
      metas.set(meta.key, { ...meta });
      blobs.set(meta.key, blob);
    },
    async delete(keys) {
      for (const k of keys) {
        metas.delete(k);
        blobs.delete(k);
      }
    },
    async clear() {
      metas.clear();
      blobs.clear();
    },
  };
}

test("audioCacheKey 区分音质与来源，跳过纯本地文件、点歌与 HLS 流", () => {
  const online: Track = { source: "bilibili", id: "BV1xx", title: "晴天" };
  assert.equal(audioCacheKey(online, "best"), "best:bilibili:BV1xx");
  assert.equal(audioCacheKey(online, "128k"), "128k:bilibili:BV1xx");

  const webStream: Track = {
    source: "local",
    id: "ext-1",
    title: "提取直链",
    streamUrl: "https://cdn.example.com/live.mp3",
  };
  assert.equal(audioCacheKey(webStream, "best"), "stream:https://cdn.example.com/live.mp3");

  const webHls: Track = { ...webStream, hls: true };
  assert.equal(audioCacheKey(webHls, "best"), null);

  const localBlob: Track = { source: "local", id: "loc-1", title: "本地文件" };
  assert.equal(audioCacheKey(localBlob, "best"), null);
  assert.equal(
    audioCacheKey({ source: "request", id: "r1", title: "点歌", requestUrl: "/api/room/audio/1", requestHls: false }, "best"),
    null,
  );
  assert.equal(formatCacheBytes(0), "0 MB");
  assert.equal(formatCacheBytes(5.5 * 1024 * 1024), "5.5 MB");
});

test("LRU 缓存读写、命中续期、超额淘汰、配额应急回收与一键清理", async (t) => {
  const backend = createMemoryBackend();
  setAudioCacheBackendForTests(backend);
  audioCacheEnabled.value = true;
  audioCacheLimitMb.value = 500;
  t.after(() => {
    setAudioCacheBackendForTests(null);
    audioCacheEnabled.value = true;
    audioCacheLimitMb.value = 500;
  });

  const songA: Track = { source: "netease", id: "101", title: "歌曲A", artist: "歌手A" };
  const songB: Track = { source: "netease", id: "102", title: "歌曲B", artist: "歌手B" };
  const blobA = new Blob([new Uint8Array(4096)], { type: "audio/mpeg" });
  const blobB = new Blob([new Uint8Array(8192)], { type: "audio/flac" });

  assert.equal(
    await writeCachedAudio(songA, "best", blobA, { bitrate: 320000, codec: "MP3" }),
    true,
  );
  assert.equal(
    await writeCachedAudio(songB, "best", blobB, { bitrate: 960000, codec: "FLAC" }),
    true,
  );
  await setImmediate();
  assert.equal(audioCacheStats.value.count, 2);
  assert.equal(audioCacheStats.value.bytes, 12288);

  const hitA = await readCachedAudio(songA, "best");
  assert.ok(hitA);
  assert.equal(hitA.blob.size, 4096);
  assert.equal(hitA.meta.bitrate, 320000);
  assert.equal(hitA.meta.codec, "MP3");

  // 验证纯函数 LRU 规划：最久未访问的条目优先淘汰
  const evicted = planLruEvictions(
    [
      { key: "k1", title: "1", artist: "", source: "a", quality: "best", size: 60, mime: "audio/mpeg", createdAt: 1, lastAccessedAt: 10 },
      { key: "k2", title: "2", artist: "", source: "a", quality: "best", size: 60, mime: "audio/mpeg", createdAt: 2, lastAccessedAt: 50 },
      { key: "k3", title: "3", artist: "", source: "a", quality: "best", size: 60, mime: "audio/mpeg", createdAt: 3, lastAccessedAt: 20 },
    ],
    "k4",
    50,
    120,
  );
  assert.deepEqual(evicted, ["k1", "k3"]);

  await deleteCachedAudio(songA, "best");
  assert.equal(await readCachedAudio(songA, "best"), undefined);
  assert.ok(await readCachedAudio(songB, "best"));

  // 验证浏览器 QuotaExceededError 时自动紧急回收旧条目重试成功
  const quotaBackend = createMemoryBackend();
  setAudioCacheBackendForTests(quotaBackend);
  await quotaBackend.put(
    {
      key: "best:netease:old",
      title: "旧歌",
      artist: "",
      source: "netease",
      quality: "best",
      size: 2048,
      mime: "audio/mpeg",
      createdAt: 1,
      lastAccessedAt: 1,
    },
    blobA,
    [],
  );
  // 重新打开 failFirstPut 模拟新歌写入时触发配额不足
  let firstAttempt = true;
  const origPut = quotaBackend.put.bind(quotaBackend);
  quotaBackend.put = async (meta, blob, removeKeys) => {
    if (firstAttempt) {
      firstAttempt = false;
      throw new Error("QuotaExceededError");
    }
    return origPut(meta, blob, removeKeys);
  };
  assert.equal(await writeCachedAudio(songB, "best", blobB), true);
  assert.equal((await quotaBackend.listMeta()).some((m) => m.key === "best:netease:old"), false);

  await clearAudioCache();
  assert.deepEqual(audioCacheStats.value, { count: 0, bytes: 0 });
});

test("NextTrackCache 与 archiveStreamToCache 命中本地缓存后不再重复下载音频流", async (t) => {
  const backend = createMemoryBackend();
  setAudioCacheBackendForTests(backend);
  audioCacheEnabled.value = true;
  t.after(() => setAudioCacheBackendForTests(null));

  const track: Track = { source: "bilibili", id: "9527", title: "不再重下" };
  const stream = { format: "audio" as const, url: "/api/media/abcd-1234", bitrate: 256000, codec: "AAC" };
  const payload = new Uint8Array(2048).fill(7);

  let audioDownloads = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/api/play-url") {
      return Response.json(stream);
    }
    audioDownloads++;
    return new Response(payload, {
      status: 200,
      headers: {
        "Content-Type": "audio/mp4",
        "Content-Length": String(payload.byteLength),
      },
    });
  });

  // 第一次后台归档：下载 1 次并写入缓存
  const archived = await archiveStreamToCache(track, "best", stream, new AbortController().signal);
  assert.equal(archived, true);
  assert.equal(audioDownloads, 1);

  // 第二次 NextTrackCache 预加载同一首歌：直接复用本地缓存 Blob，音频下载次数保持为 1
  const nextCache = new NextTrackCache();
  nextCache.prepare(track, "best");
  await setImmediate();
  await setImmediate();
  const prepared = await nextCache.take(track, "best", new AbortController().signal);
  assert.equal(audioDownloads, 1);
  assert.equal(prepared?.file?.size, payload.byteLength);
});

test("server/media 短期流复用：首次完整转发后，后续归档与 Range 请求零上游回源", async (t) => {
  const audioBytes = Buffer.alloc(4096, 0x5a);
  let upstreamHits = 0;

  t.mock.method(axios, "get", async () => {
    upstreamHits++;
    return {
      status: 200,
      headers: {
        "content-type": "audio/mpeg",
        "content-length": String(audioBytes.length),
      },
      data: Readable.from([audioBytes]),
    };
  });

  const mediaPath = registerMedia("netease", { url: "https://cdn.example.com/song.mp3" });
  const token = mediaPath.split("/").pop()!;

  // 首次播放器取流：触发 1 次上游请求并完成内存捕获
  const res1 = await streamMedia(token);
  assert.equal(res1.status, 200);
  assert.equal(res1.headers.get("Cache-Control"), "private, max-age=3600");
  const buf1 = Buffer.from(await res1.arrayBuffer());
  assert.equal(buf1.length, audioBytes.length);
  assert.equal(upstreamHits, 1);

  // 第二次前端 IndexedDB 归档请求：直接命中 recentPayloads，不请求上游
  const res2 = await streamMedia(token, undefined, undefined, true);
  assert.equal(res2.status, 200);
  assert.equal((await res2.arrayBuffer()).byteLength, audioBytes.length);
  assert.equal(upstreamHits, 1);

  // Range 拖动请求同样直接由内存切片返回 206
  const resRange = await streamMedia(token, "bytes=100-299");
  assert.equal(resRange.status, 206);
  assert.equal(resRange.headers.get("Content-Range"), "bytes 100-299/4096");
  assert.equal((await resRange.arrayBuffer()).byteLength, 200);
  assert.equal(upstreamHits, 1);
});
