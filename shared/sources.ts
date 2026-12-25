import { sharedFileSource } from "./playlists.js";
export const sourceDefinitions = [
  { id: "bilibili", name: "Bilibili", file: "bilibili", kind: "independent" },
  { id: "qq", name: "QQ 音乐", file: "qq", kind: "independent" },
  { id: "netease", name: "网易云音乐", file: "netease", kind: "independent" },
  { id: "qianqian", name: "千千音乐", file: "qianqian", kind: "independent" },
  { id: "fivesing", name: "5sing 原创", file: "fivesing", kind: "independent" },
  { id: "kugou-mv", name: "酷狗 MV", file: "kugou_mv", kind: "independent" },
  { id: "maoerfm", name: "猫耳 FM", file: "maoerfm", kind: "independent" },
  { id: "kuaishou", name: "快手", file: "kuaishou", kind: "independent" },
  { id: "yinyuetai", name: "音悦台", file: "yinyuetai", kind: "independent" },
  { id: "audiomack", name: "Audiomack", file: "audiomack", kind: "independent" },
  { id: "youtube", name: "YouTube", file: "youtube", kind: "independent" },
  { id: "qq-lyric", name: "QQ 音乐歌词", file: "qq_lyric", kind: "lyrics" },
  { id: "kugou-lyric", name: "酷狗歌词", file: "kugou_lyric", kind: "lyrics" },
  { id: "kuwo-lyric", name: "酷我歌词", file: "kuwo_lyric", kind: "lyrics" },
  { id: "migu-lyric", name: "咪咕歌词", file: "migu_lyric", kind: "lyrics" },
  { id: "geciwang", name: "歌词网", file: "geciwang", kind: "lyrics" },
  { id: "geciqianxun", name: "歌词千寻", file: "geciqianxun", kind: "lyrics" },
] as const;
export const sourceIds: string[] = sourceDefinitions.map((p) => p.id);

// These catalogs are independent from the playback/search plugin registry.
export const sheetSources = [
  { id: "netease-sheet", name: "网易云歌单" },
  { id: "qq-sheet", name: "QQ 音乐" },
  { id: "kuwo", name: "酷我音乐" },
  { id: "kugou", name: "酷狗音乐" },
  { id: "qianqian-sheet", name: "千千歌单" },
  { id: "bili-list", name: "Bilibili 合集" },
] as const;
export type SheetSource = typeof sheetSources[number]["id"];
export type MatchedSheetSource = Exclude<SheetSource, "bili-list">;
export const isSheetSource = (id: unknown): id is SheetSource => sheetSources.some(s => s.id === id);
export const needsMatch = (id: unknown): id is MatchedSheetSource =>
  id === "netease-sheet" || id === "qq-sheet" || id === "kuwo" || id === "kugou" || id === "qianqian-sheet";

// Accept legacy records without re-enabling retired providers or discarding whole libraries.
export const librarySourceIds = [
  sharedFileSource,
  ...sourceIds,
  "netease-sheet",
  "qq-sheet",
  "kuwo",
  "kugou",
  "qianqian-sheet",
  "tx",
  "wy",
  "kw",
  "kg",
  "mg",
  "navidrome",
  "webdav",
];
