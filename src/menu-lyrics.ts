import { watch } from "vue";
import { timeoutSignal } from "./abort";
import { newId } from "./id";
import type { MenuLyricsState } from "../server/menu-lyrics-state";

export function connectMenuLyrics(read: () => MenuLyricsState) {
  if (typeof window === "undefined" || !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return () => {};
  const owner = newId();
  let revision = 0;
  let closed = false;
  let sending = false;
  let pending: string | undefined;
  let lastStateSignature = "";
  const encode = (state: MenuLyricsState) => JSON.stringify({
    ...state, owner, revision: ++revision, sentAt: Date.now(),
  });
  async function drain() {
    if (sending || closed) return;
    sending = true;
    try {
      while (pending && !closed) {
        const body = pending;
        pending = undefined;
        try {
          await fetch("/api/menu-lyrics", {
            method: "POST", headers: { "Content-Type": "application/json" }, body,
            signal: timeoutSignal(4000),
          });
        } catch { /* The next state change or heartbeat retries after a service restart. */ }
      }
    } finally { sending = false; }
  }
  function send(force = false) {
    const state = read();
    const signature = `${state.playing ? 1 : 0}\0${state.title}\0${state.artist}\0${state.line}`;
    if (!force && signature === lastStateSignature) return;
    lastStateSignature = signature;
    pending = encode(state);
    void drain();
  }
  function forceSend() {
    send(true);
  }
  function clear() {
    pending = undefined;
    lastStateSignature = "";
    const body = encode({ title: "", artist: "", line: "", playing: false });
    // A higher revision makes any in-flight request harmless after this beacon.
    navigator.sendBeacon("/api/menu-lyrics", new Blob([body], { type: "application/json" }));
  }
  const connection = new EventSource(`/api/menu-lyrics/connection?owner=${encodeURIComponent(owner)}`);
  connection.onopen = forceSend;
  const unwatch = watch(read, () => send(false), { immediate: true });
  const heartbeat = window.setInterval(() => {
    if (read().title) send(true);
  }, 15000);
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", forceSend);
  return () => {
    closed = true;
    unwatch();
    connection.close();
    window.clearInterval(heartbeat);
    window.removeEventListener("pagehide", clear);
    window.removeEventListener("pageshow", forceSend);
    clear();
  };
}
