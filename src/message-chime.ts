import { onMounted, onUnmounted, ref, watch } from "vue";
import { notify } from "./store";

const key = "music-web:message-sound";
const cooldown = 3000;

// A rubbery double chirp. Generate it locally without touching the player's
// media element, playback focus, shared stream or volume.
export function chirp(ctx: BaseAudioContext, song: boolean, volume: number) {
  const start = ctx.currentTime + 0.008;
  function pop(delay: number, from: number, peak: number, end: number, length: number) {
    const t = start + delay;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(from, t);
    tone.frequency.exponentialRampToValueAtTime(peak, t + length * 0.36);
    tone.frequency.exponentialRampToValueAtTime(end, t + length);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.22 * volume, t + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    tone.connect(gain).connect(ctx.destination);
    tone.start(t);
    tone.stop(t + length);
  }
  pop(0, 410, 770, 485, 0.14);
  pop(0.113, 700, 1260, 840, 0.19);
  if (song) pop(0.245, 965, 1480, 990, 0.17);
}

export function useChime() {
  const soundOn = ref(true);
  const soundVolume = ref(50);
  let audio: AudioContext | undefined;
  let last = -Infinity;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    soundOn.value = saved?.enabled !== false;
    if (Number.isInteger(saved?.volume) && saved.volume >= 1 && saved.volume <= 100)
      soundVolume.value = saved.volume;
  } catch { /* Keep defaults when site storage isn't available. */ }
  watch([soundOn, soundVolume], ([enabled, volume]) => {
    try { localStorage.setItem(key, JSON.stringify({ enabled, volume })); } catch { /* Session only. */ }
  });

  function prepare() {
    if (!soundOn.value || audio?.state === "running") return;
    try {
      if (!audio || audio.state === "closed") audio = new AudioContext();
      if (audio.state !== "running") void audio.resume().catch(() => {});
    } catch { /* The OS alert can still play its own sound. */ }
  }
  function ring(song = false) {
    if (!soundOn.value) return true;
    if (!audio || audio.state !== "running") return false;
    const now = performance.now();
    if (now - last < cooldown) return true;
    try {
      chirp(audio, song, soundVolume.value / 100);
      last = now;
      return true;
    } catch { return false; }
  }
  async function previewSound() {
    prepare();
    try {
      if (!audio) throw new Error();
      if (audio.state !== "running") await audio.resume();
      chirp(audio, false, soundVolume.value / 100);
    } catch { notify("无法播放提示音，请检查网站的声音权限"); }
  }
  function toggleSound() {
    soundOn.value = !soundOn.value;
    if (soundOn.value) void previewSound();
  }
  function close() {
    if (audio) void audio.close().catch(() => {});
    audio = undefined;
  }
  const gestures = ["pointerdown", "keydown", "touchend"];
  onMounted(() => {
    if (navigator.userActivation?.hasBeenActive) prepare();
    for (const type of gestures) window.addEventListener(type, prepare, { capture: true, passive: true });
    window.addEventListener("pagehide", close);
  });
  onUnmounted(() => {
    for (const type of gestures) window.removeEventListener(type, prepare, true);
    window.removeEventListener("pagehide", close);
    close();
  });
  return { ring, soundOn, soundVolume, toggleSound, previewSound };
}
