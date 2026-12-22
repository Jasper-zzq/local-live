"use strict";
const axios = require("axios");
const he = require("he");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

async function search(query, page, type) {
  if (type !== "lyric") return { isEnd: true, data: [] };
  const pageSize = 20;
  const res = await axios.post(
    "https://u.y.qq.com/cgi-bin/musicu.fcg",
    {
      comm: { ct: "19", cv: "1859", uin: "0" },
      req: {
        method: "DoSearchForQQMusicDesktop",
        module: "music.search.SearchCgiService",
        param: {
          grp: 1,
          num_per_page: pageSize,
          page_num: page,
          query,
          search_type: 0,
        },
      },
    },
    {
      headers: {
        Referer: "https://y.qq.com/",
        Origin: "https://y.qq.com",
        "User-Agent": UA,
      },
    },
  );
  const body = res.data?.req?.data;
  const list = Array.isArray(body?.body?.song?.list) ? body.body.song.list : [];
  const total = Number(body?.meta?.sum || 0);
  const data = list
    .map((song) => {
      const mid = String(song.mid || song.songmid || "").trim();
      return {
        id: mid,
        songmid: mid,
        title: String(song.name || song.title || "").trim(),
        artist: (song.singer || []).map((s) => s && s.name).filter(Boolean).join(", "),
        album: String(song.album?.name || song.album?.title || song.albumname || "").trim(),
        duration: Number(song.interval) > 0 ? Number(song.interval) : undefined,
        synced: true,
      };
    })
    .filter((item) => /^[0-9A-Za-z]{8,24}$/.test(item.id) && item.title);
  return {
    isEnd: !list.length || page * pageSize >= total,
    data,
  };
}

async function getLyric(musicItem) {
  const mid = String(musicItem?.songmid || musicItem?.id || "").trim();
  if (!/^[0-9A-Za-z]{8,24}$/.test(mid)) return { rawLrc: "" };
  const res = await axios.get("https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg", {
    headers: { Referer: "https://y.qq.com/", "User-Agent": UA },
    params: {
      songmid: mid,
      format: "json",
      inCharset: "utf8",
      outCharset: "utf-8",
      nobase64: 1,
    },
  });
  let payload = res.data;
  if (typeof payload === "string") {
    const stripped = payload.replace(/^[a-zA-Z0-9_]+\(|\);?\s*$/g, "");
    try {
      payload = JSON.parse(stripped);
    } catch {
      payload = {};
    }
  }
  let raw = typeof payload?.lyric === "string" ? payload.lyric : "";
  if (raw && !raw.includes("[") && /^[A-Za-z0-9+/=\s]+$/.test(raw)) {
    raw = Buffer.from(raw, "base64").toString("utf8");
  }
  return { rawLrc: raw ? he.decode(raw) : "" };
}

module.exports = {
  platform: "QQ 音乐歌词",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  supportedSearchType: ["lyric"],
  search,
  getLyric,
};
