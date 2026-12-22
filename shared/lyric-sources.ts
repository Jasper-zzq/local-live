export const lyricSources = [
  { id: "netease", name: "网易云音乐", searchType: "lyric" },
  { id: "qq-lyric", name: "QQ 音乐", searchType: "lyric" },
  { id: "kugou-lyric", name: "酷狗音乐", searchType: "lyric" },
  { id: "kuwo-lyric", name: "酷我音乐", searchType: "lyric" },
  { id: "migu-lyric", name: "咪咕音乐", searchType: "lyric" },
  { id: "geciwang", name: "歌词网", searchType: "lyric" },
  { id: "geciqianxun", name: "歌词千寻", searchType: "lyric" },
  { id: "lrclib", name: "LRCLIB", searchType: "lyric" },
] as const;
export const defaultLyricSources = [
  "netease",
  "qq-lyric",
  "kugou-lyric",
  "kuwo-lyric",
  "migu-lyric",
  "geciwang",
  "geciqianxun",
  "lrclib",
];
