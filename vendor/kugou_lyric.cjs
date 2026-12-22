"use strict";
const axios = require("axios");
const he = require("he");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function cleanText(value) {
  if (typeof value !== "string") return "";
  return he.decode(value.replace(/<[^>]+>/g, "")).trim();
}

async function search(query, page, type) {
  if (type !== "lyric") return { isEnd: true, data: [] };
  const pageSize = 20;
  const res = await axios.get("https://songsearch.kugou.com/song_search_v2", {
    headers: { "User-Agent": UA },
    params: {
      keyword: query,
      page,
      pagesize: pageSize,
      userid: 0,
      clientver: "",
      platform: "WebFilter",
      filter: 2,
      iscorrection: 1,
      privilege_filter: 0,
      area_code: 1,
    },
  });
  const lists = Array.isArray(res.data?.data?.lists) ? res.data.data.lists : [];
  const total = Number(res.data?.data?.total || 0);
  const data = lists
    .map((item) => {
      const hash = String(item.FileHash || item.Grp?.[0]?.FileHash || "").trim();
      const singers = Array.isArray(item.Singers) ? item.Singers.map((s) => s && s.name).filter(Boolean).join(", ") : "";
      return {
        id: hash,
        title: cleanText(item.SongName || item.OriSongName || ""),
        artist: cleanText(item.SingerName || singers),
        album: cleanText(item.AlbumName || item.Grp?.[0]?.AlbumName || ""),
        duration: Number(item.Duration) > 0 ? Number(item.Duration) : undefined,
        synced: true,
      };
    })
    .filter((item) => /^[0-9A-F]{32}$/i.test(item.id) && item.title);
  return {
    isEnd: !lists.length || page * pageSize >= total,
    data,
  };
}

async function getLyric(musicItem) {
  const hash = /^[0-9A-F]{32}$/i.test(String(musicItem?.id || "")) ? String(musicItem.id) : "";
  const keyword = [musicItem?.artist, musicItem?.title].filter(Boolean).join(" ").trim() || String(musicItem?.title || "");
  if (!keyword && !hash) return { rawLrc: "" };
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
      timelength: Number(musicItem?.duration) > 0 ? Number(musicItem.duration) * 1000 : "",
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
  platform: "酷狗音乐歌词",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  supportedSearchType: ["lyric"],
  search,
  getLyric,
};
