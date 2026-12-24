import { compactSongTitle } from "./title.js";

export type StatsRangeId = "yesterday" | "week" | "month" | "all";
export type SiteSongRangeId = "today" | "week" | "month" | "all";

export const maxStatSongs = 100;
export const maxSiteLeaderboardSongs = 50;
export const minPlayCountMs = 10_000;
export const loopResetMinPlayMs = 25_000;
export const defaultTzOffsetMinutes = -480; // UTC+8 (Asia/Shanghai)

export interface PlayableTrackSnapshot {
  source: string;
  id: string | number;
  title: string;
  artist: string;
  artwork?: string;
  [key: string]: unknown;
}

export interface TodayTopSong {
  title: string;
  artist?: string;
  plays: number;
  track?: PlayableTrackSnapshot;
}

export interface ListeningSongInput {
  source?: string;
  id?: string | number;
  title: string;
  artist?: string;
  artwork?: string;
  track?: PlayableTrackSnapshot;
}

export interface StatsSongEntry {
  key: string;
  rank: number;
  title: string;
  artist: string;
  artwork?: string;
  plays: number;
  durationMs: number;
  lastPlayedAt: number;
  track?: PlayableTrackSnapshot;
}

export interface StatsPeriodSummary {
  range: StatsRangeId;
  label: string;
  subtitle: string;
  totalDurationMs: number;
  totalPlays: number;
  uniqueSongs: number;
  songs: StatsSongEntry[];
}

export interface ListeningStatsResponse {
  generatedAt: number;
  periods: Record<StatsRangeId, StatsPeriodSummary>;
}

export interface SiteSongLeaderboardEntry {
  key: string;
  rank: number;
  title: string;
  artist: string;
  artwork?: string;
  plays: number;
  durationMs: number;
  listeners: number;
  myPlays: number;
  variantCount: number;
  lastPlayedAt: number;
  track?: PlayableTrackSnapshot;
}

export interface SiteSongPeriodSummary {
  range: SiteSongRangeId;
  label: string;
  subtitle: string;
  totalDurationMs: number;
  totalPlays: number;
  uniqueSongs: number;
  activeListeners: number;
  songs: SiteSongLeaderboardEntry[];
}

export interface SiteSongLeaderboardResponse {
  generatedAt: number;
  periods: Record<SiteSongRangeId, SiteSongPeriodSummary>;
}

export function clampTzOffsetMinutes(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return defaultTzOffsetMinutes;
  return Math.max(-840, Math.min(840, Math.trunc(n)));
}

function toLocalShiftedDate(timestamp: number, tzOffsetMinutes = defaultTzOffsetMinutes): Date {
  // `Date.prototype.getTimezoneOffset()` returns `UTC - local` in minutes (e.g. -480 for UTC+8).
  return new Date(timestamp - tzOffsetMinutes * 60_000);
}

function formatYmdFromUTCDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function localDayKey(timestamp: number, tzOffsetMinutes = defaultTzOffsetMinutes): string {
  return formatYmdFromUTCDate(toLocalShiftedDate(timestamp, tzOffsetMinutes));
}

export interface PeriodWindow {
  todayKey: string;
  yesterdayKey: string;
  weekStartKey: string;
  monthPrefix: string;
  todayLabel: string;
  yesterdayLabel: string;
  weekLabel: string;
  monthLabel: string;
}

export function computePeriodWindow(now: number, tzOffsetMinutes = defaultTzOffsetMinutes): PeriodWindow {
  const shifted = toLocalShiftedDate(now, tzOffsetMinutes);
  const todayUtcMidnight = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  const todayDate = new Date(todayUtcMidnight);
  const todayKey = formatYmdFromUTCDate(todayDate);

  const yesterdayDate = new Date(todayUtcMidnight - 86_400_000);
  const yesterdayKey = formatYmdFromUTCDate(yesterdayDate);

  // Natural week starts on Monday (getUTCDay(): 0 = Sunday, 1 = Monday ... 6 = Saturday)
  const dayOfWeek = todayDate.getUTCDay();
  const diffFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const mondayDate = new Date(todayUtcMidnight - diffFromMonday * 86_400_000);
  const weekStartKey = formatYmdFromUTCDate(mondayDate);

  const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

  const yMonth = yesterdayDate.getUTCMonth() + 1;
  const yDay = yesterdayDate.getUTCDate();
  const wMonth = mondayDate.getUTCMonth() + 1;
  const wDay = mondayDate.getUTCDate();
  const tMonth = todayDate.getUTCMonth() + 1;
  const tDay = todayDate.getUTCDate();

  return {
    todayKey,
    yesterdayKey,
    weekStartKey,
    monthPrefix,
    todayLabel: `${tMonth}月${tDay}日`,
    yesterdayLabel: `${yMonth}月${yDay}日`,
    weekLabel: `${wMonth}月${wDay}日 - ${tMonth}月${tDay}日`,
    monthLabel: `${shifted.getUTCFullYear()}年${tMonth}月`,
  };
}

/**
 * Extracts a clean display song title for title-dimension aggregation:
 * 1. Pulls inner `《...》` song title when present (via `compactSongTitle`).
 * 2. Otherwise strips decorative leading/trailing `【...】` tags when non-empty title text remains.
 */
export function canonicalSongTitle(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "歌名已隐藏") return "";

  const compacted = compactSongTitle(trimmed).replace(/\s+/g, " ").trim();
  if (!compacted || compacted === "歌名已隐藏") return "";

  if (trimmed.includes("《") && trimmed.includes("》") && compacted !== trimmed) {
    return compacted;
  }

  const stripped = compacted
    .replace(/^(?:【[^【】]*】\s*)+/g, "")
    .replace(/(?:\s*【[^【】]*】)+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return stripped || compacted;
}

/**
 * Builds an artist-agnostic, source-agnostic normalized key strictly by song title (`以歌名维度`).
 */
export function buildSiteSongTitleKey(rawTitle?: string | null): string {
  const clean = canonicalSongTitle(rawTitle);
  if (!clean) return "";
  return clean.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildStatsSongKey(input: {
  title?: string | null;
  artist?: string | null;
  source?: string | null;
  id?: string | number | null;
}): string {
  const rawTitle = (input.title || "").trim();
  if (!rawTitle || rawTitle === "歌名已隐藏") return "";
  const cleanTitle = (compactSongTitle(rawTitle) || rawTitle)
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const cleanArtist = (input.artist || "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  if (cleanArtist) {
    return `song:${cleanTitle}\t${cleanArtist}`;
  }
  const source = (input.source || "").trim();
  const id = input.id !== undefined && input.id !== null ? String(input.id).trim() : "";
  if (source && source !== "room" && source !== "request" && id) {
    return `id:${source}:${id}`;
  }
  return `title:${cleanTitle}`;
}

export function formatStatsDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  if (totalSec === 0) return "0 分钟";
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  }
  if (minutes > 0) {
    return seconds > 0 && minutes < 10 ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
  }
  return `${seconds} 秒`;
}

export function formatCompactSongDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  if (totalSec < 60) return `${totalSec}秒`;
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}小时${minutes}分` : `${hours}小时`;
  }
  return `${minutes}分钟`;
}
