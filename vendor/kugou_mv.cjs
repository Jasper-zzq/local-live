"use strict";
const axios = require("axios");
const he = require("he");
const { createHash } = require("node:crypto");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function cleanText(value) {
  if (typeof value !== "string") return "";
  return he.decode(value.replace(/<[^>]+>/g, "")).trim();
}

function md5(text) {
  return createHash("md5").update(text).digest("hex");
}

function formatMvItem(item) {
  const artist = cleanText(item.singername || "");
  let title = cleanText(item.filename || item.mvname || "");
  if (artist && title.includes(" - ")) {
    const [left, ...rest] = title.split(" - ");
    if (left.trim() === artist && rest.join(" - ").trim()) {
      title = rest.join(" - ").trim();
    }
  }
  const rawImg = typeof item.imgurl === "string" ? item.imgurl.replace("{size}", "400") : "";
  const artwork = rawImg ? rawImg.replace(/^http:\/\//i, "https://") : undefined;
  return {
    id: String(item.hash || "").toLowerCase(),
    mvhash: String(item.hash || "").toLowerCase(),
    title,
    artist,
    duration: Number(item.duration) > 0 ? Number(item.duration) : undefined,
    artwork,
  };
}

async function search(query, page, type) {
  if (type !== "music") return { isEnd: true, data: [] };
  const pagesize = 20;
  const res = await axios.get("http://mobilecdn.kugou.com/api/v3/search/mv", {
    headers: { "User-Agent": UA },
    params: {
      format: "json",
      keyword: query,
      page,
      pagesize,
      showtype: 1,
    },
  });
  const list = Array.isArray(res.data?.data?.info) ? res.data.data.info : [];
  const total = Number(res.data?.data?.total || 0);
  return {
    isEnd: !list.length || page * pagesize >= total,
    data: list.map(formatMvItem).filter((item) => /^[0-9A-F]{32}$/i.test(item.id) && item.title),
  };
}

async function getMediaSource(musicItem, quality) {
  const hash = String(musicItem.mvhash || musicItem.id || "").trim().toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hash)) throw new Error("酷狗 MV 标识无效");
  const key = md5(`${hash}kugoumvcloud`);
  const res = await axios.get("https://trackermv.kugou.com/interface/index", {
    headers: { "User-Agent": UA },
    params: { cmd: 100, hash, key, pid: 6, ext: "mp4", ismp3: 0 },
  });
  const mvdata = res.data?.mvdata || {};
  // Prefer compact HD/SD streams for audio playback startup speed; keep higher tiers as fallbacks.
  const order = quality === "low" ? ["sd", "hd", "sq"] : ["hd", "sd", "sq", "rq"];
  const seen = new Set();
  const variants = [];
  for (const tier of order) {
    const rawUrl = mvdata[tier]?.downurl;
    if (typeof rawUrl === "string" && /^https?:\/\//i.test(rawUrl) && !seen.has(rawUrl)) {
      seen.add(rawUrl);
      variants.push({ url: rawUrl, format: "mp4" });
    }
  }
  if (!variants.length) throw new Error("无法获取酷狗 MV 播放地址");
  return {
    ...variants[0],
    variants,
  };
}

async function getLyric(musicItem) {
  const keyword = [musicItem.artist, musicItem.title].filter(Boolean).join(" ").trim();
  if (!keyword) return { rawLrc: "" };
  const songRes = await axios.get("https://songsearch.kugou.com/song_search_v2", {
    headers: { "User-Agent": UA },
    params: {
      keyword,
      page: 1,
      pagesize: 3,
      userid: 0,
      clientver: "",
      platform: "WebFilter",
      filter: 2,
      iscorrection: 1,
      privilege_filter: 0,
      area_code: 1,
    },
  });
  const matched = songRes.data?.data?.lists?.[0];
  const hash = matched?.FileHash || "";
  const timelength = Number(matched?.Duration) > 0 ? Number(matched.Duration) * 1000 : "";
  if (!hash) return { rawLrc: "" };
  const searchRes = await axios.get("http://lyrics.kugou.com/search", {
    headers: {
      "KG-RC": "1",
      "KG-THash": "expand_search_manager.cpp:852736169:451",
      "User-Agent": "KuGou2012-9020-ExpandSearchManager",
    },
    params: {
      ver: 1,
      man: "yes",
      client: "pc",
      keyword,
      hash,
      timelength,
    },
  });
  const cand = searchRes.data?.candidates?.[0];
  if (!cand || !cand.id || !cand.accesskey) return { rawLrc: "" };
  const dlRes = await axios.get("http://lyrics.kugou.com/download", {
    headers: {
      "KG-RC": "1",
      "User-Agent": "KuGou2012-9020-ExpandSearchManager",
    },
    params: {
      ver: 1,
      client: "pc",
      id: cand.id,
      accesskey: cand.accesskey,
      fmt: "lrc",
      charset: "utf8",
    },
  });
  const content = dlRes.data?.content;
  if (typeof content !== "string" || !content) return { rawLrc: "" };
  return { rawLrc: he.decode(Buffer.from(content, "base64").toString("utf8")) };
}

module.exports = {
  platform: "酷狗 MV",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  supportedSearchType: ["music"],
  search,
  getMediaSource,
  getLyric,
};
