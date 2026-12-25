import { randomUUID } from "node:crypto";
import { studioQueueLimit, type StudioOptions, type StudioPlan, type StudioEvent } from "../shared/studio.js";
import type { Broadcast } from "../shared/room.js";
import { studioArtwork } from "../shared/room-artwork.js";
import { needsMatch, sourceDefinitions } from "../shared/sources.js";
import { reserveAudio } from "./room-audio.js";
import { isRegisteredMedia } from "./media.js";
import { httpsHost } from "./access.js";
import { app } from "./app.js";
import { sanitizePlayableTrack } from "./listening-stats.js";
import { sharedFileSource } from "../shared/playlists.js";

const validSlot = (slot: string) => typeof slot === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(slot);
export const validDuration = (duration: number) => Number.isFinite(duration) && duration >= 0.25 && duration <= 604800;
export function validStudio(value: StudioOptions) {
  return value && validSlot(value.slot) && typeof value.unattended === "boolean" &&
    (value.duration === 0 || validDuration(value.duration));
}
function validPlan(plan: StudioPlan) {
  return plan && ["list", "sequence", "single", "random"].includes(plan.mode) &&
    ["128k", "320k", "best"].includes(plan.quality) &&
    Array.isArray(plan.items) && plan.items.length <= studioQueueLimit &&
    Number.isInteger(plan.cursor) && plan.cursor >= -1 && plan.cursor < plan.items.length &&
    plan.items.every(item => item && validSlot(item.slot) &&
      typeof item.title === "string" && item.title.length <= 200 &&
      typeof item.artist === "string" && item.artist.length <= 100 &&
      (!item.online || ((item.online.source === sharedFileSource || needsMatch(item.online.source) || sourceDefinitions.some(def => def.kind === "independent" && def.id === item.online?.source))
        && item.online.item && typeof item.online.item === "object"))) &&
    new Set(plan.items.map(item => item.slot)).size === plan.items.length;
}

export function reserveStudioFile(ready: (url: string) => void) {
  const entry = { url: "", duration: 0, ...reserveAudio(url => {
    entry.url = url;
    ready(url);
  }) };
  return entry;
}
type StudioFile = ReturnType<typeof reserveStudioFile>;

// Only enabled by the owner. A currently playing local track and its playlist
// entry share one upload. Nothing survives the room, logout or idle timeout.
export class StudioQueue {
  private files = new Map<string, StudioFile>();
  private plan?: StudioPlan;
  constructor(private send: (event: StudioEvent) => void, private cookie: string) {}

  file(slot: string) { return this.files.get(slot); }
  owns(file: StudioFile) { return [...this.files.values()].includes(file); }
  status() {
    this.send({ type: "studio-status", total: this.files.size,
      ready: [...this.files.values()].filter(file => file.url && validDuration(file.duration)).length });
  }
  reset(keep?: StudioFile) {
    this.plan = undefined;
    for (const file of this.files.values()) if (file !== keep) file.release();
    this.files.clear();
  }
  cancelPending() {
    for (const [slot, file] of this.files) {
      if (!file.url) {
        file.release();
        this.files.delete(slot);
      }
    }
  }
  replace(plan: StudioPlan, options: StudioOptions, live?: StudioFile) {
    if (!validPlan(plan)) return false;
    const locals = new Set(plan.items.filter(item => !item.online).map(item => item.slot));
    for (const [slot, file] of this.files) {
      if (!locals.has(slot) || (slot === options.slot && live && file !== live)) {
        if (file !== live) file.release();
        this.files.delete(slot);
      }
    }
    this.plan = plan;
    for (const slot of locals) {
      if (slot === options.slot && live) {
        live.duration = options.duration || live.duration;
        this.files.set(slot, live);
      } else if (!this.files.has(slot)) {
        const file = reserveStudioFile(() => this.status());
        this.files.set(slot, file);
        this.send({ type: "studio-upload", slot, token: file.token });
      }
    }
    this.status();
    return true;
  }

  async next(previous: Broadcast, valid: () => boolean) {
    const plan = this.plan;
    if (!plan || !plan.items.length) return;
    const { items, cursor, mode } = plan;
    const order = items.map((_, i) => (cursor + 1 + i) % items.length);
    if (mode === "sequence") order.splice(items.length - cursor - 1);
    if (mode === "single" && cursor >= 0) order.splice(0, order.length, cursor);
    if (mode === "random") {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (order.length > 1 && order[0] === cursor) [order[0], order[1]] = [order[1], order[0]];
    }
    let attempts = 0;
    for (const index of order) {
      if (!valid() || plan !== this.plan) return;
      const item = items[index];
      const file = this.files.get(item.slot);
      let url = file?.url;
      let hls = false;
      if (item.online) {
        if (++attempts > 5) continue;
        try {
          // Reuse the authenticated provider route in-process. Resolve on demand
          // so queued URLs don't expire and caller-supplied URLs never go on air.
          const response = await app.request("https://" + (httpsHost || "127.0.0.1") + "/api/play-url", {
            method: "POST", headers: { "Content-Type": "application/json", cookie: this.cookie },
            body: JSON.stringify({ source: item.online.source, item: item.online.item, quality: plan.quality }),
          });
          if (response.status === 401 || response.status === 429) return;
          if (!response.ok) continue;
          const result = await response.json() as { url?: string; format?: string };
          if (!result.url || !isRegisteredMedia(result.url)) continue;
          url = result.url;
          hls = result.format === "hls";
        } catch { continue; }
      }
      if (!url || !valid() || plan !== this.plan) continue;
      const hidden = previous.hideTitle;
      const originTrack =
        !hidden && item.online
          ? sanitizePlayableTrack({
              ...(item.online.item as Record<string, unknown>),
              source: item.online.source,
            })
          : undefined;
      const track: Broadcast = {
        id: randomUUID(), url, hls, playing: true, position: 0, offset: 0,
        title: hidden ? "歌名已隐藏" : item.title, artist: hidden ? "" : item.artist,
        artwork: !hidden && item.online ? studioArtwork(item.online.item) : undefined,
        ...(originTrack ? { track: originTrack } : {}),
        hideTitle: hidden, hideLyrics: previous.hideLyrics, lyrics: "",
        index: hidden ? -1 : index, queueStart: 0, total: hidden ? 0 : items.length,
        queue: hidden ? [] : items.map(entry => entry.title),
      };
      plan.cursor = index;
      const duration = file?.duration || item.duration;
      return { track, file, slot: item.slot, duration: validDuration(duration) ? duration : 0 };
    }
  }
}
