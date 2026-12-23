export interface Account {
  listenedMs: number;
  creditedThrough?: number;
  onlineThrough?: number;
}

export const maxMeterGapMs = 75_000;

/**
 * Credits 1x base online experience for `[before, now]`, deduplicating overlapping
 * tabs/connections of the same account via `account.onlineThrough`.
 */
export function creditOnline(account: Account, before: number, now: number): boolean {
  const elapsed = now - before;
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > maxMeterGapMs) return false;
  const available = now - Math.max(before, account.onlineThrough ?? 0);
  if (available <= 0) return false;
  account.listenedMs += available;
  account.onlineThrough = now;
  return true;
}

/**
 * Credits 1x base online experience while connected, plus `(multiplier - 1)x` bonus
 * during verified audio playback progress (default 2x solo listening, up to 5x with
 * studio resonance). Overlapping tabs share watermarks so multi-tab sessions cannot stack.
 */
export function listeningMeter(account: Account) {
  let lastOnline: number | undefined;
  let lastPlay: { id: string; at: number; position: number } | undefined;

  return (id: string | undefined, active: boolean, position: number, now: number, multiplier = 2) => {
    const prevOnline = lastOnline;
    lastOnline = Number.isFinite(now) ? now : undefined;
    const onlineCredited =
      prevOnline !== undefined && Number.isFinite(now) ? creditOnline(account, prevOnline, now) : false;

    const before = lastPlay;
    lastPlay =
      id && active && Number.isFinite(position) && position >= 0 ? { id, at: now, position } : undefined;
    if (!before || before.id !== id || !active || !Number.isFinite(position)) return onlineCredited;

    const elapsed = now - before.at;
    const played = Math.round(1000 * (position - before.position));
    // A seek or a suspended device cannot turn into a large grant of listening bonus.
    if (elapsed <= 0 || elapsed > maxMeterGapMs || played <= 0 || played > elapsed + 1500) {
      return onlineCredited;
    }
    const available = now - Math.max(before.at, account.creditedThrough ?? 0);
    if (available <= 0) return onlineCredited;
    const bonusFactor = Math.max(1, Math.min(4, (Number.isFinite(multiplier) ? multiplier : 2) - 1));
    account.listenedMs += Math.round(Math.min(played, available) * bonusFactor);
    account.creditedThrough = now;
    return true;
  };
}
