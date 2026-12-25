import type { Track } from "./types";

export async function verifyRanking(
  tracks: Track[],
  check: (track: Track) => Promise<unknown>,
  isCurrent: () => boolean,
  progress: (passed: Track[], checked: number, failed: number) => void,
  concurrency = 2,
) {
  const passed = new Set<number>();
  let cursor = 0, checked = 0, failed = 0;
  async function worker() {
    while (isCurrent() && cursor < tracks.length) {
      const index = cursor++;
      try { await check(tracks[index]); passed.add(index); }
      catch { failed++; }
      if (!isCurrent()) return;
      checked++;
      progress(tracks.filter((_track, i) => passed.has(i)), checked, failed);
    }
  }
  const workerCount = Math.max(1, Math.min(Math.floor(concurrency) || 2, tracks.length || 1));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}
