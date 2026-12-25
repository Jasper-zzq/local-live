import { randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { TLSSocket } from "node:tls";
import { WebSocket, WebSocketServer } from "ws";
import { historyLimit, reloadGrace, songRequestLifetime, type SongVote, type ChatBox, type Broadcast, type Clock, type Listener,
  type GiftMessage, type Profile, type RoomCommand, type RoomEvent, type RoomThemeId, type StudioBackdrop, type StudioInviteMessage } from "../shared/room.js";
import { comboWindow, findGift } from "../shared/gifts.js";
import { studioArtwork } from "../shared/room-artwork.js";
import {
  getSession,
  grantOwnerExp,
  offlineActivity,
  onExpGain,
  onNicknameChange,
  saveListening,
  setRoomPresenceProvider,
  type RoomPresenceInfo,
  type Session,
} from "./session.js";
import { calcExpMultiplier, listeningExp, listeningLevel, listeningTitle } from "../shared/listening.js";
import { creditOnline, listeningMeter } from "./listening.js";
import {
  createListeningStatsSampler,
  queryOwnerTodayTopSong,
  sanitizePlayableTrack,
} from "./listening-stats.js";
import { onPlaylistsChanged } from "./playlists.js";
import { allowedHost } from "./access.js";
import { isRegisteredMedia } from "./media.js";
import { reserveAudio } from "./room-audio.js";
import { isValidRoomWallpaperUrl } from "./room-wallpaper.js";
import { reserveStudioFile, StudioQueue, validDuration, validStudio } from "./studio.js";
import { studioIdleMs, type StudioOptions, type StudioResume } from "../shared/studio.js";

const VALID_ROOM_THEMES = new Set<RoomThemeId>(["titanium", "frost", "sky", "mono", "custom"]);
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

function sanitizeStudioBackdrop(raw: unknown): StudioBackdrop | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const theme = obj.theme as RoomThemeId;
  if (typeof theme !== "string" || !VALID_ROOM_THEMES.has(theme)) return undefined;
  if (theme !== "custom") {
    return { theme };
  }
  const accent = typeof obj.accent === "string" && HEX_COLOR_RE.test(obj.accent) ? obj.accent.toLowerCase() : "#8b5cf6";
  const canvasColor =
    typeof obj.canvasColor === "string" && HEX_COLOR_RE.test(obj.canvasColor)
      ? obj.canvasColor.toLowerCase()
      : "#1d1830";
  const mode = obj.mode === "light" ? "light" : "dark";
  const clampInt = (val: unknown, min: number, max: number, fb: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fb;
  };
  const clean: StudioBackdrop = {
    theme: "custom",
    accent,
    canvasColor,
    mode,
    glassOpacity: clampInt(obj.glassOpacity, 35, 92, 72),
    wallpaperMode: obj.wallpaperMode === "original" ? "original" : "blur",
    blurAmount: clampInt(obj.blurAmount, 20, 96, 56),
    dimAmount: clampInt(obj.dimAmount, 0, 75, 26),
  };
  if (isValidRoomWallpaperUrl(obj.wallpaperUrl)) {
    clean.wallpaperUrl = obj.wallpaperUrl;
  }
  return clean;
}

interface Peer {
  socket: WebSocket;
  reloadKey: string;
  detached?: () => void;
  session: Session;
  profile: Profile;
  expires: number;
  publicKey: string;
  host: Peer | null;
  track: Broadcast | null;
  backdrop?: StudioBackdrop;
  hideTitle: boolean;
  combo?: GiftMessage;
  upload?: ReturnType<typeof reserveStudioFile>;
  studio?: StudioOptions;
  playlist?: StudioQueue;
  changing?: symbol;
  idleSince?: number;
  lastSync?: number;
  cancelRequest?: () => void;
  requestedFiles: Map<string, { release: () => void; expired: boolean }>;
  at: number;
  onlineAt: number;
  tzOffset?: number;
  alive: boolean;
}

const roomPath = /^\/api\/room\/ws(?:\?resume=([a-f0-9-]{36}))?$/;

function send(peer: Peer, event: RoomEvent) {
  if (peer.socket.readyState !== WebSocket.OPEN) return;
  if (peer.socket.bufferedAmount > 4 * 1024 * 1024) return peer.socket.terminate();
  peer.socket.send(JSON.stringify(event));
}

function displayName(base: string, taken: Set<string>) {
  let name = base;
  for (let i = 2; taken.has(name); i++) name = base + " (" + i + ")";
  taken.add(name);
  return name;
}

function validBox(box?: ChatBox): ChatBox | undefined {
  if (!box || typeof box.nonce !== "string" || !/^[A-Za-z0-9+/]{32}$/.test(box.nonce) ||
      typeof box.body !== "string" || box.body.length < 24 || box.body.length > 12288 ||
      !/^[A-Za-z0-9+/]+=*$/.test(box.body)) return;
  return { nonce: box.nonce, body: box.body };
}

function validClock(clock: Clock) {
  return clock && typeof clock.playing === "boolean" &&
    Number.isFinite(clock.position) && clock.position >= 0 && clock.position <= 604800;
}

// Pick fields explicitly. Never relay arbitrary URLs, plugin data, or local filenames as IDs.
function sanitize(track: Broadcast, host: Peer): Broadcast | null {
  if (!validClock(track) || typeof track.id !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(track.id) ||
      typeof track.url !== "string" || (track.url !== "local" && !isRegisteredMedia(track.url) && !host.requestedFiles.has(track.url)) ||
      typeof track.title !== "string" || typeof track.artist !== "string" ||
      typeof track.hideTitle !== "boolean" || typeof track.hideLyrics !== "boolean" ||
      typeof track.lyrics !== "string" || track.lyrics.length > 200000 ||
      !Number.isFinite(track.offset) || !Array.isArray(track.queue) || track.queue.length > 100 ||
      !track.queue.every((value) => typeof value === "string") ||
      ![track.index, track.total, track.queueStart].every(Number.isSafeInteger)) return null;
  const { hideTitle, hideLyrics } = track;
  const originTrack = hideTitle ? undefined : sanitizePlayableTrack(track.track);
  return {
    id: track.id, url: track.url, hls: track.url !== "local" && track.hls === true,
    title: hideTitle ? "歌名已隐藏" : track.title.slice(0, 200),
    artist: hideTitle ? "" : track.artist.slice(0, 100),
    artwork: hideTitle ? undefined : studioArtwork({ artwork: track.artwork }),
    ...(originTrack ? { track: originTrack } : {}),
    hideTitle, hideLyrics,
    lyrics: hideLyrics ? "" : hideTitle ? track.lyrics.replace(/\[(ti|ar|al|by):[^\]]*\]/gi, "") : track.lyrics,
    offset: Math.max(-30, Math.min(track.offset, 30)),
    queue: hideTitle ? [] : track.queue.map(title => title.slice(0, 200)),
    index: hideTitle ? -1 : track.index, total: hideTitle ? 0 : track.total,
    queueStart: hideTitle ? 0 : track.queueStart,
    position: track.position, playing: track.playing,
  };
}

function snapshot(peer: Peer): Clock {
  const { position, playing } = peer.track!;
  const elapsed = playing ? Math.max(0, Date.now() - peer.at) / 1000 : 0;
  return { playing, position: Math.min(peer.studio?.duration || Infinity, position + elapsed) };
}

function share(host: Peer, listener: Peer) {
  const track = host.track;
  send(listener, { type: "broadcast", host: host.profile,
    track: track ? { ...track, ...snapshot(host), url: track.url === "local" ? "" : track.url } : null });
}

function clearTrack(peer: Peer, nextUrl?: string) {
  const previous = peer.track?.url;
  if (previous && previous !== nextUrl) {
    const file = peer.requestedFiles.get(previous);
    if (file?.expired) file.release();
  }
  if (peer.upload && !peer.playlist?.owns(peer.upload)) peer.upload.release();
  peer.upload = undefined;
  peer.changing = undefined;
  peer.track = null;
}

function closeStudio(peer: Peer) {
  peer.playlist?.reset(peer.upload);
  peer.playlist = undefined;
  peer.studio = undefined;
  clearTrack(peer);
}

function studioState(peer: Peer): StudioResume | undefined {
  if (!peer.studio || !peer.track) return;
  const { id, url, hls, hideTitle, hideLyrics } = peer.track;
  return { ...peer.studio, hideTitle, hideLyrics, source: { id, url, hls, ...snapshot(peer) } };
}

export function attachRoom(server: Server) {
  let closed = false;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  const peers = new Map<string, Peer>();

  // Count distinct listener accounts following `hostPeer` (excluding the host's own tabs).
  function uniqueFollowerCount(hostPeer: Peer): number {
    const owners = new Set<string>();
    for (const p of peers.values()) {
      if (!p.detached && p.host === hostPeer && p.session.owner !== hostPeer.session.owner) {
        owners.add(p.session.owner);
      }
    }
    return owners.size;
  }

  function peerExpState(peer: Peer): { listening: boolean; multiplier: number; studioPeers: number } {
    const hostPeer = peer.host ?? peer;
    const isListening = Boolean(hostPeer.track?.playing);
    if (!isListening) return { listening: false, multiplier: 1, studioPeers: 0 };
    const followers = uniqueFollowerCount(hostPeer);
    const isHost = peer.host === null && followers > 0;
    const studioPeers = followers > 0 || peer.host !== null ? followers + 1 : 0;
    const multiplier = calcExpMultiplier({
      listening: true,
      followers: peer.host !== null ? Math.max(1, followers) : followers,
      isHost,
    });
    return { listening: true, multiplier, studioPeers };
  }

  function sessionBestMultiplier(session: Session): number {
    let best = 1;
    for (const p of peers.values()) {
      const activeUnattended = Boolean(p.detached && p.studio?.unattended && p.track?.playing);
      if (p.session.owner === session.owner && (!p.detached || activeUnattended)) {
        best = Math.max(best, peerExpState(p).multiplier);
      }
    }
    return best;
  }

  const unsubscribePresence = setRoomPresenceProvider(() => {
    const map = new Map<string, RoomPresenceInfo>();
    for (const peer of peers.values()) {
      const isOnline = !peer.detached || Boolean(peer.studio?.unattended && peer.track?.playing);
      if (!isOnline) continue;
      const state = peerExpState(peer);
      const isHidden = Boolean(peer.hideTitle || peer.track?.hideTitle);
      const prev = map.get(peer.session.owner);
      map.set(peer.session.owner, {
        online: true,
        listening: Boolean(prev?.listening || state.listening),
        multiplier: Math.max(prev?.multiplier ?? 1, state.multiplier),
        studioPeers: Math.max(prev?.studioPeers ?? 0, state.studioPeers),
        hideTitle: Boolean(prev?.hideTitle || isHidden),
      });
    }
    return map;
  });

  const unsubscribeExpGain = onExpGain((notice) => {
    let promoted = false;
    for (const tab of peers.values()) {
      if (tab.session.owner !== notice.owner) continue;
      const nextExp = listeningExp(notice.totalMs);
      tab.profile.exp = nextExp;
      if (tab.profile.level !== notice.level) {
        tab.profile.level = notice.level;
        promoted = true;
      }
      if (!tab.detached) {
        send(tab, {
          type: "exp-gain",
          amount: notice.amount,
          reason: notice.reason,
          kind: notice.kind,
          ms: notice.totalMs,
        });
        if (notice.level > notice.previousLevel) {
          send(tab, {
            type: "exp-gain",
            amount: 0,
            reason: `升级 Lv.${notice.level} · ${listeningTitle(notice.level)}`,
            kind: "levelup",
            ms: notice.totalMs,
          });
        }
      }
    }
    if (promoted) announce();
  });

  const unsubscribePlaylists = onPlaylistsChanged(() => {
    for (const peer of peers.values()) send(peer, { type: "playlists-changed" });
  });
  // One choice per login, even across tabs. Only sessions that received
  // the card may vote. Do not retain the chat text or playback URL here.
  const polls = new Map<
    string,
    {
      until: number;
      choices: Map<symbol, SongVote>;
      requesterOwner: string;
      hostOwner: string;
      votedVoters: Set<symbol>;
      upVoters: Set<symbol>;
    }
  >();
  const requestedSongs = new Map<
    string,
    { requesterOwner: string; hostOwner: string; rewarded: boolean; until: number }
  >();
  const chatExpAt = new Map<string, number>();
  const studioEntryAt = new Map<string, number>();
  const studioInviteAt = new Map<string, number>();
  const studioInviteExpAt = new Map<string, number>();
  const requestExpAt = new Map<string, number>();
  const voteExpHistory = new Map<string, number[]>();
  const giftExpBudget = new Map<string, { windowAt: number; earned: number }>();
  let lastSceneRainAt = 0;

  function canEarnGiftExp(owner: string, amount: number, now: number): number {
    const slot = giftExpBudget.get(owner);
    if (!slot || now - slot.windowAt >= 60_000) {
      const grant = Math.min(40, amount);
      giftExpBudget.set(owner, { windowAt: now, earned: grant });
      return grant;
    }
    const remaining = Math.max(0, 40 - slot.earned);
    const grant = Math.min(remaining, amount);
    slot.earned += grant;
    return grant;
  }

  const online = () => new Set([...peers.values()].filter(peer => !peer.detached).map(peer => peer.session));
  function announce() {
    const counts = new Map<Peer, number>();
    for (const { host, detached } of peers.values()) if (host && !detached) counts.set(host, (counts.get(host) || 0) + 1);
    for (const peer of peers.values()) {
      if (peer.detached && peer.studio?.unattended && !counts.has(peer)) peer.idleSince ??= Date.now();
      else peer.idleSince = undefined;
    }
    const users: Listener[] = Array.from(peers.values(), (peer) => {
      const expState = peerExpState(peer);
      const hidden = peer.hideTitle || Boolean(peer.track?.hideTitle);
      const topSong = queryOwnerTodayTopSong(peer.session.owner, Date.now(), peer.tzOffset);
      if (topSong && !hidden) peer.profile.todayTopSong = topSong;
      else delete peer.profile.todayTopSong;
      return {
        ...peer.profile,
        todayTopSong: hidden ? null : topSong,
        level: listeningLevel(peer.session.listenedMs),
        exp: listeningExp(peer.session.listenedMs),
        multiplier: expState.multiplier,
        publicKey: peer.publicKey,
        hostId: peer.host?.profile.id || null,
        hideTitle: peer.hideTitle,
        title: peer.track?.title ?? null,
        artist: hidden ? "" : (peer.track?.artist ?? ""),
        playing: peer.track?.playing ?? false,
        uploading: peer.track?.url === "local",
        listeners: counts.get(peer) || 0,
        unattended: Boolean(peer.detached && peer.studio?.unattended),
        ...(peer.backdrop ? { backdrop: peer.backdrop } : {}),
      };
    });
    for (const peer of peers.values()) {
      send(peer, {
        type: "online",
        users,
        nickname: peer.session.user.name,
        listenedMs: peer.session.listenedMs,
        multiplier: sessionBestMultiplier(peer.session),
      });
    }
  }
  const unsubscribeNickname = onNicknameChange(session => {
    // All tabs and browsers of the same owner share one profile identity.
    const tabs = [...peers.values()].filter(peer => peer.session.owner === session.owner);
    if (!tabs.length) return;
    const taken = new Set([...peers.values()].filter(peer => peer.session.owner !== session.owner).map(peer => peer.profile.name));
    for (const tab of tabs) {
      const nextName = displayName(session.user.name, taken);
      tab.profile.name = nextName;
      taken.add(nextName);
      tab.profile.avatar = session.user.avatar;
      if (session.user.avatarUrl) tab.profile.avatarUrl = session.user.avatarUrl;
      else delete tab.profile.avatarUrl;
    }
    announce();
  });
  function endFollowers(host: Peer, reason: string) {
    for (const peer of peers.values()) {
      if (peer.host !== host) continue;
      peer.cancelRequest?.();
      peer.host = null;
      send(peer, { type: "ended", reason });
    }
  }
  function rebalanceOwnerNames(owner: string, baseName: string) {
    const remaining = [...peers.values()].filter((p) => p.session.owner === owner);
    if (!remaining.length) return;
    const taken = new Set(
      [...peers.values()]
        .filter((p) => p.session.owner !== owner)
        .map((p) => p.profile.name),
    );
    for (const tab of remaining) {
      tab.profile.name = displayName(baseName, taken);
    }
  }
  function remove(peer: Peer, silent = false) {
    if (!peers.delete(peer.profile.id)) return;
    peer.detached?.();
    peer.cancelRequest?.();
    for (const file of peer.requestedFiles.values()) file.release();
    closeStudio(peer);
    endFollowers(peer, "房主已离线，跟听结束");
    rebalanceOwnerNames(peer.session.owner, peer.session.user.name);
    if (!silent) announce();
  }
  function refresh(host: Peer) {
    for (const peer of peers.values()) if (peer.host === host) share(host, peer);
    announce();
  }
  function sync(peer: Peer) {
    if (!peer.track || !peer.studio) return;
    peer.lastSync = Date.now();
    const clock = snapshot(peer);
    send(peer, { type: "studio-clock", id: peer.track.id, clock });
    for (const listener of peers.values()) if (listener.host === peer)
      send(listener, { type: "clock", hostId: peer.profile.id, clock });
  }
  function publish(peer: Peer, input: Broadcast | null, studio?: StudioOptions) {
    if (peer.host) return;
    if (input === null) {
      closeStudio(peer);
      refresh(peer);
      return;
    }
    const track = sanitize(input, peer);
    if (!track || (studio && !validStudio(studio))) return send(peer, { type: "error", message: "当前歌曲无法共享" });
    // Metadata, lyrics, privacy changes and refreshes must not rewind or pause the room.
    const same = studio && peer.studio && peer.track?.id === track.id;
    if (same) Object.assign(track, snapshot(peer));
    if (!studio?.unattended) {
      peer.playlist?.reset(peer.upload);
      peer.playlist = undefined;
    }
    peer.studio = studio && { slot: studio.slot,
      duration: studio.duration || (same ? peer.studio!.duration : 0), unattended: studio.unattended };
    if (track.url === "local" && peer.upload && peer.track?.id === track.id) {
      track.url = peer.track.url;
    } else {
      const changing = same && peer.studio?.unattended ? peer.changing : undefined;
      clearTrack(peer, track.url);
      peer.changing = changing;
      if (track.url === "local") {
        const prepared = studio && peer.playlist?.file(studio.slot);
        if (prepared?.url) {
          peer.upload = prepared;
          track.url = prepared.url;
        } else {
          peer.upload = reserveStudioFile((url) => {
            if (!peer.track || peer.track.id !== track.id) return;
            peer.track.url = url;
            peer.playlist?.status();
            refresh(peer);
          });
          send(peer, { type: "upload", id: track.id, token: peer.upload.token });
        }
      }
    }
    peer.hideTitle = track.hideTitle;
    peer.track = track;
    peer.at = Date.now();
    if (peer.upload && studio?.duration) peer.upload.duration = studio.duration;
    const reqReward = requestedSongs.get(track.url);
    if (reqReward && !reqReward.rewarded && reqReward.hostOwner === peer.session.owner && reqReward.until > Date.now()) {
      reqReward.rewarded = true;
      if (reqReward.requesterOwner !== peer.session.owner) {
        grantOwnerExp(reqReward.requesterOwner, 40, "点歌被采纳", "crit");
        grantOwnerExp(peer.session.owner, 25, "采纳点歌", "bonus");
      }
    }
    refresh(peer);
    if (studio) send(peer, { type: "studio-clock", id: track.id, clock: snapshot(peer) });
  }
  function resumePeer(url: string, session: Session) {
    const id = roomPath.exec(url)?.[1];
    const prior = id
      ? peers.get(id)
      : [...peers.values()].find(
          (p) => p.detached && p.session.owner === session.owner && p.studio?.unattended,
        );
    return prior?.detached && prior.session.owner === session.owner ? prior : undefined;
  }
  wss.on("connection", (socket, req) => {
    const session = getSession(req.headers.cookie);
    if (!session) return socket.close(4001);
    const { user, expires, controller } = session;
    // A public profile ID is only a lookup hint. Never replace a live socket or cross logins.
    const previous = resumePeer(req.url || "", session);
    if (!previous) {
      // Closing a tab or browser wipes client sessionStorage (?resume= is absent), leaving
      // the closed connection in its 20s reloadGrace detached state. Evict those ghosts
      // immediately so the returning user reclaims their base nickname instead of "(2)".
      for (const ghost of [...peers.values()]) {
        if (ghost.detached && !ghost.studio?.unattended && ghost.session.owner === session.owner) {
          remove(ghost, true);
        }
      }
    }
    const connectedAt = Date.now();
    const profile: Profile = previous?.profile ?? {
      id: randomUUID(),
      avatar: user.avatar,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      name: displayName(user.name, new Set(Array.from(peers.values(), peer => peer.profile.name))),
    };
    const peer: Peer = previous ?? { profile, session, socket, expires, publicKey: "", host: null, track: null,
      hideTitle: false, alive: true, at: 0, onlineAt: connectedAt, requestedFiles: new Map(), reloadKey: randomBytes(32).toString("base64") };
    if (previous) {
      peer.detached?.();
      peer.detached = undefined;
      peer.session = session;
      peer.expires = expires;
      peer.socket = socket;
      peer.alive = true;
      peer.onlineAt = connectedAt;
      const otherTaken = new Set(
        [...peers.values()]
          .filter((p) => p !== peer && p.profile.name)
          .map((p) => p.profile.name),
      );
      profile.name = displayName(user.name, otherTaken);
      profile.avatar = user.avatar;
      if (user.avatarUrl) profile.avatarUrl = user.avatarUrl;
      else delete profile.avatarUrl;
      // An interrupted PUT needs a new single-use token. Keep completed uploads intact.
      if (peer.track?.url === "local") {
        peer.upload?.release();
        peer.upload = undefined;
      }
    }
    const meter = listeningMeter(session);
    const statsSampler = createListeningStatsSampler(() => session.owner);
    profile.level = listeningLevel(session.listenedMs);
    profile.exp = listeningExp(session.listenedMs);
    const initialTopSong = queryOwnerTodayTopSong(session.owner, connectedAt, peer.tzOffset);
    if (initialTopSong && !peer.hideTitle) profile.todayTopSong = initialTopSong;
    else delete profile.todayTopSong;
    const logout = () => socket.close(4001, "Session ended");
    controller.signal.addEventListener("abort", logout, { once: true });
    peers.set(profile.id, peer);
    for (const sibling of peers.values()) {
      if (sibling !== peer && !sibling.detached && sibling.session.owner === session.owner) {
        if (sibling.socket.readyState !== WebSocket.OPEN) {
          sibling.socket.terminate();
        } else {
          sibling.alive = false;
          try {
            sibling.socket.ping();
          } catch {
            sibling.socket.terminate();
            continue;
          }
          const probe = setTimeout(() => {
            if (!sibling.detached && sibling.socket.readyState === WebSocket.OPEN && !sibling.alive) {
              sibling.socket.terminate();
            }
          }, 2500);
          probe.unref();
        }
      }
    }
    const source = peer.track && { id: peer.track.id, url: peer.track.url, hls: peer.track.hls, ...snapshot(peer) };
    send(peer, { type: "welcome", me: { ...profile, ip: req.socket.remoteAddress?.replace(/^::ffff:/, "") || "" },
      reloadKey: peer.reloadKey, resume: previous ? { hostId: peer.host?.profile.id, source: source || undefined,
        studio: studioState(peer) } : undefined });
    announce();
    if (peer.host) share(peer.host, peer);
    let lastChat = 0, lastRequest = 0, windowStart = Date.now(), requests = 0;
    socket.on("pong", () => { peer.alive = true; });
    socket.on("error", () => socket.terminate());
    socket.on("close", (code) => {
      controller.signal.removeEventListener("abort", logout);
      peer.cancelRequest?.();
      // The multiplexed HTTPS server receives sockets from a separate TCP listener.
      const stay = peer.studio?.unattended && peer.track && peer.track.url !== "local";
      if (closed || controller.signal.aborted || (!stay && ![4002, 1001, 1006].includes(code))) return remove(peer);
      // Keep the same host object so existing listeners continue to receive its clock after a reload.
      peer.publicKey = "";
      const expire = () => remove(peer);
      peer.playlist?.cancelPending();
      if (!stay) peer.changing = undefined;
      const timer = stay ? undefined : setTimeout(expire, reloadGrace);
      timer?.unref();
      controller.signal.addEventListener("abort", expire, { once: true });
      peer.detached = () => {
        clearTimeout(timer);
        controller.signal.removeEventListener("abort", expire);
      };
      announce();
    });
    socket.on("message", (raw, binary) => {
      if (controller.signal.aborted || expires <= Date.now()) return logout();
      if (binary) return socket.close(1003);
      const now = Date.now();
      if (now - windowStart >= 1000) { requests = 0; windowStart = now; }
      if (++requests > 60) return socket.close(1008, "Rate limit");
      let command: RoomCommand;
      try { command = JSON.parse(raw.toString()); } catch { return; }
      switch (command?.type) {
        case "listening": {
          if (typeof command.active !== "boolean") return;
          if (typeof command.tz === "number" && Number.isFinite(command.tz)) {
            peer.tzOffset = command.tz;
          }
          const hostPeer = peer.host;
          const track = (hostPeer ?? peer).track;
          const statsSong = hostPeer
            ? (hostPeer.hideTitle || track?.hideTitle || !track
                ? undefined
                : { source: "room", id: track.id, title: track.title, artist: track.artist, artwork: track.artwork })
            : (command.song ??
              (track && !track.hideTitle
                ? { source: "room", id: track.id, title: track.title, artist: track.artist, artwork: track.artwork }
                : undefined));
          const statsInstanceId = hostPeer
            ? (track ? `room:${hostPeer.profile.id}:${track.id}` : undefined)
            : (track?.id ||
              (command.song
                ? `solo:${command.song.source || "local"}:${command.song.id ?? command.song.title}`
                : undefined));
          const prevTop = queryOwnerTodayTopSong(session.owner, now, peer.tzOffset);
          statsSampler({
            instanceId: statsInstanceId,
            active: command.active,
            position: command.position,
            now,
            song: statsSong,
            tzOffsetMinutes: command.tz,
          });
          const nextTop = queryOwnerTodayTopSong(session.owner, now, peer.tzOffset);
          const topChanged =
            (prevTop?.title ?? "") !== (nextTop?.title ?? "") ||
            (prevTop?.plays ?? 0) !== (nextTop?.plays ?? 0);
          const mult = peerExpState(peer).multiplier;
          if (!meter(track?.id, command.active, command.position, now, mult)) {
            if (topChanged) announce();
            return;
          }
          saveListening();
          const level = listeningLevel(session.listenedMs);
          const promoted = level !== profile.level;
          const bestMult = sessionBestMultiplier(session);
          const exp = listeningExp(session.listenedMs);
          for (const tab of peers.values()) if (tab.session.owner === session.owner) {
            const prevLv = tab.profile.level || 1;
            tab.profile.level = level;
            tab.profile.exp = exp;
            if (!promoted) send(tab, { type: "listening", ms: session.listenedMs, multiplier: bestMult });
            else if (level > prevLv && !tab.detached) {
              send(tab, {
                type: "exp-gain",
                amount: 0,
                reason: `升级 Lv.${level} · ${listeningTitle(level)}`,
                kind: "levelup",
                ms: session.listenedMs,
              });
            }
          }
          if (promoted || topChanged) announce();
          break;
        }
        case "key":
          if (!peer.publicKey && typeof command.publicKey === "string" && /^[A-Za-z0-9+/]{43}=$/.test(command.publicKey)) {
            peer.publicKey = command.publicKey;
            announce();
          }
          break;
        case "chat": {
          if (!peer.publicKey || !command.boxes || typeof command.boxes !== "object") return;
          if (now - lastChat < 350) return send(peer, { type: "error", message: "发送太快，请稍后再试" });
          lastChat = now;
          const message = { id: randomUUID(), author: profile, at: now };
          let delivered = false;
          for (const recipient of peers.values()) {
            const box = validBox(command.boxes[recipient.profile.id]);
            if (recipient.publicKey && box) {
              send(recipient, { type: "message", message, box });
              delivered = true;
            }
          }
          if (delivered) {
            offlineActivity(online(), "chat");
            if (now - (chatExpAt.get(session.owner) || 0) >= 60_000) {
              chatExpAt.set(session.owner, now);
              grantOwnerExp(session.owner, 8, "畅聊互动", "bonus");
            }
          }
          break;
        }
        case "gift": {
          const giftItem = findGift(command.kind);
          if (!peer.publicKey || !giftItem) return;
          const target = command.targetId === null ? null : peers.get(command.targetId);
          if (command.targetId !== null && (!target?.publicKey || target === peer))
            return send(peer, { type: "error", message: "请选择其他在线成员" });
          const last = peer.combo;
          const extend = last && now - last.at < comboWindow && last.gift.kind === command.kind &&
            last.gift.recipient?.id === target?.profile.id && last.gift.count < 99;
          if (last && now - last.at < (extend ? 60 : 450)) {
            if (!extend) send(peer, { type: "error", message: "切换礼物太快，请稍后再送" });
            return;
          }
          const message = peer.combo = {
            id: extend ? last.id : randomUUID(), author: profile, at: now,
            gift: { kind: command.kind, recipient: target?.profile ?? null, count: extend ? last.gift.count + 1 : 1 },
          };
          for (const recipient of peers.values()) send(recipient, { type: "gift", message });

          if ("scene" in giftItem && command.targetId === null && !extend && now - lastSceneRainAt >= 120_000) {
            lastSceneRainAt = now;
            const onlineOwners = new Set<string>();
            for (const p of peers.values()) {
              if (!p.detached && p.publicKey) onlineOwners.add(p.session.owner);
            }
            grantOwnerExp(session.owner, 25, "召唤经验雨", "crit");
            for (const owner of onlineOwners) {
              if (owner !== session.owner) grantOwnerExp(owner, 15, "全场经验雨", "crit");
            }
          } else {
            const selfGrant = canEarnGiftExp(session.owner, 5, now);
            if (selfGrant > 0) grantOwnerExp(session.owner, selfGrant, "赠送礼物", "bonus");
            if (target && target.session.owner !== session.owner) {
              const targetGrant = canEarnGiftExp(target.session.owner + ":recv", 8, now);
              if (targetGrant > 0) grantOwnerExp(target.session.owner, targetGrant, "收到礼物", "bonus");
            }
          }
          break;
        }
        case "studio-invite": {
          if (!peer.publicKey) return;
          if (peer.host || !peer.track) {
            return send(peer, { type: "error", message: "请先播放歌曲开启演播厅后再发送邀请" });
          }
          if (peer.track.url === "local") {
            return send(peer, { type: "error", message: "本地音频正在上传准备中，请稍候再发邀请" });
          }
          const lastInvite = studioInviteAt.get(session.owner) || 0;
          const remainMs = 15_000 - (now - lastInvite);
          if (remainMs > 0) {
            return send(peer, {
              type: "error",
              message: `邀请发送太频繁，请 ${Math.ceil(remainMs / 1000)} 秒后再试`,
            });
          }
          if (studioInviteAt.size >= 512) {
            for (const [k, ts] of studioInviteAt) {
              if (now - ts >= 60_000) studioInviteAt.delete(k);
            }
          }
          studioInviteAt.set(session.owner, now);
          const hidden = Boolean(peer.hideTitle || peer.track.hideTitle);
          const inviteMessage: StudioInviteMessage = {
            id: randomUUID(),
            author: { ...profile },
            at: now,
            invite: {
              hostId: profile.id,
              hostName: profile.name,
              title: hidden ? "" : peer.track.title.slice(0, 160),
              artist: hidden ? "" : (peer.track.artist || "").slice(0, 80),
              ...(hidden ? {} : { artwork: studioArtwork(peer.track) }),
              hideTitle: hidden,
              unattended: Boolean(peer.studio?.unattended),
            },
          };
          for (const recipient of peers.values()) {
            send(recipient, { type: "studio-invite", message: inviteMessage });
          }
          offlineActivity(online(), "chat");
          if (now - (studioInviteExpAt.get(session.owner) || 0) >= 120_000) {
            studioInviteExpAt.set(session.owner, now);
            grantOwnerExp(session.owner, 6, "演播厅邀约", "bonus");
          }
          break;
        }
        case "vote": {
          const { id, choice } = command;
          if (choice !== "up" && choice !== "down" && choice !== null) return;
          const poll = polls.get(id);
          if (!poll || poll.until <= now || !poll.choices.has(session.voter))
            return send(peer, { type: "error", message: "点歌投票已结束" });
          if (poll.choices.get(session.voter) === choice) return;
          if (now - (session.lastVote || 0) < 150)
            return send(peer, { type: "error", message: "投票太快，请稍后再试" });
          session.lastVote = now;
          poll.choices.set(session.voter, choice);
          let up = 0, down = 0;
          for (const vote of poll.choices.values()) {
            if (vote === "up") up++;
            if (vote === "down") down++;
          }
          for (const client of peers.values()) {
            const mine = poll.choices.get(client.session.voter);
            if (mine !== undefined) send(client, { type: "votes", id, votes: { up, down, mine } });
          }
          if (choice !== null && !poll.votedVoters.has(session.voter)) {
            poll.votedVoters.add(session.voter);
            const recent = (voteExpHistory.get(session.owner) || []).filter((t) => now - t < 600_000);
            if (recent.length < 6) {
              recent.push(now);
              voteExpHistory.set(session.owner, recent);
              grantOwnerExp(session.owner, 5, "参与鉴歌", "bonus");
            }
          }
          if (choice === "up" && !poll.upVoters.has(session.voter) && session.owner !== poll.requesterOwner) {
            poll.upVoters.add(session.voter);
            grantOwnerExp(poll.requesterOwner, 10, "点歌获赞", "bonus");
            if (poll.hostOwner !== poll.requesterOwner && poll.hostOwner !== session.owner) {
              grantOwnerExp(poll.hostOwner, 5, "选曲获赞", "bonus");
            }
          }
          break;
        }
        case "request-song": {
          const fail = (message: string) => send(peer, { type: "request-error", message });
          const host = peer.host;
          if (!host || command.hostId !== host.profile.id || host.host || !host.publicKey || !peer.publicKey)
            return fail("请先加入要点歌的演播厅");
          const toHost = validBox(command.boxes?.[host.profile.id]);
          const toSelf = validBox(command.boxes?.[profile.id]);
          if (!toHost || !toSelf) return fail("点歌卡片无效");
          if (peer.cancelRequest || now - lastRequest < 2000) return fail("点歌太快，请稍后再试");
          const deliver = (url: string, hls: boolean) => {
            const sentAt = Date.now();
            const message = { id: randomUUID(), author: profile, at: sentAt };
            const choices = new Map<symbol, SongVote>();
            for (const recipient of peers.values()) {
              const box = validBox(command.boxes[recipient.profile.id]);
              if (!recipient.publicKey || !box) continue;
              choices.set(recipient.session.voter, null);
              // Keep the public vote, but only the host receives the encrypted song details.
              if (host.hideTitle && recipient !== host) {
                send(recipient, { type: "hidden-song", message, host: host.profile });
                continue;
              }
              send(recipient, { type: "song", message, host: host.profile, box,
                url: recipient === host ? url : "", hls: recipient === host && hls });
            }
            if (polls.size >= historyLimit) polls.delete(polls.keys().next().value!);
            polls.set(message.id, {
              choices,
              until: message.at + songRequestLifetime,
              requesterOwner: session.owner,
              hostOwner: host.session.owner,
              votedVoters: new Set(),
              upVoters: new Set(),
            });
            requestedSongs.set(url, {
              requesterOwner: session.owner,
              hostOwner: host.session.owner,
              rewarded: false,
              until: message.at + songRequestLifetime,
            });
            if (sentAt - (requestExpAt.get(session.owner) || 0) >= 180_000) {
              requestExpAt.set(session.owner, sentAt);
              grantOwnerExp(session.owner, 15, "点歌互动", "bonus");
            }
            offlineActivity(online(), "song");
          };
          if (command.url !== "local") {
            if (typeof command.url !== "string" || !isRegisteredMedia(command.url))
              return fail("点歌地址无效或已过期");
            lastRequest = now;
            deliver(command.url, command.hls === true);
            break;
          }

          // A local request has its own upload, independent of the song on air.
          lastRequest = now;
          const upload = reserveAudio((url) => {
            clearTimeout(timeout);
            peer.cancelRequest = undefined;
            if (peer.host !== host || host.socket.readyState !== WebSocket.OPEN) {
              upload.release();
              return fail("演播厅已关闭");
            }
            const file = {
              expired: false,
              release() {
                clearTimeout(expiry);
                host.requestedFiles.delete(url);
                upload.release();
              },
            };
            const expiry = setTimeout(() => {
              file.expired = true;
              if (host.track?.url !== url) file.release();
            }, songRequestLifetime);
            expiry.unref();
            host.requestedFiles.set(url, file);
            deliver(url, false);
          });
          peer.cancelRequest = () => {
            clearTimeout(timeout);
            upload.release();
            peer.cancelRequest = undefined;
          };
          const timeout = setTimeout(() => {
            peer.cancelRequest?.();
            fail("点歌上传超时，请重试");
          }, 120000);
          timeout.unref();
          send(peer, { type: "request-upload", hostId: host.profile.id, token: upload.token });
          break;
        }
        case "join": {
          const host = peers.get(command.hostId);
          if (!host?.track || host === peer || host.host)
            return send(peer, { type: "error", message: "该用户现在没有可加入的演播厅" });
          const isNewStudioJoin = peer.host?.profile.id !== host.profile.id;
          peer.cancelRequest?.();
          endFollowers(peer, "房主加入了其他演播厅，跟听结束");
          closeStudio(peer);
          peer.host = host;
          share(host, peer);
          announce();
          if (isNewStudioJoin) {
            const cooldownKey = `${peer.profile.id}->${host.profile.id}`;
            const prevAt = studioEntryAt.get(cooldownKey) || 0;
            if (now - prevAt >= 6_000) {
              if (studioEntryAt.size >= 512) {
                for (const [k, ts] of studioEntryAt) {
                  if (now - ts >= 60_000) studioEntryAt.delete(k);
                }
              }
              studioEntryAt.set(cooldownKey, now);
              const entry = {
                id: randomUUID(),
                entrant: { ...profile },
                host: { ...host.profile },
                at: now,
              };
              for (const recipient of peers.values()) {
                send(recipient, { type: "studio-entry", entry });
              }
            }
          }
          break;
        }
        case "cancel-request":
          peer.cancelRequest?.();
          break;
        case "leave":
          peer.cancelRequest?.();
          peer.host = null;
          announce();
          break;
        case "publish":
          publish(peer, command.track, command.studio);
          break;
        case "backdrop": {
          const clean = sanitizeStudioBackdrop(command.backdrop);
          if (!clean) return;
          const prevJson = peer.backdrop ? JSON.stringify(peer.backdrop) : "";
          const nextJson = JSON.stringify(clean);
          if (prevJson === nextJson) return;
          peer.backdrop = clean;
          announce();
          break;
        }
        case "studio-queue": {
          if (peer.host || !peer.studio?.unattended || command.id !== peer.track?.id) return;
          peer.playlist ??= new StudioQueue(event => send(peer, event), req.headers.cookie || "");
          if (!peer.playlist.replace(command.plan, peer.studio, peer.upload))
            send(peer, { type: "error", message: "无人值守队列无效" });
          break;
        }
        case "studio-file": {
          const file = peer.playlist?.file(command.slot);
          if (file && file.token === command.token && validDuration(command.duration)) {
            file.duration = command.duration;
            peer.playlist?.status();
          }
          break;
        }
        case "studio-duration": {
          // A listener can fill missing stream metadata only for its current detached host.
          const host = peer.host;
          if (host?.detached && host.studio?.unattended && !host.studio.duration &&
            host.track?.id === command.id && validDuration(command.duration)) host.studio.duration = command.duration;
          break;
        }
        case "studio-control": {
          if (!peer.studio || peer.host || !peer.track || command.id !== peer.track.id) return;
          const clock = snapshot(peer);
          if (command.action === "seek") {
            if (!validClock({ ...clock, position: command.position! })) return;
            clock.position = Math.min(command.position!, peer.studio.duration || Infinity);
          } else if (command.action === "play" || command.action === "pause") {
            clock.playing = command.action === "play";
            if (clock.playing && peer.studio.duration && clock.position >= peer.studio.duration) clock.position = 0;
          } else return;
          peer.changing = undefined;
          peer.at = now;
          Object.assign(peer.track, clock);
          sync(peer);
          announce();
          break;
        }
        case "clock": {
          if (peer.host || peer.studio || !peer.track || !validClock(command.clock)) return;
          const { position, playing } = command.clock;
          const changed = playing !== peer.track.playing;
          peer.track.position = position;
          peer.track.playing = playing;
          peer.at = now;
          for (const recipient of peers.values()) if (recipient.host === peer)
            send(recipient, { type: "clock", hostId: profile.id, clock: { position, playing } });
          if (changed) announce();
        }
      }
    });
  });
  async function advance(peer: Peer) {
    if (!peer.track || !peer.studio || peer.changing) return;
    if (!peer.studio.unattended && peer.detached) return;
    const previous = peer.track.id;
    const ticket = peer.changing = Symbol();
    const valid = () => peer.changing === ticket && !!peer.studio && peer.track?.id === previous;
    if (!peer.studio.unattended) {
      send(peer, { type: "studio-next", id: previous });
      return;
    }
    const next = await peer.playlist?.next(peer.track, valid);
    if (!valid()) return;
    if (!next) {
      peer.changing = undefined;
      peer.track.playing = false;
      peer.track.position = peer.studio.duration;
      sync(peer);
      announce();
      return;
    }
    clearTrack(peer, next.track.url);
    peer.track = next.track;
    peer.upload = next.file;
    peer.studio = { unattended: true, duration: next.duration, slot: next.slot };
    peer.at = Date.now();
    send(peer, { type: "studio-change", previous, studio: studioState(peer)! });
    refresh(peer);
  }
  const broadcastTimer = setInterval(() => {
    const now = Date.now();
    for (const peer of peers.values()) {
      if (!peer.studio || !peer.track) continue;
      if (peer.idleSince && now - peer.idleSince >= studioIdleMs) { remove(peer); continue; }
      if (peer.changing || !peer.track.playing) continue;
      if (peer.studio.duration && snapshot(peer).position >= peer.studio.duration) void advance(peer);
      else if (now - (peer.lastSync || 0) >= 3000) sync(peer);
    }
  }, 200);
  broadcastTimer.unref();
  const onlineXpTimer = setInterval(() => {
    const now = Date.now();
    const updatedByOwner = new Map<string, Session>();
    let anyPromoted = false;
    for (const peer of peers.values()) {
      const activeUnattended = Boolean(peer.detached && peer.studio?.unattended && peer.track?.playing);
      if (peer.detached && !activeUnattended) continue;
      if (!peer.detached && peer.socket.readyState !== WebSocket.OPEN) continue;
      if (peer.expires <= now) continue;
      const before = peer.onlineAt;
      peer.onlineAt = now;
      let changed = creditOnline(peer.session, before, now);
      if (activeUnattended) {
        const bonusAvail = now - Math.max(before, peer.session.creditedThrough ?? 0);
        if (bonusAvail > 0 && now - before <= 75000) {
          const bonusFactor = Math.max(1, peerExpState(peer).multiplier - 1);
          peer.session.listenedMs += Math.round(bonusAvail * bonusFactor);
          peer.session.creditedThrough = now;
          changed = true;
        }
      }
      if (changed) updatedByOwner.set(peer.session.owner, peer.session);
    }
    if (!updatedByOwner.size) return;
    saveListening();
    for (const [owner, session] of updatedByOwner) {
      const level = listeningLevel(session.listenedMs);
      const exp = listeningExp(session.listenedMs);
      const bestMult = sessionBestMultiplier(session);
      for (const tab of peers.values()) {
        if (tab.session.owner !== owner) continue;
        tab.profile.exp = exp;
        const prevLv = tab.profile.level || 1;
        if (tab.profile.level !== level) {
          tab.profile.level = level;
          anyPromoted = true;
          if (level > prevLv && !tab.detached) {
            send(tab, {
              type: "exp-gain",
              amount: 0,
              reason: `升级 Lv.${level} · ${listeningTitle(level)}`,
              kind: "levelup",
              ms: session.listenedMs,
            });
          }
        } else if (!tab.detached) {
          send(tab, { type: "listening", ms: session.listenedMs, multiplier: bestMult });
        }
      }
    }
    if (anyPromoted) announce();
  }, 5000);
  onlineXpTimer.unref();
  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const [id, poll] of polls) if (poll.until <= now) polls.delete(id);
    for (const [url, entry] of requestedSongs) if (entry.until <= now) requestedSongs.delete(url);
    for (const peer of peers.values()) {
      if (peer.detached) {
        if (peer.expires <= Date.now()) remove(peer);
        continue;
      }
      if (peer.expires <= Date.now()) peer.socket.close(4001, "Session expired");
      else if (!peer.alive) peer.socket.terminate();
      else { peer.alive = false; peer.socket.ping(); }
    }
  }, 25000);
  heartbeat.unref();
  server.once("close", () => {
    closed = true;
    unsubscribePresence();
    unsubscribeExpGain();
    unsubscribeNickname();
    unsubscribePlaylists();
    clearInterval(broadcastTimer);
    clearInterval(onlineXpTimer);
    clearInterval(heartbeat);
    for (const peer of peers.values()) {
      if (peer.detached) remove(peer);
      else peer.socket.terminate();
    }
    wss.close();
  });
  server.on("upgrade", (req, socket, head) => {
    if (!roomPath.test(req.url || "")) {
      if (process.env.NODE_ENV === "production" || req.headers["sec-websocket-protocol"] !== "vite-hmr") socket.destroy();
      return;
    }
    let origin: URL;
    try { origin = new URL(req.headers.origin || ""); } catch { return socket.destroy(); }
    const protocol = req.socket instanceof TLSSocket && req.socket.encrypted ? "https:" : "http:";
    if (!allowedHost(origin.hostname) || origin.host !== req.headers.host || origin.protocol !== protocol)
      return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    const session = getSession(req.headers.cookie);
    if (!session)
      return socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n");
    if (peers.size >= 200 && !resumePeer(req.url || "", session))
      return socket.end("HTTP/1.1 503 Service Unavailable\r\n\r\n");
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });
}
