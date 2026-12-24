import type { GiftId } from "./gifts.js";
import type { ListeningSongInput, TodayTopSong } from "./listening-stats.js";
import type { StudioCommand, StudioEvent, StudioOptions, StudioResume } from "./studio.js";

export interface Profile {
  level?: number;
  exp?: number;
  todayTopSong?: TodayTopSong | null;
  id: string;
  name: string;
  avatar: number;
  avatarUrl?: string;
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  avatar: number;
  avatarUrl?: string;
  level: number;
  title: string;
  tier: number;
  exp: number;
  progress: number;
  online: boolean;
  listening: boolean;
  multiplier: number;
  studioPeers: number;
  mine: boolean;
  todayTopSong?: TodayTopSong | null;
}

export type ExpGainKind = "bonus" | "crit" | "levelup";

export interface Listener extends Profile {
  publicKey: string;
  hostId: string | null;
  listeners: number;
  title: string | null;
  artist?: string;
  multiplier?: number;
  playing: boolean;
  uploading: boolean;
  unattended?: boolean;
  hideTitle: boolean;
}

interface MessageHeader {
  id: string;
  author: Profile;
  at: number;
}

export type SongVote = "up" | "down" | null;
export interface SongVotes {
  up: number;
  down: number;
  mine: SongVote;
}

export interface SongCard {
  votes: SongVotes;
  title: string;
  artist: string;
  artwork?: string;
  source: string;
  hostId: string;
  hostName: string;
  url: string;
  hls: boolean;
  expires: number;
}

export interface ChatMessage extends MessageHeader {
  text: string;
  song?: SongCard;
  gift?: Gift;
  mentionedMe?: boolean;
}

export interface Gift {
  kind: GiftId;
  recipient: Profile | null;
  count: number;
}

export interface GiftMessage extends MessageHeader {
  gift: Gift;
}

export interface StudioEntryNotice {
  id: string;
  entrant: Profile;
  host: Profile;
  at: number;
}

export interface ChatBox {
  nonce: string;
  body: string;
}

export interface Clock {
  position: number;
  playing: boolean;
}

export interface ResumeSource extends Clock {
  id: string;
  url: string;
  hls: boolean;
}

export interface Broadcast extends Clock {
  id: string;
  url: string;
  hls: boolean;
  title: string;
  artist: string;
  artwork?: string;
  hideTitle: boolean;
  hideLyrics: boolean;
  lyrics: string;
  offset: number;
  index: number;
  total: number;
  queueStart: number;
  queue: string[];
}

export type RoomCommand =
  | StudioCommand
  | { type: "listening"; active: boolean; position: number; song?: ListeningSongInput; tz?: number }
  | { type: "key"; publicKey: string }
  | { type: "chat"; boxes: Record<string, ChatBox> }
  | { type: "gift"; kind: GiftId; targetId: string | null }
  | { type: "request-song"; hostId: string; boxes: Record<string, ChatBox>; url: string; hls: boolean }
  | { type: "join"; hostId: string }
  | { type: "vote"; id: string; choice: SongVote }
  | { type: "cancel-request" }
  | { type: "leave" }
  | { type: "publish"; track: Broadcast | null; studio?: StudioOptions }
  | { type: "clock"; clock: Clock };

export type RoomEvent =
  | StudioEvent
  | { type: "listening"; ms: number; multiplier?: number }
  | { type: "exp-gain"; amount: number; reason: string; kind: ExpGainKind; ms: number }
  | { type: "playlists-changed" }
  | { type: "welcome"; me: Profile & { ip: string }; reloadKey: string;
      resume?: { hostId?: string; source?: ResumeSource; studio?: StudioResume } }
  | { type: "online"; users: Listener[]; nickname: string; listenedMs: number; multiplier?: number }
  | { type: "message"; message: MessageHeader; box: ChatBox }
  | { type: "gift"; message: GiftMessage }
  | { type: "studio-entry"; entry: StudioEntryNotice }
  | { type: "song"; message: MessageHeader; host: Profile; box: ChatBox; url: string; hls: boolean }
  | { type: "hidden-song"; message: MessageHeader; host: Profile }
  | { type: "votes"; id: string; votes: SongVotes }
  | { type: "request-upload"; token: string; hostId: string }
  | { type: "request-error"; message: string }
  | { type: "upload"; id: string; token: string }
  | { type: "broadcast"; host: Profile; track: Broadcast | null }
  | { type: "clock"; hostId: string; clock: Clock }
  | { type: "ended"; reason: string }
  | { type: "error"; message: string };

export const historyLimit = 80;
export const reloadGrace = 20_000;
export const songRequestLifetime = 15 * 60 * 1000;
export const maxAudioBytes = 128 * 1024 * 1024;
