"use strict";
const axios = require("axios");
const he = require("he");

function formatLrcTimestamp(secondsValue) {
  const total = Number(secondsValue);
  if (!Number.isFinite(total) || total < 0) return "00:00.00";
  const minutes = Math.floor(total / 60);
  const seconds = (total - minutes * 60).toFixed(2).padStart(5, "0");
  return `${String(minutes).padStart(2, "0")}:${seconds}`;
}

function parseKuwoBody(raw) {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string") return {};
  try {
    return JSON.parse(raw);
  } catch {
    return JSON.parse(raw.replace(/'/g, '"'));
  }
}

async function search(query, page, type) {
  if (type !== "lyric") return { isEnd: true, data: [] };
  const pageSize = 20;
  const res = await axios.get("http://search.kuwo.cn/r.s", {
    params: {
      client: "kt",
      all: query,
      pn: page - 1,
      rn: pageSize,
      uid: 2574109560,
      ver: "kwplayer_ar_8.5.4.2",
      vipver: 1,
      ft: "music",
      cluster: 0,
      strategy: 2012,
      encoding: "utf8",
      rformat: "json",
      vermerge: 1,
      mobi: 1,
    },
  });
  const body = parseKuwoBody(res.data);
  const list = Array.isArray(body?.abslist) ? body.abslist : [];
  const total = Number(body?.TOTAL || 0);
  const data = list
    .map((item) => {
      const id = String(item.MUSICRID || item.DC_TARGETID || "").replace(/^MUSIC_/, "").trim();
      return {
        id,
        title: he.decode(String(item.NAME || item.SONGNAME || "")).trim(),
        artist: he.decode(String(item.ARTIST || "")).trim().replace(/&/g, ", "),
        album: he.decode(String(item.ALBUM || "")).trim(),
        duration: Number(item.DURATION) > 0 ? Number(item.DURATION) : undefined,
        synced: true,
      };
    })
    .filter((item) => /^\d{1,15}$/.test(item.id) && item.title);
  return {
    isEnd: !list.length || page * pageSize >= total,
    data,
  };
}

async function fetchKuwoLrclist(id) {
  const res = await axios.get("https://m.kuwo.cn/newh5/singles/songinfoandlrc", {
    headers: {
      Referer: `https://m.kuwo.cn/yinyue/${id}`,
      "User-Agent": "Mozilla/5.0",
    },
    params: { musicId: id, httpsStatus: 1, reqId: String(Date.now()) },
  });
  return Array.isArray(res.data?.data?.lrclist) ? res.data.data.lrclist : [];
}

async function getLyric(musicItem) {
  const id = String(musicItem?.id || "").replace(/^MUSIC_/, "").trim();
  if (!/^\d{1,15}$/.test(id)) return { rawLrc: "" };
  let list = await fetchKuwoLrclist(id);
  if (!list.length) list = await fetchKuwoLrclist(id).catch(() => []);
  if (!list.length) return { rawLrc: "" };
  const rawLrc = list
    .map((row) => `[${formatLrcTimestamp(row.time)}]${he.decode(String(row.lineLyric || "")).trim()}`)
    .join("\n");
  return { rawLrc };
}

module.exports = {
  platform: "酷我音乐歌词",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  supportedSearchType: ["lyric"],
  search,
  getLyric,
};
