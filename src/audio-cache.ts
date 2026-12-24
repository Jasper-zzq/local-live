import { ref, shallowRef, watch } from "vue";
import { anySignal, timeoutSignal } from "./abort";
import { trackKey } from "./library";
import type { PlaybackStream } from "./stream-quality";
import type { Track } from "./types";

const DB_NAME = "music-web-stream-cache";
const DB_VERSION = 1;
const META_STORE = "meta";
const BLOB_STORE = "blobs";

export const CACHE_ENABLED_KEY = "music-web:audio-cache";
export const CACHE_LIMIT_KEY = "music-web:audio-cache-limit-mb";

/** Maximum single-track size eligible for automatic background caching (32 MB). */
export const MAX_SINGLE_CACHE_BYTES = 32 * 1024 * 1024;
/** Minimum valid audio payload size to avoid caching truncated error bodies. */
const MIN_VALID_AUDIO_BYTES = 1024;
/** Upper bound on total cached entries even when individual files are tiny. */
const MAX_CACHE_ENTRIES = 240;

export const CACHE_LIMIT_OPTIONS = [200, 500, 1024, 2048] as const;
export type CacheLimitMb = (typeof CACHE_LIMIT_OPTIONS)[number];

export interface CachedAudioMeta {
  key: string;
  title: string;
  artist: string;
  source: string;
  quality: string;
  size: number;
  mime: string;
  createdAt: number;
  lastAccessedAt: number;
  bitrate?: number;
  codec?: string;
  streamSource?: string;
  service?: string;
  matched?: { title: string; artist?: string; alternate: boolean };
}

export interface CachedAudioHit {
  blob: Blob;
  meta: CachedAudioMeta;
}

export interface AudioCacheStats {
  count: number;
  bytes: number;
}

export interface AudioCacheBackend {
  get(key: string): Promise<CachedAudioHit | undefined>;
  touch(key: string, now: number): Promise<void>;
  listMeta(): Promise<CachedAudioMeta[]>;
  put(meta: CachedAudioMeta, blob: Blob, removeKeys: string[]): Promise<void>;
  delete(keys: string[]): Promise<void>;
  clear(): Promise<void>;
}

function normalizeLimitMb(raw: unknown): CacheLimitMb {
  const num = Number(raw);
  return (CACHE_LIMIT_OPTIONS as readonly number[]).includes(num) ? (num as CacheLimitMb) : 500;
}

export const audioCacheEnabled = ref(true);
export const audioCacheLimitMb = ref<CacheLimitMb>(500);
export const audioCacheStats = shallowRef<AudioCacheStats>({ count: 0, bytes: 0 });

try {
  if (typeof localStorage !== "undefined") {
    audioCacheEnabled.value = localStorage.getItem(CACHE_ENABLED_KEY) !== "0";
    audioCacheLimitMb.value = normalizeLimitMb(localStorage.getItem(CACHE_LIMIT_KEY));
  }
} catch {
  /* Storage unavailable in restricted context. */
}

watch(audioCacheEnabled, (enabled) => {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CACHE_ENABLED_KEY, enabled ? "1" : "0");
    }
  } catch {
    /* Session only. */
  }
});

watch(audioCacheLimitMb, (limitMb) => {
  const normalized = normalizeLimitMb(limitMb);
  if (normalized !== limitMb) {
    audioCacheLimitMb.value = normalized;
    return;
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CACHE_LIMIT_KEY, String(normalized));
    }
  } catch {
    /* Session only. */
  }
  void enforceAudioCacheBudget();
});

let customBackend: AudioCacheBackend | null = null;

export function setAudioCacheBackendForTests(backend: AudioCacheBackend | null) {
  customBackend = backend;
}

export function isAudioCacheAvailable(): boolean {
  return Boolean(customBackend || typeof indexedDB !== "undefined");
}

export function audioCacheKey(track: Track | null | undefined, quality: string): string | null {
  if (!track) return null;
  if (track.source === "request" || track.source === "room") return null;
  if (track.source === "local") {
    if (track.streamUrl && !track.hls) {
      return `stream:${track.streamUrl}`;
    }
    return null;
  }
  const baseKey = trackKey(track);
  if (!baseKey) return null;
  return `${quality || "best"}:${baseKey}`;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("无法打开音频缓存数据库"));
  });
}

const idbBackend: AudioCacheBackend = {
  async get(key: string) {
    const db = await openCacheDb();
    try {
      return await new Promise<CachedAudioHit | undefined>((resolve, reject) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], "readonly");
        const metaReq = tx.objectStore(META_STORE).get(key);
        const blobReq = tx.objectStore(BLOB_STORE).get(key);
        tx.oncomplete = () => {
          const meta = metaReq.result as CachedAudioMeta | undefined;
          const blob = blobReq.result as Blob | undefined;
          if (!meta || !(blob instanceof Blob) || blob.size < MIN_VALID_AUDIO_BYTES) {
            resolve(undefined);
            return;
          }
          resolve({ meta, blob });
        };
        tx.onerror = () => reject(tx.error || new Error("读取音频缓存失败"));
        tx.onabort = () => reject(tx.error || new Error("音频缓存读取被中止"));
      });
    } finally {
      db.close();
    }
  },

  async touch(key: string, now: number) {
    const db = await openCacheDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(META_STORE, "readwrite");
        const store = tx.objectStore(META_STORE);
        const req = store.get(key);
        req.onsuccess = () => {
          const meta = req.result as CachedAudioMeta | undefined;
          if (meta) {
            meta.lastAccessedAt = now;
            store.put(meta);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  },

  async listMeta() {
    const db = await openCacheDb();
    try {
      return await new Promise<CachedAudioMeta[]>((resolve, reject) => {
        const tx = db.transaction(META_STORE, "readonly");
        const req = tx.objectStore(META_STORE).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as CachedAudioMeta[]) : []);
        req.onerror = () => reject(req.error || new Error("读取缓存统计失败"));
      });
    } finally {
      db.close();
    }
  },

  async put(meta: CachedAudioMeta, blob: Blob, removeKeys: string[]) {
    const db = await openCacheDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], "readwrite");
        const metaStore = tx.objectStore(META_STORE);
        const blobStore = tx.objectStore(BLOB_STORE);
        for (const oldKey of removeKeys) {
          if (oldKey !== meta.key) {
            metaStore.delete(oldKey);
            blobStore.delete(oldKey);
          }
        }
        metaStore.put(meta);
        blobStore.put(blob, meta.key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("写入音频缓存失败"));
        tx.onabort = () => reject(tx.error || new Error("写入音频缓存中止"));
      });
    } finally {
      db.close();
    }
  },

  async delete(keys: string[]) {
    if (!keys.length) return;
    const db = await openCacheDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], "readwrite");
        const metaStore = tx.objectStore(META_STORE);
        const blobStore = tx.objectStore(BLOB_STORE);
        for (const key of keys) {
          metaStore.delete(key);
          blobStore.delete(key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  },

  async clear() {
    const db = await openCacheDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([META_STORE, BLOB_STORE], "readwrite");
        tx.objectStore(META_STORE).clear();
        tx.objectStore(BLOB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("清理音频缓存失败"));
        tx.onabort = () => reject(tx.error || new Error("清理音频缓存被中止"));
      });
    } finally {
      db.close();
    }
  },
};

function activeBackend(): AudioCacheBackend | null {
  if (customBackend) return customBackend;
  if (typeof indexedDB !== "undefined") return idbBackend;
  return null;
}

function summarizeMeta(items: CachedAudioMeta[]): AudioCacheStats {
  let bytes = 0;
  for (const item of items) {
    bytes += Number.isFinite(item.size) && item.size > 0 ? item.size : 0;
  }
  return { count: items.length, bytes };
}

export function planLruEvictions(
  existing: CachedAudioMeta[],
  incomingKey: string,
  incomingBytes: number,
  maxBytes: number,
  maxEntries = MAX_CACHE_ENTRIES,
): string[] {
  const others = existing
    .filter((item) => item.key !== incomingKey)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt || a.createdAt - b.createdAt);

  let totalBytes = others.reduce((sum, item) => sum + (item.size || 0), 0);
  let totalCount = others.length;
  const evicted: string[] = [];

  for (const candidate of others) {
    const overBytes = totalBytes + incomingBytes > maxBytes;
    const overCount = totalCount + 1 > maxEntries;
    if (!overBytes && !overCount) break;
    evicted.push(candidate.key);
    totalBytes -= candidate.size || 0;
    totalCount -= 1;
  }
  return evicted;
}

export async function refreshAudioCacheStats(): Promise<AudioCacheStats> {
  const backend = activeBackend();
  if (!backend) {
    audioCacheStats.value = { count: 0, bytes: 0 };
    return audioCacheStats.value;
  }
  try {
    const list = await backend.listMeta();
    const stats = summarizeMeta(list);
    audioCacheStats.value = stats;
    return stats;
  } catch {
    return audioCacheStats.value;
  }
}

export async function enforceAudioCacheBudget(): Promise<void> {
  const backend = activeBackend();
  if (!backend) return;
  try {
    const maxBytes = audioCacheLimitMb.value * 1024 * 1024;
    const list = await backend.listMeta();
    const evict = planLruEvictions(list, "__budget_check__", 0, maxBytes, MAX_CACHE_ENTRIES);
    if (evict.length) {
      await backend.delete(evict);
    }
    const remaining = evict.length ? list.filter((item) => !evict.includes(item.key)) : list;
    audioCacheStats.value = summarizeMeta(remaining);
  } catch {
    /* Non-critical maintenance. */
  }
}

export async function readCachedAudio(
  track: Track,
  quality: string,
): Promise<CachedAudioHit | undefined> {
  if (!audioCacheEnabled.value) return undefined;
  const backend = activeBackend();
  if (!backend) return undefined;
  const key = audioCacheKey(track, quality);
  if (!key) return undefined;
  try {
    const hit = await backend.get(key);
    if (!hit) return undefined;
    void backend.touch(key, Date.now());
    return hit;
  } catch {
    return undefined;
  }
}

export async function writeCachedAudio(
  track: Track,
  quality: string,
  blob: Blob,
  stream?: Partial<PlaybackStream>,
): Promise<boolean> {
  if (!audioCacheEnabled.value) return false;
  const backend = activeBackend();
  if (!backend) return false;
  const key = audioCacheKey(track, quality);
  if (!key) return false;
  if (!(blob instanceof Blob) || blob.size < MIN_VALID_AUDIO_BYTES || blob.size > MAX_SINGLE_CACHE_BYTES) {
    return false;
  }

  const maxBytes = audioCacheLimitMb.value * 1024 * 1024;
  if (blob.size > maxBytes) return false;

  const now = Date.now();
  const meta: CachedAudioMeta = {
    key,
    title: String(track.title || "").slice(0, 200),
    artist: String(track.artist || "").slice(0, 120),
    source: String(track.source || ""),
    quality: quality || "best",
    size: blob.size,
    mime: blob.type || "audio/mpeg",
    createdAt: now,
    lastAccessedAt: now,
    ...(stream?.bitrate ? { bitrate: stream.bitrate } : {}),
    ...(stream?.codec ? { codec: stream.codec } : {}),
    ...(stream?.source ? { streamSource: stream.source } : {}),
    ...(stream?.service ? { service: stream.service } : {}),
    ...(stream?.matched ? { matched: stream.matched } : {}),
  };

  try {
    const existing = await backend.listMeta();
    const evict = planLruEvictions(existing, key, blob.size, maxBytes, MAX_CACHE_ENTRIES);
    try {
      await backend.put(meta, blob, evict);
    } catch {
      // Browser storage quota pressure: evict half of remaining oldest entries and retry once.
      const remainingOldest = existing
        .filter((item) => item.key !== key && !evict.includes(item.key))
        .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
      const emergency = remainingOldest
        .slice(0, Math.max(1, Math.ceil(remainingOldest.length / 2)))
        .map((item) => item.key);
      if (!emergency.length) return false;
      await backend.put(meta, blob, [...evict, ...emergency]);
    }
    void refreshAudioCacheStats();
    return true;
  } catch {
    return false;
  }
}

export async function deleteCachedAudio(track: Track, quality: string): Promise<void> {
  const backend = activeBackend();
  if (!backend) return;
  const key = audioCacheKey(track, quality);
  if (!key) return;
  try {
    await backend.delete([key]);
    void refreshAudioCacheStats();
  } catch {
    /* Ignore cleanup errors. */
  }
}

export async function clearAudioCache(): Promise<void> {
  const backend = activeBackend();
  if (!backend) {
    audioCacheStats.value = { count: 0, bytes: 0 };
    return;
  }
  await backend.clear();
  audioCacheStats.value = { count: 0, bytes: 0 };
}

const inflightArchives = new Map<string, Promise<boolean>>();

/**
 * Downloads and persists a playing `/api/media/...` stream into IndexedDB in the background.
 * Deduplicates concurrent requests for the same key and aborts cleanly if the user skips early.
 */
export function archiveStreamToCache(
  track: Track,
  quality: string,
  stream: PlaybackStream,
  signal: AbortSignal,
): Promise<boolean> {
  if (!audioCacheEnabled.value || !isAudioCacheAvailable()) return Promise.resolve(false);
  if (stream.format !== "audio" || !/^\/api\/media\/[a-f0-9-]+$/.test(stream.url)) {
    return Promise.resolve(false);
  }
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return Promise.resolve(false);

  const key = audioCacheKey(track, quality);
  if (!key) return Promise.resolve(false);
  const existingJob = inflightArchives.get(key);
  if (existingJob) return existingJob;

  const job = (async () => {
    try {
      const hit = await readCachedAudio(track, quality);
      if (hit) return true;
      const response = await fetch(stream.url, {
        headers: { "X-Music-Preload": "1" },
        signal: anySignal([signal, timeoutSignal(60_000)]),
        priority: "low",
      });
      const size = Number(response.headers.get("Content-Length"));
      const type = response.headers.get("Content-Type") || "";
      if (
        response.status !== 200 ||
        !Number.isSafeInteger(size) ||
        size < MIN_VALID_AUDIO_BYTES ||
        size > MAX_SINGLE_CACHE_BYTES ||
        response.headers.has("Content-Encoding") ||
        /text\/|json|mpegurl/i.test(type)
      ) {
        await response.body?.cancel();
        return false;
      }
      const blob = await response.blob();
      if (blob.size !== size || signal.aborted) return false;
      return await writeCachedAudio(track, quality, blob, stream);
    } catch {
      return false;
    } finally {
      inflightArchives.delete(key);
    }
  })();

  inflightArchives.set(key, job);
  return job;
}

export function formatCacheBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return "0 MB";
  const mb = safe / (1024 * 1024);
  if (mb < 1024) {
    return mb < 10 ? `${mb.toFixed(1)} MB` : `${Math.round(mb)} MB`;
  }
  return `${(mb / 1024).toFixed(2)} GB`;
}
