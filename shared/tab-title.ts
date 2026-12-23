import { compactSongTitle } from "./title";

export const DEFAULT_TAB_TITLE = "Music Web";

export interface TabTitleInput {
  track?: {
    title?: string | null;
    artist?: string | null;
  } | null;
  followingName?: string | null;
  hideTitle?: boolean;
  appName?: string;
}

/**
 * Formats the browser tab title for the current listening state:
 * - Playing/loaded track: `${compactedTitle} - ${artist} · Music Web` (or `${compactedTitle} · Music Web` without artist)
 * - Following host with hidden title or waiting for track: `跟听 · ${hostName} · Music Web`
 * - Idle: `Music Web`
 */
export function formatTabTitle(input: TabTitleInput = {}): string {
  const appName = (input.appName || DEFAULT_TAB_TITLE).trim() || DEFAULT_TAB_TITLE;
  const host = (input.followingName || "").trim();
  const rawTitle = (input.track?.title || "").trim();
  const hidden = Boolean(input.hideTitle) || rawTitle === "歌名已隐藏";

  if (hidden) {
    return host ? `跟听 · ${host} · ${appName}` : appName;
  }

  const song = compactSongTitle(rawTitle);
  if (song) {
    const artist = (input.track?.artist || "").trim();
    return artist ? `${song} - ${artist} · ${appName}` : `${song} · ${appName}`;
  }

  if (host) {
    return `跟听 · ${host} · ${appName}`;
  }

  return appName;
}
