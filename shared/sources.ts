export const sourceDefinitions = [
  {
    id: "audiomack",
    name: "Audiomack",
    file: "audiomack",
    kind: "independent",
  },
  { id: "bilibili", name: "Bilibili", file: "bilibili", kind: "independent" },
  { id: "geciwang", name: "歌词网", file: "geciwang", kind: "lyrics" },
  { id: "geciqianxun", name: "歌词千寻", file: "geciqianxun", kind: "lyrics" },
  { id: "kuaishou", name: "快手", file: "kuaishou", kind: "independent" },
  { id: "maoerfm", name: "猫耳 FM", file: "maoerfm", kind: "independent" },
  { id: "yinyuetai", name: "音悦台", file: "yinyuetai", kind: "independent" },
  { id: "youtube", name: "YouTube", file: "youtube", kind: "independent" },
] as const;
export const sourceIds: string[] = sourceDefinitions.map((p) => p.id);

// Accept legacy records without re-enabling retired providers or discarding whole libraries.
export const librarySourceIds = [...sourceIds, "tx", "wy", "kw", "kg", "mg", "navidrome", "webdav"];
