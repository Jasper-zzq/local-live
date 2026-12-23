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
    gradient: "linear-gradient(135deg, #ff6b57 0%, #c8324a 55%, #5b1834 100%)",
    glow: "rgba(255, 107, 87, 0.36)",
  },
  {
    id: 1,
    name: "霓虹耳机",
    gradient: "linear-gradient(135deg, #6378ff 0%, #4148c8 55%, #1d215e 100%)",
    glow: "rgba(99, 120, 255, 0.36)",
  },
  {
    id: 2,
    name: "星夜爵士猫",
    gradient: "linear-gradient(135deg, #b85cff 0%, #7334c2 55%, #2f1659 100%)",
    glow: "rgba(184, 92, 255, 0.36)",
  },
  {
    id: 3,
    name: "流金麦克风",
    gradient: "linear-gradient(135deg, #ffb347 0%, #dc6a26 55%, #662910 100%)",
    glow: "rgba(255, 179, 71, 0.35)",
  },
  {
    id: 4,
    name: "电音浪潮",
    gradient: "linear-gradient(135deg, #27d7e8 0%, #1982c4 55%, #0f3560 100%)",
    glow: "rgba(39, 215, 232, 0.35)",
  },
  {
    id: 5,
    name: "翠林歌鸟",
    gradient: "linear-gradient(135deg, #38d996 0%, #198c68 55%, #0d4234 100%)",
    glow: "rgba(56, 217, 150, 0.34)",
  },
  {
    id: 6,
    name: "摇滚吉他",
    gradient: "linear-gradient(135deg, #ff5478 0%, #b52459 55%, #4a102b 100%)",
    glow: "rgba(255, 84, 120, 0.35)",
  },
  {
    id: 7,
    name: "月影玉兔",
    gradient: "linear-gradient(135deg, #f382c6 0%, #a54399 55%, #451a4c 100%)",
    glow: "rgba(243, 130, 198, 0.34)",
  },
  {
    id: 8,
    name: "深海鲸歌",
    gradient: "linear-gradient(135deg, #4ea8ff 0%, #245ea8 55%, #11294d 100%)",
    glow: "rgba(78, 168, 255, 0.35)",
  },
  {
    id: 9,
    name: "星际留声",
    gradient: "linear-gradient(135deg, #f5cf6b 0%, #9b7328 52%, #2c2538 100%)",
    glow: "rgba(245, 207, 107, 0.34)",
  },
] as const;

export function normalizeAvatarIndex(value: unknown): number {
  const num = typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : 0;
  return ((num % presetAvatarCount) + presetAvatarCount) % presetAvatarCount;
}
