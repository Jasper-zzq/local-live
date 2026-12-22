import test from "node:test";
import { createRequire } from "node:module";
import { providers, runProvider } from "../server/providers.js";
import assert from "node:assert/strict";
import { loadRecommendedPage, loadRecommendationTags, recommendationSources } from "../src/recommendations.js";

const capabilities = ["getRecommendSheetsByTag", "getRecommendSheetTags"];
const audio = { id: "audiomack", name: "Audiomack", capabilities, configured: true };
const mao = { ...audio, id: "maoerfm", name: "猫耳 FM" };
const five = { ...audio, id: "fivesing", name: "5sing 原创" };
const sources = [mao, audio];
const first = { source: mao.id, tag: {}, page: 1 };
const sheet = { id: 42, title: "歌单" };
const signal = new AbortController().signal;

test("六家歌单目录独立于播放插件，国内直连插件排在海外音源之前，跳过不可用音源", () => {
  const input = [audio, { ...mao, configured: false }, { ...audio, loadError: "加载失败" },
    { ...audio, capabilities: ["search"] }, mao, five];
  const result = recommendationSources(input);
  assert.deepEqual(result.map(r => r.id), [
    "netease-sheet", "qq-sheet", "kuwo", "kugou", "qianqian-sheet", "bili-list",
    "fivesing", "maoerfm", "audiomack",
  ]);
  assert.deepEqual(result.slice(6), [five, mao, audio]);
  assert.equal(input[0], audio);
});

test("手动选择优先，歌单内容不依赖分类接口", async () => {
  const calls: string[] = [];
  const result = await loadRecommendedPage(sources, { ...first, source: audio.id }, signal,
    async id => { calls.push(id); return { data: [sheet] }; });
  assert.equal(result.source, audio);
  assert.deepEqual(calls, [audio.id]);
  assert.deepEqual(await loadRecommendationTags(audio, signal, async () => { throw Error("改版"); }), []);
  const tag = { id: 22, title: "分类", url_slug: "music" };
  assert.deepEqual(await loadRecommendationTags(mao, signal, async () => ({ data: [{ data: [tag] }] })), [tag]);
});

test("分类翻页失败后切换，从新音源全部歌单第一页开始", async () => {
  const calls: unknown[] = [];
  const tag = { id: 37, title: "流行" };
  const result = await loadRecommendedPage(sources, { source: audio.id, tag, page: 3 }, signal,
    async (id, method, args) => {
      calls.push([id, method, args]);
      if (id === audio.id) throw new DOMException("连接超时", "TimeoutError");
      return { data: [sheet], isEnd: false };
    });
  assert.deepEqual(calls, [[audio.id, capabilities[0], [tag, 3]], [mao.id, capabilities[0], [{}, 1]]]);
  assert.deepEqual(result, { source: mao, page: 1, tag: {}, items: [sheet], isEnd: false });
});

test("首页空数据和无效回应使用备用音源，末页空数据正常结束", async () => {
  for (const data of [null, [], [null], [{}]]) {
    const result = await loadRecommendedPage(sources, first, signal,
      async id => ({ data: id === mao.id ? data : [sheet] }));
    assert.equal(result.source, audio);
  }
  const end = await loadRecommendedPage(sources, { ...first, page: 2 }, signal, async () => ({ data: [] }));
  assert.equal(end.source, mao);
  assert.equal(end.isEnd, true);
});

test("取消请求后不再切源，所有音源都失败时每个只尝试一次", async () => {
  const controller = new AbortController();
  let attempts = 0;
  await assert.rejects(loadRecommendedPage(sources, first, controller.signal, async () => {
    attempts++;
    controller.abort();
    return { data: [sheet] };
  }), { name: "AbortError" });
  assert.equal(attempts, 1);
  const tried: string[] = [];
  await assert.rejects(loadRecommendedPage(sources, first, signal, async id => {
    tried.push(id);
    throw new Error("不可用");
  }), /猫耳 FM、Audiomack.*重试/);
  assert.deepEqual(tried, [mao.id, audio.id]);
});

test("推荐请求的 4 秒时限传给插件实际使用的 CommonJS 客户端", async t => {
  const client = createRequire(import.meta.url)("axios") as typeof import("axios").default;
  const deadline = new AbortController();
  const original = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => ms === 4000 ? deadline.signal : original(ms));
  for (const method of capabilities) {
    t.mock.method(providers.maoerfm.plugin, method, async () => {
      const response = await client.get("https://example.invalid/", {
        adapter: async config => {
          assert.equal(config.signal, deadline.signal);
          return { config, data: [], status: 200, statusText: "OK", headers: {} };
        },
      });
      return { data: response.data };
    });
    await runProvider("maoerfm", method, []);
  }
});
