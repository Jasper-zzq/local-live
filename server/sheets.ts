import axios from "axios";
import { load } from "cheerio";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import type { SheetSource } from "../shared/sources.js";
import { recommendationContext, runProvider } from "./providers.js";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const kuwoBase = "https://wapi.kuwo.cn/api/pc/classify/playlist/";
const biliGenres = ["华语音乐", "粤语金曲", "欧美金曲", "日语歌曲", "古风歌曲", "摇滚", "游戏原声", "钢琴曲", "动漫歌曲", "民谣"];
const kugouOrders = [{ id: "5", title: "推荐" }, { id: "6", title: "最热" }, { id: "3", title: "热藏" }];
const clean = (s: unknown) => typeof s === "string" ? s.trim().replace(/&amp;/g, "&").slice(0, 200) : "";
const numberId = (s: string) => /^\d{1,15}$/.test(s);
const trackId = (s: string) => /^T?\d{1,15}$/.test(s);
const bvid = (s: string) => /^BV[a-zA-Z0-9]{10}$/.test(s);
const safeCategory = (s: string) => s.length > 0 && s.length <= 30 && !/[/?#\\<>]/.test(s);
const picture = (s: unknown) => {
  const value = clean(s).replace(/^http:/, "https:");
  return /^https:\/\/[\w.-]+\.(?:kuwo\.cn|kwcdn\.kuwo\.cn|kgimg\.com|kugou\.com|hdslb\.com|biliimg\.com|126\.net|gtimg\.cn|qpic\.cn|qq\.com|dmhmusic\.com|taihe\.com|bdstatic\.com)\//i.test(value) ? value : "";
};

const RSA_MOD = BigInt(
  "0x00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7",
);
const IV = Buffer.from("0102030405060708", "utf8");
const PRESET = Buffer.from("0CoJUm6Qyw8W8jud", "utf8");
const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function modPow(base: bigint, exp: bigint, mod: bigint) {
  let result = 1n, b = base % mod, e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

function aesCbc(text: string, key: Buffer) {
  const cipher = createCipheriv("aes-128-cbc", key, IV);
  return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
}

function weapi(payload: Record<string, unknown>) {
  const bytes = randomBytes(16);
  let secret = "";
  for (let i = 0; i < 16; i++) secret += CHARS[bytes[i] % CHARS.length];
  const params = aesCbc(aesCbc(JSON.stringify({ ...payload, csrf_token: "" }), PRESET), Buffer.from(secret, "utf8"));
  const revHex = Buffer.from(secret.split("").reverse().join(""), "utf8").toString("hex");
  const encSecKey = modPow(BigInt("0x" + revHex), 0x10001n, RSA_MOD).toString(16).padStart(256, "0");
  return new URLSearchParams({ params, encSecKey }).toString();
}

function qianqianSign(extra: Record<string, string | number>) {
  const params: Record<string, string> = {
    appid: "16073360",
    timestamp: String(Math.floor(Date.now() / 1000)),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])),
  };
  const raw = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join("&") + "0b50b02fd0d73a9c4c8c3a781c30845f";
  return { ...params, sign: createHash("md5").update(raw).digest("hex") };
}

export function parseKugouSheets(html: string) {
  const $ = load(html);
  return $("#ulAlbums a[data-collection][data-id]").toArray().map(node => {
    const el = $(node);
    return { id: el.attr("data-id")!, title: clean(el.attr("data-collection")),
      artist: clean(el.attr("data-creat")), artwork: picture(el.attr("data-img")) };
  }).filter(s => numberId(s.id) && s.title);
}

export function parseKugouTracks(html: string) {
  // Only parse the embedded JSON array. Never evaluate JavaScript from a page.
  const raw = html.match(/\bvar\s+data\s*=\s*(\[[^\r\n]*\])\s*[,;]/)?.[1];
  if (!raw) return [];
  const songs: any[] = JSON.parse(raw);
  return songs.map(t => ({
    id: String(t.audio_id || t.album_audio_id), title: clean(t.songname || t.audio_name),
    artist: clean(t.singername || t.author_name), album: clean(t.album_name),
    duration: Math.round(Number(t.timelength || t.duration || 0) / 1000),
    artwork: picture(t.img?.replace?.("{size}", "240")),
  })).filter(t => numberId(t.id) && t.title);
}

export function parseKuwoTracks(list: any) {
  if (list?.ispub !== true || !Array.isArray(list.musiclist)) return [];
  return list.musiclist.map((t: any) => ({
    id: String(t.id), title: clean(t.name), artist: clean(t.artist), album: clean(t.album),
    duration: Number(t.duration) || 0, artwork: picture(t.albumpic || t.musicPic),
  })).filter((t: { id: string; title: string }) => numberId(t.id) && t.title);
}

export function parseNeteaseTracks(songs: unknown) {
  if (!Array.isArray(songs)) return [];
  return songs.map((t: any) => ({
    id: String(t?.id ?? ""),
    title: clean(t?.name),
    artist: clean((t?.ar || t?.artists || []).map((a: any) => a?.name).filter(Boolean).join(", ")),
    album: clean((t?.al || t?.album)?.name),
    duration: Math.round(Number(t?.dt || t?.duration || 0) / 1000),
    artwork: picture((t?.al || t?.album)?.picUrl),
  })).filter(t => numberId(t.id) && t.title);
}

export function parseQqTracks(cd: any) {
  if (!cd || !Array.isArray(cd.songlist)) return [];
  return cd.songlist.map((t: any) => {
    const albummid = clean(t?.albummid || t?.album?.mid);
    return {
      id: String(t?.songid || t?.id || ""),
      title: clean(t?.songname || t?.title || t?.name),
      artist: clean((t?.singer || []).map((s: any) => s?.name).filter(Boolean).join(", ")),
      album: clean(t?.albumname || t?.album?.name || t?.album?.title),
      duration: Number(t?.interval) || 0,
      artwork: /^[0-9A-Za-z]{8,24}$/.test(albummid)
        ? picture(`https://y.gtimg.cn/music/photo_new/T002R500x500M000${albummid}.jpg`)
        : "",
    };
  }).filter((t: { id: string; title: string }) => numberId(t.id) && t.title);
}

export function parseQianqianTracks(detail: any) {
  if (!detail || !Array.isArray(detail.trackList)) return [];
  return detail.trackList.map((t: any) => ({
    id: String(t?.TSID || t?.id || ""),
    title: clean(t?.title),
    artist: clean((t?.artist || []).map((a: any) => a?.name).filter(Boolean).join(", ")),
    album: clean(t?.albumTitle),
    duration: Number(t?.duration) || 0,
    artwork: picture(t?.pic),
  })).filter((t: { id: string; title: string }) => trackId(t.id) && t.title);
}

export function biliTracks(video: any) {
  if (!video || !Array.isArray(video.pages)) return [];
  const pages = video.pages;
  const episodes = video.ugc_season?.sections?.flatMap((s: any) => s.episodes || []) ?? [];
  const collection = pages.length <= 1 && episodes.length > 1;
  const tracks = (collection ? episodes : pages).map((part: any) => {
    const info = collection ? part.arc : video;
    const cid = Number(part.cid ?? part.page?.cid);
    return {
      id: String(cid), cid, bvid: collection ? part.bvid : video.bvid,
      title: clean(collection ? part.title : pages.length > 1 ? part.part : video.title)
        .replace(/^(?:[Pp]\d+[\s.、_-]+|\d{1,3}[.、]\s*)/, ""),
      artist: clean(video.owner?.name), album: clean(video.ugc_season?.title || video.title),
      duration: Number(part.duration || part.page?.duration || info?.duration) || 0,
      artwork: picture(info?.pic || video.pic),
    };
  });
  return tracks.filter((t: any) => bvid(t.bvid) && Number.isSafeInteger(t.cid) && t.cid > 0 && t.title);
}

async function read(url: string, params: Record<string, string | number>, signal: AbortSignal, headers?: Record<string, string>) {
  const res = await axios.get(url, { params, headers, signal, maxRedirects: 0, maxContentLength: 6 * 1024 * 1024 });
  return res.data;
}

async function readNetease(url: string, payload: Record<string, unknown>, signal: AbortSignal) {
  const res = await axios.post(url, weapi(payload), {
    signal,
    maxRedirects: 0,
    maxContentLength: 6 * 1024 * 1024,
    headers: {
      Referer: "https://music.163.com/",
      Origin: "https://music.163.com",
      Cookie: "os=pc; appver=2.9.7",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA,
    },
  });
  return res.data;
}

function parseJsonp(raw: unknown) {
  if (raw && typeof raw === "object") return raw as any;
  if (typeof raw !== "string") return {};
  return JSON.parse(raw.replace(/^[a-zA-Z0-9_]+\(|\);?\s*$/g, ""));
}

export async function sheetCall(source: SheetSource, method: string, args: unknown[], parent: AbortSignal) {
  const detail = method === "getMusicSheetInfo";
  const signal = AbortSignal.any([parent, AbortSignal.timeout(detail ? 8500 : 4000)]);
  if (method === "getRecommendSheetTags") {
    if (source === "kugou") return { data: kugouOrders };
    if (source === "bili-list") return { data: biliGenres.slice(1).map(title => ({ id: title, title })) };
    if (source === "netease-sheet") {
      const res = await readNetease("https://music.163.com/weapi/playlist/catalogue", {}, signal);
      const sub: any[] = Array.isArray(res?.sub) ? res.sub : [];
      const sorted = [...sub.filter(t => t?.hot), ...sub.filter(t => !t?.hot)];
      const seen = new Set<string>();
      const data = sorted.map(t => clean(t?.name)).filter(name => safeCategory(name) && !seen.has(name) && seen.add(name))
        .slice(0, 36).map(title => ({ id: title, title }));
      return { data };
    }
    if (source === "qq-sheet") {
      const raw = await read("https://c.y.qq.com/splcloud/fcgi-bin/fcg_get_diss_tag_conf.fcg",
        { format: "json", inCharset: "utf8", outCharset: "utf-8" }, signal, { Referer: "https://y.qq.com/", "User-Agent": UA });
      const groups: any[] = parseJsonp(raw)?.data?.categories || [];
      const data = groups.slice(1).flatMap(g => g?.items || [])
        .map((t: any) => ({ id: String(t?.categoryId ?? ""), title: clean(t?.categoryName) }))
        .filter(t => numberId(t.id) && t.id !== "10000000" && t.title);
      return { data };
    }
    if (source === "qianqian-sheet") {
      const res = await read("https://music.91q.com/v1/tracklist/category", qianqianSign({}), signal,
        { Referer: "https://music.91q.com/", "User-Agent": UA });
      const groups: any[] = Array.isArray(res?.data) ? res.data : [];
      const data = groups.flatMap(g => g?.subCate || [])
        .map((t: any) => ({ id: String(t?.id ?? ""), title: clean(t?.categoryName) }))
        .filter(t => numberId(t.id) && t.title);
      return { data };
    }
    const groups = (await read(kuwoBase + "getTagList", { cmd: "rcm_keyword_playlist" }, signal)).data;
    return { data: groups.flatMap((group: any) => group.data || [])
      .filter((t: any) => String(t.digest) === "10000" && numberId(t.id))
      .map((t: any) => ({ id: String(t.id), title: clean(t.name) })) };
  }

  const page = Number(args[1]);
  const id = String((args[0] as { id?: unknown } | undefined)?.id ?? "");
  if (!Number.isInteger(page) || page < 1 || page > 500 || args.length !== 2)
    throw new Error("歌单页码无效");
  if (detail) {
    if (!(source === "bili-list" ? bvid(id) : numberId(id))) throw new Error("歌单编号无效");
    let musicList, isEnd = true;
    if (source === "kuwo") {
      const result = await read("https://nplserver.kuwo.cn/pl.svc", {
        op: "getlistinfo", pid: id, pn: page - 1, rn: 100, encode: "utf8",
        keyset: "pl2012", vipver: "MUSIC_9.1.1.2_BCS2", newver: 1,
      }, signal);
      musicList = parseKuwoTracks(result);
      isEnd = !musicList.length || page * 100 >= Number(result.total);
    } else if (source === "kugou") {
      musicList = parseKugouTracks(await read(`https://www.kugou.com/yy/special/single/${id}.html`, {}, signal));
    } else if (source === "netease-sheet") {
      const info = await read("https://music.163.com/api/v3/playlist/detail", { id, n: 2000 }, signal,
        { Referer: "https://music.163.com/", "User-Agent": UA });
      const allIds: number[] = (info?.playlist?.trackIds || []).map((t: any) => Number(t?.id)).filter((n: number) => Number.isSafeInteger(n) && n > 0);
      const pageSize = 60;
      const slice = allIds.slice((page - 1) * pageSize, page * pageSize);
      const songsRes = slice.length
        ? await readNetease("https://music.163.com/weapi/v3/song/detail", {
            c: JSON.stringify(slice.map(songId => ({ id: songId }))),
            ids: JSON.stringify(slice),
          }, signal)
        : { songs: [] };
      musicList = parseNeteaseTracks(songsRes?.songs);
      isEnd = !musicList.length || page * pageSize >= allIds.length;
    } else if (source === "qq-sheet") {
      const raw = await read("https://i.y.qq.com/qzone-music/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg", {
        type: 1, json: 1, utf8: 1, onlysong: 0, nosign: 1, disstid: id,
        g_tk: 5381, loginUin: 0, hostUin: 0, format: "json",
        inCharset: "utf8", outCharset: "utf-8", notice: 0, platform: "yqq", needNewCode: 0,
      }, signal, { Referer: "https://y.qq.com/n/yqq/playlist", "User-Agent": UA });
      musicList = parseQqTracks(parseJsonp(raw)?.cdlist?.[0]);
    } else if (source === "qianqian-sheet") {
      const res = await read("https://music.91q.com/v1/tracklist/info", qianqianSign({ id }), signal,
        { Referer: "https://music.91q.com/", "User-Agent": UA });
      musicList = parseQianqianTracks(res?.data);
    } else {
      const result = await read("https://api.bilibili.com/x/web-interface/view", { bvid: id }, signal);
      musicList = biliTracks(result.data);
    }
    if (!musicList.length && page === 1) throw new Error("该歌单暂时没有可读取的公开曲目");
    return { musicList, isEnd };
  }

  if (method !== "getRecommendSheetsByTag") throw new Error("不支持的歌单操作");
  if (source === "netease-sheet") {
    if (id && !safeCategory(id)) throw new Error("分类无效");
    const pageSize = 20;
    const res = await readNetease("https://music.163.com/weapi/playlist/list", {
      cat: id || "全部", order: "hot", limit: pageSize, offset: (page - 1) * pageSize, total: true,
    }, signal);
    if (!Array.isArray(res?.playlists)) throw new Error("网易云歌单暂时不可用");
    const data = res.playlists.map((s: any) => ({
      id: String(s?.id ?? ""), title: clean(s?.name), artist: clean(s?.creator?.nickname),
      artwork: picture(s?.coverImgUrl), count: Number(s?.trackCount) || 0,
    })).filter((s: any) => numberId(s.id) && s.title);
    return { data, isEnd: !res.more || !data.length };
  }
  if (source === "qq-sheet") {
    if (id && !numberId(id)) throw new Error("分类无效");
    const pageSize = 20;
    const raw = await read("https://c.y.qq.com/splcloud/fcgi-bin/fcg_get_diss_by_tag.fcg", {
      format: "json", inCharset: "utf8", outCharset: "utf-8", sortId: 5,
      categoryId: id || "10000000", sin: (page - 1) * pageSize, ein: page * pageSize - 1,
    }, signal, { Referer: "https://y.qq.com/", "User-Agent": UA });
    const payload = parseJsonp(raw)?.data;
    if (!Array.isArray(payload?.list)) throw new Error("QQ 音乐歌单暂时不可用");
    const data = payload.list.map((s: any) => ({
      id: String(s?.dissid ?? ""), title: clean(s?.dissname), artist: clean(s?.creator?.name),
      artwork: picture(s?.imgurl),
    })).filter((s: any) => numberId(s.id) && s.title);
    return { data, isEnd: !data.length || page * pageSize >= Number(payload?.sum || 0) };
  }
  if (source === "qianqian-sheet") {
    if (id && !numberId(id)) throw new Error("分类无效");
    const pageSize = 20;
    const res = await read("https://music.91q.com/v1/tracklist/list",
      qianqianSign({ pageNo: page, pageSize, ...(id ? { subCateId: id } : {}) }),
      signal, { Referer: "https://music.91q.com/", "User-Agent": UA });
    const list = res?.data?.result;
    if (!Array.isArray(list)) throw new Error("千千歌单暂时不可用");
    const data = list.map((s: any) => ({
      id: String(s?.id ?? ""), title: clean(s?.title), artist: clean(s?.user?.nickName),
      artwork: picture(s?.pic), count: Number(s?.trackCount) || 0,
    })).filter((s: any) => numberId(s.id) && s.title);
    return { data, isEnd: !data.length || page * pageSize >= Number(res?.data?.total || 0) };
  }
  if (source === "kuwo") {
    if (id && !numberId(id)) throw new Error("分类无效");
    const path = id ? "getTagPlayList" : "getRcmPlayList";
    const { data } = await read(kuwoBase + path, { pn: page - 1, rn: 20, ...(id ? { id } : { order: "hot" }) }, signal);
    if (!Array.isArray(data?.data)) throw new Error("酷我歌单暂时不可用");
    return { data: data.data.map((s: any) => ({ id: String(s.id), title: clean(s.name),
      artist: clean(s.uname), artwork: picture(s.img), count: Number(s.total) || 0 }))
      .filter((s: any) => numberId(s.id) && s.title), isEnd: !data.data.length || page * 20 >= Number(data.total) };
  }
  if (source === "kugou") {
    if (id && !kugouOrders.some(o => o.id === id)) throw new Error("分类无效");
    const path = id === "5" && page === 1 ? "html/special.html" : `special/index/${page}-${id || "8"}-${page === 1 ? 0 : 1}.html`;
    const data = parseKugouSheets(await read("https://www.kugou.com/yy/" + path, {}, signal));
    return { data, isEnd: data.length < 40 };
  }
  const genre = id || biliGenres[0];
  if (!biliGenres.includes(genre)) throw new Error("分类无效");
  try {
    const result = await recommendationContext.run(signal, () =>
      runProvider("bilibili", "search", [genre + "合集 分P", page, "album"]));
    const data = result.data.filter((s: any) => bvid(s.bvid) && s.title &&
      (s.duration > 480 || /合集|歌单|分[Pp]/.test(s.title))).map((s: any) => ({
        id: s.bvid, title: s.title, artwork: picture(s.artwork), artist: clean(s.artist),
      }));
    return { data, isEnd: result.isEnd || !data.length };
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status ?? 0;
    if (![412, 429].includes(status)) throw error;
    const rank = await read("https://api.bilibili.com/x/web-interface/ranking/v2",
      { rid: 3, type: "all" }, signal, { Referer: "https://www.bilibili.com/", "User-Agent": UA });
    const list: any[] = rank?.data?.list || [];
    const slice = list.slice((page - 1) * 20, page * 20);
    const data = slice.filter(a => bvid(String(a?.bvid || "")) && a?.title).map(a => ({
      id: String(a.bvid), title: clean(a.title), artwork: picture(a.pic), artist: clean(a.owner?.name),
    }));
    if (!data.length) throw error;
    return { data, isEnd: page * 20 >= list.length };
  }
}
