import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveLyrics,
  lyricQuery,
  scoreCandidate,
  normalizeLyric,
  parseLyric,
} from "../src/lyric-matching.js";
import { defaultLyricSources } from "../shared/lyric-sources.js";
import { providers } from "../server/providers.js";
const track = {
  source: "bilibili",
  id: "test",
  title: "示例歌曲",
  artist: "示例歌手",
};
const candidate = {
  id: "https://example.com/lyric/1",
  title: "示例歌曲",
  artist: "示例歌手",
};
const raw = "[00:01.00]测试第一行\n[00:05.00]测试第二行";

test("原音源有歌词时不请求外部歌词源", async () => {
  const calls: string[] = [];
  const result = await resolveLyrics(track, async (source, method) => {
    calls.push(`${source}:${method}`);
    return { rawLrc: raw };
  });
  assert.deepEqual(calls, ["bilibili:getLyric"]);
  assert.equal(result.raw, raw);
  assert.equal(result.source, "bilibili");
});
test("原音源失败后并行搜索默认歌词源，单源失败不阻塞自动匹配", async () => {
  const started: string[] = [];
  const releases = new Map<string, () => void>();
  const pending = resolveLyrics(track, async (source, method) => {
    if (source === "bilibili") throw new Error("没有原生歌词");
    if (method === "search") {
      started.push(source);
      await new Promise<void>((resolve) => releases.set(source, resolve));
      if (source === "geciwang") throw new Error("上游失败");
      return { data: [candidate] };
    }
    return { rawLrc: raw };
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started.sort(), [...defaultLyricSources].sort());
  releases.forEach((release) => release());
  const result = await pending;
  assert.ok(result.source !== "geciwang" && defaultLyricSources.includes(result.source));
  assert.equal(result.raw, raw);
  assert.equal(result.failures.length, 1);
});
test("空歌词进入补全，但同名不同歌手、翻唱和现场版不自动套用", async () => {
  assert.equal(
    scoreCandidate(track, { ...candidate, source: "geciwang" }).exactMatch,
    true,
  );
  assert.equal(
    scoreCandidate(track, {
      ...candidate,
      artist: "其他歌手",
      source: "geciwang",
    }).exactMatch,
    false,
  );
  assert.equal(
    scoreCandidate(
      { ...track, title: "示例歌曲 (Live)" },
      { ...candidate, source: "geciwang" },
    ).exactMatch,
    false,
  );
  assert.equal(
    scoreCandidate(
      { ...track, title: "示例歌曲 (Cover)" },
      { ...candidate, source: "geciwang" },
    ).exactMatch,
    false,
  );
  assert.equal(
    scoreCandidate(
      { ...track, artist: "本地音频" },
      { ...candidate, source: "geciwang" },
    ).exactMatch,
    false,
  );
  let gets = 0;
  const result = await resolveLyrics(track, async (source, method) => {
    if (source === "bilibili") return { rawLrc: "暂无歌词" };
    if (method === "search")
      return { data: [{ ...candidate, artist: "其他歌手" }] };
    gets++;
    return { rawLrc: raw };
  });
  assert.equal(gets, 0);
  assert.equal(result.raw, "");
  assert.equal(result.candidates.length, defaultLyricSources.length);
});
test("手动搜索只列出候选，不自动替换现有歌词", async () => {
  let gets = 0;
  const result = await resolveLyrics(
    track,
    async (_source, method) => {
      if (method === "search") return { data: [candidate] };
      gets++;
      return { rawLrc: raw };
    },
    { native: false, autoChoose: false, query: "示例歌曲" },
  );
  assert.equal(gets, 0);
  assert.equal(result.candidates.length, defaultLyricSources.length);
  assert.equal(result.raw, "");
});
test("处理无换行LRC、多时间戳和纯文本，不制造不存在的时间轴", () => {
  const joined = "[00:01.00][00:04.00]同一行[00:08.00]下一行";
  assert.deepEqual(
    parseLyric(joined).map((line) => [line.time, line.text]),
    [
      [1, "同一行"],
      [4, "同一行"],
      [8, "下一行"],
    ],
  );
  assert.deepEqual(
    parseLyric("第一行\n第二行").map((line) => line.time),
    [-1, -1],
  );
  assert.equal(normalizeLyric("[ti:只有元数据][ar:歌手]"), "");
  assert.equal(normalizeLyric("https://example.com/lyrics.lrc"), "");
});

test("视频标题中的书名号可用于检索，现场版仍不自动误配原版", () => {
  const video = { ...track, title: "【4K】示例歌手《示例歌曲》神级现场" };
  assert.equal(lyricQuery(video), "示例歌曲");
  assert.equal(
    scoreCandidate(video, { ...candidate, source: "geciwang" }).exactMatch,
    false,
  );
});


test("手动勾选只搜索指定源，已移除源不发请求，清空选择不发出补全请求", async () => {
  const calls: any[] = [];
  const call = async (source: string, method: string, args: any[]) => {
    calls.push([source, method, args]); return { data: [candidate] };
  };
  await resolveLyrics(track, call, { native: false, autoChoose: false, sources: ["geciwang", "lrclib", "tx", "invalid"] });
  assert.equal(calls.length, 2);
  assert.equal(calls.find((c) => c[0] === "geciwang")[2][2], "lyric");
  calls.length = 0;
  await resolveLyrics(track, call, { native: false, sources: [] });
  assert.equal(calls.length, 0);
});

test("歌词搜索逐源显示，慢源的精确匹配不会挪动用户正在点的行", async () => {
  let finish!: (data: unknown) => void;
  const batches: string[][] = [];
  const pending = resolveLyrics(track, async (source) => {
    if (source === "geciwang") return new Promise((resolve) => { finish = resolve; });
    return { data: [{ ...candidate, artist: "其他歌手" }, { ...candidate, artist: "其他歌手" }] };
  }, {
    native: false, autoChoose: false, sources: ["geciwang", "lrclib"],
    onCandidates: (items) => batches.push(items.map((item) => item.source)),
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(batches, [["lrclib"]]);
  finish({ data: [candidate] });
  const result = await pending;
  assert.deepEqual(batches, [["lrclib"], ["lrclib", "geciwang"]]);
  assert.equal(result.candidates[1].exactMatch, true);
});

test("本地文件和视频标题识别演唱者，优先选择时长接近的同步歌词", async () => {
  const local = { ...track, source: "local", artist: "本地音频", title: "示例歌手 - 示例歌曲（官方 MV）.mp3", duration: 198 };
  assert.equal(lyricQuery(local), "示例歌曲");
  assert.equal(scoreCandidate({ ...track, title: "【4K】示例歌手《示例歌曲》", artist: "频道名称" },
    { ...candidate, source: "geciwang" }).exactMatch, true);
  const reads: number[] = [];
  const result = await resolveLyrics(local, async (_, method, args) => {
    if (method === "search") return { data: [
      { ...candidate, id: 1, synced: true, duration: 225 },
      { ...candidate, id: 2, duration: 198 },
      { ...candidate, id: 3, synced: true, duration: 197 },
    ] };
    reads.push(args[0].id);
    return { rawLrc: raw };
  }, { sources: ["lrclib"] });
  assert.deepEqual(reads, [3]);
  assert.equal(result.matched, true);
  assert.equal(result.raw, raw);
});

test("只有歌名时需要旁证，同名不同歌手、版本和超长时间轴不绑定", async () => {
  const local = { ...track, source: "local", artist: "本地音频", duration: 198 };
  const match = (items: object[], body = raw, sources = ["lrclib"]) =>
    resolveLyrics(local, async (_, method) => method === "search" ? { data: items } : { rawLrc: body }, { sources });
  assert.equal((await match([candidate])).raw, "");
  assert.equal((await match([candidate], raw, ["geciwang", "lrclib"])).matched, true);
  assert.equal((await match([{ ...candidate, duration: 197 }])).matched, true);
  assert.equal((await match([{ ...candidate, duration: 197 }, { ...candidate, id: 2, artist: "另一歌手" }])).raw, "");
  assert.equal((await match([{ ...candidate, duration: 197, title: "示例歌曲（现场版）" }])).raw, "");
  assert.equal((await match([{ ...candidate, duration: 197 }], "[05:01]明显太长")).raw, "");
});

test("国内歌词源拒绝非白名单外部歌词链接", async () => {
  const migu = await providers["migu-lyric"].plugin.getLyric({ id: "1", lrcUrl: "http://127.0.0.1:9999/secret.lrc" });
  assert.equal(migu.rawLrc, "");
  const qq = await providers["qq-lyric"].plugin.getLyric({ id: "../evil" });
  assert.equal(qq.rawLrc, "");
  const kw = await providers["kuwo-lyric"].plugin.getLyric({ id: "not-a-number" });
  assert.equal(kw.rawLrc, "");
});

test("歌单影视/游戏主题曲剥离括号附注《作品名》，准确提取真实歌名并自动匹配歌词", async () => {
  const sheetSong = {
    source: "netease-sheet",
    id: "1901371647",
    title: "孤勇者 (《英雄联盟：双城之战》动画剧集中文主题曲)",
    artist: "陈奕迅 (Eason Chan)",
    duration: 256,
  };
  assert.equal(lyricQuery(sheetSong), "孤勇者");
  const result = await resolveLyrics(
    sheetSong,
    async (_source, method) => {
      if (method === "search") {
        return {
          data: [
            { id: "1", title: "孤勇者", artist: "陈奕迅", duration: 256, synced: true },
          ],
        };
      }
      return { rawLrc: "[00:12.00]都 是勇敢的" };
    },
    { native: false, sources: ["qq-lyric"] },
  );
  assert.equal(result.matched, true);
  assert.equal(result.raw, "[00:12.00]都 是勇敢的");
});

test("歌单合集与跟听模式优先对时间再匹配名字，支持 UP 主频道名与同曲不同时长版本区分", async () => {
  // 1. 李荣浩翻唱版 (269s) vs 孙燕姿原版 (318s)：优先按时长锁定 269s 的版本
  const coverVideo = {
    source: "bili-list",
    id: "1001",
    title: "李荣浩《我不难过》百万豪装录音棚大声听",
    artist: "JLRS-LeoFM",
    duration: 269,
  };
  assert.equal(lyricQuery(coverVideo), "我不难过");
  const pickedIds: string[] = [];
  const coverRes = await resolveLyrics(
    coverVideo,
    async (_source, method, args) => {
      if (method === "search") {
        return {
          data: [
            { id: "orig-318", title: "我不难过", artist: "孙燕姿", duration: 318, synced: true },
            { id: "live-269", title: "我不难过 (Live)", artist: "李荣浩", duration: 269, synced: true },
          ],
        };
      }
      pickedIds.push(String(args[0].id));
      return { rawLrc: "[00:15.00]我真的不难过" };
    },
    { native: false, sources: ["qq-lyric"] },
  );
  assert.deepEqual(pickedIds, ["live-269"]);
  assert.equal(coverRes.matched, true);

  // 2. 跟听模式 (source: "room") 且歌手字段为 UP 主昵称时，凭精确时长 + 歌名自动命中歌词
  const roomFollowing = {
    source: "room",
    id: "room-track-1",
    title: "【Hi-Res·无损音质】《开不了口》",
    artist: "维登音乐",
    duration: 285,
  };
  assert.equal(lyricQuery(roomFollowing), "开不了口");
  const roomPicked: string[] = [];
  const roomRes = await resolveLyrics(
    roomFollowing,
    async (_source, method, args) => {
      if (method === "search") {
        return {
          data: [
            { id: "wrong-dur", title: "开不了口", artist: "周杰伦", duration: 292, synced: true },
            { id: "exact-dur", title: "开不了口", artist: "周杰伦", duration: 285, synced: true },
          ],
        };
      }
      roomPicked.push(String(args[0].id));
      return { rawLrc: "[00:22.00]就是开不了口让她知道" };
    },
    { native: false, sources: ["kugou-lyric"] },
  );
  assert.deepEqual(roomPicked, ["exact-dur"]);
  assert.equal(roomRes.matched, true);
});
