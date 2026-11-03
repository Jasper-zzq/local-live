import type { Track } from "./types";

export async function verifyRanking(
  tracks: Track[],
  check: (track: Track) => Promise<unknown>,
  isCurrent: () => boolean,
  progress: (passed: Track[], checked: number, failed: number) => void,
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
  await Promise.all([worker(), worker()]);
}
