import { computed, ref, shallowRef } from "vue";
import { normalizeAvatarIndex } from "../shared/avatars";
import {
  levelExpInterval,
  listeningExp,
  listeningLevel,
  listeningTier,
  listeningTierName,
  listeningTitle,
  maxLevel,
  nextListeningTitle,
} from "../shared/listening";
import type { TodayTopSong } from "../shared/listening-stats";
import type { Broadcast, Listener, Profile } from "../shared/room";
import { compactSongTitle } from "../shared/title";

export interface AvatarSubject {
  id?: string;
  name: string;
  avatar?: number;
  avatarUrl?: string;
  level?: number;
  exp?: number;
  progress?: number;
  online?: boolean;
  listening?: boolean;
  multiplier?: number;
  studioPeers?: number;
  mine?: boolean;
  rank?: number;
  hostId?: string | null;
  listeners?: number;
  title?: string | null;
  artist?: string | null;
  playing?: boolean;
  uploading?: boolean;
  unattended?: boolean;
  hideTitle?: boolean;
  todayTopSong?: TodayTopSong | null;
}

export interface AvatarRoomSnapshot {
  me: (Profile & { ip?: string }) | null;
  users: Listener[];
  listenedMs: number;
  expMultiplier: number;
  currentTrack: { title?: string | null; artist?: string | null } | null;
  playing: boolean;
  following: Profile | null;
  roomTrack: Broadcast | null;
}

export interface AvatarListeningInfo {
  kind: "playing" | "following" | "paused" | "idle" | "offline";
  label: string;
  detail: string;
}

export interface AvatarCardData {
  id?: string;
  name: string;
  avatar: number;
  avatarUrl?: string;
  isMe: boolean;
  online: boolean;
  rank?: number;
  level: number;
  levelTitle: string;
  tier: number;
  tierName: string;
  nextTitle: string;
  atMaxTitle: boolean;
  exp: number;
  levelCurrentExp: number;
  levelRemainingExp: number;
  progressPct: number;
  multiplier: number;
  rateText: string;
  statusBadge: string;
  listeningState: AvatarListeningInfo;
  todayTopSong: TodayTopSong | null;
}

export interface AnchorBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function formatSongLine(rawTitle?: string | null, rawArtist?: string | null): string {
  const raw = (rawTitle || "").trim();
  if (!raw) return "";
  if (raw === "歌名已隐藏") return "歌名已隐藏";
  const title = compactSongTitle(raw) || raw;
  const artist = (rawArtist || "").trim();
  return artist ? `${title} - ${artist}` : title;
}

function formatRateText(online: boolean, multiplier: number, listeningKind: AvatarListeningInfo["kind"]): string {
  if (!online) return "离线";
  const mult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : listeningKind === "playing" || listeningKind === "following" ? 2 : 1;
  if (mult >= 2.5) return `共鸣 ${mult}×`;
  if (mult >= 1.8) return `听歌 ${mult}×`;
  return "在线 1×";
}

export function resolveAvatarCardData(
  subject: AvatarSubject,
  ctx?: AvatarRoomSnapshot | null,
): AvatarCardData {
  const me = ctx?.me ?? null;
  const users = ctx?.users ?? [];

  const isMe = Boolean(
    subject.mine ||
      (me && subject.id && subject.id === me.id) ||
      (me && !subject.id && subject.name === me.name),
  );

  const liveUser =
    (subject.id ? users.find((u) => u.id === subject.id) : undefined) ??
    (isMe && me ? users.find((u) => u.id === me.id) : undefined) ??
    (!subject.id ? users.find((u) => u.name === subject.name) : undefined);

  const name = liveUser?.name || (isMe && me?.name) || subject.name || "听众";
  const avatar = normalizeAvatarIndex(
    liveUser?.avatar ?? (isMe ? me?.avatar : undefined) ?? subject.avatar,
  );
  const avatarUrl =
    liveUser?.avatarUrl ??
    (isMe ? me?.avatarUrl : undefined) ??
    subject.avatarUrl ??
    undefined;

  const online = isMe || Boolean(liveUser) || Boolean(subject.online);

  const meMs = ctx?.listenedMs ?? 0;
  const rawLevel = isMe && meMs > 0
    ? listeningLevel(meMs)
    : (liveUser?.level ?? (isMe ? me?.level : undefined) ?? subject.level ?? 1);
  const level = Math.max(1, Math.floor(rawLevel || 1));

  let exp: number;
  if (isMe && meMs > 0) {
    exp = listeningExp(meMs);
  } else if (typeof liveUser?.exp === "number" && Number.isFinite(liveUser.exp)) {
    exp = Math.max(0, Math.floor(liveUser.exp));
  } else if (typeof subject.exp === "number" && Number.isFinite(subject.exp)) {
    exp = Math.max(0, Math.floor(subject.exp));
  } else if (typeof me?.exp === "number" && isMe && Number.isFinite(me.exp)) {
    exp = Math.max(0, Math.floor(me.exp));
  } else {
    const fallbackProgress = typeof subject.progress === "number" && Number.isFinite(subject.progress)
      ? Math.round(Math.min(0.999, Math.max(0, subject.progress)) * levelExpInterval)
      : 0;
    exp = Math.max(0, (level - 1) * levelExpInterval + fallbackProgress);
  }

  const levelCurrentExp = exp % levelExpInterval;
  const levelRemainingExp = levelExpInterval - levelCurrentExp;
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round((levelCurrentExp / levelExpInterval) * 100)),
  );

  let listeningState: AvatarListeningInfo;
  if (isMe && ctx) {
    const host = ctx.following;
    if (host) {
      const hidden = Boolean(ctx.roomTrack?.hideTitle) || ctx.currentTrack?.title === "歌名已隐藏";
      const songLine = hidden
        ? "歌名已隐藏"
        : formatSongLine(ctx.currentTrack?.title, ctx.currentTrack?.artist) || "等待主播播放";
      listeningState = {
        kind: "following",
        label: `正在跟听 ${host.name}`,
        detail: songLine,
      };
    } else if (ctx.currentTrack?.title) {
      listeningState = {
        kind: ctx.playing ? "playing" : "paused",
        label: ctx.playing ? "正在收听" : "已暂停",
        detail: formatSongLine(ctx.currentTrack.title, ctx.currentTrack.artist),
      };
    } else {
      listeningState = {
        kind: "idle",
        label: "当前状态",
        detail: "空闲在线 · 暂未播放",
      };
    }
  } else if (liveUser) {
    if (liveUser.hostId) {
      const hostUser = users.find((u) => u.id === liveUser.hostId);
      const hostName = hostUser?.name || "演播厅";
      const hostHidden = Boolean(hostUser?.hideTitle) || hostUser?.title === "歌名已隐藏";
      const hostSong = hostHidden
        ? "歌名已隐藏"
        : formatSongLine(hostUser?.title, hostUser?.artist) || "同步跟听中";
      listeningState = {
        kind: "following",
        label: `正在跟听 ${hostName}`,
        detail: hostSong,
      };
    } else if (liveUser.uploading) {
      listeningState = {
        kind: "playing",
        label: "演播厅准备中",
        detail: liveUser.hideTitle
          ? "正在上传本地音频"
          : formatSongLine(liveUser.title, liveUser.artist) || "正在上传本地音频",
      };
    } else if (liveUser.title) {
      const hidden = liveUser.hideTitle || liveUser.title === "歌名已隐藏";
      listeningState = {
        kind: liveUser.playing ? "playing" : "paused",
        label: liveUser.unattended ? "无人值守广播" : liveUser.playing ? "正在收听" : "已暂停",
        detail: hidden ? "歌名已隐藏" : formatSongLine(liveUser.title, liveUser.artist),
      };
    } else {
      listeningState = {
        kind: "idle",
        label: "当前状态",
        detail: "空闲在线 · 暂未播放",
      };
    }
  } else if (subject.title) {
    const hidden = Boolean(subject.hideTitle) || subject.title === "歌名已隐藏";
    listeningState = {
      kind: subject.playing ? "playing" : "paused",
      label: subject.playing ? "正在收听" : "已暂停",
      detail: hidden ? "歌名已隐藏" : formatSongLine(subject.title, subject.artist),
    };
  } else if (subject.listening) {
    listeningState = {
      kind: "playing",
      label: "当前状态",
      detail: "正在收听音乐",
    };
  } else if (online) {
    listeningState = {
      kind: "idle",
      label: "当前状态",
      detail: "空闲在线 · 暂未播放",
    };
  } else {
    listeningState = {
      kind: "offline",
      label: "当前状态",
      detail: "当前离线",
    };
  }

  const multiplier = isMe && ctx
    ? ctx.expMultiplier
    : (liveUser?.multiplier ?? subject.multiplier ?? (online ? (listeningState.kind === "playing" || listeningState.kind === "following" ? 2 : 1) : 0));

  let statusBadge: string;
  if (isMe) {
    statusBadge = liveUser && liveUser.listeners > 0 ? `我 · ${liveUser.listeners}人跟听` : "我";
  } else if (liveUser) {
    if (liveUser.unattended) statusBadge = `无人值守 · ${liveUser.listeners}人跟听`;
    else if (liveUser.listeners > 0) statusBadge = `主播 · ${liveUser.listeners}人跟听`;
    else if (liveUser.hostId) statusBadge = "跟听中";
    else if (liveUser.playing) statusBadge = "听歌中";
    else statusBadge = "在线";
  } else {
    statusBadge = online ? (subject.listening ? "听歌中" : "在线") : "离线";
  }

  const peerHidesTitle = !isMe && Boolean(liveUser?.hideTitle ?? subject.hideTitle);
  const rawTopSong = peerHidesTitle
    ? null
    : liveUser && liveUser.todayTopSong !== undefined
      ? liveUser.todayTopSong
      : subject.todayTopSong !== undefined
        ? subject.todayTopSong
        : isMe
          ? (me?.todayTopSong ?? null)
          : null;
  const todayTopSong: TodayTopSong | null =
    rawTopSong && rawTopSong.plays > 0 && rawTopSong.title.trim()
      ? {
          title: compactSongTitle(rawTopSong.title) || rawTopSong.title.trim(),
          ...(rawTopSong.artist ? { artist: rawTopSong.artist } : {}),
          plays: Math.floor(rawTopSong.plays),
          ...(rawTopSong.track ? { track: rawTopSong.track } : {}),
        }
      : null;

  return {
    id: liveUser?.id ?? subject.id,
    name,
    avatar,
    avatarUrl,
    isMe,
    online,
    rank: subject.rank,
    level,
    levelTitle: listeningTitle(level),
    tier: listeningTier(level),
    tierName: listeningTierName(level),
    nextTitle: nextListeningTitle(level),
    atMaxTitle: level >= maxLevel,
    exp,
    levelCurrentExp,
    levelRemainingExp,
    progressPct,
    multiplier,
    rateText: formatRateText(online, multiplier, listeningState.kind),
    statusBadge,
    listeningState,
    todayTopSong,
  };
}

let roomGetter: (() => AvatarRoomSnapshot) | null = null;
const contextVersion = ref(0);

export function bindAvatarRoomContext(getter: () => AvatarRoomSnapshot): () => void {
  roomGetter = getter;
  contextVersion.value++;
  return () => {
    if (roomGetter === getter) {
      roomGetter = null;
      contextVersion.value++;
    }
  };
}

export function readAvatarRoomSnapshot(): AvatarRoomSnapshot | null {
  void contextVersion.value;
  return roomGetter ? roomGetter() : null;
}

export function resolveLiveAvatarMedia(
  subject?: AvatarSubject | null,
  fallbackAvatar = 0,
  fallbackSrc?: string,
): { avatar: number; src?: string; level?: number; playing: boolean } {
  const snap = readAvatarRoomSnapshot();
  if (!subject || !snap) {
    const fallbackLevel =
      typeof subject?.level === "number" && Number.isFinite(subject.level)
        ? Math.max(1, Math.floor(subject.level))
        : undefined;
    const fallbackPlaying = Boolean(
      subject?.playing || (subject?.online && subject?.listening),
    );
    return {
      avatar: normalizeAvatarIndex(subject?.avatar ?? fallbackAvatar),
      src: fallbackSrc || subject?.avatarUrl || undefined,
      level: fallbackLevel,
      playing: fallbackPlaying,
    };
  }
  const me = snap.me;
  const isMe = Boolean(
    subject.mine ||
      (me && subject.id && subject.id === me.id) ||
      (me && !subject.id && subject.name === me.name),
  );
  const liveUser =
    (subject.id ? snap.users.find((u) => u.id === subject.id) : undefined) ??
    (isMe && me ? snap.users.find((u) => u.id === me.id) : undefined);

  const liveLevelRaw =
    isMe && snap.listenedMs > 0
      ? listeningLevel(snap.listenedMs)
      : (liveUser?.level ?? (isMe ? me?.level : undefined) ?? subject.level);
  const resolvedLevel =
    typeof liveLevelRaw === "number" && Number.isFinite(liveLevelRaw)
      ? Math.max(1, Math.floor(liveLevelRaw))
      : undefined;

  let resolvedPlaying = false;
  if (isMe) {
    resolvedPlaying = Boolean(snap.playing || liveUser?.playing);
  } else if (liveUser) {
    if (liveUser.playing) {
      resolvedPlaying = true;
    } else if (liveUser.hostId) {
      const followedHost = snap.users.find((u) => u.id === liveUser.hostId);
      resolvedPlaying = Boolean(followedHost?.playing);
    }
  } else {
    resolvedPlaying = Boolean(subject.playing || (subject.online && subject.listening));
  }

  if (liveUser) {
    return {
      avatar: normalizeAvatarIndex(liveUser.avatar),
      src: liveUser.avatarUrl || undefined,
      level: resolvedLevel,
      playing: resolvedPlaying,
    };
  }
  if (isMe && me) {
    return {
      avatar: normalizeAvatarIndex(me.avatar),
      src: me.avatarUrl || undefined,
      level: resolvedLevel,
      playing: resolvedPlaying,
    };
  }
  return {
    avatar: normalizeAvatarIndex(subject.avatar ?? fallbackAvatar),
    src: fallbackSrc || subject.avatarUrl || undefined,
    level: resolvedLevel,
    playing: resolvedPlaying,
  };
}

const hoveredSubject = shallowRef<AvatarSubject | null>(null);
const hoveredAnchorEl = shallowRef<HTMLElement | null>(null);
const hoveredRect = shallowRef<AnchorBox | null>(null);
const lightboxSubject = shallowRef<AvatarSubject | null>(null);
const lightboxSrcOverride = ref<string | undefined>(undefined);

let openTimer = 0;
let closeTimer = 0;
let warmUntil = 0;

function clearTimers() {
  if (typeof window === "undefined") return;
  if (openTimer) {
    window.clearTimeout(openTimer);
    openTimer = 0;
  }
  if (closeTimer) {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  }
}

function measureRect(el: HTMLElement): AnchorBox {
  const r = el.getBoundingClientRect();
  return {
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

export function refreshHoveredAvatarRect() {
  const el = hoveredAnchorEl.value;
  if (!el || !el.isConnected) {
    closeAvatarHoverImmediate();
    return;
  }
  hoveredRect.value = measureRect(el);
}

export function scheduleOpenAvatarHover(subject: AvatarSubject, anchor: HTMLElement) {
  if (typeof window === "undefined") return;
  clearTimers();
  const now = Date.now();
  const immediate = Boolean(hoveredSubject.value) || now < warmUntil;
  const commit = () => {
    openTimer = 0;
    if (!anchor.isConnected) return;
    hoveredAnchorEl.value = anchor;
    hoveredRect.value = measureRect(anchor);
    hoveredSubject.value = subject;
    warmUntil = Date.now() + 450;
  };
  if (immediate) commit();
  else openTimer = window.setTimeout(commit, 90);
}

export function keepAvatarHoverOpen() {
  if (typeof window === "undefined") return;
  if (closeTimer) {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  }
}

export function scheduleCloseAvatarHover(anchor?: HTMLElement) {
  if (typeof window === "undefined") return;
  if (openTimer) {
    window.clearTimeout(openTimer);
    openTimer = 0;
  }
  if (anchor && hoveredAnchorEl.value && hoveredAnchorEl.value !== anchor) return;
  if (closeTimer) window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    closeTimer = 0;
    closeAvatarHoverImmediate();
  }, 140);
}

export function closeAvatarHoverImmediate(anchor?: HTMLElement) {
  if (anchor && hoveredAnchorEl.value && hoveredAnchorEl.value !== anchor) return;
  clearTimers();
  if (hoveredSubject.value) warmUntil = Date.now() + 320;
  hoveredSubject.value = null;
  hoveredAnchorEl.value = null;
  hoveredRect.value = null;
}

export function openAvatarLightbox(subject: AvatarSubject, explicitSrc?: string) {
  const card = resolveAvatarCardData(subject, readAvatarRoomSnapshot());
  const src = explicitSrc || card.avatarUrl;
  if (!src) return false;
  closeAvatarHoverImmediate();
  lightboxSubject.value = subject;
  lightboxSrcOverride.value = src;
  return true;
}

export function closeAvatarLightbox() {
  lightboxSubject.value = null;
  lightboxSrcOverride.value = undefined;
}

export const activeHoverCard = computed<AvatarCardData | null>(() => {
  if (!hoveredSubject.value) return null;
  return resolveAvatarCardData(hoveredSubject.value, readAvatarRoomSnapshot());
});

export const activeHoverAnchor = computed(() => hoveredRect.value);

export const activeLightboxCard = computed<(AvatarCardData & { previewSrc: string }) | null>(() => {
  if (!lightboxSubject.value) return null;
  const data = resolveAvatarCardData(lightboxSubject.value, readAvatarRoomSnapshot());
  const previewSrc = lightboxSrcOverride.value || data.avatarUrl;
  if (!previewSrc) return null;
  return { ...data, previewSrc };
});
