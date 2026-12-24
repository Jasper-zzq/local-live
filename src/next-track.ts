import { anySignal, timeoutSignal } from "./abort";
import { api } from "./api";
import {
  audioCacheEnabled,
  isAudioCacheAvailable,
  readCachedAudio,
  writeCachedAudio,
} from "./audio-cache";
import { trackKey } from "./library";
import { readAudio } from "./local-audio";
import type { PlaybackStream } from "./stream-quality";
import type { Track } from "./types";

const maxBytes = 16 * 1024 * 1024;
const maxAge = 10 * 60 * 1000;

interface PreparedTrack {
  stream?: PlaybackStream;
  file?: Blob;
}
interface Entry {
  key: string;
  cancel: AbortController;
  ready: Promise<PreparedTrack | undefined>;
  expires: number;
}

async function resolveTrack(track: Track, quality: string, signal: AbortSignal): Promise<PreparedTrack> {
  if (track.source === "local") {
    if (track.streamUrl) {
      const stream = await api<PlaybackStream>("extract-media/play", {
        url: track.streamUrl, referer: track.referer, hls: track.hls,
      }, signal);
      return { stream };
    }
    return { file: await readAudio(String(track.id)) };
  }
  const stream = await api<PlaybackStream>("play-url", {
    source: track.source, item: track, quality, preload: true,
  }, signal);
  return { stream };
}

async function bufferAudio(stream: PlaybackStream, signal: AbortSignal) {
  if (stream.format !== "audio" || !/^\/api\/media\/[a-f0-9-]+$/.test(stream.url)) return;
  const response = await fetch(stream.url, {
    headers: { "X-Music-Preload": "1" },
    signal: anySignal([signal, timeoutSignal(45000)]),
    priority: "low",
  });
  const size = Number(response.headers.get("Content-Length"));
  const type = response.headers.get("Content-Type") || "";
  // Keep streams, unusually large files and unknown lengths on the normal media path.
  if (response.status !== 200 || !Number.isSafeInteger(size) || size <= 0 || size > maxBytes || response.headers.has("Content-Encoding") ||
      /text\/|json|mpegurl/i.test(type)) {
    await response.body?.cancel();
    if (!response.ok) throw new Error("播放地址不可用");
    return;
  }
  const file = await response.blob();
  return file.size === size ? file : undefined;
}

// One in-memory slot. Resolving an address and downloading the body are separate:
// pressing Next early can immediately stream the URL without waiting for the download.
export class NextTrackCache {
  private entry?: Entry;

  clear() {
    this.entry?.cancel.abort();
    this.entry = undefined;
  }

  prepare(track: Track, quality: string) {
    const key = quality + ":" + trackKey(track);
    if (this.entry?.key === key && this.entry.expires > Date.now()) return;
    this.clear();
    if (track.source === "request" || track.source === "room") return;
    const cancel = new AbortController();
    const ready = resolveTrack(track, quality, cancel.signal).catch(() => undefined);
    const entry = this.entry = { key, cancel, ready, expires: Date.now() + maxAge };
    void ready.then(async result => {
      if (this.entry !== entry || !result?.stream) return;
      try {
        if (isAudioCacheAvailable() && audioCacheEnabled.value) {
          const hit = await readCachedAudio(track, quality);
          if (hit) {
            if (this.entry === entry) result.file = hit.blob;
            return;
          }
        }
        const file = await bufferAudio(result.stream, cancel.signal);
        if (this.entry === entry) {
          result.file = file;
          if (file && isAudioCacheAvailable() && audioCacheEnabled.value) {
            void writeCachedAudio(track, quality, file, result.stream);
          }
        }
      } catch {
        // Speculative failures must not mark the song unplayable or disturb the current one.
        if (this.entry === entry) this.clear();
      }
    });
  }

  take(track: Track, quality: string, signal: AbortSignal) {
    const entry = this.entry;
    if (!entry || entry.key !== quality + ":" + trackKey(track) || entry.expires <= Date.now()) return;
    this.entry = undefined;
    const abort = () => entry.cancel.abort();
    signal.addEventListener("abort", abort, { once: true });
    return entry.ready.finally(() => {
      signal.removeEventListener("abort", abort);
      abort();
    });
  }
}
