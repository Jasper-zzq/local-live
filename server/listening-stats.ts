import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { maxMeterGapMs } from "./listening.js";
import { canonicalOwner, onOwnerMerge, setTodayTopSongProvider } from "./session.js";
import {
  buildSiteSongTitleKey,
  buildStatsSongKey,
  canonicalSongTitle,
  clampTzOffsetMinutes,
  computePeriodWindow,
  defaultTzOffsetMinutes,
  localDayKey,
  loopResetMinPlayMs,
  maxSiteLeaderboardSongs,
  maxStatSongs,
  minPlayCountMs,
  type ListeningSongInput,
  type ListeningStatsResponse,
  type PlayableTrackSnapshot,
  type SiteSongLeaderboardEntry,
  type SiteSongLeaderboardResponse,
  type SiteSongPeriodSummary,
  type SiteSongRangeId,
  type StatsPeriodSummary,
  type StatsRangeId,
  type StatsSongEntry,
  type TodayTopSong,
} from "../shared/listening-stats.js";
import { studioArtwork } from "../shared/room-artwork.js";
import { librarySourceIds } from "../shared/sources.js";

const directory = new URL("../.local/", import.meta.url);
const statsFile = new URL("listening-stats.json", directory);
const persistent = process.env.NODE_ENV === "production";
const retainedDayCount = 42;
const workingTrackCap = 124;
const maxTrackSnapshotJsonBytes = 1600;
const playableSourceSet = new Set<string>(librarySourceIds);

export interface StoredSongCounter {
  plays: number;
  durationMs: number;
  lastAt: number;
}

export interface StoredStatsBucket {
  durationMs: number;
  plays: number;
  tracks: Record<string, StoredSongCounter>;
}

export interface StoredSongMeta {
  title: string;
  artist: string;
  artwork?: string;
  track?: PlayableTrackSnapshot;
  updatedAt: number;
}

export interface OwnerStatsRecord {
  all: StoredStatsBucket;
  days: Record<string, StoredStatsBucket>;
  catalog: Record<string, StoredSongMeta>;
}

interface ActivePlayCycle {
  instanceKey: string;
  songKey: string;
  accumulatedMs: number;
  counted: boolean;
  lastPosition: number;
  lastAt: number;
}

interface OwnerRuntimeState {
  playedThrough: number;
  cycle?: ActivePlayCycle;
}

const store = new Map<string, OwnerStatsRecord>();
const runtime = new Map<string, OwnerRuntimeState>();

function emptyBucket(): StoredStatsBucket {
  return { durationMs: 0, plays: 0, tracks: {} };
}

function emptyOwnerRecord(): OwnerStatsRecord {
  return { all: emptyBucket(), days: {}, catalog: {} };
}

export function sanitizePlayableTrack(raw: unknown): PlayableTrackSnapshot | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const candidate = raw as Record<string, unknown>;
  const source = typeof candidate.source === "string" ? candidate.source.trim() : "";
  if (!playableSourceSet.has(source)) return undefined;
  const id = candidate.id;
  if ((typeof id !== "string" && typeof id !== "number") || String(id).trim() === "") return undefined;
  const title = typeof candidate.title === "string" ? candidate.title.trim().slice(0, 200) : "";
  if (!title || title === "歌名已隐藏") return undefined;
  const artist = typeof candidate.artist === "string" ? candidate.artist.trim().slice(0, 100) : "";
  const artwork = studioArtwork({ artwork: typeof candidate.artwork === "string" ? candidate.artwork : undefined });

  const clean: PlayableTrackSnapshot = {
    source,
    id: typeof id === "number" ? id : id.trim().slice(0, 120),
    title,
    artist,
    ...(artwork ? { artwork } : {}),
  };

  for (const extraKey of [
    "bvid",
    "cid",
    "aid",
    "songmid",
    "hash",
    "TSID",
    "songId",
    "songType",
    "mvhash",
    "album",
    "duration",
    "interval",
  ]) {
    const val = candidate[extraKey];
    if (typeof val === "string" && val.length <= 160) clean[extraKey] = val;
    else if (typeof val === "number" && Number.isFinite(val)) clean[extraKey] = val;
  }

  try {
    if (JSON.stringify(clean).length > maxTrackSnapshotJsonBytes) {
      return {
        source: clean.source,
        id: clean.id,
        title: clean.title,
        artist: clean.artist,
        ...(clean.artwork ? { artwork: clean.artwork } : {}),
      };
    }
  } catch {
    return undefined;
  }
  return clean;
}

export function sanitizeListeningSongInput(raw: unknown): ListeningSongInput | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 200) : "";
  if (!title || title === "歌名已隐藏") return undefined;
  const artist = typeof obj.artist === "string" ? obj.artist.trim().slice(0, 100) : "";
  const source = typeof obj.source === "string" ? obj.source.trim().slice(0, 40) : undefined;
  const id =
    typeof obj.id === "number" && Number.isFinite(obj.id)
      ? obj.id
      : typeof obj.id === "string"
        ? obj.id.trim().slice(0, 120)
        : undefined;
  const artwork = studioArtwork({ artwork: typeof obj.artwork === "string" ? obj.artwork : undefined });
  const track = sanitizePlayableTrack(obj.track);
  return {
    title,
    artist,
    ...(source ? { source } : {}),
    ...(id !== undefined && id !== "" ? { id } : {}),
    ...(artwork ? { artwork } : {}),
    ...(track ? { track } : {}),
  };
}

function compareCounters(a: [string, StoredSongCounter], b: [string, StoredSongCounter]): number {
  if (b[1].plays !== a[1].plays) return b[1].plays - a[1].plays;
  if (b[1].durationMs !== a[1].durationMs) return b[1].durationMs - a[1].durationMs;
  return b[1].lastAt - a[1].lastAt;
}

function trimBucketTracks(
  tracks: Record<string, StoredSongCounter>,
  limit: number,
  protectedKey?: string,
): Record<string, StoredSongCounter> {
  const entries = Object.entries(tracks);
  if (entries.length <= limit) return tracks;
  entries.sort(compareCounters);
  const kept = entries.slice(0, limit);
  if (protectedKey && tracks[protectedKey] && !kept.some(([k]) => k === protectedKey)) {
    kept[kept.length - 1] = [protectedKey, tracks[protectedKey]];
  }
  return Object.fromEntries(kept);
}

function pruneOwnerRecord(record: OwnerStatsRecord, forPersistence = false, activeSongKey?: string) {
  const cap = forPersistence ? maxStatSongs : workingTrackCap;
  record.all.tracks = trimBucketTracks(record.all.tracks, cap, activeSongKey);

  const dayKeys = Object.keys(record.days).sort();
  if (dayKeys.length > retainedDayCount) {
    const toRemove = dayKeys.slice(0, dayKeys.length - retainedDayCount);
    for (const oldKey of toRemove) delete record.days[oldKey];
  }

  const referenced = new Set<string>(Object.keys(record.all.tracks));
  for (const [dayKey, dayBucket] of Object.entries(record.days)) {
    dayBucket.tracks = trimBucketTracks(dayBucket.tracks, cap, activeSongKey);
    record.days[dayKey] = dayBucket;
    for (const key of Object.keys(dayBucket.tracks)) referenced.add(key);
  }
  if (activeSongKey) referenced.add(activeSongKey);

  for (const key of Object.keys(record.catalog)) {
    if (!referenced.has(key)) delete record.catalog[key];
  }
}

function cloneForSave(record: OwnerStatsRecord): OwnerStatsRecord {
  const copy: OwnerStatsRecord = {
    all: {
      durationMs: record.all.durationMs,
      plays: record.all.plays,
      tracks: trimBucketTracks({ ...record.all.tracks }, maxStatSongs),
    },
    days: {},
    catalog: {},
  };
  const referenced = new Set<string>(Object.keys(copy.all.tracks));
  const dayKeys = Object.keys(record.days).sort().slice(-retainedDayCount);
  for (const dayKey of dayKeys) {
    const src = record.days[dayKey];
    const trimmed = trimBucketTracks({ ...src.tracks }, maxStatSongs);
    copy.days[dayKey] = {
      durationMs: src.durationMs,
      plays: src.plays,
      tracks: trimmed,
    };
    for (const k of Object.keys(trimmed)) referenced.add(k);
  }
  for (const k of referenced) {
    const meta = record.catalog[k];
    if (meta) copy.catalog[k] = meta;
  }
  return copy;
}

function loadFromDisk() {
  if (!persistent || !existsSync(statsFile)) return;
  try {
    const raw = JSON.parse(readFileSync(statsFile, "utf8")) as Record<string, OwnerStatsRecord>;
    if (!raw || typeof raw !== "object") return;
    for (const [rawOwner, rec] of Object.entries(raw)) {
      if (!rawOwner || !rec || typeof rec !== "object") continue;
      const owner = canonicalOwner(rawOwner);
      const record = sanitizeLoadedRecord(rec);
      const existing = store.get(owner);
      if (existing) mergeRecordsInto(record, existing);
      else store.set(owner, record);
    }
  } catch {
    console.warn("听歌统计数据暂未读取，将重新累计");
  }
}

function sanitizeLoadedBucket(raw: unknown): StoredStatsBucket {
  if (!raw || typeof raw !== "object") return emptyBucket();
  const b = raw as Partial<StoredStatsBucket>;
  const durationMs = typeof b.durationMs === "number" && b.durationMs > 0 ? Math.floor(b.durationMs) : 0;
  const plays = typeof b.plays === "number" && b.plays > 0 ? Math.floor(b.plays) : 0;
  const tracks: Record<string, StoredSongCounter> = {};
  if (b.tracks && typeof b.tracks === "object") {
    for (const [k, v] of Object.entries(b.tracks)) {
      if (!k || !v || typeof v !== "object") continue;
      const c = v as Partial<StoredSongCounter>;
      const tPlays = typeof c.plays === "number" && c.plays >= 0 ? Math.floor(c.plays) : 0;
      const tDur = typeof c.durationMs === "number" && c.durationMs >= 0 ? Math.floor(c.durationMs) : 0;
      const lastAt = typeof c.lastAt === "number" && Number.isFinite(c.lastAt) ? Math.floor(c.lastAt) : 0;
      if (tPlays > 0 || tDur > 0) tracks[k] = { plays: tPlays, durationMs: tDur, lastAt };
    }
  }
  return { durationMs, plays, tracks: trimBucketTracks(tracks, maxStatSongs) };
}

function sanitizeLoadedRecord(raw: unknown): OwnerStatsRecord {
  if (!raw || typeof raw !== "object") return emptyOwnerRecord();
  const r = raw as Partial<OwnerStatsRecord>;
  const all = sanitizeLoadedBucket(r.all);
  const days: Record<string, StoredStatsBucket> = {};
  if (r.days && typeof r.days === "object") {
    for (const [dayKey, bucket] of Object.entries(r.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
        days[dayKey] = sanitizeLoadedBucket(bucket);
      }
    }
  }
  const catalog: Record<string, StoredSongMeta> = {};
  if (r.catalog && typeof r.catalog === "object") {
    for (const [k, v] of Object.entries(r.catalog)) {
      if (!k || !v || typeof v !== "object") continue;
      const m = v as Partial<StoredSongMeta>;
      if (typeof m.title !== "string" || !m.title.trim()) continue;
      catalog[k] = {
        title: m.title.trim().slice(0, 200),
        artist: typeof m.artist === "string" ? m.artist.trim().slice(0, 100) : "",
        ...(typeof m.artwork === "string" && m.artwork ? { artwork: m.artwork } : {}),
        ...(m.track ? { track: sanitizePlayableTrack(m.track) } : {}),
        updatedAt: typeof m.updatedAt === "number" && Number.isFinite(m.updatedAt) ? m.updatedAt : 0,
      };
    }
  }
  const record: OwnerStatsRecord = { all, days, catalog };
  pruneOwnerRecord(record, true);
  return record;
}

function saveNow() {
  if (!persistent) return;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temp = new URL("listening-stats.tmp", directory);
  const payload: Record<string, OwnerStatsRecord> = {};
  for (const [owner, record] of store.entries()) {
    payload[canonicalOwner(owner)] = cloneForSave(record);
  }
  writeFileSync(temp, JSON.stringify(payload), { mode: 0o600 });
  renameSync(temp, statsFile);
}

let pendingSave: NodeJS.Timeout | undefined;
function scheduleSave() {
  if (!persistent || pendingSave) return;
  pendingSave = setTimeout(() => {
    pendingSave = undefined;
    try {
      saveNow();
    } catch {
      console.warn("听歌统计数据暂未写入磁盘");
    }
  }, 2000).unref();
}

if (persistent) {
  loadFromDisk();
  process.once("exit", () => {
    if (pendingSave) {
      try {
        saveNow();
      } catch {
        /* Exit flush best-effort. */
      }
    }
  });
}

function mergeBuckets(from: StoredStatsBucket, into: StoredStatsBucket) {
  into.durationMs += from.durationMs;
  into.plays += from.plays;
  for (const [k, counter] of Object.entries(from.tracks)) {
    const prev = into.tracks[k];
    if (prev) {
      prev.plays += counter.plays;
      prev.durationMs += counter.durationMs;
      prev.lastAt = Math.max(prev.lastAt, counter.lastAt);
    } else {
      into.tracks[k] = { ...counter };
    }
  }
}

function mergeRecordsInto(from: OwnerStatsRecord, into: OwnerStatsRecord) {
  mergeBuckets(from.all, into.all);
  for (const [dayKey, dayBucket] of Object.entries(from.days)) {
    const targetDay = (into.days[dayKey] ??= emptyBucket());
    mergeBuckets(dayBucket, targetDay);
  }
  for (const [k, meta] of Object.entries(from.catalog)) {
    const existing = into.catalog[k];
    if (!existing || meta.updatedAt >= existing.updatedAt || (!existing.track && meta.track)) {
      into.catalog[k] = {
        ...existing,
        ...meta,
        track: meta.track ?? existing?.track,
        artwork: meta.artwork ?? existing?.artwork,
      };
    }
  }
  pruneOwnerRecord(into, false);
}

export function mergeOwnerListeningStats(fromOwner: string, toOwner: string) {
  if (!fromOwner || !toOwner || fromOwner === toOwner) return;
  const from = store.get(fromOwner);
  if (!from) return;
  store.delete(fromOwner);
  runtime.delete(fromOwner);
  const target = store.get(toOwner);
  if (!target) {
    store.set(toOwner, from);
  } else {
    mergeRecordsInto(from, target);
  }
  scheduleSave();
}

onOwnerMerge((fromOwner, toOwner) => {
  mergeOwnerListeningStats(fromOwner, toOwner);
});

function getOrCreateRecord(owner: string): OwnerStatsRecord {
  const key = canonicalOwner(owner);
  let rec = store.get(key);
  if (!rec) {
    rec = emptyOwnerRecord();
    store.set(key, rec);
  }
  return rec;
}

function getOrCreateRuntime(owner: string): OwnerRuntimeState {
  const key = canonicalOwner(owner);
  let state = runtime.get(key);
  if (!state) {
    state = { playedThrough: 0 };
    runtime.set(key, state);
  }
  return state;
}

function upsertSongMeta(record: OwnerStatsRecord, songKey: string, song: ListeningSongInput, now: number) {
  const prev = record.catalog[songKey];
  record.catalog[songKey] = {
    title: song.title || prev?.title || "未知歌曲",
    artist: song.artist ?? prev?.artist ?? "",
    artwork: song.artwork || prev?.artwork,
    track: song.track ?? prev?.track,
    updatedAt: now,
  };
}

function creditBucketDuration(bucket: StoredStatsBucket, songKey: string, deltaMs: number, now: number) {
  bucket.durationMs += deltaMs;
  if (!songKey) return;
  const entry = (bucket.tracks[songKey] ??= { plays: 0, durationMs: 0, lastAt: now });
  entry.durationMs += deltaMs;
  entry.lastAt = Math.max(entry.lastAt, now);
}

function creditBucketPlay(bucket: StoredStatsBucket, songKey: string, now: number) {
  bucket.plays += 1;
  if (!songKey) return;
  const entry = (bucket.tracks[songKey] ??= { plays: 0, durationMs: 0, lastAt: now });
  entry.plays += 1;
  entry.lastAt = Math.max(entry.lastAt, now);
}

export interface PlaybackStatsSample {
  instanceId?: string;
  active: boolean;
  position: number;
  now: number;
  song?: ListeningSongInput;
  tzOffsetMinutes?: number;
}

/**
 * Per-connection playback sampler for personal listening statistics.
 * Tracks 1:1 verified audio playback duration (`durationMs`) and per-song play counts (`plays`,
 * credited once a song play cycle reaches `>= 10s` of verified audio playback, supporting single-song loops).
 */
export function createListeningStatsSampler(getOwner: () => string) {
  let lastSample:
    | {
        instanceKey: string;
        songKey: string;
        at: number;
        position: number;
        song?: ListeningSongInput;
      }
    | undefined;

  return (sample: PlaybackStatsSample): boolean => {
    const owner = canonicalOwner(getOwner());
    if (!owner || !Number.isFinite(sample.now)) return false;

    const cleanSong = sample.song ? sanitizeListeningSongInput(sample.song) : undefined;
    const songKey = cleanSong ? buildStatsSongKey(cleanSong) : "";
    const instanceKey = sample.instanceId || songKey;
    const pos = Number.isFinite(sample.position) && sample.position >= 0 ? sample.position : 0;

    const before = lastSample;
    lastSample =
      sample.active && instanceKey
        ? {
            instanceKey,
            songKey,
            at: sample.now,
            position: pos,
            song: cleanSong,
          }
        : undefined;

    if (!before || !instanceKey || before.instanceKey !== instanceKey) {
      // Starting or switching to a new active track initializes/resets the account's active cycle if different.
      if (sample.active && instanceKey) {
        const rt = getOrCreateRuntime(owner);
        if (!rt.cycle || rt.cycle.instanceKey !== instanceKey || rt.cycle.songKey !== songKey) {
          rt.cycle = {
            instanceKey,
            songKey,
            accumulatedMs: 0,
            counted: false,
            lastPosition: pos,
            lastAt: sample.now,
          };
        }
      }
      return false;
    }

    const rt = getOrCreateRuntime(owner);
    // Detect single-song loop wraparound (`单曲循环`: position jumps back near 0 after a completed play cycle)
    if (
      sample.active &&
      rt.cycle &&
      rt.cycle.instanceKey === instanceKey &&
      rt.cycle.counted &&
      rt.cycle.accumulatedMs >= loopResetMinPlayMs &&
      pos < 8 &&
      before.position > 15
    ) {
      rt.cycle = {
        instanceKey,
        songKey,
        accumulatedMs: 0,
        counted: false,
        lastPosition: pos,
        lastAt: sample.now,
      };
      return false;
    }

    const elapsed = sample.now - before.at;
    const played = Math.round(1000 * (pos - before.position));
    if (elapsed <= 0 || elapsed > maxMeterGapMs || played <= 0 || played > elapsed + 1500) {
      return false;
    }

    const available = sample.now - Math.max(before.at, rt.playedThrough);
    if (available <= 0) return false;

    const deltaMs = Math.min(played, available);
    if (deltaMs <= 0) return false;
    rt.playedThrough = sample.now;

    const effectiveSong = cleanSong ?? before.song;
    const effectiveSongKey = songKey || before.songKey;
    const record = getOrCreateRecord(owner);
    const tz = clampTzOffsetMinutes(sample.tzOffsetMinutes);
    const dayKey = localDayKey(sample.now, tz);
    const dayBucket = (record.days[dayKey] ??= emptyBucket());

    if (effectiveSong && effectiveSongKey) {
      upsertSongMeta(record, effectiveSongKey, effectiveSong, sample.now);
    }

    creditBucketDuration(record.all, effectiveSongKey, deltaMs, sample.now);
    creditBucketDuration(dayBucket, effectiveSongKey, deltaMs, sample.now);

    if (
      !rt.cycle ||
      rt.cycle.instanceKey !== instanceKey ||
      rt.cycle.songKey !== effectiveSongKey ||
      sample.now - rt.cycle.lastAt > maxMeterGapMs * 2
    ) {
      rt.cycle = {
        instanceKey,
        songKey: effectiveSongKey,
        accumulatedMs: 0,
        counted: false,
        lastPosition: pos,
        lastAt: sample.now,
      };
    }

    rt.cycle.accumulatedMs += deltaMs;
    rt.cycle.lastPosition = pos;
    rt.cycle.lastAt = sample.now;

    if (!rt.cycle.counted && rt.cycle.accumulatedMs >= minPlayCountMs) {
      rt.cycle.counted = true;
      creditBucketPlay(record.all, effectiveSongKey, sample.now);
      creditBucketPlay(dayBucket, effectiveSongKey, sample.now);
    }

    pruneOwnerRecord(record, false, effectiveSongKey);
    scheduleSave();
    return true;
  };
}

function buildPeriodSummary(
  range: StatsRangeId,
  label: string,
  subtitle: string,
  buckets: StoredStatsBucket[],
  catalog: Record<string, StoredSongMeta>,
): StatsPeriodSummary {
  let totalDurationMs = 0;
  let totalPlays = 0;
  const mergedTracks = new Map<string, StoredSongCounter>();

  for (const bucket of buckets) {
    if (!bucket) continue;
    totalDurationMs += bucket.durationMs;
    totalPlays += bucket.plays;
    for (const [key, counter] of Object.entries(bucket.tracks)) {
      const prev = mergedTracks.get(key);
      if (prev) {
        prev.plays += counter.plays;
        prev.durationMs += counter.durationMs;
        prev.lastAt = Math.max(prev.lastAt, counter.lastAt);
      } else {
        mergedTracks.set(key, { ...counter });
      }
    }
  }

  const ranked = [...mergedTracks.entries()]
    .filter(([key, counter]) => Boolean(catalog[key]) && (counter.plays > 0 || counter.durationMs >= minPlayCountMs))
    .sort(compareCounters);

  const songs: StatsSongEntry[] = ranked.slice(0, maxStatSongs).map(([key, counter], index) => {
    const meta = catalog[key];
    return {
      key,
      rank: index + 1,
      title: meta.title,
      artist: meta.artist,
      ...(meta.artwork ? { artwork: meta.artwork } : {}),
      plays: counter.plays,
      durationMs: counter.durationMs,
      lastPlayedAt: counter.lastAt,
      ...(meta.track ? { track: meta.track } : {}),
    };
  });

  return {
    range,
    label,
    subtitle,
    totalDurationMs,
    totalPlays,
    uniqueSongs: ranked.length,
    songs,
  };
}

export function queryOwnerListeningStats(
  owner: string,
  now = Date.now(),
  rawTzOffset: unknown = defaultTzOffsetMinutes,
): ListeningStatsResponse {
  const tz = clampTzOffsetMinutes(rawTzOffset);
  const record = store.get(canonicalOwner(owner)) ?? emptyOwnerRecord();
  const win = computePeriodWindow(now, tz);

  const yesterdayBuckets = record.days[win.yesterdayKey] ? [record.days[win.yesterdayKey]] : [];
  const weekBuckets: StoredStatsBucket[] = [];
  const monthBuckets: StoredStatsBucket[] = [];

  for (const [dayKey, bucket] of Object.entries(record.days)) {
    if (dayKey >= win.weekStartKey && dayKey <= win.todayKey) {
      weekBuckets.push(bucket);
    }
    if (dayKey.startsWith(win.monthPrefix) && dayKey <= win.todayKey) {
      monthBuckets.push(bucket);
    }
  }

  return {
    generatedAt: now,
    periods: {
      yesterday: buildPeriodSummary("yesterday", "昨日", win.yesterdayLabel, yesterdayBuckets, record.catalog),
      week: buildPeriodSummary("week", "本周", win.weekLabel, weekBuckets, record.catalog),
      month: buildPeriodSummary("month", "本月", win.monthLabel, monthBuckets, record.catalog),
      all: buildPeriodSummary("all", "全部", "历史累计", [record.all], record.catalog),
    },
  };
}

const dedicatedMusicSources = new Set(["netease", "qq", "kugou", "kuwo", "migu", "apple"]);

interface SiteTitleAggregation {
  key: string;
  plays: number;
  durationMs: number;
  lastAt: number;
  myPlays: number;
  listeners: Set<string>;
  variants: Set<string>;
  titleVotes: Map<string, number>;
  artistVotes: Map<string, number>;
  bestArtwork?: string;
  bestArtworkScore: number;
  bestTrack?: PlayableTrackSnapshot;
  bestTrackScore: number;
}

function pickHighestVoted(votes: Map<string, number>, preferMixedCase = false): string {
  let best = "";
  let bestScore = -1;
  for (const [candidate, rawScore] of votes.entries()) {
    const hasUpper = preferMixedCase && /[A-Z]/.test(candidate) ? 0.5 : 0;
    const score = rawScore + hasUpper;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function buildSitePeriodSummary(
  range: SiteSongRangeId,
  label: string,
  subtitle: string,
  viewerOwner: string,
  selectBuckets: (record: OwnerStatsRecord) => StoredStatsBucket[],
): SiteSongPeriodSummary {
  const byTitle = new Map<string, SiteTitleAggregation>();
  const activeListeners = new Set<string>();

  for (const [rawOwner, record] of store.entries()) {
    const owner = canonicalOwner(rawOwner);
    const buckets = selectBuckets(record);
    if (!buckets.length) continue;

    const ownerTracks = new Map<string, StoredSongCounter>();
    for (const bucket of buckets) {
      if (!bucket) continue;
      for (const [songKey, counter] of Object.entries(bucket.tracks)) {
        const prev = ownerTracks.get(songKey);
        if (prev) {
          prev.plays += counter.plays;
          prev.durationMs += counter.durationMs;
          prev.lastAt = Math.max(prev.lastAt, counter.lastAt);
        } else {
          ownerTracks.set(songKey, { ...counter });
        }
      }
    }

    for (const [rawSongKey, counter] of ownerTracks.entries()) {
      if (counter.plays <= 0 && counter.durationMs < minPlayCountMs) continue;
      const meta = record.catalog[rawSongKey];
      if (!meta) continue;
      const titleKey = buildSiteSongTitleKey(meta.title);
      if (!titleKey) continue;

      activeListeners.add(owner);
      let agg = byTitle.get(titleKey);
      if (!agg) {
        agg = {
          key: titleKey,
          plays: 0,
          durationMs: 0,
          lastAt: 0,
          myPlays: 0,
          listeners: new Set<string>(),
          variants: new Set<string>(),
          titleVotes: new Map<string, number>(),
          artistVotes: new Map<string, number>(),
          bestArtworkScore: -1,
          bestTrackScore: -1,
        };
        byTitle.set(titleKey, agg);
      }

      agg.plays += counter.plays;
      agg.durationMs += counter.durationMs;
      agg.lastAt = Math.max(agg.lastAt, counter.lastAt);
      agg.listeners.add(owner);
      agg.variants.add(rawSongKey);
      if (viewerOwner && owner === viewerOwner) {
        agg.myPlays += counter.plays;
      }

      const weight = Math.max(1, counter.plays) * 1000 + Math.min(999, Math.floor(counter.durationMs / 1000));
      const cleanTitle = canonicalSongTitle(meta.title) || meta.title.trim();
      if (cleanTitle) {
        agg.titleVotes.set(cleanTitle, (agg.titleVotes.get(cleanTitle) ?? 0) + weight);
      }

      const rawArtist = (meta.artist || meta.track?.artist || "").trim();
      if (rawArtist && rawArtist !== "未知歌手") {
        const sourceId = meta.track?.source || "";
        const sourceMultiplier = dedicatedMusicSources.has(sourceId)
          ? 2.2
          : rawArtist === "本地音频"
            ? 0.25
            : 1;
        agg.artistVotes.set(
          rawArtist,
          (agg.artistVotes.get(rawArtist) ?? 0) + Math.round(weight * sourceMultiplier),
        );
      }

      const artworkCandidate = meta.artwork || meta.track?.artwork;
      if (artworkCandidate) {
        const artScore = weight + (dedicatedMusicSources.has(meta.track?.source || "") ? 500_000 : 0);
        if (artScore > agg.bestArtworkScore) {
          agg.bestArtworkScore = artScore;
          agg.bestArtwork = artworkCandidate;
        }
      }

      if (meta.track) {
        const trackScore =
          (dedicatedMusicSources.has(meta.track.source) ? 2_000_000 : 1_000_000) +
          (meta.track.artwork || meta.artwork ? 500_000 : 0) +
          weight +
          Math.min(999, Math.floor(meta.updatedAt / 1_000_000_000));
        if (trackScore > agg.bestTrackScore) {
          agg.bestTrackScore = trackScore;
          agg.bestTrack = meta.track;
        }
      }
    }
  }

  const ranked = [...byTitle.values()].sort((a, b) => {
    if (b.plays !== a.plays) return b.plays - a.plays;
    if (b.listeners.size !== a.listeners.size) return b.listeners.size - a.listeners.size;
    if (b.durationMs !== a.durationMs) return b.durationMs - a.durationMs;
    if (b.lastAt !== a.lastAt) return b.lastAt - a.lastAt;
    return a.key.localeCompare(b.key, "zh-CN");
  });

  let totalPlays = 0;
  let totalDurationMs = 0;
  for (const item of ranked) {
    totalPlays += item.plays;
    totalDurationMs += item.durationMs;
  }

  const songs: SiteSongLeaderboardEntry[] = ranked.slice(0, maxSiteLeaderboardSongs).map((agg, index) => {
    const title = pickHighestVoted(agg.titleVotes, true) || agg.key;
    const artist = pickHighestVoted(agg.artistVotes, false);
    const artwork = agg.bestArtwork || agg.bestTrack?.artwork;
    const track = agg.bestTrack
      ? {
          ...agg.bestTrack,
          ...(artwork && !agg.bestTrack.artwork ? { artwork } : {}),
        }
      : undefined;

    return {
      key: agg.key,
      rank: index + 1,
      title,
      artist,
      ...(artwork ? { artwork } : {}),
      plays: agg.plays,
      durationMs: agg.durationMs,
      listeners: agg.listeners.size,
      myPlays: agg.myPlays,
      variantCount: agg.variants.size,
      lastPlayedAt: agg.lastAt,
      ...(track ? { track } : {}),
    };
  });

  return {
    range,
    label,
    subtitle,
    totalDurationMs,
    totalPlays,
    uniqueSongs: ranked.length,
    activeListeners: activeListeners.size,
    songs,
  };
}

export function querySiteSongLeaderboard(
  viewerOwner?: string,
  now = Date.now(),
  rawTzOffset: unknown = defaultTzOffsetMinutes,
): SiteSongLeaderboardResponse {
  const tz = clampTzOffsetMinutes(rawTzOffset);
  const viewer = viewerOwner ? canonicalOwner(viewerOwner) : "";
  const win = computePeriodWindow(now, tz);

  return {
    generatedAt: now,
    periods: {
      today: buildSitePeriodSummary("today", "今日榜", win.todayLabel, viewer, (record) =>
        record.days[win.todayKey] ? [record.days[win.todayKey]] : [],
      ),
      week: buildSitePeriodSummary("week", "本周榜", win.weekLabel, viewer, (record) =>
        Object.entries(record.days)
          .filter(([dayKey]) => dayKey >= win.weekStartKey && dayKey <= win.todayKey)
          .map(([, bucket]) => bucket),
      ),
      month: buildSitePeriodSummary("month", "本月榜", win.monthLabel, viewer, (record) =>
        Object.entries(record.days)
          .filter(([dayKey]) => dayKey.startsWith(win.monthPrefix) && dayKey <= win.todayKey)
          .map(([, bucket]) => bucket),
      ),
      all: buildSitePeriodSummary("all", "总榜", "全站累计收听", viewer, (record) => [record.all]),
    },
  };
}

export function queryOwnerTodayTopSong(
  owner: string,
  now = Date.now(),
  rawTzOffset: unknown = defaultTzOffsetMinutes,
): TodayTopSong | null {
  if (!owner) return null;
  const record = store.get(canonicalOwner(owner));
  if (!record) return null;
  const tz = clampTzOffsetMinutes(rawTzOffset);
  const todayKey = localDayKey(now, tz);
  const dayBucket = record.days[todayKey];
  if (!dayBucket) return null;

  interface OwnerTitleAgg {
    key: string;
    plays: number;
    durationMs: number;
    lastAt: number;
    titleVotes: Map<string, number>;
    artistVotes: Map<string, number>;
    bestTrack?: PlayableTrackSnapshot;
    bestTrackScore: number;
  }

  const byTitle = new Map<string, OwnerTitleAgg>();
  for (const [songKey, counter] of Object.entries(dayBucket.tracks)) {
    if (counter.plays <= 0) continue;
    const meta = record.catalog[songKey];
    if (!meta) continue;
    const titleKey = buildSiteSongTitleKey(meta.title);
    if (!titleKey) continue;

    let agg = byTitle.get(titleKey);
    if (!agg) {
      agg = {
        key: titleKey,
        plays: 0,
        durationMs: 0,
        lastAt: 0,
        titleVotes: new Map<string, number>(),
        artistVotes: new Map<string, number>(),
        bestTrackScore: -1,
      };
      byTitle.set(titleKey, agg);
    }

    agg.plays += counter.plays;
    agg.durationMs += counter.durationMs;
    agg.lastAt = Math.max(agg.lastAt, counter.lastAt);

    const weight = counter.plays * 1000 + Math.min(999, Math.floor(counter.durationMs / 1000));
    const cleanTitle = canonicalSongTitle(meta.title) || meta.title.trim();
    if (cleanTitle) {
      agg.titleVotes.set(cleanTitle, (agg.titleVotes.get(cleanTitle) ?? 0) + weight);
    }
    const rawArtist = (meta.artist || meta.track?.artist || "").trim();
    if (rawArtist && rawArtist !== "未知歌手") {
      const sourceId = meta.track?.source || "";
      const mult = dedicatedMusicSources.has(sourceId) ? 2.2 : rawArtist === "本地音频" ? 0.25 : 1;
      agg.artistVotes.set(rawArtist, (agg.artistVotes.get(rawArtist) ?? 0) + Math.round(weight * mult));
    }
    if (meta.track) {
      const trackScore =
        (dedicatedMusicSources.has(meta.track.source) ? 2_000_000 : 1_000_000) +
        (meta.track.artwork || meta.artwork ? 500_000 : 0) +
        weight;
      if (trackScore > agg.bestTrackScore) {
        agg.bestTrackScore = trackScore;
        agg.bestTrack = meta.track;
      }
    }
  }

  if (!byTitle.size) return null;

  let best: OwnerTitleAgg | null = null;
  for (const item of byTitle.values()) {
    if (!best) {
      best = item;
      continue;
    }
    if (item.plays !== best.plays) {
      if (item.plays > best.plays) best = item;
      continue;
    }
    if (item.durationMs !== best.durationMs) {
      if (item.durationMs > best.durationMs) best = item;
      continue;
    }
    if (item.lastAt > best.lastAt) best = item;
  }

  if (!best || best.plays <= 0) return null;
  const title = pickHighestVoted(best.titleVotes, true) || best.key;
  const artist = pickHighestVoted(best.artistVotes, false);
  return {
    title,
    ...(artist ? { artist } : {}),
    plays: best.plays,
    ...(best.bestTrack ? { track: best.bestTrack } : {}),
  };
}

setTodayTopSongProvider((owner, tzOffset) => queryOwnerTodayTopSong(owner, Date.now(), tzOffset));

export function clearOwnerListeningStatsForTest(owner?: string) {
  if (owner) {
    const key = canonicalOwner(owner);
    store.delete(key);
    runtime.delete(key);
  } else {
    store.clear();
    runtime.clear();
  }
}
