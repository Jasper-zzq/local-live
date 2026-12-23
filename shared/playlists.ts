export interface SharedPlaylist {
  id: string;
  name: string;
  author: string;
  count: number;
  createdAt: number;
  cover?: string;
  mine: boolean;
}
export const sharedFileSource = "shared-local";
export const maxPlaylistTracks = 1000;
export const maxPlaylistCoverBytes = 160 * 1024;
export const playlistCoverDataUrlPattern = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+=*)$/;

export function sanitizeLocalPlaylistCover(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const dataMatch = playlistCoverDataUrlPattern.exec(trimmed);
  if (dataMatch) {
    const approxBytes = Math.ceil((dataMatch[2].length * 3) / 4);
    return approxBytes > 0 && approxBytes <= maxPlaylistCoverBytes ? trimmed : undefined;
  }
  if (trimmed.length <= 2048 && /^https?:\/\/\S+$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}
