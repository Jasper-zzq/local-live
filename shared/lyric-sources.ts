export const lyricSources = [
  { id: "geciwang", name: "歌词网", searchType: "lyric" },
  { id: "geciqianxun", name: "歌词千寻", searchType: "lyric" },
  { id: "lrclib", name: "LRCLIB", searchType: "lyric" },
  { id: "tx", name: "QQ 音乐", searchType: "music" },
  { id: "wy", name: "网易云音乐", searchType: "music" },
  { id: "kw", name: "酷我音乐", searchType: "music" },
  { id: "kg", name: "酷狗音乐", searchType: "music" },
] as const;
export const defaultLyricSources = ["geciwang", "geciqianxun", "lrclib"];
