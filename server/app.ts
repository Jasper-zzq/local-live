import { Hono } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { getSession, sessionRoutes } from "./session.js";
import { queryOwnerListeningStats, querySiteSongLeaderboard } from "./listening-stats.js";
import { isSharedAudio, playlistRoutes } from "./playlists.js";
import { sharedFileSource } from "../shared/playlists.js";
import { allowedHost, isLocal } from "./access.js";
import { readSharedAudio, sharedAudioInfo, uploadAudio } from "./room-audio.js";
import { readChatImage, uploadChatImage } from "./room-image.js";
import { readRoomWallpaper, uploadRoomWallpaper } from "./room-wallpaper.js";
import { callLrclib } from "./lrclib.js";
import { checkMedia } from "./check-media.js";
import { menuLyricsState } from "./menu-lyrics-state.js";
import { streamSSE } from "hono/streaming";
import { getProviderConfig, saveProviderConfig } from "./provider-config.js";
import {
  startOperation,
  subscribeStatus,
  updateStatus,
  sourceActivities,
} from "./provider-status.js";
import { mediaDetails, streamMedia } from "./media.js";
import {
  extractWebMedia,
  resolveExtractedStreamPlayback,
  streamExtractedDownload,
} from "./web-extractor.js";
import { registerChoices } from "./audio-sources.js";
import { isSheetSource, needsMatch } from "../shared/sources.js";
import { sheetCall } from "./sheets.js";
import { matchRecording } from "./recording-match.js";
import { bodyLimit } from "hono/body-limit";
import axios from "axios";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  catalog,
  providers,
  validateCall,
  audioId,
  publicError,
  runProvider,
  requestContext,
  ensureProvider,
  configFields,
  missingConfig,
} from "./providers.js";

const settingsPath = new URL("../.local/settings.json", import.meta.url);
let settings = {
  baseUrl: process.env.MUSIC_API_URL || "https://lxmusicapi.onrender.com",
  apiKey: process.env.MUSIC_API_KEY || "share-v3",
};
try {
  settings = {
    ...settings,
    ...JSON.parse(await readFile(settingsPath, "utf8")),
  };
} catch {
  /* Fresh installation. */
}
export const app = new Hono<{ Bindings: HttpBindings }>();
app.use("/api/*", async (c, next) => {
  const host = new URL(c.req.url).hostname;
  if (!allowedHost(host)) return c.json({ error: "未开放此访问地址" }, 403);
  const address = c.env?.incoming?.socket.remoteAddress;
  if ((!isLocal(host) || (address && !isLocal(address))) &&
      /^\/api\/(settings|status|menu-lyrics|providers\/[^/]+\/(config|check))(\/|$)/.test(c.req.path))
    return c.json({ error: "此功能仅允许本机访问" }, 403);
  const origin = c.req.header("origin");
  if (origin && origin !== new URL(c.req.url).origin)
    return c.json({ error: "不允许跨站请求" }, 403);
  c.header("Cache-Control", "no-store");
  await next();
});
app.route("/api/session", sessionRoutes);
app.route("/api/shared-playlists", playlistRoutes);
app.use("/api/*", async (c, next) => {
  if (!getSession(c.req.header("cookie"))) return c.json({ error: "请先登录" }, 401);
  await next();
});
app.get("/api/listening-stats", (c) => {
  const session = getSession(c.req.header("cookie"))!;
  return c.json(queryOwnerListeningStats(session.owner, Date.now(), c.req.query("tz")));
});
app.get("/api/song-leaderboard", (c) => {
  const session = getSession(c.req.header("cookie"))!;
  return c.json(querySiteSongLeaderboard(session.owner, Date.now(), c.req.query("tz")));
});
app.put("/api/room/audio", (c) => uploadAudio(c.req.raw));
app.get("/api/room/audio/:id", (c) => readSharedAudio(c.req.param("id"), c.req.header("range")));
app.get("/api/room/audio/:id/info", async (c) => c.json(await sharedAudioInfo(c.req.param("id")) ?? {}));
app.post("/api/room/image", (c) => {
  const session = getSession(c.req.header("cookie"))!;
  return uploadChatImage(c.req.raw, session.owner);
});
app.get("/api/room/image/:id", (c) => readChatImage(c.req.param("id")));
app.put("/api/room/wallpaper", (c) => {
  const session = getSession(c.req.header("cookie"))!;
  return uploadRoomWallpaper(c.req.raw, session.owner);
});
app.get("/api/room/wallpaper/:key", (c) => readRoomWallpaper(c.req.param("key")));
app.use("/api/*", bodyLimit({ maxSize: 1024 * 1024 }));
app.onError((error, c) => c.json({ error: publicError(error) }, 502));
app.post("/api/lyrics/lrclib", async (c) => {
  const { method, input } = await c.req.json();
  return c.json({ data: await callLrclib(method, input) });
});
app.get("/api/menu-lyrics", (c) => c.json(menuLyricsState.read()));
app.get("/api/menu-lyrics/connection", (c) => {
  const owner = c.req.query("owner");
  if (!owner || owner.length > 100) return c.json({ error: "连接参数错误" }, 400);
  return streamSSE(c, async (stream) => {
    const disconnect = menuLyricsState.connect(owner);
    stream.onAbort(disconnect);
    try {
      await stream.writeSSE({ data: "connected" });
      while (!stream.aborted) {
        await stream.sleep(15000);
        if (!stream.aborted) await stream.writeSSE({ data: "heartbeat" });
      }
    } finally { disconnect(); }
  });
});
app.post("/api/menu-lyrics", async (c) => {
  const input = await c.req.json().catch(() => null);
  if (!menuLyricsState.update(input)) return c.json({ error: "歌词状态参数错误" }, 400);
  return c.json({ ok: true });
});
app.get("/api/providers", (c) => c.json(catalog()));
app.get("/api/providers/events", (c) =>
  streamSSE(c, async (stream) => {
    const send = () =>
      stream
        .writeSSE({ event: "providers", data: JSON.stringify(catalog()) })
        .catch(() => {});
    const unsubscribe = subscribeStatus(() => {
      void send();
    });
    stream.onAbort(unsubscribe);
    try {
      await send();
      while (!stream.aborted) {
        await stream.sleep(15000);
        if (!stream.aborted)
          await stream.writeSSE({ event: "heartbeat", data: "{}" });
      }
    } finally {
      unsubscribe();
    }
  }),
);
app.get("/api/providers/:id/config", (c) => {
  const id = c.req.param("id");
  if (!providers[id]) return c.json({ error: "未知音源" }, 404);
  const config = getProviderConfig(id);
  return c.json({
    values: Object.fromEntries(
      configFields(id).map((field: any) => [
        field.key,
        field.type === "password" ? "" : config[field.key] || "",
      ]),
    ),
    savedSecrets: configFields(id)
      .filter((field: any) => field.type === "password" && config[field.key])
      .map((field: any) => field.key),
  });
});
app.post("/api/providers/:id/config", async (c) => {
  const id = c.req.param("id");
  if (!providers[id]) return c.json({ error: "未知音源" }, 404);
  const input = await c.req.json();
  const next = { ...getProviderConfig(id) };
  for (const field of configFields(id)) {
    const value = input[field.key];
    if (typeof value !== "string" || value.length > 2000) continue;
    if (field.type === "password" && !value) continue;
    if (field.key === "url" && value) {
      try {
        const parsed = new URL(value);
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
      } catch {
        return c.json(
          { error: "服务器地址需要完整的 http:// 或 https:// URL" },
          400,
        );
      }
    }
    next[field.key] = field.type === "password" ? value : value.trim();
  }
  await saveProviderConfig(id, next);
  cache.clear();
  updateStatus(id, "check", {
    state: missingConfig(id).length ? "unconfigured" : "ok",
    message: missingConfig(id).length
      ? "配置未填写完整"
      : "配置已保存，尚未检测连接",
  });
  return c.json({ ok: true });
});
app.post("/api/providers/:id/check", async (c) => {
  const id = c.req.param("id");
  if (!providers[id]) return c.json({ error: "未知音源" }, 404);
  const input = await c.req.json().catch(() => ({}));
  const type = providers[id].plugin.supportedSearchType?.[0] || "music";
  try {
    const value = await runProvider(
      id,
      "search",
      [String(input.query || "music").slice(0, 100), 1, type],
      "check",
    );
    return c.json({ ok: true, count: value.data.length });
  } catch (error) {
    return c.json({ ok: false, error: publicError(error) });
  }
});
app.post("/api/playback-report", async (c) => {
  const { source, state } = await c.req.json();
  if (!providers[source] || !["playing", "error"].includes(state))
    return c.json({ error: "状态参数错误" }, 400);
  if (state === "error" && sourceActivities(source).play?.state === "error")
    return c.json({ ok: true });
  updateStatus(source, "play", {
    state: state === "playing" ? "ok" : "error",
    message:
      state === "playing"
        ? "浏览器已开始播放"
        : "浏览器无法加载音频，请重新播放或切换来源",
  });
  return c.json({ ok: true });
});
app.get("/api/media/:token", (c) =>
  streamMedia(c.req.param("token"), c.req.header("range"), c.req.raw.signal, c.req.header("X-Music-Preload") === "1"),
);
app.get("/api/media/:token/info", async (c) => c.json(await mediaDetails(c.req.param("token")) ?? {}));

app.post("/api/extract-media", async (c) => {
  const body = await c.req.json().catch(() => null);
  const rawUrl = typeof body?.url === "string" ? body.url : "";
  if (!rawUrl.trim() || rawUrl.length > 4096) {
    return c.json({ error: "请输入有效的网页地址或媒体直链" }, 400);
  }
  try {
    const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(25000)]);
    const result = await extractWebMedia(rawUrl, { signal });
    return c.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "网页媒体提取失败";
    return c.json({ error: msg }, 400);
  }
});

app.get("/api/extract-media/stream/:token", (c) =>
  streamExtractedDownload(c.req.param("token"), c.req.raw.signal),
);

app.post("/api/extract-media/play", async (c) => {
  const body = await c.req.json().catch(() => null);
  try {
    const playback = await resolveExtractedStreamPlayback(body || {}, c.req.raw.signal);
    return c.json(playback);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "无法解析该流媒体链接";
    return c.json({ error: msg }, 400);
  }
});

app.get("/api/settings", (c) =>
  c.json({ baseUrl: settings.baseUrl, hasApiKey: Boolean(settings.apiKey) }),
);
app.post("/api/settings", async (c) => {
  const input = await c.req.json();
  let url: URL;
  try {
    url = new URL(input.baseUrl);
  } catch {
    return c.json({ error: "请输入有效的服务地址" }, 400);
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return c.json(
      { error: "服务地址仅支持 HTTP/HTTPS，不包含账号、查询参数或片段" },
      400,
    );
  const next = {
    baseUrl: url.href.replace(/\/$/, ""),
    apiKey:
      typeof input.apiKey === "string" && input.apiKey
        ? input.apiKey
        : settings.apiKey,
  };
  await mkdir(new URL("../.local/", import.meta.url), { recursive: true });
  await writeFile(settingsPath, JSON.stringify(next), { mode: 0o600 });
  settings = next;
  return c.json({ ok: true });
});
app.post("/api/status", async (c) => {
  try {
    const result = await axios.get(settings.baseUrl, {
      timeout: 12000,
      validateStatus: () => true,
    });
    return c.json({
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      message:
        result.status === 503
          ? "默认解析服务已暂停（503），在线歌曲无法取得播放地址。"
          : `服务返回 HTTP ${result.status}；歌曲可用性以实际播放为准。`,
    });
  } catch (error) {
    return c.json({ ok: false, message: publicError(error) });
  }
});
// Only explicit plugin exports are callable. Never execute user-supplied plugins.
const cache = new Map<string, { expires: number; value: unknown }>();
app.post("/api/call", async (c) => {
  const { source, method, args } = await c.req.json();
  const sheet = isSheetSource(source);
  if (sheet) {
    if (!["getRecommendSheetTags", "getRecommendSheetsByTag", "getMusicSheetInfo"].includes(method) ||
        !Array.isArray(args) || args.length > 2)
      return c.json({ error: "歌单参数错误" }, 400);
  } else {
    try {
      validateCall(source, method, args);
    } catch (error) {
      return c.json({ error: publicError(error) }, 400);
    }
  }
  const key = JSON.stringify([source, method, args]);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    const result = hit.value as any;
    const count = Array.isArray(result?.data) ? result.data.length : undefined;
    updateStatus(
      source,
      method === "search"
        ? "search"
        : method === "getLyric"
          ? "lyric"
          : "browse",
      {
        state: "ok",
        message:
          count !== undefined ? `返回 ${count} 条（缓存）` : "请求成功（缓存）",
        count,
      },
    );
    return c.json({ data: hit.value });
  }
  const value = sheet
    ? await sheetCall(source, method, args, c.req.raw.signal)
    : await runProvider(source, method, args);
  if (value == null)
    return c.json({ error: "音源未返回数据，请确认链接或切换音源" }, 502);
  if (cache.size >= 100) cache.delete(cache.keys().next().value!);
  cache.set(key, { value, expires: Date.now() + 60000 });
  return c.json({ data: value });
});
app.post("/api/play-url", async (c) => {
  const { source, item, quality = "best", preload } = await c.req.json();
  if (source === sharedFileSource) {
    if (!isSharedAudio(item?.id)) return c.json({ error: "该音频已取消分享" }, 410);
    return c.json({ url: "/api/media/" + item.id, format: "audio", source });
  }
  if ((!providers[source] && !needsMatch(source)) || !item || !["best", "128k", "320k"].includes(quality))
    return c.json({ error: "播放参数错误" }, 400);
  if (needsMatch(source)) {
    const stream = await matchRecording(item, quality, c.req.raw.signal);
    return c.json(stream);
  }
  // Preparing the next track should not overwrite the status of the current song.
  const finish = preload === true ? () => {} : startOperation(source, "play");
  try {
    const provider = ensureProvider(source);
    if (typeof provider.plugin.getMediaSource !== "function")
      throw new Error("此音源仅提供歌词，不提供音频");
    let result: any;
    if (provider.kind === "huibq") {
      const id = audioId(source, item);
      const response = await axios.get(
        `${settings.baseUrl}/url/${source}/${encodeURIComponent(id)}/${quality === "best" ? "320k" : quality}`,
        { headers: { "X-Request-Key": settings.apiKey }, timeout: 15000 },
      );
      const body = response.data;
      const messages: Record<number, string> = {
        1: "当前 IP 被音源限制，请停止重试",
        2: "无法获取该歌曲地址，请切换歌曲或音源",
        4: "解析服务内部错误",
        5: "请求过于频繁，请稍后再试",
        6: "音源不接受该歌曲或音质参数",
      };
      if (body.code != null && Number(body.code) !== 0)
        throw new Error(messages[body.code] || "解析服务返回错误");
      result = body;
    } else {
      const pluginQuality = quality === "best"
        ? source === "yinyuetai" ? "high" : ["audiomack", "maoerfm"].includes(source) ? "standard" : "super"
        : quality === "128k" && !["audiomack", "yinyuetai"].includes(source) ? "low" : "standard";
      result = await requestContext.run(AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(20000)]), () =>
        provider.plugin.getMediaSource(item, pluginQuality),
      );
      if (result?.needMatch) {
        const matched = await matchRecording(item, quality, c.req.raw.signal);
        finish({ state: "ok", message: `已自动匹配 ${matched.service} 原唱音源` });
        return c.json(matched);
      }
    }
    const playback = registerChoices(source, result);
    finish({ state: "ok", message: "已取得地址，等待浏览器播放" });
    return c.json({
      ...playback,
      source,
      service: provider.kind === "huibq" ? "Huibq 解析服务" : provider.name,
    });
  } catch (error) {
    finish({
      state: missingConfig(source).length ? "unconfigured" : "error",
      message: publicError(error),
    });
    return c.json({ error: publicError(error) }, 502);
  }
});
app.post("/api/check-track", async (c) => {
  const input = await c.req.json();
  if (input?.source === sharedFileSource) return c.json({ ok: isSharedAudio(input.item?.id) });
  if (!input || (!providers[input.source] && !needsMatch(input.source))) return c.json({ error: "此音源已移除或不存在" }, 400);
  const finish = startOperation(input.source, "check");
  const response = await app.request(new URL("/api/play-url", c.req.url).href, {
    method: "POST", headers: { "Content-Type": "application/json", cookie: c.req.header("cookie") || "" },
    body: JSON.stringify(input),
  });
  const result = await response.json() as { url?: string; fallbacks?: { url: string }[]; error?: string };
  if (!response.ok || !result.url) {
    finish({ state: "error", message: result.error || "无法取得播放地址" });
    return c.json({ error: result.error || "无法取得播放地址" }, 502);
  }
  try {
    if (needsMatch(input.source)) {
      // Matched playback has already verified the first bytes.
      finish({ state: "ok", message: "匹配版本检查通过" });
      return c.json({ ok: true });
    }
    const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(8000)]);
    const choices = [result.url, ...(result.fallbacks || []).map(option => option.url)];
    for (const url of choices) {
      try { await checkMedia(url, signal); break; }
      catch (error) { if (signal.aborted || url === choices.at(-1)) throw error; }
    }
    finish({ state: "ok", message: "播放资源检查通过" });
    return c.json({ ok: true });
  } catch (error) {
    finish({ state: "error", message: publicError(error) });
    return c.json({ error: publicError(error) }, 502);
  }
});
app.all("/api/*", (c) => c.json({ error: "接口不存在" }, 404));
