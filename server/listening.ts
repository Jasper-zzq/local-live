interface Account {
  listenedMs: number;
  creditedThrough?: number;
}

// Each socket has its own playback timeline, but overlapping tabs share a clock.
export function listeningMeter(account: Account) {
  let last: { id: string; at: number; position: number } | undefined;
  return (id: string | undefined, active: boolean, position: number, now: number) => {
    const before = last;
    last = id && active && Number.isFinite(position) && position >= 0 ? { id, at: now, position } : undefined;
    if (!before || before.id !== id || !Number.isFinite(position)) return false;
    const elapsed = now - before.at;
    const played = Math.round(1000 * (position - before.position));
    // A seek or a suspended device cannot turn into a large grant of listening time.
    if (elapsed <= 0 || elapsed > 75000 || played <= 0 || played > elapsed + 1500) return false;
    const available = now - Math.max(before.at, account.creditedThrough ?? 0);
    if (available <= 0) return false;
    account.listenedMs += Math.min(played, available);
    account.creditedThrough = now;
    return true;
  };
}
