import { computed, ref, watch, type Ref } from "vue";
import nacl from "tweetnacl";
import { maxAudioBytes, type RoomCommand } from "../shared/room";
import { studioQueueLimit, type StudioEvent, type StudioPlan, type StudioResume } from "../shared/studio";
import { trackKey } from "./library";
import { library, notify } from "./store";
import { bindStudio, broadcastSource, current, duration, following, localHold, monitorStudio, next,
  roomTrack, studioClock, studioLive, updateStudioClock } from "./player";
import { readAudio } from "./local-audio";
import type { Track } from "./types";

// Stable opaque slots identify local files across refreshes and queue reorders.
function slot(track: Track) {
  const key = nacl.hash(new TextEncoder().encode(trackKey(track))).subarray(0, 16);
  return Array.from(key, b => b.toString(16).padStart(2, "0")).join("");
}

function measure(file: Blob, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const el = new Audio();
    const url = URL.createObjectURL(file);
    const timer = setTimeout(finish, 10000);
    function finish() {
      const seconds = el.duration;
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      el.onloadedmetadata = el.onerror = null;
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
      if (Number.isFinite(seconds) && seconds > 0) resolve(seconds);
      else reject(new Error("无法读取音频时长"));
    }
    signal.addEventListener("abort", finish, { once: true });
    el.onloadedmetadata = el.onerror = finish;
    el.preload = "metadata";
    el.src = url;
  });
}

export function useStudio(hideTitle: Ref<boolean>, send: (command: RoomCommand) => boolean,
  sendFile: (file: Blob, token: string, signal: AbortSignal) => Promise<void>) {
  const independent = ref(true);
  const unattended = ref(false);
  const prepared = ref("");
  const failure = ref("");
  const connected = ref(false);
  const control = (id: string, action: "pause" | "play" | "seek", position?: number) => {
    send({ type: "studio-control", id, action, position });
  };
  const plan = computed<StudioPlan | undefined>(() => {
    if (!unattended.value || !current.value || following.value) return;
    const key = current.value.source === "request" ? current.value.requestAfter : trackKey(current.value);
    const cursor = library.queue.findIndex(track => trackKey(track) === key);
    const start = Math.max(0, Math.min(cursor, library.queue.length - studioQueueLimit));
    const items = library.queue.slice(start, start + studioQueueLimit).map(track => ({
      slot: slot(track), title: hideTitle.value ? "" : track.title.slice(0, 200),
      artist: hideTitle.value ? "" : String(track.artist || "").slice(0, 100),
      duration: Number(track.duration) || 0,
      online: track.source === "local" ? undefined : { source: track.source, item: track },
    }));
    return { items, mode: library.mode, quality: library.quality, cursor: cursor - start };
  });
  const localTracks = computed(() => new Map(library.queue.filter(t => t.source === "local").map(t => [slot(t), t])));
  let sent: StudioPlan | undefined;
  let sentId = "";
  let pending = Promise.resolve();
  let controller = new AbortController();
  function cancel() {
    controller.abort();
    controller = new AbortController();
    pending = Promise.resolve();
    sent = undefined;
    prepared.value = failure.value = "";
  }
  watch([connected, independent], () => {
    if (!independent.value) unattended.value = false;
    bindStudio(connected.value && independent.value ? control : undefined);
  }, { flush: "sync" });
  watch(unattended, enabled => { if (!enabled) cancel(); }, { flush: "sync" });
  watch(following, host => { if (host) unattended.value = false; });
  watch(duration, seconds => {
    if (following.value && roomTrack.value && seconds > 0)
      send({ type: "studio-duration", id: roomTrack.value.id, duration: seconds });
  });

  function options(track: Track) {
    return independent.value ? {
      slot: slot(track), duration: duration.value || 0, unattended: unattended.value,
    } : undefined;
  }
  function prepare(id: string) {
    if (!plan.value || (sent === plan.value && sentId === id)) return;
    if (new Blob([JSON.stringify(plan.value)]).size > 1000000) {
      unattended.value = false;
      notify("队列信息过大，请减少歌曲后再开启无人值守");
      return;
    }
    if (send({ type: "studio-queue", id, plan: plan.value })) {
      sent = plan.value;
      sentId = id;
    }
  }
  async function upload(event: Extract<StudioEvent, {type: "studio-upload"}>, signal: AbortSignal) {
    const track = localTracks.value.get(event.slot);
    if (!track || signal.aborted) return;
    try {
      if (track.streamUrl) throw new Error("网页在线流不支持无人值守，可重新下载到本地音乐");
      const file = await readAudio(String(track.id));
      if (signal.aborted) return;
      if (!file.size || file.size > maxAudioBytes) throw new Error("文件为空或超过 128 MB");
      const seconds = await measure(file, signal);
      if (signal.aborted) return;
      send({ type: "studio-file", slot: event.slot, token: event.token, duration: seconds });
      await sendFile(file, event.token, signal);
    } catch (error) {
      if (!signal.aborted) failure.value = "「" + track.title + "」未就绪，" + (error as Error).message;
    }
  }
  async function tune(state: StudioResume, listen: boolean) {
    independent.value = true;
    unattended.value = state.unattended;
    const track = library.queue.find(item => slot(item) === state.slot);
    if (!track) {
      notify("本机队列里找不到当前歌曲，请重新选择要播放的歌曲");
      return;
    }
    await monitorStudio(track, state.source, listen);
    updateStudioClock(state.source.id, state.source);
  }
  function receive(event: StudioEvent) {
    switch (event.type) {
      case "studio-clock":
        updateStudioClock(event.id, event.clock);
        break;
      case "studio-next":
        if (broadcastSource.value?.id === event.id) void next(true);
        break;
      case "studio-change":
        if (broadcastSource.value?.id === event.previous) void tune(event.studio, !localHold.value);
        break;
      case "studio-upload": {
        const { signal } = controller;
        pending = pending.then(() => upload(event, signal));
        break;
      }
      case "studio-status":
        prepared.value = event.total ? "本地音频已就绪 " + event.ready + " / " + event.total : "在线歌曲将在切歌时解析";
        break;
    }
  }
  return {
    independent, unattended, prepared, failure, plan, options, prepare, tune, receive,
    connect() { connected.value = true; },
    disconnect() { connected.value = false; cancel(); },
    playing() { return studioLive.value ? !!studioClock.value?.playing : localHold.value; },
  };
}
