"use strict";
const axios = require("axios");
const he = require("he");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const APP_UA = "5sing%E5%8E%9F%E5%88%9B%E9%9F%B3%E4%B9%90/6061002 CFNetwork/978.0.7 Darwin/18.7.0";
const TAGS = ["古风", "国风", "ACG", "民谣", "流行", "戏腔", "纯音乐", "影视"];

function cleanText(value) {
  if (typeof value !== "string") return "";
  return he.decode(value.replace(/<[^>]+>/g, "")).trim();
}

const httpsUrl = (u) => (typeof u === "string" && u ? u.replace(/^http:\/\//i, "https://") : undefined);

function resolveSongType(item) {
  if (item.songType && ["yc", "fc", "bz"].includes(item.songType)) return item.songType;
  if (item.typeEname && ["yc", "fc", "bz"].includes(item.typeEname)) return item.typeEname;
  if (item.SK && ["yc", "fc", "bz"].includes(item.SK)) return item.SK;
  if (item.type === 2 || item.typeName === "翻唱") return "fc";
  if (item.type === 3 || item.typeName === "伴奏") return "bz";
  const parts = String(item.id || "").split("_");
  if (parts.length === 2 && ["yc", "fc", "bz"].includes(parts[0])) return parts[0];
  return "yc";
}

function resolveSongId(item) {
  if (item.songId) return String(item.songId);
  const raw = String(item.id || "");
  const parts = raw.split("_");
  return parts.length === 2 ? parts[1] : raw;
}

function formatSearchSong(item) {
  const songType = resolveSongType(item);
  const songId = String(item.songId || item.id || "");
  return {
    id: `${songType}_${songId}`,
    songId,
    songType,
    title: cleanText(item.songName),
    artist: cleanText(item.singer || item.nickName),
    album: cleanText(item.style || item.typeName || ""),
    synced: true,
  };
}

function formatSheetSong(item) {
  const songType = resolveSongType(item);
  const songId = String(item.ID || item.id || "");
  return {
    id: `${songType}_${songId}`,
    songId,
    songType,
    title: cleanText(item.SN || item.songName || ""),
    artist: cleanText(item.user?.NN || item.singer || ""),
    artwork: httpsUrl(item.user?.I),
    synced: true,
  };
}

async function search(query, page, type) {
  const isSheet = type === "sheet";
  const res = await axios.get("http://search.5sing.kugou.com/home/json", {
    headers: { Referer: "http://5sing.kugou.com/", "User-Agent": UA },
    params: {
      keyword: query,
      type: isSheet ? 1 : 0,
      page,
      filter: 0,
    },
  });
  const list = Array.isArray(res.data?.list) ? res.data.list : [];
  const totalPage = Number(res.data?.pageInfo?.totalPages || 0);
  if (isSheet) {
    const data = list
      .map((s) => ({
        id: String(s.songListId || ""),
        title: cleanText(s.title),
        artist: cleanText(s.userName || ""),
        artwork: httpsUrl(s.pictureUrl),
        worksNum: Number(s.songCnt) || undefined,
        playCount: Number(s.playCount) || undefined,
        description: cleanText(s.content || s.label || ""),
      }))
      .filter((s) => /^[a-zA-Z0-9_-]{4,40}$/.test(s.id) && s.title);
    return {
      isEnd: !list.length || (totalPage > 0 ? page >= totalPage : list.length < 10),
      data,
    };
  }
  const data = list.map(formatSearchSong).filter((s) => s.songId && s.title);
  return {
    isEnd: !list.length || (totalPage > 0 ? page >= totalPage : list.length < 10),
    data,
  };
}

async function getMediaSource(musicItem, quality) {
  const songId = resolveSongId(musicItem);
  const songType = resolveSongType(musicItem);
  if (!/^\d+$/.test(songId)) throw new Error("5sing 曲目编号无效");

  let data = null;
  try {
    const res = await axios.get("http://mobileapi.5sing.kugou.com/song/getSongUrl", {
      headers: { "User-Agent": APP_UA },
      params: { songid: songId, songtype: songType, version: "6.6.72" },
    });
    data = res.data?.data;
  } catch {
    /* Fall back to song/newget below. */
  }
  if (!data || (!data.squrl && !data.hqurl && !data.lqurl)) {
    const res = await axios.get("http://mobileapi.5sing.kugou.com/song/newget", {
      headers: { "User-Agent": APP_UA },
      params: { songid: songId, songtype: songType, version: "6.6.72" },
    });
    data = res.data?.data || {};
  }

  const tiers = [
    { url: data.squrl || data.KL, bitrate: 320000, format: "mp3" },
    { url: data.hqurl, bitrate: 192000, format: "mp3" },
    { url: data.lqurl || data.KL128, bitrate: 128000, format: "mp3" },
  ];
  const ordered = quality === "low" ? [...tiers].reverse() : tiers;
  const seen = new Set();
  const variants = ordered.filter((v) => {
    if (!v.url || typeof v.url !== "string" || seen.has(v.url)) return false;
    seen.add(v.url);
    return true;
  });
  if (!variants.length) throw new Error("该 5sing 曲目暂未开放试听地址");
  return {
    ...variants[0],
    variants,
    headers: { Referer: "http://5sing.kugou.com/" },
  };
}

async function getLyric(musicItem) {
  const songId = resolveSongId(musicItem);
  const songType = resolveSongType(musicItem);
  if (!/^\d+$/.test(songId)) return { rawLrc: "" };
  const res = await axios.get("http://mobileapi.5sing.kugou.com/song/newget", {
    headers: { "User-Agent": APP_UA },
    params: { songid: songId, songtype: songType, version: "6.6.72" },
  });
  return { rawLrc: String(res.data?.data?.dynamicWords || "") };
}

async function getRecommendSheetTags() {
  return {
    data: [{ title: "风格", data: TAGS.map((title) => ({ id: title, title })) }],
  };
}

async function getRecommendSheetsByTag(tag, page = 1) {
  const keyword = tag && tag.id ? String(tag.id) : TAGS[0];
  return search(keyword, page, "sheet");
}

async function getMusicSheetInfo(sheet, page = 1) {
  const id = String(sheet?.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{4,40}$/.test(id)) throw new Error("5sing 歌单编号无效");
  const pageSize = 50;
  const res = await axios.get("http://mobileapi.5sing.kugou.com/song/getSongListSong", {
    headers: { "User-Agent": APP_UA },
    params: { id, pn: page, ps: pageSize },
  });
  const list = Array.isArray(res.data?.data) ? res.data.data : [];
  const musicList = list.map(formatSheetSong).filter((s) => s.songId && s.title);
  return {
    isEnd: musicList.length < pageSize,
    musicList,
  };
}

async function importMusicSheet(urlLike) {
  const text = String(urlLike || "").trim();
  const match =
    text.match(/\/(?:dj|gd)\/([a-zA-Z0-9_-]{4,40})(?:\.html)?/i) ||
    text.match(/[?&]id=([a-zA-Z0-9_-]{4,40})/i) ||
    text.match(/^([a-zA-Z0-9_-]{6,40})$/);
  if (!match) throw new Error("请输入有效的 5sing 歌单链接或歌单 ID");
  const result = await getMusicSheetInfo({ id: match[1] }, 1);
  return result.musicList;
}

module.exports = {
  platform: "5sing 原创音乐",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  hints: {
    importMusicSheet: ["支持粘贴 5sing 歌单网页链接（含 /dj/ 或 /gd/）或歌单 ID"],
  },
  supportedSearchType: ["music", "sheet", "lyric"],
  search,
  getMediaSource,
  getLyric,
  getRecommendSheetTags,
  getRecommendSheetsByTag,
  getMusicSheetInfo,
  importMusicSheet,
};
