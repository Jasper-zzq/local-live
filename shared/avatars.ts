export const presetAvatarCount = 10;
export const maxAvatarBytes = 96 * 1024;

export interface PresetAvatar {
  id: number;
  name: string;
  gradient: string;
  glow: string;
}

export const presetAvatars: readonly PresetAvatar[] = [
  {
    id: 0,
    name: "炽焰黑胶",
    gradient: "linear-gradient(145deg, #ff5e73 0%, #e12d4b 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 1,
    name: "晴空耳机",
    gradient: "linear-gradient(145deg, #5692ff 0%, #3562e3 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 2,
    name: "星夜爵士猫",
    gradient: "linear-gradient(145deg, #9d6bff 0%, #6d3fd9 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 3,
    name: "流金麦克风",
    gradient: "linear-gradient(145deg, #ffb347 0%, #ea7424 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 4,
    name: "碧海浪潮",
    gradient: "linear-gradient(145deg, #32c5e9 0%, #1687c7 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 5,
    name: "翠林歌鸟",
    gradient: "linear-gradient(145deg, #3cd397 0%, #179c6d 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 6,
    name: "摇滚吉他",
    gradient: "linear-gradient(145deg, #ff5c93 0%, #d42c6b 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 7,
    name: "樱粉玉兔",
    gradient: "linear-gradient(145deg, #f47ac0 0%, #b94498 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 8,
    name: "深海鲸歌",
    gradient: "linear-gradient(145deg, #47a8ff 0%, #2468cc 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 9,
    name: "鎏金留声",
    gradient: "linear-gradient(145deg, #f7c95c 0%, #cf8b24 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
] as const;

export function normalizeAvatarIndex(value: unknown): number {
  const num = typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
  return ((num % presetAvatarCount) + presetAvatarCount) % presetAvatarCount;
}
