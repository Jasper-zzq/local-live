"use strict";
const axios = require("axios");
const he = require("he");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const SAFE_MID_RE = /^[0-9A-Za-z]{6,24}$/;

function cleanText(value) {
  if (typeof value !== "string") return "";
  return he.decode(value.replace(/<[^>]+>/g, "")).trim();
}

function albumCover(mid) {
  const clean = String(mid || "").trim();
  return SAFE_MID_RE.test(clean)
    ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${clean}.jpg`
    : undefined;
}

function singerAvatar(mid) {
  const clean = String(mid || "").trim();
  return SAFE_MID_RE.test(clean)
    ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${clean}.jpg`
    : undefined;
}

async function postMusicu(body, cookie) {
  const headers = {
    "Content-Type": "application/json",
    Referer: "https://y.qq.com/",
    Origin: "https://y.qq.com",
    "User-Agent": UA,
  };
  if (cookie) headers.Cookie = cookie;
  const res = await axios.post("https://u.y.qq.com/cgi-bin/musicu.fcg", body, { headers });
  return res.data;
}

function formatSong(song) {
  if (!song || typeof song !== "object") return null;
  const mid = String(song.mid || song.songmid || "").trim();
  const title = cleanText(song.name || song.title || song.songname || "");
  if (!SAFE_MID_RE.test(mid) || !title) return null;
  const mediaMid = String(song.file?.media_mid || song.strMediaMid || mid).trim();
  const vid = String(song.mv?.vid || song.vid || "").trim();
  const albummid = String(song.album?.mid || song.albummid || "").trim();
  const artist = (song.singer || [])
    .map((s) => cleanText(s && s.name))
    .filter(Boolean)
    .join(", ");
  const album = cleanText(song.album?.name || song.album?.title || song.albumname || "");
  const duration = Number(song.interval) > 0 ? Number(song.interval) : undefined;
  return {
    id: mid,
    songmid: mid,
    ...(SAFE_MID_RE.test(mediaMid) && mediaMid !== mid ? { mediaMid } : {}),
    ...(SAFE_MID_RE.test(vid) ? { vid } : {}),
    title,
    artist,
    album,
    duration,
    artwork: albumCover(albummid),
    synced: true,
  };
}

function parseJsonp(raw) {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string") return {};
  const stripped = raw.replace(/^[a-zA-Z0-9_]+\(|\);?\s*$/g, "");
  try {
    return JSON.parse(stripped);
  } catch {
    return {};
  }
}

async function searchMobile(query, page, searchType, pageSize) {
  const data = await postMusicu({
    comm: {
      ct: 11,
      cv: "1003006",
      v: "1003006",
      os_ver: "12",
      phonetype: "0",
      tmeAppID: "qqmusic",
    },
    req: {
      module: "music.search.SearchCgiService",
      method: "DoSearchForQQMusicMobile",
      param: {
        searchid: String(Math.floor(Math.random() * 1e16)),
        remoteplace: "txt.mqq.all",
        search_type: searchType,
        query,
        page_num: page,
        num_per_page: pageSize,
      },
    },
  });
  return data?.req?.data || {};
}

async function search(query, page = 1, type = "music") {
  if (type === "music" || type === "lyric") {
    const pageSize = 25;
    const res = await searchMobile(query, page, 0, pageSize);
    const list = res?.body?.item_song || res?.body?.song?.list || [];
    const total = Number(res?.meta?.sum || 0);
    const items = list.map(formatSong).filter(Boolean);
    return {
      isEnd: !list.length || (total > 0 && page * pageSize >= total),
      data: items,
    };
  }

  if (type === "album") {
    const pageSize = 20;
    const res = await searchMobile(query, page, 2, pageSize);
    const list = res?.body?.item_album || res?.body?.album?.list || [];
    const total = Number(res?.meta?.sum || 0);
    const data = list
      .map((a) => {
        const mid = String(a?.albumMID || a?.album_mid || a?.albummid || "").trim();
        const title = cleanText(a?.albumName || a?.album_name || a?.albumname || "");
        if (!SAFE_MID_RE.test(mid) || !title) return null;
        return {
          id: mid,
          albumMID: mid,
          title,
          artist: cleanText(a?.singerName || a?.singer_name || a?.singer?.name || ""),
          artwork:
            (typeof a?.albumPic === "string" && a.albumPic.replace(/^http:\/\//i, "https://")) ||
            albumCover(mid),
          date: a?.publicTime || a?.pub_time || "",
        };
      })
      .filter(Boolean);
    return {
      isEnd: !list.length || (total > 0 && page * pageSize >= total),
      data,
    };
  }

  if (type === "artist") {
    const pageSize = 20;
    const res = await searchMobile(query, page, 1, pageSize);
    const list = res?.body?.item_singer || res?.body?.singer?.list || [];
    const total = Number(res?.meta?.sum || 0);
    const data = list
      .map((s) => {
        const mid = String(s?.singerMID || s?.singer_mid || s?.singermid || "").trim();
        const name = cleanText(s?.singerName || s?.singer_name || s?.singername || "");
        if (!SAFE_MID_RE.test(mid) || !name) return null;
        return {
          id: mid,
          singerMID: mid,
          name,
          avatar:
            (typeof s?.singerPic === "string" && s.singerPic.replace(/^http:\/\//i, "https://")) ||
            singerAvatar(mid),
          worksNum: Number(s?.songNum || s?.song_num) || undefined,
        };
      })
      .filter(Boolean);
    return {
      isEnd: !list.length || (total > 0 && page * pageSize >= total),
      data,
    };
  }

  if (type === "sheet") {
    const pageSize = 20;
    const res = await searchMobile(query, page, 3, pageSize);
    const list = res?.body?.item_songlist || res?.body?.songlist?.list || [];
    const total = Number(res?.meta?.sum || 0);
    const data = list
      .map((p) => {
        const id = String(p?.dissid || p?.tid || "").trim();
        const title = cleanText(p?.dissname || p?.title || "");
        if (!/^\d{4,18}$/.test(id) || !title) return null;
        const img = typeof p?.imgurl === "string" ? p.imgurl.replace(/^http:\/\//i, "https://") : "";
        return {
          id,
          title,
          artist: cleanText(p?.creator?.name || p?.nickname || ""),
          artwork: img || undefined,
          worksNum: Number(p?.song_count || p?.songnum) || undefined,
          playCount: Number(p?.listennum) || undefined,
          description: cleanText(p?.introduction || ""),
        };
      })
      .filter(Boolean);
    return {
      isEnd: !list.length || (total > 0 && page * pageSize >= total),
      data,
    };
  }

  return { isEnd: true, data: [] };
}

function extractUin(cookie) {
  const m = String(cookie || "").match(/(?:^|;\s*)(?:uin|o_cookie|p_uin)=o?0*(\d{4,15})/i);
  return m ? m[1] : "0";
}

async function resolveWithCookie(mid, mediaMid, quality, cookie) {
  const uin = extractUin(cookie);
  const mm = SAFE_MID_RE.test(mediaMid) ? mediaMid : mid;
  const specs =
    quality === "low"
      ? [
          { prefix: "M500", ext: "mp3", bitrate: 128000 },
          { prefix: "C400", ext: "m4a", bitrate: 96000 },
        ]
      : [
          { prefix: "M800", ext: "mp3", bitrate: 320000 },
          { prefix: "C400", ext: "m4a", bitrate: 128000 },
          { prefix: "M500", ext: "mp3", bitrate: 128000 },
        ];
  const data = await postMusicu(
    {
      comm: { uin: Number(uin) || 0, format: "json", ct: 24, cv: 0 },
      req_0: {
        module: "vkey.GetVkeyServer",
        method: "CgiGetVkey",
        param: {
          guid: "7332953645",
          songmid: specs.map(() => mid),
          filename: specs.map((s) => `${s.prefix}${mm}.${s.ext}`),
          songtype: specs.map(() => 0),
          uin,
          loginflag: 1,
          platform: "20",
        },
      },
    },
    cookie,
  );
  const info = data?.req_0?.data;
  const sip =
    (Array.isArray(info?.sip) && info.sip.find((u) => typeof u === "string" && u.startsWith("http"))) ||
    "https://isure.stream.qqmusic.qq.com/";
  const base = sip.replace(/^http:\/\//i, "https://");
  const seen = new Set();
  const variants = [];
  for (const [idx, row] of (info?.midurlinfo || []).entries()) {
    if (!row?.purl) continue;
    const url = base + row.purl;
    if (seen.has(url)) continue;
    seen.add(url);
    variants.push({
      url,
      bitrate: specs[idx]?.bitrate,
      rank: 100 - idx,
    });
  }
  return variants;
}

async function fetchSongDetail(mid) {
  const data = await postMusicu({
    comm: { ct: 24, cv: 0 },
    detail: {
      module: "music.pf_song_detail_svr",
      method: "get_song_detail_yqq",
      param: { song_type: 0, song_mid: mid },
    },
  });
  return data?.detail?.data?.track_info || null;
}

async function resolveOfficialMvVariants(vid, quality) {
  if (!SAFE_MID_RE.test(vid)) return [];
  const data = await postMusicu({
    comm: { ct: 6, cv: 0, uin: 0, format: "json", platform: "yqq" },
    mvUrl: {
      module: "music.stream.MvUrlProxy",
      method: "GetMvUrls",
      param: { vids: [vid], request_type: 10003, addrtype: 3, format: 264 },
    },
  });
  const mp4List = data?.mvUrl?.data?.[vid]?.mp4;
  if (!Array.isArray(mp4List)) return [];

  const available = mp4List
    .map((tier) => {
      const urls = (tier?.freeflow_url || []).filter(
        (u) => typeof u === "string" && /^https?:\/\//i.test(u),
      );
      return {
        filetype: Number(tier?.filetype) || 0,
        fileSize: Number(tier?.fileSize) || Infinity,
        url: urls[0] ? urls[0].replace(/^http:\/\//i, "https://") : "",
      };
    })
    .filter((t) => Boolean(t.url));

  if (!available.length) return [];

  // Audio player streams only need the AAC audio track inside the MP4 container;
  // prefer compact official tiers first so playback starts instantaneously.
  available.sort((a, b) => {
    if (quality === "low") return a.fileSize - b.fileSize;
    const compactA = a.fileSize <= 22 * 1024 * 1024 ? 0 : 1;
    const compactB = b.fileSize <= 22 * 1024 * 1024 ? 0 : 1;
    if (compactA !== compactB) return compactA - compactB;
    return a.fileSize - b.fileSize;
  });

  const seen = new Set();
  const variants = [];
  for (const [idx, tier] of available.entries()) {
    if (seen.has(tier.url)) continue;
    seen.add(tier.url);
    variants.push({
      url: tier.url,
      format: "mp4",
      rank: 90 - idx,
    });
  }
  return variants;
}

async function getMediaSource(musicItem, quality = "standard") {
  const mid = String(musicItem?.songmid || musicItem?.id || "").trim();
  if (!SAFE_MID_RE.test(mid)) throw new Error("QQ 音乐曲目标识无效");
  let mediaMid = String(musicItem?.mediaMid || mid).trim();
  let vid = String(musicItem?.vid || "").trim();

  const cookie =
    typeof env !== "undefined" && env && typeof env.getUserVariables === "function"
      ? String(env.getUserVariables()?.cookie || "").trim()
      : "";

  if (cookie) {
    try {
      const cookieVariants = await resolveWithCookie(mid, mediaMid, quality, cookie);
      if (cookieVariants.length > 0) {
        return {
          ...cookieVariants[0],
          variants: cookieVariants,
          headers: { Referer: "https://y.qq.com/", "User-Agent": UA },
        };
      }
    } catch {
      /* Fall through to official MV stream or multi-source recording match. */
    }
  }

  if (!SAFE_MID_RE.test(vid)) {
    try {
      const detail = await fetchSongDetail(mid);
      if (detail?.mv?.vid && SAFE_MID_RE.test(String(detail.mv.vid))) {
        vid = String(detail.mv.vid).trim();
      }
      if (detail?.file?.media_mid && SAFE_MID_RE.test(String(detail.file.media_mid))) {
        mediaMid = String(detail.file.media_mid).trim();
      }
    } catch {
      /* Ignore detail lookup errors and fall back to recording match. */
    }
  }

  if (SAFE_MID_RE.test(vid)) {
    try {
      const mvVariants = await resolveOfficialMvVariants(vid, quality);
      if (mvVariants.length > 0) {
        return {
          ...mvVariants[0],
          variants: mvVariants,
          headers: { Referer: "https://y.qq.com/", "User-Agent": UA },
        };
      }
    } catch {
      /* Fall through to multi-source recording match. */
    }
  }

  // Signal /api/play-url to transparently match an original-vocal recording across direct providers.
  return { needMatch: true };
}

async function getLyric(musicItem) {
  const mid = String(musicItem?.songmid || musicItem?.id || "").trim();
  if (!SAFE_MID_RE.test(mid)) return { rawLrc: "" };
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
  const payload = parseJsonp(res.data);
  let raw = typeof payload?.lyric === "string" ? payload.lyric : "";
  if (raw && !raw.includes("[") && /^[A-Za-z0-9+/=\s]+$/.test(raw)) {
    raw = Buffer.from(raw, "base64").toString("utf8");
  }
  return { rawLrc: raw ? he.decode(raw) : "" };
}

async function getAlbumInfo(albumItem) {
  const albumMid = String(albumItem?.albumMID || albumItem?.id || "").trim();
  if (!SAFE_MID_RE.test(albumMid)) return { musicList: [] };
  const data = await postMusicu({
    comm: { ct: 24, cv: 0 },
    albumSongs: {
      module: "music.musichallAlbum.AlbumSongList",
      method: "GetAlbumSongList",
      param: { albumMid, begin: 0, num: 100, order: 2 },
    },
  });
  const list = (data?.albumSongs?.data?.songList || []).map((row) => row?.songInfo || row);
  return {
    musicList: list.map(formatSong).filter(Boolean),
  };
}

async function getArtistWorks(artistItem, page = 1, type = "music") {
  const singerMid = String(artistItem?.singerMID || artistItem?.id || "").trim();
  if (!SAFE_MID_RE.test(singerMid)) return { isEnd: true, data: [] };
  if (type === "album") {
    const num = 20;
    const data = await postMusicu({
      comm: { ct: 24, cv: 0 },
      singerAlbums: {
        module: "music.musichallAlbum.AlbumListServer",
        method: "GetAlbumList",
        param: { singerMid, begin: (page - 1) * num, num, order: 0 },
      },
    });
    const list = data?.singerAlbums?.data?.albumList || [];
    const total = Number(data?.singerAlbums?.data?.total || 0);
    return {
      isEnd: !list.length || page * num >= total,
      data: list
        .map((a) => {
          const mid = String(a?.albumMid || a?.albumMID || "").trim();
          const title = cleanText(a?.albumName || "");
          if (!SAFE_MID_RE.test(mid) || !title) return null;
          return {
            id: mid,
            albumMID: mid,
            title,
            artist: cleanText(a?.singerName || artistItem?.name || ""),
            artwork: albumCover(mid),
            date: a?.publishDate || "",
          };
        })
        .filter(Boolean),
    };
  }

  const num = 30;
  const data = await postMusicu({
    comm: { ct: 24, cv: 0 },
    singerSongs: {
      module: "musichall.song_list_server",
      method: "GetSingerSongList",
      param: { singerMid, begin: (page - 1) * num, num, order: 1 },
    },
  });
  const list = (data?.singerSongs?.data?.songList || []).map((row) => row?.songInfo || row);
  const total = Number(data?.singerSongs?.data?.totalNum || 0);
  return {
    isEnd: !list.length || page * num >= total,
    data: list.map(formatSong).filter(Boolean),
  };
}

function extractDisstid(input) {
  const text = String(input || "").trim();
  if (/^\d{4,18}$/.test(text)) return text;
  const byParam = text.match(/[?&](?:id|disstid|tid)=(\d{4,18})/i);
  if (byParam) return byParam[1];
  const byPath = text.match(/playlist\/(\d{4,18})/i) || text.match(/(\d{7,18})/);
  return byPath ? byPath[1] : "";
}

async function importMusicSheet(urlLike) {
  let target = String(urlLike || "").trim();
  if (/^https?:\/\/c6\.y\.qq\.com\/base\/fcgi-bin\/u/i.test(target)) {
    try {
      const redirected = await axios.get(target, {
        headers: { "User-Agent": UA },
        maxRedirects: 3,
      });
      target = redirected.request?.res?.responseUrl || target;
    } catch {
      /* Fall back to parsing raw input. */
    }
  }
  const id = extractDisstid(target);
  if (!id) throw new Error("请输入有效的 QQ 音乐歌单链接或纯数字歌单 ID");
  const res = await axios.get("https://i.y.qq.com/qzone-music/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg", {
    headers: { Referer: "https://y.qq.com/n/yqq/playlist", "User-Agent": UA },
    params: {
      type: 1,
      json: 1,
      utf8: 1,
      onlysong: 0,
      nosign: 1,
      disstid: id,
      g_tk: 5381,
      loginUin: 0,
      hostUin: 0,
      format: "json",
      inCharset: "utf8",
      outCharset: "utf-8",
      notice: 0,
      platform: "yqq",
      needNewCode: 0,
    },
  });
  const cd = parseJsonp(res.data)?.cdlist?.[0];
  const songs = Array.isArray(cd?.songlist) ? cd.songlist : [];
  return songs.map(formatSong).filter(Boolean);
}

async function getMusicSheetInfo(sheet) {
  const musicList = await importMusicSheet(sheet?.id);
  return {
    isEnd: true,
    musicList,
  };
}

module.exports = {
  platform: "QQ 音乐",
  author: "CustomMusic",
  version: "0.1.0",
  cacheControl: "no-store",
  userVariables: [
    {
      key: "cookie",
      name: "网页版 Cookie（可选，免填默认直连官方 MV 音轨与多源原唱兜底）",
      type: "password",
    },
  ],
  hints: {
    importMusicSheet: [
      "支持粘贴 QQ 音乐歌单分享链接（如 y.qq.com/n/ryqq/playlist/...）或直接输入纯数字歌单 ID",
    ],
  },
  supportedSearchType: ["music", "album", "artist", "sheet", "lyric"],
  search,
  getMediaSource,
  getLyric,
  getAlbumInfo,
  getArtistWorks,
  importMusicSheet,
  getMusicSheetInfo,
};
