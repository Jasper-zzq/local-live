import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from "vue";
import { historyLimit, maxAudioBytes, maxChatImages, songRequestLifetime, type ChatImage, type ChatMessage, type Listener, type Profile,
  type GiftMessage, type RoomCommand, type RoomEvent, type SongVote, type StudioEntryNotice, type StudioInviteMessage } from "../shared/room";
import type { ListeningSongInput, PlayableTrackSnapshot } from "../shared/listening-stats";
import { hasMentionForMe } from "../shared/mentions";
import { findGift, type GiftId } from "../shared/gifts";
import { studioArtwork } from "../shared/room-artwork";
import { normalizeMediaMime } from "../shared/media-formats";
import { audio, broadcastSource, current, currentIndex, following, lyric, lyricOffset, duration, loading,
  playTrack, playing, playbackSnapshot, restorePlayback, receiveBroadcast, receiveClock, roomTrack, leaveRoom, stop } from "./player";
import { bindAvatarRoomContext } from "./avatar-inspector";
import { clearReload, readReload, saveReload } from "./reload";
import { createChatKeys, type RichChatPayload } from "./chat-crypto";
import {
  prepareChatImage,
  revokePendingChatImage,
  uploadPreparedChatImage,
  type PendingChatImage,
} from "./chat-image";
import { library, notify } from "./store";
import { useRoomAlerts } from "./room-alerts";
import { api } from "./api";
import { readAudio } from "./local-audio";
import type { Track } from "./types";
import { sheetSources, sourceDefinitions } from "../shared/sources";
import { useStudio } from "./studio";
import { sharedFileSource } from "../shared/playlists";
import { giftAnimationEnabled } from "./exp-float";
import {
  customTheme,
  customWallpaperBlob,
  ensureRoomWallpaperUploaded,
  invalidateUploadedRoomWallpaper,
} from "./custom-theme";
import { buildMyStudioBackdrop, currentTheme, setFollowedBackdrop } from "./theme";

export function useRoom<View>(openChat: () => void, view: { save: () => View; restore: (state: View) => void }) {
  const alerts = useRoomAlerts(openChat);
  const me = shallowRef<(Profile & { ip: string }) | null>(null);
  const nickname = ref("");
  const listenedMs = ref(0);
  const expMultiplier = ref(1);
  const playlistRevision = ref(0);
  const users = shallowRef<Listener[]>([]);
  const messages = ref<ChatMessage[]>([]);
  const giftQueue = ref<GiftMessage[]>([]);
  const studioEntryQueue = ref<StudioEntryNotice[]>([]);
  const inviteCooling = ref(false);
  let inviteCooldownTimer = 0;
  const combo = shallowRef<GiftMessage>();
  const status = ref("连接中");
  const draft = ref("");
  const pendingImages = ref<PendingChatImage[]>([]);
  const sendingChat = ref(false);
  const hideTitle = ref(false);
  const studio = useStudio(hideTitle, send, sendFile);
  const hideLyrics = ref(false);
  const uploadError = ref("");
  const self = computed(() => users.value.find((user) => user.id === me.value?.id));
  const others = computed(() => users.value.filter((user) => user.id !== me.value?.id));
  let socket: WebSocket | null = null;
  let retryTimer = 0, delay = 1000, pulse = 0;
  let upload: AbortController | undefined;
  let requestedHost = "";
  let restoring = false;
  let reloadKey = "", peerId = "";
  const chatReady = computed(() => !!self.value?.publicKey);
  let keys: ReturnType<typeof createChatKeys> | null = null;
  let lastMessage = 0;

  function send(command: RoomCommand) {
    if (socket?.readyState !== WebSocket.OPEN || !me.value) return false;
    socket.send(JSON.stringify(command));
    return true;
  }
  function give(kind: GiftId, targetId: string | null) {
    if (!chatReady.value || !send({ type: "gift", kind, targetId })) notify("聊天室正在重连，请稍后再送");
  }
  function inviteStudio(): boolean {
    if (!chatReady.value) {
      notify("聊天室正在连接，请稍候再试");
      return false;
    }
    if (following.value) {
      notify("当前正在跟听他人演播厅");
      return false;
    }
    if (!broadcastSource.value && !self.value?.title) {
      notify("请先播放一首歌曲开启演播厅，再发起邀请");
      return false;
    }
    if (self.value?.uploading) {
      notify("本地音频正在上传准备中，请稍候再发邀请");
      return false;
    }
    if (inviteCooling.value) {
      notify("刚刚已发送过邀请，请稍后再试");
      return false;
    }
    if (!send({ type: "studio-invite" })) {
      notify("聊天室正在重连，请稍后再试");
      return false;
    }
    return true;
  }
  function receiveStudioInvite(event: StudioInviteMessage) {
    const { invite, author } = event;
    const text =
      invite.hideTitle || !invite.title
        ? "邀请大家进入演播厅同步听歌"
        : `邀请一起听 · ${invite.title}`;
    const message: ChatMessage = { ...event, text };
    messages.value = [...messages.value, message].slice(-historyLimit);
    if (author.id === me.value?.id) {
      inviteCooling.value = true;
      window.clearTimeout(inviteCooldownTimer);
      inviteCooldownTimer = window.setTimeout(() => {
        inviteCooling.value = false;
      }, 15_000);
      notify("已在聊天室发送演播厅跟听邀请");
    } else {
      alerts.incoming(message);
    }
  }
  function receiveGift(event: GiftMessage) {
    const { gift, author, id } = event;
    const item = findGift(gift.kind);
    if (!item) return;
    const text = "送给 " + (gift.recipient?.name ?? "全场") + " · " + item.name + " ×" + gift.count;
    const message = { ...event, text };
    const prior = messages.value.findIndex(m => m.id === id);
    if (author.id === me.value?.id) combo.value = event;
    if (prior >= 0) {
      messages.value[prior] = message;
      if (giftAnimationEnabled.value) {
        const i = giftQueue.value.findIndex(m => m.id === id);
        if (i >= 0) giftQueue.value[i] = event;
      }
      return;
    }
    messages.value = [...messages.value, message].slice(-historyLimit);
    if (giftAnimationEnabled.value && giftQueue.value.length < historyLimit) giftQueue.value.push(event);
    if (author.id !== me.value?.id) alerts.incoming(message);
  }
  watch(giftAnimationEnabled, (enabled) => {
    if (!enabled) {
      giftQueue.value = [];
      studioEntryQueue.value = [];
    }
  });
  function sealGroup(text: string) {
    const sender = keys!;
    return Object.fromEntries(users.value.filter(user => user.publicKey)
      .map(user => [user.id, sender.seal(text, user.publicKey)]));
  }
  function sealGroupRich(payload: RichChatPayload) {
    const sender = keys!;
    return Object.fromEntries(
      users.value
        .filter((user) => user.publicKey)
        .map((user) => [user.id, sender.sealRich(payload, user.publicKey)]),
    );
  }
  async function addChatImages(files: Iterable<File | Blob>): Promise<number> {
    const incoming = Array.from(files);
    if (!incoming.length) return 0;
    const remain = maxChatImages - pendingImages.value.length;
    if (remain <= 0) {
      notify(`单条消息最多附加 ${maxChatImages} 张图片`);
      return 0;
    }
    if (incoming.length > remain) {
      notify(`单条消息最多附加 ${maxChatImages} 张图片，已选取前 ${remain} 张`);
    }
    const slice = incoming.slice(0, remain);
    let added = 0;
    for (const file of slice) {
      try {
        const prepared = await prepareChatImage(file);
        if (pendingImages.value.length >= maxChatImages) {
          revokePendingChatImage(prepared);
          break;
        }
        pendingImages.value = [...pendingImages.value, prepared];
        added++;
      } catch (err) {
        notify((err as Error).message || "无法读取该图片");
      }
    }
    return added;
  }
  function removeChatImage(id: string) {
    const target = pendingImages.value.find((item) => item.id === id);
    if (!target) return;
    revokePendingChatImage(target);
    pendingImages.value = pendingImages.value.filter((item) => item.id !== id);
  }
  function clearChatImages() {
    for (const item of pendingImages.value) revokePendingChatImage(item);
    pendingImages.value = [];
  }
  async function chat() {
    const text = draft.value.trim();
    const pendingList = [...pendingImages.value];
    if ((!text && !pendingList.length) || !keys || !chatReady.value || sendingChat.value) return;
    if (Date.now() - lastMessage < 400) return notify("发送太快，请稍后再试");
    if (!pendingList.length) {
      const boxes = sealGroup(text);
      if (send({ type: "chat", boxes })) {
        lastMessage = Date.now();
        draft.value = "";
      }
      return;
    }
    sendingChat.value = true;
    try {
      const uploadedImages: ChatImage[] = await Promise.all(
        pendingList.map((item) => uploadPreparedChatImage(item)),
      );
      if (!keys || !chatReady.value) {
        throw new Error("聊天室连接已断开，请稍后重试");
      }
      const boxes = sealGroupRich({ text, images: uploadedImages });
      if (!send({ type: "chat", boxes })) {
        throw new Error("聊天室正在重连，请稍后重试");
      }
      lastMessage = Date.now();
      draft.value = "";
      const sentIds = new Set(pendingList.map((item) => item.id));
      for (const item of pendingImages.value) {
        if (sentIds.has(item.id)) revokePendingChatImage(item);
      }
      pendingImages.value = pendingImages.value.filter((item) => !sentIds.has(item.id));
    } catch (err) {
      notify((err as Error).message || "图片发送失败，请稍后重试");
    } finally {
      sendingChat.value = false;
    }
  }
  const requesting = ref("");
  let pending: { controller: AbortController; hostId: string; file?: Blob; timeout: number } | undefined;
  let lastRequest = 0;
  function clearRequest() {
    if (pending) {
      pending.controller.abort();
      window.clearTimeout(pending.timeout);
    }
    pending = undefined;
    requesting.value = "";
  }
  async function requestSong(track: Track) {
    const host = users.value.find((user) => user.id === following.value?.id);
    const sender = me.value;
    if (!host?.publicKey || !sender || !keys || !chatReady.value) return notify("请先加入演播厅");
    if (pending) return notify("正在发送点歌，请稍候");
    if (Date.now() - lastRequest < 2100) return notify("点歌太快，请稍后再试");
    const source = track.source === "local" ? "本地音频" : track.source === sharedFileSource ? "本地歌单" :
      sourceDefinitions.find((entry) => entry.id === track.source && entry.kind === "independent")?.name ??
      sheetSources.find(entry => entry.id === track.source)?.name;
    if (!source) return notify("该来源不支持点歌");
    const details = {
      title: track.title.slice(0, 160), artist: String(track.artist || "").slice(0, 80), source,
    };
    let text = JSON.stringify({ ...details, artwork: studioArtwork(track) });
    if (text.length > 500) text = JSON.stringify(details);
    if (text.length > 500) return notify("歌曲信息过长，无法点歌");
    const controller = new AbortController();
    pending = { controller, hostId: host.id, timeout: window.setTimeout(() => {
      send({ type: "cancel-request" });
      clearRequest();
      notify("点歌超时，请重试");
    }, 125000) };
    requesting.value = track.title;
    try {
      let url = "local", hls = false;
      if (track.source === "local") {
        if (track.streamUrl) throw new Error("在线流媒体链接暂不支持上传点歌，可先下载到本地音乐");
        const file = await readAudio(String(track.id));
        if (controller.signal.aborted) return;
        if (!file.size || file.size > maxAudioBytes) throw new Error("点歌文件为空或超过 128 MB");
        pending.file = file;
      } else {
        const result = await api("play-url", {
          source: track.source, item: track, quality: library.quality,
        }, controller.signal);
        if (controller.signal.aborted) return;
        url = result.url;
        hls = result.format === "hls";
      }
      if (!keys || !send({ type: "request-song", hostId: host.id, boxes: sealGroup(text), url, hls }))
        throw new Error("聊天室已断开");
      lastRequest = Date.now();
    } catch (error) {
      if (!controller.signal.aborted) {
        clearRequest();
        notify("点歌失败，" + (error as Error).message);
      }
    }
  }
  async function uploadRequest(hostId: string, token: string) {
    if (!pending?.file || pending.hostId !== hostId) return;
    const { file, controller } = pending;
    try {
      await sendFile(file, token, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      send({ type: "cancel-request" });
      clearRequest();
      notify((error as Error).message);
    }
  }
  function vote(id: string, choice: SongVote) {
    if (!send({ type: "vote", id, choice })) notify("聊天室正在重连，请稍后投票");
  }
  const hiddenHosts = computed(() => new Set(others.value.filter(user => user.hideTitle).map(user => user.id)));
  function playSong(message: ChatMessage) {
    const song = message.song;
    if (!song?.url || song.hostId !== me.value?.id || following.value) return;
    if (song.expires <= Date.now()) return notify("点歌已过期，请听众重新点歌");
    void playTrack({ id: message.id, source: "request", title: song.title, artist: song.artist,
      artwork: song.artwork, requestUrl: song.url, requestHls: song.hls });
  }
  function join(hostId: string) {
    if (send({ type: "join", hostId })) requestedHost = hostId;
  }
  function leave() {
    requestedHost = "";
    leaveRoom();
  }
  watch(following, (host, previous) => {
    if (host?.id !== previous?.id) clearRequest();
    if (!host && previous) {
      requestedHost = "";
      send({ type: "leave" });
    }
  }, { flush: "sync" });

  let buffering = false;
  let measuring = false;
  let lastReportedSong: ListeningSongInput | undefined;
  const clientTzOffset = new Date().getTimezoneOffset();
  const EXTRA_TRACK_KEYS = [
    "bvid",
    "cid",
    "aid",
    "songmid",
    "hash",
    "TSID",
    "songId",
    "songType",
    "mvhash",
    "album",
    "duration",
    "interval",
  ] as const;
  function extractPlayableSnapshot(track: Track | null): PlayableTrackSnapshot | undefined {
    if (!track || !track.title || track.title === "歌名已隐藏") return undefined;
    if (track.source === "local" || track.source === "request" || track.source === "room") {
      return undefined;
    }
    const artwork = studioArtwork(track);
    const copy: PlayableTrackSnapshot = {
      source: track.source,
      id: track.id,
      title: track.title.slice(0, 200),
      artist: String(track.artist || "").slice(0, 100),
      ...(artwork ? { artwork } : {}),
    };
    for (const extra of EXTRA_TRACK_KEYS) {
      const val = (track as Record<string, unknown>)[extra];
      if (typeof val === "string" || typeof val === "number") copy[extra] = val;
    }
    return copy;
  }
  function buildCurrentStatsSong(): ListeningSongInput | undefined {
    if (following.value) return undefined;
    const track = current.value;
    if (!track || !track.title || track.title === "歌名已隐藏") return undefined;
    const artwork = studioArtwork(track);
    const snapshotTrack = extractPlayableSnapshot(track);
    return {
      source: track.source,
      id: track.id,
      title: track.title.slice(0, 200),
      artist: String(track.artist || "").slice(0, 100),
      ...(artwork ? { artwork } : {}),
      ...(snapshotTrack ? { track: snapshotTrack } : {}),
    };
  }
  function isActivelyListening() {
    return !buffering && !audio.paused && !audio.ended && !audio.seeking && !audio.muted && audio.volume > 0;
  }
  function reportListening(active: boolean, position = audio.currentTime) {
    if (!me.value || (!active && !measuring)) return;
    const song = active ? buildCurrentStatsSong() : lastReportedSong;
    if (active) lastReportedSong = song;
    else lastReportedSong = undefined;
    measuring = active;
    send({
      type: "listening",
      active,
      position: Number.isFinite(position) && position >= 0 ? position : 0,
      ...(song ? { song } : {}),
      tz: clientTzOffset,
    });
  }
  function measure() {
    reportListening(isActivelyListening());
  }
  function onWaiting() { buffering = true; tick(); measure(); }
  function onPlaying() { buffering = false; tick(); measure(); }
  // The seeking event already exposes the destination, not the last played position.
  function onSeek() { reportListening(false, 0); }
  function pulseRoom() { tick(); measure(); }
  function clock() {
    return { position: audio.currentTime || 0, playing: playing.value && !buffering && !audio.paused && !audio.ended };
  }
  function tick() {
    if (studio.independent.value) return;
    if (!restoring && broadcastSource.value && !following.value) send({ type: "clock", clock: clock() });
  }
  function publish() {
    if (restoring || !me.value || following.value) return;
    const source = broadcastSource.value;
    const track = current.value;
    if (!source && loading.value && studio.independent.value) return;
    if (!source || !track || uploadError.value) {
      send({ type: "publish", track: null });
      return;
    }
    const total = hideTitle.value ? 0 : library.queue.length;
    const index = hideTitle.value ? -1 : currentIndex.value;
    const queueStart = Math.max(0, Math.min(index - 10, total - 100));
    const queue = hideTitle.value ? [] : library.queue.slice(queueStart, queueStart + 100)
      .map(item => item.title.slice(0, 200));
    const initial = clock();
    if (studio.independent.value && studio.playing()) initial.playing = true;
    const originSnapshot = hideTitle.value ? undefined : extractPlayableSnapshot(track);
    send({ type: "publish", studio: studio.options(track), track: {
      id: source.id, hls: source.hls,
      url: typeof source.media === "string" ? source.media : "local",
      title: hideTitle.value ? "" : track.title.slice(0, 200),
      artist: hideTitle.value ? "" : String(track.artist || "").slice(0, 100),
      artwork: hideTitle.value ? undefined : studioArtwork(track),
      ...(originSnapshot ? { track: originSnapshot } : {}),
      hideTitle: hideTitle.value, hideLyrics: hideLyrics.value,
      lyrics: hideLyrics.value ? "" : lyric.value, offset: lyricOffset.value,
      index, total, queueStart, queue, ...initial,
    } });
    studio.prepare(source.id);
  }
  watch(broadcastSource, () => {
    upload?.abort();
    uploadError.value = "";
  }, { flush: "sync" });
  watch([broadcastSource, current, lyric, lyricOffset, hideTitle, hideLyrics,
    studio.independent, studio.unattended, studio.plan, () => !broadcastSource.value && loading.value,
    () => studio.independent.value && !following.value ? duration.value : 0,
    () => hideTitle.value ? "" : library.queue.map((track) => track.title).join("\0")], publish);
  watch(playing, (active) => { if (!active) tick(); });
  watch(broadcastSource, source => { if (source) measure(); });

  let backdropSyncTimer = 0;
  let backdropSyncSeq = 0;
  async function publishMyBackdrop() {
    if (!me.value || socket?.readyState !== WebSocket.OPEN) return;
    const seq = ++backdropSyncSeq;
    let wpUrl = "";
    if (currentTheme.value === "custom" && customWallpaperBlob.value) {
      wpUrl = await ensureRoomWallpaperUploaded();
      if (seq !== backdropSyncSeq || !me.value || socket?.readyState !== WebSocket.OPEN) return;
    }
    send({ type: "backdrop", backdrop: buildMyStudioBackdrop(wpUrl || undefined) });
  }
  function scheduleBackdropSync(delayMs = 140) {
    window.clearTimeout(backdropSyncTimer);
    backdropSyncTimer = window.setTimeout(() => {
      void publishMyBackdrop();
    }, delayMs);
  }
  watch(
    [
      currentTheme,
      () => customTheme.accent,
      () => customTheme.canvasColor,
      () => customTheme.mode,
      () => customTheme.glassOpacity,
      () => customTheme.wallpaperMode,
      () => customTheme.blurAmount,
      () => customTheme.dimAmount,
      customWallpaperBlob,
    ],
    () => {
      if (!me.value) return;
      scheduleBackdropSync(140);
    },
  );
  watch(
    [() => following.value?.id, users],
    ([hostId, list]) => {
      if (!hostId) {
        setFollowedBackdrop(null);
        return;
      }
      const liveHost = list.find((user) => user.id === hostId);
      if (liveHost?.backdrop) {
        setFollowedBackdrop({
          hostId: liveHost.id,
          hostName: liveHost.name,
          backdrop: liveHost.backdrop,
        });
      } else if (!liveHost) {
        setFollowedBackdrop(null);
      }
    },
    { immediate: true },
  );

  async function sendFile(file: Blob, token: string, signal: AbortSignal, nameHint?: string) {
    const response = await fetch("/api/room/audio", {
      method: "PUT", body: file, signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": normalizeMediaMime(file.type, nameHint) },
    });
    if (!response.ok) throw new Error(response.status === 507 ? "服务器临时空间不足" : "本地媒体上传失败");
  }

  async function putAudio(id: string, token: string) {
    const source = broadcastSource.value;
    if (source?.id !== id || !(source.media instanceof Blob)) return;
    const controller = new AbortController();
    upload = controller;
    try {
      if (source.media.size > maxAudioBytes) throw new Error("本地音频超过 128 MB，无法共享");
      await sendFile(source.media, token, controller.signal);
    } catch (error) {
      if (controller.signal.aborted || source !== broadcastSource.value) return;
      uploadError.value = error instanceof Error ? error.message : "音频共享失败";
      send({ type: "publish", track: null });
      notify(uploadError.value + "，可在聊天室重试");
    }
  }

  function snapshot() {
    return {
      playback: playbackSnapshot(), messages: messages.value, draft: draft.value,
      independent: studio.independent.value, unattended: studio.unattended.value,
      giftQueue: giftQueue.value, hideTitle: hideTitle.value, hideLyrics: hideLyrics.value, unread: alerts.unread.value,
    };
  }

  let reload: ReturnType<typeof readReload>;
  function resumeRoom(event: Extract<RoomEvent, { type: "welcome" }>) {
    const { resume, me: profile } = event;
    const saved = resume && reload?.id === profile.id
      ? reload.open<ReturnType<typeof snapshot> & { view?: View }>(event.reloadKey) : undefined;
    peerId = profile.id;
    reloadKey = event.reloadKey;
    if (reload) clearReload();
    reload = undefined;
    requestedHost = resume?.hostId || "";
    studio.connect();
    studio.independent.value = !!resume?.studio || (saved?.independent ?? studio.independent.value);
    studio.unattended.value = resume?.studio?.unattended ?? saved?.unattended ?? studio.unattended.value;
    if (resume?.studio) {
      hideTitle.value = resume.studio.hideTitle;
      hideLyrics.value = resume.studio.hideLyrics;
    }
    if (!saved) {
      if (!requestedHost && following.value) leave();
      if (resume?.studio && resume.source?.id !== broadcastSource.value?.id) {
        restoring = true;
        void studio.tune(resume.studio, false).finally(() => {
          restoring = false;
          if (broadcastSource.value) publish();
        });
      } else if (broadcastSource.value || resume?.source) publish();
      return;
    }
    restoring = true;
    messages.value = saved.messages;
    draft.value = saved.draft;
    giftQueue.value = saved.giftQueue;
    hideTitle.value = saved.hideTitle;
    hideLyrics.value = saved.hideLyrics;
    alerts.unread.value = saved.unread;
    if (saved.view) view.restore(saved.view);
    if (saved.playback.hostId && !requestedHost) notify("房主已离线，已恢复个人播放位置");
    const restored = resume?.studio && resume.source?.id !== saved.playback.sourceId
      ? studio.tune(resume.studio, saved.playback.playing)
      : restorePlayback(saved.playback, requestedHost, resume?.source);
    void restored.finally(() => {
      restoring = false;
      if (!requestedHost) publish();
    });
  }

  function receive(event: RoomEvent) {
    switch (event.type) {
      case "welcome":
        playlistRevision.value++;
        me.value = event.me;
        keys = createChatKeys();
        send({ type: "key", publicKey: keys.publicKey });
        invalidateUploadedRoomWallpaper();
        void publishMyBackdrop();
        status.value = "已连接";
        delay = 1000;
        uploadError.value = "";
        resumeRoom(event);
        break;
      case "online": {
        users.value = event.users;
        nickname.value = event.nickname;
        if (typeof event.multiplier === "number" && expMultiplier.value !== event.multiplier) {
          expMultiplier.value = event.multiplier;
        }
        if (listenedMs.value !== event.listenedMs) listenedMs.value = event.listenedMs;
        const mine = self.value;
        if (
          me.value &&
          mine &&
          (me.value.name !== mine.name ||
            me.value.level !== mine.level ||
            me.value.avatar !== mine.avatar ||
            me.value.avatarUrl !== mine.avatarUrl)
        ) {
          me.value = {
            ...me.value,
            name: mine.name,
            level: mine.level,
            avatar: mine.avatar,
            avatarUrl: mine.avatarUrl,
          };
        }
        const host = following.value;
        if (host) {
          const online = event.users.find(user => user.id === host.id);
          if (online && host.name !== online.name) following.value = { ...host, name: online.name };
        }
        break;
      }
      case "listening":
        if (typeof event.multiplier === "number" && expMultiplier.value !== event.multiplier) {
          expMultiplier.value = event.multiplier;
        }
        if (listenedMs.value !== event.ms) listenedMs.value = event.ms;
        break;
      case "exp-gain":
        if (event.ms > listenedMs.value) listenedMs.value = event.ms;
        break;
      case "playlists-changed": playlistRevision.value++; break;
      case "studio-clock":
      case "studio-status":
      case "studio-upload":
      case "studio-next":
      case "studio-change":
        studio.receive(event);
        break;
      case "gift": receiveGift(event.message); break;
      case "studio-invite": receiveStudioInvite(event.message); break;
      case "studio-entry":
        if (giftAnimationEnabled.value) {
          studioEntryQueue.value = [...studioEntryQueue.value, event.entry].slice(-6);
        }
        break;
      case "request-upload": void uploadRequest(event.hostId, event.token); break;
      case "request-error": clearRequest(); notify(event.message); break;
      case "votes": {
        const song = messages.value.find(message => message.id === event.id)?.song;
        if (song) song.votes = event.votes;
        break;
      }
      case "message": {
        const mine = event.message.author.id === me.value?.id;
        const sender = users.value.find((user) => user.id === event.message.author.id);
        const opened = sender ? keys?.openRich(event.box, sender.publicKey) : null;
        if (!opened) return;
        const message: ChatMessage = {
          ...event.message,
          text: opened.text,
          ...(opened.images?.length ? { images: opened.images } : {}),
        };
        if (!mine && opened.text) {
          const myNames = [me.value?.name || "", nickname.value].filter(Boolean);
          const known = users.value.map((u) => u.name);
          if (myNames.length && hasMentionForMe(opened.text, known, myNames)) {
            message.mentionedMe = true;
          }
        }
        messages.value = [...messages.value, message].slice(-historyLimit);
        if (!mine) alerts.incoming(message, false);
        break;
      }
      case "hidden-song":
      case "song": {
        const mine = event.message.author.id === me.value?.id;
        const sender = users.value.find((user) => user.id === event.message.author.id);
        const text = event.type === "hidden-song" ? "点歌 · 歌名已隐藏" : sender && keys?.open(event.box, sender.publicKey);
        if (!text) return;
        const message: ChatMessage = { ...event.message, text };
        const song: NonNullable<ChatMessage["song"]> = {
          title: "", artist: "", source: "", hostId: event.host.id, hostName: event.host.name,
          url: "", hls: false, votes: { up: 0, down: 0, mine: null }, expires: Date.now() + songRequestLifetime,
        };
        if (event.type === "song") {
          try {
            const { title, artist, source, artwork } = JSON.parse(text);
            if (!title || ![title, artist, source].every(v => typeof v === "string") ||
                (event.host.id === me.value?.id && !/^\/api\/(media|room\/audio)\/[a-f0-9-]+$/.test(event.url))) return;
            song.title = title.slice(0, 160);
            song.artist = artist.slice(0, 80);
            song.artwork = studioArtwork({ artwork });
            song.source = source.slice(0, 24);
            song.url = event.url;
            song.hls = event.hls;
            message.text = "点歌 · " + song.title;
          } catch { return; }
        }
        message.song = song;
        if (mine) {
          clearRequest();
          notify("已在群聊向 " + event.host.name + " 点歌");
        }
        messages.value = [...messages.value, message].slice(-historyLimit);
        if (!mine) alerts.incoming(message, message.song?.hostId === me.value?.id);
        break;
      }
      case "broadcast":
        if (event.host.id === requestedHost || event.host.id === following.value?.id) {
          if (event.host.id === requestedHost) requestedHost = "";
          receiveBroadcast(event.host, event.track);
        }
        break;
      case "clock":
        if (following.value?.id === event.hostId) receiveClock(event.clock);
        break;
      case "upload": void putAudio(event.id, event.token); break;
      case "ended":
        leave();
        notify(event.reason);
        break;
      case "error": notify(event.message); break;
    }
  }

  function reset(leaveHost = true) {
    studio.disconnect();
    clearRequest();
    upload?.abort();
    keys = null;
    me.value = null;
    users.value = [];
    if (leaveHost) leave();
  }
  function connect() {
    if (socket) return;
    window.clearTimeout(retryTimer);
    reload = readReload();
    const resume = reload?.id || peerId;
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/room/ws` +
      (resume ? "?resume=" + resume : ""));
    socket = ws;
    ws.onmessage = (message) => {
      if (socket === ws) receive(JSON.parse(message.data));
    };
    ws.onclose = (event) => {
      if (socket !== ws) return;
      socket = null;
      reset(false);
      status.value = "正在重连";
      if (event.code === 4001) {
        peerId = reloadKey = "";
        clearReload();
        return location.reload();
      }
      retryTimer = window.setTimeout(async () => {
        try {
          const response = await fetch("/api/session", { signal: AbortSignal.timeout(5000) });
          if (response.ok && !(await response.json()).user) return location.reload();
        } catch { /* A service restart also interrupts HTTP. */ }
        connect();
      }, delay);
      delay = Math.min(delay * 2, 15000);
    };
  }
  function suspend() {
    // One handler owns the ordering, including browsers that dispatch pagehide in registration order.
    let saved = false;
    try {
      if (peerId && reloadKey) saved = saveReload(peerId, reloadKey, snapshot(), view.save());
    } finally {
      disconnect(saved);
      stop();
    }
  }
  function disconnect(resumable = false) {
    reportListening(false);
    window.clearTimeout(retryTimer);
    socket?.close(resumable ? 4002 : 1000);
    socket = null;
    reset();
  }
  const unbindAvatarContext = bindAvatarRoomContext(() => ({
    me: me.value,
    users: users.value,
    listenedMs: listenedMs.value,
    expMultiplier: expMultiplier.value,
    currentTrack: current.value,
    playing: playing.value,
    following: following.value,
    roomTrack: roomTrack.value,
  }));
  onMounted(() => {
    connect();
    pulse = window.setInterval(pulseRoom, 3000);
    for (const event of ["volumechange", "pause", "ended", "seeked"]) audio.addEventListener(event, measure);
    audio.addEventListener("seeking", onSeek);
    audio.addEventListener("seeked", tick);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("playing", onPlaying);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", connect);
  });
  onUnmounted(() => {
    window.clearInterval(pulse);
    for (const event of ["volumechange", "pause", "ended", "seeked"]) audio.removeEventListener(event, measure);
    audio.removeEventListener("seeking", onSeek);
    audio.removeEventListener("seeked", tick);
    audio.removeEventListener("waiting", onWaiting);
    audio.removeEventListener("playing", onPlaying);
    window.removeEventListener("pagehide", suspend);
    window.removeEventListener("pageshow", connect);
    unbindAvatarContext();
    window.clearTimeout(inviteCooldownTimer);
    window.clearTimeout(backdropSyncTimer);
    setFollowedBackdrop(null);
    clearChatImages();
    disconnect();
  });
  return reactive({ me, nickname, listenedMs, expMultiplier, playlistRevision, chatReady, self, others, users, hiddenHosts, messages, giftQueue, studioEntryQueue, inviteCooling, combo, give, inviteStudio, ...alerts, requesting, requestSong, playSong, vote, status, draft, pendingImages, sendingChat, addChatImages, removeChatImage, clearChatImages, hideTitle, hideLyrics,
    independent: studio.independent, unattended: studio.unattended, prepared: studio.prepared, studioError: studio.failure,
    uploadError, retryUpload() { uploadError.value = ""; publish(); }, chat, join, leave });
}
export type Room = ReturnType<typeof useRoom>;
