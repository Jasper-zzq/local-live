import test from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { callLrclib } from "../server/lrclib.js";

test("LRCLIB 映射、缓存、纯音乐过滤与 ID 校验", async () => {
  const original = axios.defaults.adapter;
  let requests = 0;
  axios.defaults.adapter = async (config) => {
    requests++;
    assert.match(String(config.headers["User-Agent"]), /LocalLive\/1\.0 .*Jasper-zzq\/local-live/);
    return { config, headers: {}, status: 200, statusText: "OK", data: config.url?.includes("/search?")
      ? [{ id: 12, trackName: "测试", artistName: "歌手", syncedLyrics: "[00:01]歌词" },
        { id: 13, trackName: "纯音乐", instrumental: true }]
      : { syncedLyrics: "[00:01]歌词", plainLyrics: "歌词" } };
  };
  try {
    const [results, duplicate] = await Promise.all([
      callLrclib("search", "测试"), callLrclib("search", "测试"),
    ]);
    assert.deepEqual(results, duplicate);
    assert.equal(results.isEnd, true);
    assert.equal(results.data[0].syncedLyrics, undefined);
    assert.equal(results.data.length, 1);
    assert.equal(results.data[0].source, "lrclib");
    assert.equal(results.data[0].synced, true);
    await callLrclib("search", "测试");
    assert.equal(requests, 1);
    assert.equal((await callLrclib("getLyric", 12)).rawLrc, "[00:01]歌词");
    assert.equal(requests, 1, "并发搜索、预览和关联可共用一次上游响应");
    assert.equal((await callLrclib("getLyric", 14)).rawLrc, "[00:01]歌词");
    assert.equal(requests, 2);
    await assert.rejects(callLrclib("getLyric", "../search"), /参数错误/);
    await assert.rejects(callLrclib("unknown", "test"), /参数错误/);
  } finally { axios.defaults.adapter = original; }
});

test("LRCLIB 尊重 Retry-After，不立即重试上游", async () => {
  const original = axios.defaults.adapter;
  let requests = 0;
  axios.defaults.adapter = async (config) => {
    requests++;
    throw new axios.AxiosError("limited", "ERR_BAD_REQUEST", config, undefined,
      { config, status: 429, statusText: "Too Many Requests", headers: { "retry-after": "60" }, data: {} });
  };
  try {
    await assert.rejects(callLrclib("search", "限流一"), /限流/);
    await assert.rejects(callLrclib("search", "限流二"), /限流/);
    assert.equal(requests, 1);
  } finally { axios.defaults.adapter = original; }
});
