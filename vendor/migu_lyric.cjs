"use strict";
const axios = require("axios");

const MIGU_LRC_RE = /^https:\/\/[\w.-]+\.migu\.cn\//i;

function safeMiguUrl(raw) {
  if (typeof raw !== "string" || !raw) return "";
  const https = raw.trim().replace(/^http:\/\//i, "https://");
  return MIGU_LRC_RE.test(https) ? https : "";
}

async function search(query, page, type) {
  if (type !== "lyric") return { isEnd: true, data: [] };
  const pageSize = 20;
  const res = await axios.get("https://pd.musicapp.migu.cn/MIGUM3.0/v1.0/content/search_all.do", {
    headers: { "User-Agent": "okhttp/3.12.0" },
    params: {
      ua: "Android_migu",
      version: "5.0.1",
      text: query,
      pageNo: page,
      pageSize,
      searchSwitch: '{"song":1}',
    },
  });
  const songData = res.data?.songResultData || {};
  const list = Array.isArray(songData.result) ? songData.result : [];
  const total = Number(songData.totalCount || 0);
  const data = list
    .map((song) => {
      const lrcUrl = safeMiguUrl(song.lyricUrl);
      return {
        id: String(song.copyrightId || song.id || "").trim(),
        lrcUrl,
        title: String(song.name || "").trim(),
        artist: (song.singers || []).map((s) => s && s.name).filter(Boolean).join(", "),
        album: String(song.albums?.[0]?.name || "").trim(),
        synced: true,
      };
    })
    .filter((item) => item.id && item.title && item.lrcUrl);
  return {
    isEnd: !list.length || page * pageSize >= total,
    data,
  };
}

async function getLyric(musicItem) {
  const url = safeMiguUrl(musicItem?.lrcUrl);
  if (!url) return { rawLrc: "" };
  const res = await axios.get(url, {
    headers: { "User-Agent": "okhttp/3.12.0" },
    responseType: "text",
  });
  return { rawLrc: typeof res.data === "string" ? res.data : "" };
}

module.exports = {
  platform: "咪咕音乐歌词",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  supportedSearchType: ["lyric"],
  search,
  getLyric,
};
