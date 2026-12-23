import { shallowRef } from "vue";
import { anySignal, timeoutSignal } from "./abort";
import { api } from "./api";
import { audioFromFormat, metadataOptions, type AudioInfo, type AudioChoice, type StreamDetails } from "../shared/audio-quality";

export type PlaybackStream = AudioChoice & { fallbacks?: AudioChoice[]; source?: string; service?: string;
  matched?: { title: string; artist?: string; alternate: boolean } };
export const matchedStream = shallowRef<PlaybackStream | undefined>();
export const streamQuality = shallowRef<AudioInfo>({});
let selected: PlaybackStream | undefined;
let pending: Promise<Partial<StreamDetails>> | undefined;
let controller: AbortController | undefined;

export function clearStream() {
  controller?.abort();
  controller = undefined;
  pending = undefined;
  selected = undefined;
  matchedStream.value = undefined;
  streamQuality.value = {};
}

export function selectStream(stream: PlaybackStream, file?: Blob) {
  clearStream();
  selected = stream;
  if (stream.matched) matchedStream.value = stream;
  streamQuality.value = { bitrate: stream.bitrate, codec: stream.codec };
  if (file) {
    void import("music-metadata")
      .then(({ parseBlob }) => parseBlob(file, { ...metadataOptions, duration: /ogg|opus/i.test(file.type) }))
      .then(({ format }) => {
        if (selected === stream) streamQuality.value = audioFromFormat(format);
      })
      .catch(() => { /* Unsupported tags do not affect playback. */ });
  }
}

// The room transmits just one opaque media URL. Ask the same server for its
// audio metadata and remaining choices, without exposing signed upstream URLs.
function readDetails(stream: PlaybackStream) {
  if (!pending) {
    controller = new AbortController();
    pending = api<StreamDetails>(stream.url.slice(5) + "/info", undefined,
      anySignal([controller.signal, timeoutSignal(3000)])).catch(() => ({}));
  }
  return pending;
}
export async function refreshStreamInfo() {
  const stream = selected;
  if (!stream || (stream.bitrate && stream.codec) || !/^\/api\/(media|room\/audio)\/[a-f0-9-]+$/.test(stream.url)) return;
  const info = await readDetails(stream);
  if (stream !== selected) return;
  streamQuality.value = {
    bitrate: info.bitrate ?? streamQuality.value.bitrate,
    codec: info.codec ?? streamQuality.value.codec,
  };
}

export async function lowerStream() {
  const stream = selected;
  if (!stream) return;
  const choices = stream.fallbacks ?? (/^\/api\/media\/[a-f0-9-]+$/.test(stream.url) ? (await readDetails(stream)).fallbacks : undefined);
  if (stream !== selected || !choices?.length) return;
  const [next, ...fallbacks] = choices;
  return { ...next, fallbacks, ...(stream.matched ? {
    source: stream.source, service: stream.service, matched: stream.matched,
  } : {}) };
}
