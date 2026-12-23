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
    gradient: "linear-gradient(145deg, #5c323a 0%, #2b1a20 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 1,
    name: "深空耳机",
    gradient: "linear-gradient(145deg, #353f5e 0%, #1c2133 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 2,
    name: "星夜爵士猫",
    gradient: "linear-gradient(145deg, #49385c 0%, #221b2e 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 3,
    name: "流金麦克风",
    gradient: "linear-gradient(145deg, #594633 0%, #292019 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 4,
    name: "冰川浪潮",
    gradient: "linear-gradient(145deg, #2f4d59 0%, #182730 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 5,
    name: "翠林歌鸟",
    gradient: "linear-gradient(145deg, #2f4f46 0%, #182824 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 6,
    name: "摇滚吉他",
    gradient: "linear-gradient(145deg, #593344 0%, #291821 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 7,
    name: "月影玉兔",
    gradient: "linear-gradient(145deg, #523b54 0%, #261c29 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 8,
    name: "深海鲸歌",
    gradient: "linear-gradient(145deg, #324763 0%, #192333 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
  {
    id: 9,
    name: "星际留声",
    gradient: "linear-gradient(145deg, #4b473e 0%, #23221f 100%)",
    glow: "rgba(0, 0, 0, 0.28)",
  },
] as const;

export function normalizeAvatarIndex(value: unknown): number {
  const num = typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
  return ((num % presetAvatarCount) + presetAvatarCount) % presetAvatarCount;
}
