"use strict";
const axios = require("axios");
const { createHash } = require("node:crypto");

const APPID = "16073360";
const SECRET = "0b50b02fd0d73a9c4c8c3a781c30845f";
const BASE = "https://music.91q.com/v1";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function signParams(extra = {}) {
  const params = {
    appid: APPID,
    timestamp: String(Math.floor(Date.now() / 1000)),
    ...Object.fromEntries(
      Object.entries(extra)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => [k, String(v)]),
    ),
  };
  const raw =
    Object.keys(params)
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join("&") + SECRET;
  const sign = createHash("md5").update(raw).digest("hex");
  return { ...params, sign };
}

const httpsUrl = (u) => (typeof u === "string" && u ? u.replace(/^http:\/\//i, "https://") : undefined);

function formatTrack(t) {
  const artists = Array.isArray(t.artist) ? t.artist.map((a) => a && a.name).filter(Boolean) : [];
  return {
    id: String(t.TSID || t.assetId || t.id || ""),
    TSID: String(t.TSID || t.assetId || t.id || ""),
    title: String(t.title || "").trim(),
    artist: artists.join(", "),
    album: String(t.albumTitle || "").trim(),
    artwork: httpsUrl(t.pic),
    duration: Number(t.duration) > 0 ? Number(t.duration) : undefined,
    lrc: httpsUrl(t.lyric),
    synced: Boolean(t.lyric),
  };
}

async function getApi(path, extra = {}) {
  const res = await axios.get(`${BASE}${path}`, {
    params: signParams(extra),
    headers: { Referer: "https://music.91q.com/", "User-Agent": UA },
  });
  return res.data;
}

async function search(query, page, type) {
  if (type === "music" || type === "lyric") {
    const pageSize = 25;
    const res = await getApi("/search", { word: query, type: 1, pageNo: page, pageSize });
    const raw = res?.data?.typeTrack || [];
    const list = type === "music" ? raw.filter((t) => !t.isVip) : raw;
    const total = Number(res?.data?.total || 0);
    return {
      isEnd: !raw.length || page * pageSize >= total,
      data: list.map(formatTrack).filter((t) => t.id && t.title),
    };
  }
  if (type === "album") {
    const pageSize = 20;
    const res = await getApi("/search", { word: query, type: 3, pageNo: page, pageSize });
    const raw = res?.data?.typeAlbum || [];
    return {
      isEnd: !raw.length || page * pageSize >= Number(res?.data?.total || 0),
      data: raw.map((a) => ({
        id: String(a.albumAssetCode || a.id || ""),
        title: String(a.title || "").trim(),
        artist: Array.isArray(a.artist) ? a.artist.map((x) => x && x.name).filter(Boolean).join(", ") : "",
        artwork: httpsUrl(a.pic),
        date: a.releaseDate ? String(a.releaseDate).slice(0, 10) : undefined,
      })),
    };
  }
  if (type === "artist") {
    const pageSize = 20;
    const res = await getApi("/search", { word: query, type: 2, pageNo: page, pageSize });
    const raw = res?.data?.typeArtist || [];
    return {
      isEnd: !raw.length || page * pageSize >= Number(res?.data?.total || 0),
      data: raw.map((a) => ({
        id: String(a.artistCode || a.id || ""),
        name: String(a.name || "").trim(),
        avatar: httpsUrl(a.pic),
      })),
    };
  }
  return { isEnd: true, data: [] };
}

async function getMediaSource(musicItem, quality) {
  const tsid = String(musicItem.TSID || musicItem.id || "");
  if (!tsid) throw new Error("缺少千千音乐曲目标识");
  const rate = quality === "low" ? 128 : 320;
  const res = await getApi("/song/tracklink", { TSID: tsid, rate });
  const data = res?.data;
  if (!data || !data.path) {
    throw new Error("该曲目暂无法获取千千音乐直链，请切换音源");
  }
  if (data.isVip && musicItem.duration && Number(data.duration) > 0 && Number(data.duration) < Number(musicItem.duration) - 15) {
    throw new Error("该曲目受会员试听限制，请切换其他音源");
  }
  const url = httpsUrl(data.path);
  const bitrate = Number(data.rate) > 0 ? Number(data.rate) * 1000 : undefined;
  const format = data.format ? String(data.format).toLowerCase() : "mp3";
  return {
    url,
    bitrate,
    format,
    variants: [{ url, bitrate, format }],
    headers: { Referer: "https://music.91q.com/" },
  };
}

const LRC_HOST_RE = /^https:\/\/[\w.-]+\.(?:dmhmusic\.com|taihe\.com|91q\.com|qianqian\.com|bdstatic\.com)\//i;

async function getLyric(musicItem) {
  let lrcUrl = httpsUrl(musicItem.lrc);
  if (!lrcUrl || !LRC_HOST_RE.test(lrcUrl)) {
    lrcUrl = undefined;
    const tsid = String(musicItem.TSID || musicItem.id || "");
    if (tsid) {
      const res = await getApi("/song/tracklink", { TSID: tsid });
      const candidate = httpsUrl(res?.data?.lyric);
      if (candidate && LRC_HOST_RE.test(candidate)) lrcUrl = candidate;
    }
  }
  if (!lrcUrl) return { rawLrc: "" };
  const lrcRes = await axios.get(lrcUrl, {
    headers: { Referer: "https://music.91q.com/", "User-Agent": UA },
    responseType: "text",
  });
  return { rawLrc: typeof lrcRes.data === "string" ? lrcRes.data : "" };
}

async function getAlbumInfo(albumItem) {
  const res = await getApi("/album/info", { albumAssetCode: albumItem.id });
  const tracks = (res?.data?.trackList || []).filter((t) => !t.isVip).map(formatTrack);
  return {
    albumItem: { description: res?.data?.introduce || "" },
    musicList: tracks,
  };
}

async function getArtistWorks(artistItem, page, type) {
  const pageSize = 20;
  if (type === "album") {
    const res = await getApi("/artist/album", { artistCode: artistItem.id, pageNo: page, pageSize });
    const list = res?.data?.result || [];
    return {
      isEnd: !list.length || page * pageSize >= Number(res?.data?.total || 0),
      data: list.map((a) => ({
        id: String(a.albumAssetCode || a.id || ""),
        title: String(a.title || "").trim(),
        artist: artistItem.name || "",
        artwork: httpsUrl(a.pic),
      })),
    };
  }
  const res = await getApi("/artist/song", { artistCode: artistItem.id, pageNo: page, pageSize });
  const raw = res?.data?.result || [];
  return {
    isEnd: !raw.length || page * pageSize >= Number(res?.data?.total || 0),
    data: raw.filter((t) => !t.isVip).map(formatTrack),
  };
}

module.exports = {
  platform: "千千音乐",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  supportedSearchType: ["music", "album", "artist", "lyric"],
  search,
  getMediaSource,
  getLyric,
  getAlbumInfo,
  getArtistWorks,
};
