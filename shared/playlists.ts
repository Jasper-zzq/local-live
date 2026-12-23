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
