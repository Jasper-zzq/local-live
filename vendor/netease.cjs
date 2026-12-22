"use strict";
const axios = require("axios");
const { createCipheriv, randomBytes } = require("node:crypto");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const RSA_MOD = BigInt(
  "0x00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7",
);
const IV = Buffer.from("0102030405060708", "utf8");
const PRESET_KEY = Buffer.from("0CoJUm6Qyw8W8jud", "utf8");
const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function modPow(base, exp, mod) {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

function aesCbc(text, keyBuf) {
  const cipher = createCipheriv("aes-128-cbc", keyBuf, IV);
  return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
}

function weapi(payload) {
  const rand = randomBytes(16);
  let secret = "";
  for (let i = 0; i < 16; i++) secret += CHARS[rand[i] % CHARS.length];
  const first = aesCbc(JSON.stringify(payload), PRESET_KEY);
  const params = aesCbc(first, Buffer.from(secret, "utf8"));
  const revHex = Buffer.from(secret.split("").reverse().join(""), "utf8").toString("hex");
  const encSecKey = modPow(BigInt("0x" + revHex), 0x10001n, RSA_MOD).toString(16).padStart(256, "0");
  return new URLSearchParams({ params, encSecKey }).toString();
}

const baseHeaders = {
  Referer: "https://music.163.com/",
  Origin: "https://music.163.com",
  Cookie: "os=pc; appver=2.9.7",
  "Content-Type": "application/x-www-form-urlencoded",
  "User-Agent": UA,
};

const httpsUrl = (u) => (typeof u === "string" && u ? u.replace(/^http:\/\//i, "https://") : undefined);

function isFreeSong(song) {
  if (!song || song.fee === 1 || song.fee === 4) return false;
  if (song.privilege && typeof song.privilege.pl === "number" && song.privilege.pl <= 0 && song.fee !== 0 && song.fee !== 8) {
    return false;
  }
  return true;
}

function formatSong(song) {
  const album = song.al || song.album || {};
  const artists = (song.ar || song.artists || []).map((a) => a && a.name).filter(Boolean);
  const ms = Number(song.dt || song.duration || 0);
  return {
    id: String(song.id),
    title: String(song.name || "").trim(),
    artist: artists.join(", "),
    album: String(album.name || "").trim(),
    artwork: httpsUrl(album.picUrl),
    duration: ms > 0 ? Math.round(ms / 1000) : undefined,
    synced: true,
  };
}

function formatAlbum(album) {
  return {
    id: String(album.id),
    title: String(album.name || "").trim(),
    artist: (album.artists || (album.artist ? [album.artist] : [])).map((a) => a && a.name).filter(Boolean).join(", "),
    artwork: httpsUrl(album.picUrl),
    description: album.description || "",
  };
}

async function postWeapi(url, data) {
  const res = await axios.post(url, weapi({ ...data, csrf_token: "" }), { headers: baseHeaders });
  return res.data;
}

async function search(query, page, type) {
  if (type === "music" || type === "lyric") {
    const limit = 30;
    const res = await postWeapi("https://interface.music.163.com/weapi/cloudsearch/pc", {
      s: query,
      type: 1,
      limit,
      offset: (page - 1) * limit,
      total: true,
    });
    const raw = res?.result?.songs || [];
    const list = type === "music" ? raw.filter(isFreeSong) : raw;
    const total = Number(res?.result?.songCount || 0);
    return {
      isEnd: !raw.length || page * limit >= total,
      data: list.map(formatSong).filter((s) => s.id && s.title),
    };
  }
  if (type === "album") {
    const limit = 20;
    const res = await postWeapi("https://interface.music.163.com/weapi/cloudsearch/pc", {
      s: query,
      type: 10,
      limit,
      offset: (page - 1) * limit,
      total: true,
    });
    const albums = res?.result?.albums || [];
    return {
      isEnd: !albums.length || page * limit >= Number(res?.result?.albumCount || 0),
      data: albums.map(formatAlbum),
    };
  }
  if (type === "artist") {
    const limit = 20;
    const res = await postWeapi("https://interface.music.163.com/weapi/cloudsearch/pc", {
      s: query,
      type: 100,
      limit,
      offset: (page - 1) * limit,
      total: true,
    });
    const artists = res?.result?.artists || [];
    return {
      isEnd: !artists.length || page * limit >= Number(res?.result?.artistCount || 0),
      data: artists.map((a) => ({
        id: String(a.id),
        name: a.name,
        avatar: httpsUrl(a.img1v1Url || a.picUrl),
        worksNum: a.musicSize,
      })),
    };
  }
  if (type === "sheet") {
    const limit = 20;
    const res = await postWeapi("https://interface.music.163.com/weapi/cloudsearch/pc", {
      s: query,
      type: 1000,
      limit,
      offset: (page - 1) * limit,
      total: true,
    });
    const playlists = res?.result?.playlists || [];
    return {
      isEnd: !playlists.length || page * limit >= Number(res?.result?.playlistCount || 0),
      data: playlists.map((p) => ({
        id: String(p.id),
        title: p.name,
        artist: p.creator?.nickname || "",
        artwork: httpsUrl(p.coverImgUrl),
        playCount: p.playCount,
        worksNum: p.trackCount,
        description: p.description || "",
      })),
    };
  }
  return { isEnd: true, data: [] };
}

async function fetchLevel(id, level) {
  const res = await postWeapi("https://interface.music.163.com/weapi/song/enhance/player/url/v1?csrf_token=", {
    ids: [Number(id) || id],
    level,
    encodeType: "aac",
  });
  const item = res?.data?.[0];
  if (!item || !item.url || item.freeTrialInfo != null) return null;
  return {
    url: httpsUrl(item.url),
    bitrate: Number(item.br) > 0 ? Number(item.br) : undefined,
    format: item.type ? String(item.type).toLowerCase() : undefined,
  };
}

async function getMediaSource(musicItem, quality) {
  const id = musicItem.id;
  const levels = quality === "low" ? ["standard"] : ["exhigh", "standard"];
  const results = await Promise.all(levels.map((lv) => fetchLevel(id, lv).catch(() => null)));
  const seen = new Set();
  const variants = results.filter((v) => {
    if (!v || !v.url || seen.has(v.url)) return false;
    seen.add(v.url);
    return true;
  });
  if (!variants.length) {
    throw new Error("该曲目受平台会员或版权限制，请切换其他音源");
  }
  return {
    ...variants[0],
    variants,
    headers: { Referer: "https://music.163.com/" },
  };
}

async function getLyric(musicItem) {
  const res = await axios.get("https://music.163.com/api/song/lyric", {
    headers: { Referer: "https://music.163.com/", "User-Agent": UA },
    params: { id: musicItem.id, lv: 1, kv: 1, tv: -1 },
  });
  return { rawLrc: res.data?.lrc?.lyric || "" };
}

async function fetchSongsByIds(ids) {
  if (!ids.length) return [];
  const res = await postWeapi("https://music.163.com/weapi/v3/song/detail", {
    c: JSON.stringify(ids.map((id) => ({ id: Number(id) }))),
    ids: JSON.stringify(ids.map(Number)),
  });
  const privileges = new Map((res?.privileges || []).map((p) => [String(p.id), p]));
  return (res?.songs || [])
    .filter((s) => isFreeSong({ ...s, privilege: privileges.get(String(s.id)) }))
    .map(formatSong);
}

async function getAlbumInfo(albumItem) {
  const res = await postWeapi(`https://interface.music.163.com/weapi/v1/album/${encodeURIComponent(albumItem.id)}`, {});
  return {
    albumItem: { description: res?.album?.description || "" },
    musicList: (res?.songs || []).filter(isFreeSong).map(formatSong),
  };
}

async function getArtistWorks(artistItem, page, type) {
  if (type === "album") {
    const limit = 20;
    const res = await postWeapi(`https://music.163.com/weapi/artist/albums/${encodeURIComponent(artistItem.id)}`, {
      limit,
      offset: (page - 1) * limit,
      total: true,
    });
    const albums = res?.hotAlbums || [];
    return { isEnd: !res?.more, data: albums.map(formatAlbum) };
  }
  const res = await postWeapi(`https://music.163.com/weapi/v1/artist/${encodeURIComponent(artistItem.id)}`, {});
  return {
    isEnd: true,
    data: (res?.hotSongs || []).filter(isFreeSong).map(formatSong),
  };
}

async function getPlaylistTrackIds(id) {
  const res = await axios.get("https://music.163.com/api/v3/playlist/detail", {
    headers: { Referer: "https://music.163.com/", "User-Agent": UA },
    params: { id, n: 2000 },
  });
  return (res.data?.playlist?.trackIds || []).map((t) => t.id).filter(Boolean);
}

async function getMusicSheetInfo(sheet, page = 1) {
  const trackIds = Array.isArray(sheet._trackIds) ? sheet._trackIds : await getPlaylistTrackIds(sheet.id);
  const pageSize = 50;
  const slice = trackIds.slice((page - 1) * pageSize, page * pageSize);
  const musicList = await fetchSongsByIds(slice);
  return {
    isEnd: page * pageSize >= trackIds.length,
    musicList,
    ...(page <= 1 ? { _trackIds: trackIds } : {}),
  };
}

async function importMusicSheet(urlLike) {
  const text = String(urlLike || "").trim();
  const match =
    text.match(/[?&]id=(\d{4,15})/) ||
    text.match(/playlist\/(\d{4,15})/) ||
    text.match(/^(\d{4,15})$/);
  if (!match) throw new Error("请输入有效的网易云歌单链接或纯数字 ID");
  const trackIds = (await getPlaylistTrackIds(match[1])).slice(0, 500);
  const songs = [];
  for (let i = 0; i < trackIds.length; i += 100) {
    const batch = await fetchSongsByIds(trackIds.slice(i, i + 100));
    songs.push(...batch);
  }
  return songs;
}

async function getTopLists() {
  const res = await axios.get("https://music.163.com/api/toplist", {
    headers: { Referer: "https://music.163.com/", "User-Agent": UA },
  });
  const list = (res.data?.list || []).slice(0, 8).map((item) => ({
    id: String(item.id),
    title: item.name,
    description: item.description || item.updateFrequency || "",
    coverImg: httpsUrl(item.coverImgUrl),
  }));
  return [{ title: "网易云官方榜", data: list }];
}

async function getTopListDetail(topListItem) {
  const trackIds = (await getPlaylistTrackIds(topListItem.id)).slice(0, 100);
  const musicList = await fetchSongsByIds(trackIds);
  return { ...topListItem, musicList, isEnd: true };
}

async function getMusicComments(musicItem, page = 1) {
  const limit = 20;
  const res = await postWeapi(
    `https://music.163.com/weapi/v1/resource/comments/R_SO_4_${encodeURIComponent(musicItem.id)}`,
    { rid: String(musicItem.id), limit, offset: (page - 1) * limit, beforeTime: 0 },
  );
  const raw = page === 1 && Array.isArray(res?.hotComments) && res.hotComments.length
    ? [...res.hotComments, ...(res.comments || [])]
    : res?.comments || [];
  const seen = new Set();
  const data = raw
    .filter((c) => c && c.commentId && !seen.has(c.commentId) && seen.add(c.commentId))
    .map((c) => ({
      id: String(c.commentId),
      nickName: c.user?.nickname || "匿名用户",
      avatar: httpsUrl(c.user?.avatarUrl),
      comment: c.content || "",
      like: c.likedCount || 0,
      createAt: c.time || undefined,
    }));
  return { isEnd: !res?.more, data };
}

module.exports = {
  platform: "网易云音乐",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  hints: {
    importMusicSheet: [
      "支持粘贴网易云音乐歌单分享链接或纯数字歌单 ID",
      "仅导入当前可直接播放的非 VIP 曲目；需要完整歌单自动换源播放可使用「推荐歌单 → 网易云音乐」",
    ],
  },
  supportedSearchType: ["music", "album", "sheet", "artist", "lyric"],
  search,
  getMediaSource,
  getLyric,
  getAlbumInfo,
  getArtistWorks,
  getMusicSheetInfo,
  importMusicSheet,
  getTopLists,
  getTopListDetail,
  getMusicComments,
};
