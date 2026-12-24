import { ListOrdered, Repeat, Repeat1, Shuffle } from "lucide-vue-next";
import { ref } from "vue";
import type { Track } from "./types";
import { formatTime } from "./player";
import { compactSongTitle } from "../shared/title";

export { compactSongTitle as displayTitle };

export const modeLabels = {
  sequence: "顺序播放",
  list: "歌单循环",
  single: "单曲循环",
  random: "随机播放",
};
export const modes = Object.keys(modeLabels) as (keyof typeof modeLabels)[];
export const modeIcons = { sequence: ListOrdered, list: Repeat, single: Repeat1, random: Shuffle };

const roomCovers = ["whale", "phoenix", "racer", "express", "castle"];
const failedRoomCover = ref("");

// The broadcast ID is random per play and shared by all listeners. Use it
// instead of picking a new cover on each render, seek or lyrics update.
function fallbackCover(id: Track["id"]) {
  let hash = 0;
  for (const ch of String(id)) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  return "/covers/" + roomCovers[hash % roomCovers.length] + ".png";
}

const inlineArtworkPattern = /^data:image\/(?:webp|jpeg|png|gif);base64,[A-Za-z0-9+/=]+$/;

export function artwork(item: Track) {
  const url = item.artwork || item.coverImg || item.avatar || "";
  const src =
    typeof url === "string" && /^https?:\/\//.test(url)
      ? url.replace("{size}", "400")
      : typeof url === "string" && url.length <= 160 * 1024 && inlineArtworkPattern.test(url)
        ? url
        : "";
  if (item.source === "room" && (!src || src === failedRoomCover.value)) return fallbackCover(item.id);
  return src;
}
export function coverFailed(event: Event, track?: Track | null) {
  const image = event.target as HTMLImageElement;
  if (track?.source === "room" && track.artwork && image.getAttribute("src") === track.artwork) {
    failedRoomCover.value = track.artwork;
  } else image.hidden = true;
}
export function trackLength(track: Track) {
  const seconds = Number(track.duration);
  return Number.isFinite(seconds) && seconds > 0 ? formatTime(seconds) : "—";
}
