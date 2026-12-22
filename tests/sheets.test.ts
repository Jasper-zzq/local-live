import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { authenticatedRequest } from "./session-helper.js";
import {
  biliTracks,
  parseKugouSheets,
  parseKugouTracks,
  parseKuwoTracks,
  parseNeteaseTracks,
  parseQqTracks,
  parseQianqianTracks,
  sheetCall,
} from "../server/sheets.js";
import { providers } from "../server/providers.js";
import { fallbackMatchSources, scoreRecording } from "../server/recording-match.js";
import { sheetSources } from "../shared/sources.js";
import { emptyLibrary, validateLibrary } from "../src/library.js";

test("酷狗列表与公开曲目只提取元数据，不执行页面脚本", () => {
  const sheets = parseKugouSheets('<ul id="ulAlbums"><li><a data-id="90" data-collection="夜晚 &amp; 夏天" data-creat="乐迷" data-img="http://c1.kgimg.com/cover.jpg"></a></li></ul>');
  assert.deepEqual(sheets, [{ id: "90", title: "夜晚 & 夏天", artist: "乐迷", artwork: "https://c1.kgimg.com/cover.jpg" }]);
  const tracks = parseKugouTracks('<script>var data=[{"songname":"星光","singername":"蓝天","timelength":190001,"audio_id":3,"hash":"unused"}],\\n b=1;</script>');
  assert.equal(tracks[0].duration, 190);
  assert.equal(tracks[0].artist, "蓝天");
  assert.equal("hash" in tracks[0], false);
  assert.throws(() => parseKugouTracks("var data=[alert(1)];"));
  assert.deepEqual(parseKugouTracks("no data"), []);
});

test("酷我仅导入公开歌单，导出后队列和收藏保留各自的目录身份", () => {
  const raw = { ispub: true, musiclist: [{ id: 55, duration: "260", name: "星光", artist: "歌手", url: "not stored" }] };
  assert.equal(parseKuwoTracks({ ...raw, ispub: false }).length, 0);
  const row = parseKuwoTracks(raw)[0];
  assert.equal(row.duration, 260);
  assert.equal(row.url, undefined);
  const library = emptyLibrary();
  library.queue = ["netease-sheet", "qq-sheet", "kuwo", "kugou", "qianqian-sheet"].map(source => ({ ...row, source }));
  library.playlists[0].tracks = library.queue;
  assert.deepEqual(validateLibrary(JSON.parse(JSON.stringify(library))), library);
});

test("网易云、QQ 与千千歌单曲目解析规范化时长、歌手与白名单封面", () => {
  const ne = parseNeteaseTracks([{
    id: 186016, name: "晴天", ar: [{ name: "周杰伦" }],
    al: { name: "叶惠美", picUrl: "http://p2.music.126.net/cover.jpg" }, dt: 269800,
  }]);
  assert.deepEqual(ne, [{
    id: "186016", title: "晴天", artist: "周杰伦", album: "叶惠美",
    duration: 270, artwork: "https://p2.music.126.net/cover.jpg",
  }]);
  const qq = parseQqTracks({ songlist: [{
    songid: 102065756, songname: "七里香", singer: [{ name: "周杰伦" }],
    albumname: "七里香", albummid: "003DFRzD192KKD", interval: 299,
  }] });
  assert.equal(qq[0].duration, 299);
  assert.match(qq[0].artwork, /^https:\/\/y\.gtimg\.cn\//);
  const qqBadCover = parseQqTracks({ songlist: [{ songid: 1, songname: "歌", singer: [], albummid: "../bad", interval: 120 }] });
  assert.equal(qqBadCover[0].artwork, "");
  const qqTracks = parseQianqianTracks({ trackList: [{
    TSID: "T10038938913", title: "心安之地", artist: [{ name: "许嵩" }],
    albumTitle: "呼吸之野", duration: 262, pic: "http://img01.dmhmusic.com/pic.jpg",
  }] });
  assert.deepEqual(qqTracks, [{
    id: "T10038938913", title: "心安之地", artist: "许嵩", album: "呼吸之野",
    duration: 262, artwork: "https://img01.dmhmusic.com/pic.jpg",
  }]);
});

test("Bilibili 分 P 和跨视频合集分别保留可播放的 BV、CID 组合", () => {
  const sample = { title: "合集", bvid: "BV17xxLeaEQ4", owner: { name: "音乐频道" },
    pages: [{ cid: 1, part: "001.曲一", duration: 99 }, { cid: 2, part: "曲二", duration: 200 }] };
  const split = biliTracks(sample);
  assert.equal(split[0].title, "曲一");
  assert.deepEqual(split.map((t: any) => [t.bvid, t.cid]), [[sample.bvid, 1], [sample.bvid, 2]]);
  const episodes = [{ cid: 3, title: "甲", bvid: sample.bvid }, { cid: 4, title: "乙", bvid: "BV1BDk2YCEHF" }];
  const list = biliTracks({ ...sample, pages: [sample.pages[0]], ugc_season: { sections: [{ episodes }] } });
  assert.deepEqual(list.map((t: any) => [t.title, t.bvid, t.cid]), [["甲", sample.bvid, 3], ["乙", "BV1BDk2YCEHF", 4]]);
});

test("歌单接口拒绝外部链接、伪造操作与无效页码", async () => {
  const signal = new AbortController().signal;
  for (const { id: source } of sheetSources) {
    await assert.rejects(sheetCall(source, "getMusicSheetInfo", [{ id: "../unsafe" }, 1], signal), /编号/);
    await assert.rejects(sheetCall(source, "getRecommendSheetsByTag", [{}, -1], signal), /页码/);
    const res = await authenticatedRequest("http://localhost/api/call", {
      method: "POST", body: JSON.stringify({ source, method: "search", args: [] }),
    });
    assert.equal(res.status, 400);
  }
});

test("按署名、标题、时长和版本优选原唱，拒绝串歌和翻唱", () => {
  const target = { title: "凉夜横塘", artist: "邓寓君(等什么君)", duration: 235 };
  const score = (title: string, duration = 235) => scoreRecording(target, { title, artist: "上传者", duration });
  const studio = score("等什么君《凉夜横塘》官方音频")!;
  assert.ok(studio.score > score("邓寓君《凉夜横塘》演唱会现场")!.score);
  assert.equal(studio.alternate, false);
  assert.equal(score("邓寓君《凉夜横塘》现场")!.alternate, true);
  assert.equal(score("【8D环绕】邓寓君《凉夜横塘》")!.alternate, true);
  for (const name of ["凉夜横塘", "等什么君《另一首》", "凉夜横塘 翻唱 原唱等什么君",
    "等什么君《凉夜横塘》伴奏", "等什么君《凉夜横塘》库乐队"]) assert.equal(score(name), null);
  assert.equal(score("等什么君《凉夜横塘》完整版", 45), null);
  assert.equal(scoreRecording({ ...target, title: "凉夜横塘 (Live)" },
    { title: "等什么君《凉夜横塘》现场", artist: "上传者" })?.alternate, false);
});

test("自动匹配只播放服务端搜索结果，坏链接回退，可用候选复用但重新取地址", async t => {
  const http = createServer((req, res) => {
    if (req.url === "/bad") { res.writeHead(404); res.end(); return; }
    res.setHeader("Content-Type", "audio/mpeg");
    res.end(Buffer.from([0xff, 0xfb, 0x90, 0, 1, 2, 3, 4]));
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => { http.closeAllConnections(); http.close(); });
  const port = (http.address() as any).port;
  const attempts: string[] = [];
  let searches = 0;
  t.mock.method(providers.bilibili.plugin, "search", async () => {
    searches++;
    return { data: [
      { id: "cover", title: "明月《海风》翻唱", duration: 190 },
      { id: "live", title: "明月《海风》现场", duration: 191 },
      { id: "bad", title: "明月《海风》官方 MV", duration: 189 },
      { id: "good", title: "明月《海风》", duration: 187 },
    ] };
  });
  for (const id of fallbackMatchSources) t.mock.method(providers[id].plugin, "search", async () => ({ data: [] }));
  t.mock.method(providers.bilibili.plugin, "getMediaSource", async (item: any) => {
    attempts.push(item.id);
    return { url: `http://127.0.0.1:${port}/${item.id}` };
  });
  const play = () => authenticatedRequest("http://localhost/api/play-url", { method: "POST",
    body: JSON.stringify({ source: "kuwo", item: { title: "海风", artist: "明月", duration: 190, url: "ignore" } }) });
  const first = await (await play()).json(), second = await (await play()).json();
  assert.equal(first.source, "bilibili");
  assert.equal(first.matched.title, "明月《海风》");
  assert.match(first.url, /^\/api\/media\//);
  assert.notEqual(first.url, second.url);
  assert.equal(searches, 1);
  assert.deepEqual(attempts, ["bad", "good", "good"]);
});

test("上游限制请求时不再尝试该来源的其他候选", async t => {
  const targets = [{ title: "晴天", artist: "周杰伦", duration: 269, id: 1 }];
  let attempts = 0;
  t.mock.method(providers.bilibili.plugin, "search", async () => ({
    data: [targets[0], { ...targets[0], id: 2 }],
  }));
  t.mock.method(providers.bilibili.plugin, "getMediaSource", async () => {
    attempts++;
    throw { isAxiosError: true, response: { status: 412, headers: {} } };
  });
  for (const id of fallbackMatchSources) t.mock.method(providers[id].plugin, "search", async () => ({ data: [] }));
  const r = await authenticatedRequest("http://localhost/api/play-url", { method: "POST",
    body: JSON.stringify({ source: "kugou", item: targets[0] }) });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /请求过于频繁/);
  assert.equal(attempts, 1);
});
