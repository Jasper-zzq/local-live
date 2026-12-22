import { ListOrdered, Repeat, Repeat1, Shuffle } from "lucide-vue-next";
import type { Track } from "./types";
import { formatTime } from "./player";

export const modeLabels = {
  sequence: "顺序播放",
  list: "歌单循环",
  single: "单曲循环",
  random: "随机播放",
};
export const modes = Object.keys(modeLabels) as (keyof typeof modeLabels)[];
export const modeIcons = { sequence: ListOrdered, list: Repeat, single: Repeat1, random: Shuffle };

export function artwork(item: Track) {
  const url = item.artwork || item.coverImg || item.avatar || "";
  return typeof url === "string" && /^https?:\/\//.test(url) ? url.replace("{size}", "400") : "";
}
export function coverFailed(event: Event) {
  (event.target as HTMLImageElement).hidden = true;
}
export function trackLength(track: Track) {
  const seconds = Number(track.duration);
  return Number.isFinite(seconds) && seconds > 0 ? formatTime(seconds) : "—";
}
