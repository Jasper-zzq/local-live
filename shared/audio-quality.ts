import type { IFormat } from "music-metadata";

export interface AudioInfo {
  /** Encoded audio track rate in bits per second, never the video/container rate. */
  bitrate?: number;
  codec?: string;
}
export interface AudioChoice extends AudioInfo {
  url: string;
  format: "audio" | "hls";
}
export interface StreamDetails extends AudioInfo {
  fallbacks: AudioChoice[];
}

export function audioInfo(bitrate: unknown, codec: unknown): AudioInfo {
  const info: AudioInfo = {};
  const rate = Number(bitrate);
  if (Number.isFinite(rate) && rate >= 1000 && rate <= 100_000_000) info.bitrate = Math.round(rate);
  if (typeof codec === "string") {
    // Only expose canonical audio names. A mixed stream may also list a video codec.
    const names = [
      [/flac/i, "FLAC"], [/alac/i, "ALAC"], [/opus/i, "Opus"], [/vorbis/i, "Vorbis"],
      [/mp3|layer[ -]?(?:3|iii)|mp4a\.(?:69|6b)/i, "MP3"], [/aac|mp4a\.40/i, "AAC"],
      [/ec-3|e-ac-?3/i, "E-AC-3"], [/ac-?3/i, "AC-3"], [/pcm|waveform/i, "PCM"],
      [/wma|windows media audio/i, "WMA"], [/dts/i, "DTS"], [/monkey.s audio|^ape$/i, "APE"],
    ] as const;
    const name = names.find(([pattern]) => pattern.test(codec))?.[1];
    if (name) info.codec = name;
  }
  return info;
}

export const metadataOptions = { skipCovers: true, skipPostHeaders: true, maxMemoryAllocation: 2 * 1024 * 1024 };

export function audioFromFormat(format: IFormat, partial = false) {
  const track = format.trackInfo.find(it => it.audio && it.flagDefault) ?? format.trackInfo.find(it => it.audio);
  // Some Ogg parsers infer duration from the last page read. With a prefix that
  // would divide the full file size by a partial duration and inflate the rate.
  return audioInfo(track?.bitrate ?? (format.hasVideo || partial ? undefined : format.bitrate),
    track?.codecName || track?.codecId || format.codec);
}

export function qualityLabel(info: AudioInfo) {
  const rate = info.bitrate ? Math.round(info.bitrate / 1000) + " kbps" : "码率未知";
  return info.bitrate || info.codec ? rate + " · " + (info.codec || "编码未知") : "音质未知";
}
