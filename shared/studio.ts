import type { Clock, ResumeSource } from "./room.js";

export const studioIdleMs = 10 * 60_000;
export const studioQueueLimit = 100;

export interface StudioOptions {
  duration: number;
  unattended: boolean;
  slot: string;
}
export interface StudioItem {
  slot: string;
  title: string;
  artist: string;
  duration: number;
  // Local filenames and audio bytes never enter the playlist message.
  online?: { source: string; item: Record<string, unknown> };
}
export interface StudioPlan {
  items: StudioItem[];
  mode: string;
  quality: string;
  cursor: number;
}
export interface StudioResume extends StudioOptions {
  source: ResumeSource;
  hideTitle: boolean;
  hideLyrics: boolean;
}
export type StudioCommand =
  | { type: "studio-control"; id: string; action: "play" | "pause" | "seek"; position?: number }
  | { type: "studio-queue"; id: string; plan: StudioPlan }
  | { type: "studio-file"; slot: string; token: string; duration: number }
  | { type: "studio-duration"; id: string; duration: number };
export type StudioEvent =
  | { type: "studio-clock"; id: string; clock: Clock }
  | { type: "studio-upload"; slot: string; token: string }
  | { type: "studio-next"; id: string }
  | { type: "studio-change"; previous: string; studio: StudioResume }
  | { type: "studio-status"; ready: number; total: number };
