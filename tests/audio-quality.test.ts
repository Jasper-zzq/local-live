import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import { authenticatedRequest } from "./session-helper.js";
import { emptyLibrary, validateLibrary } from "../src/library.js";
import { qualityLabel, type StreamDetails, type AudioChoice } from "../shared/audio-quality.js";
import { registerChoices } from "../server/audio-sources.js";

async function resolve(source: string, item: object = { id: "x", cid: 3 }) {
  const res = await authenticatedRequest("http://localhost/api/play-url", {
    method: "POST", body: JSON.stringify({ source, item, quality: "best" }),
  });
  const result = await res.json();
  assert.equal(res.status, 200, JSON.stringify(result));
  return result as StreamDetails & AudioChoice;
}

test("新用户和旧 320k 偏好升级为最高可用，保留省流量", () => {
  const lib = emptyLibrary();
  assert.equal(lib.quality, "best");
  assert.equal(validateLibrary({ ...lib, quality: "320k" }).quality, "best");
  assert.equal(validateLibrary({ ...lib, quality: "128k" }).quality, "128k");
  assert.equal(qualityLabel({}), "音质未知");
  assert.equal(qualityLabel({ codec: "Opus" }), "码率未知 · Opus");
});

test("六个音源遵守各自的最高可用档位，去重、过滤纯视频，码率只取音轨", async () => {
  const axios = createRequire(import.meta.url)("axios").default;
  const original = axios.defaults.adapter;
  const low = "https://example.com/low", high = "https://example.com/high";
  let calls = 0;
  let data: unknown;
  axios.defaults.adapter = async () => { calls++; return { status: 200, data, headers: {} }; };
  try {
    data = { data: { dash: { audio: [
      { baseUrl: low, bandwidth: 64000, codecs: "mp4a.40.2" },
      { baseUrl: high, bandwidth: 191900, codecs: "mp4a.40.2" },
      { baseUrl: low, bandwidth: 64000, codecs: "mp4a.40.2" },
    ] } } };
    const bili = await resolve("bilibili");
    assert.equal(qualityLabel(bili), "192 kbps · AAC");
    assert.equal(bili.fallbacks.length, 1);
    assert.equal(bili.fallbacks[0].bitrate, 64000);
    assert.equal(calls, 1);
    assert.ok(!JSON.stringify(bili).includes("example.com"));
    const shared = await authenticatedRequest("http://localhost" + bili.url + "/info");
    assert.deepEqual((await shared.json()).fallbacks, bili.fallbacks);
    data = { streamingData: {
      formats: [{ url: low, mimeType: 'video/mp4; codecs="avc1, mp4a.40.2"', audioSampleRate: "44100", bitrate: 5000000 }],
      adaptiveFormats: [
        { url: "https://example.com/video", mimeType: "video/mp4", bitrate: 7000000 },
        { url: high, mimeType: 'audio/webm; codecs="opus"', averageBitrate: 159990 },
      ],
    } };
    const yt = await resolve("youtube");
    assert.equal(qualityLabel(yt), "160 kbps · Opus");
    assert.equal(yt.fallbacks.length, 1);
    assert.equal(qualityLabel(yt.fallbacks[0]), "码率未知 · AAC");
    data = { info: { sound: { soundurl: high, soundurl_128: low } } };
    assert.equal((await resolve("maoerfm")).fallbacks.length, 1);
    data = { signedUrl: high };
    assert.equal((await resolve("audiomack")).fallbacks.length, 0);
    const ks = await resolve("kuaishou", { manifest: { adaptationSet: [{ representation: [
      { url: low, avgBitrate: 300000 }, { url: high, audioCodec: "aac", audioBitrate: 144000 },
    ] }] } });
    assert.equal(ks.bitrate, 144000);
    assert.equal(ks.fallbacks[0].bitrate, undefined);
    const mv = await resolve("yinyuetai", { urls: [
      { url: low, streamType: 5 }, { url: high + ".m3u8", streamType: 1 },
    ] });
    assert.equal(mv.format, "hls");
    assert.equal(mv.fallbacks[0].format, "audio");
    assert.equal((await resolve("yinyuetai", { urls: [{ url: low, streamType: 5 }] })).format, "audio");
  } finally { axios.defaults.adapter = original; }
});

test("通过正在转发的 WAV 检测真实音质，不修改音频内容，不额外访问上游", async () => {
  const wav = Buffer.alloc(44 + 160000);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  let hits = 0;
  const server = createServer((req, res) => {
    hits++;
    res.writeHead(200, { "content-type": "audio/wav", "content-length": wav.length });
    res.end(wav);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const port = (server.address() as { port: number }).port;
    const stream = registerChoices("audiomack", { url: "http://127.0.0.1:" + port + "/audio" });
    const url = "http://localhost" + stream.url;
    const response = await authenticatedRequest(url);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), wav);
    const info = await authenticatedRequest(url + "/info");
    assert.equal(qualityLabel(await info.json()), "128 kbps · PCM");
    assert.equal(hits, 1);
  } finally { server.closeAllConnections(); server.close(); }
});
