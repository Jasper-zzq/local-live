export const levelInterval = 60 * 60 * 1000;
export const expPerSecond = 1;
export const levelExpInterval = Math.floor(levelInterval / 1000); // 3600 EXP per level

/**
 * 150 progressive titles across 30 tiers (5 levels per tier):
 * Tiers 1-6:   Listener & Audiophile (初闻 -> 品鉴)
 * Tiers 7-14:  Stage, Genres & Maestro (登台 -> 国乐)
 * Tiers 15-19: Stardom & Immortal Legend (星途 -> 传奇)
 * Tiers 20-25: Classical Guqin, Poetry & Nature (雅律 -> 山河)
 * Tiers 26-30: Celestial Harmony & Eternity (仙韶 -> 永恒)
 */
export const levelTitles = [
  // 第 1 阶 (Lv.1 - Lv.5) · 初闻
  "音乐小白",
  "听歌萌新",
  "耳机常客",
  "单曲循环",
  "音乐爱好者",
  // 第 2 阶 (Lv.6 - Lv.10) · 随行
  "通勤听众",
  "午后听风",
  "睡前听曲",
  "旋律捕手",
  "拾音旅人",
  // 第 3 阶 (Lv.11 - Lv.15) · 沉醉
  "歌单收藏家",
  "深夜听众",
  "故事听客",
  "资深乐迷",
  "狂热乐迷",
  // 第 4 阶 (Lv.16 - Lv.20) · 寻音
  "淘碟猎人",
  "宝藏听客",
  "现场常客",
  "前排观众",
  "追光乐迷",
  // 第 5 阶 (Lv.21 - Lv.25) · 发烧
  "无损玩家",
  "胆机玩家",
  "黑胶玩家",
  "音响发烧友",
  "金耳朵",
  // 第 6 阶 (Lv.26 - Lv.30) · 品鉴
  "曲库达人",
  "乐评人",
  "选曲主理人",
  "调音师",
  "音乐鉴赏家",
  // 第 7 阶 (Lv.31 - Lv.35) · 登台
  "卧室歌手",
  "校园歌手",
  "街头歌手",
  "酒吧驻唱",
  "民谣诗人",
  // 第 8 阶 (Lv.36 - Lv.40) · 锋芒
  "地下乐手",
  "节奏鼓手",
  "灵魂贝斯",
  "首席吉他",
  "乐队主唱",
  // 第 9 阶 (Lv.41 - Lv.45) · 律动
  "街头说唱",
  "蓝调歌者",
  "爵士名伶",
  "电音先锋",
  "王牌DJ",
  // 第 10 阶 (Lv.46 - Lv.50) · 独行
  "原创歌手",
  "唱作新锐",
  "先锋音乐人",
  "独立音乐人",
  "音乐家",
  // 第 11 阶 (Lv.51 - Lv.55) · 匠心
  "作词人",
  "作曲家",
  "编曲人",
  "混音师",
  "母带大师",
  // 第 12 阶 (Lv.56 - Lv.60) · 创作
  "词曲作者",
  "影视配乐",
  "录音总监",
  "音乐总监",
  "金牌制作人",
  // 第 13 阶 (Lv.61 - Lv.65) · 殿堂
  "室内乐手",
  "钢琴诗人",
  "提琴圣手",
  "首席演奏家",
  "交响指挥家",
  // 第 14 阶 (Lv.66 - Lv.70) · 国乐
  "琵琶国手",
  "古筝名家",
  "戏韵名角",
  "民乐大师",
  "国乐宗师",
  // 第 15 阶 (Lv.71 - Lv.75) · 星途
  "乐坛新星",
  "榜单黑马",
  "百万唱片",
  "人气歌手",
  "实力唱将",
  // 第 16 阶 (Lv.76 - Lv.80) · 成名
  "年度歌手",
  "金曲得主",
  "白金歌手",
  "钻石唱片",
  "万人合唱",
  // 第 17 阶 (Lv.81 - Lv.85) · 天王
  "票房神话",
  "巡演巨星",
  "现象级巨星",
  "乐坛天后",
  "乐坛天王",
  // 第 18 阶 (Lv.86 - Lv.90) · 宗师
  "开派先驱",
  "乐坛教父",
  "殿堂巨匠",
  "一代宗师",
  "终身成就",
  // 第 19 阶 (Lv.91 - Lv.95) · 传奇
  "岁月留声",
  "时代记忆",
  "乐坛传奇",
  "时代之声",
  "不朽经典",
  // 第 20 阶 (Lv.96 - Lv.100) · 雅律
  "觅知音",
  "抚琴客",
  "潇湘水云",
  "梅花三弄",
  "平沙落雁",
  // 第 21 阶 (Lv.101 - Lv.105) · 清音
  "竹林清韵",
  "松风入弦",
  "空山鸟语",
  "渔舟唱晚",
  "春江花月",
  // 第 22 阶 (Lv.106 - Lv.110) · 意境
  "余音绕梁",
  "阳春白雪",
  "高山流水",
  "弦外之音",
  "大音希声",
  // 第 23 阶 (Lv.111 - Lv.115) · 诗魂
  "锦瑟华年",
  "诗酒琴茶",
  "一曲动京华",
  "江城梅花落",
  "明月几时有",
  // 第 24 阶 (Lv.116 - Lv.120) · 绝响
  "十面埋伏",
  "汉宫秋月",
  "胡笳十八拍",
  "幽兰古操",
  "广陵绝响",
  // 第 25 阶 (Lv.121 - Lv.125) · 山河
  "沧海龙吟",
  "空谷传响",
  "万壑松涛",
  "四海潮生",
  "天地和鸣",
  // 第 26 阶 (Lv.126 - Lv.130) · 仙韶
  "瑶台清曲",
  "昆仑玉音",
  "碧落笙歌",
  "霓裳羽衣",
  "仙乐风飘",
  // 第 27 阶 (Lv.131 - Lv.135) · 天籁
  "鸾歌凤舞",
  "鹤鸣九皋",
  "凤鸣九天",
  "天籁之音",
  "钧天广乐",
  // 第 28 阶 (Lv.136 - Lv.140) · 星汉
  "月华流照",
  "银河落弦",
  "北斗司音",
  "日月同歌",
  "星河长歌",
  // 第 29 阶 (Lv.141 - Lv.145) · 太初
  "太初有音",
  "混沌初鸣",
  "乾坤律吕",
  "万象同频",
  "大道希音",
  // 第 30 阶 (Lv.146 - Lv.150+) · 永恒
  "万古回响",
  "岁月如歌",
  "永恒乐章",
  "万籁归一",
  "音乐之神",
] as const;

export const tierNames = [
  "初闻",
  "随行",
  "沉醉",
  "寻音",
  "发烧",
  "品鉴",
  "登台",
  "锋芒",
  "律动",
  "独行",
  "匠心",
  "创作",
  "殿堂",
  "国乐",
  "星途",
  "成名",
  "天王",
  "宗师",
  "传奇",
  "雅律",
  "清音",
  "意境",
  "诗魂",
  "绝响",
  "山河",
  "仙韶",
  "天籁",
  "星汉",
  "太初",
  "永恒",
] as const;

export const maxLevel = levelTitles.length;
export const maxTier = tierNames.length;

export const tierTints = [
  // 第一篇：晴空与翡翠 (Tiers 1–6)
  "#93c5fd",
  "#67e8f9",
  "#6ee7b7",
  "#5eead4",
  "#fcd34d",
  "#fbbf24",
  // 第二篇：珊瑚与琉璃紫 (Tiers 7–14)
  "#fda4af",
  "#fdba74",
  "#38bdf8",
  "#60a5fa",
  "#818cf8",
  "#a78bfa",
  "#c084fc",
  "#fb7185",
  // 第三篇：流金与玫瑰绯红 (Tiers 15–19)
  "#7dd3fc",
  "#f6c467",
  "#f472b6",
  "#c084fc",
  "#ff6b81",
  // 第四篇：碧玉与丹霞 (Tiers 20–25)
  "#6ee7b7",
  "#5eead4",
  "#7dd3fc",
  "#f9a8d4",
  "#fb923c",
  "#fcd37d",
  // 第五篇：鎏金香槟与皇家绯钻 (Tiers 26–30)
  "#f472b6",
  "#f6c467",
  "#93c5fd",
  "#d8b4fe",
  "#ff647c",
] as const;

export type ListeningChapter = 1 | 2 | 3 | 4 | 5;

export function listeningLevel(ms: number): number {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  return 1 + Math.floor(safe / levelInterval);
}

export function listeningTitle(level = 1): string {
  const clamped = Math.max(1, Math.min(levelTitles.length, Math.floor(level) || 1));
  return levelTitles[clamped - 1];
}

export function nextListeningTitle(level = 1): string {
  const current = Math.max(1, Math.floor(level) || 1);
  return listeningTitle(current + 1);
}

export function listeningTier(level = 1): number {
  const clamped = Math.max(1, Math.min(levelTitles.length, Math.floor(level) || 1));
  return Math.min(tierNames.length, Math.ceil(clamped / 5));
}

export function listeningTierName(level = 1): string {
  return tierNames[listeningTier(level) - 1];
}

export function listeningTierTint(level = 1): string {
  return tierTints[listeningTier(level) - 1];
}

export function listeningChapter(level = 1): ListeningChapter {
  const tier = listeningTier(level);
  if (tier <= 6) return 1;
  if (tier <= 14) return 2;
  if (tier <= 19) return 3;
  if (tier <= 25) return 4;
  return 5;
}

export type BubblePrivilegeTier = "base" | "tinted" | "refined" | "prestige";

/**
 * Restrained single-layer Liquid Glass chat bubble privilege tier:
 * - Lv.1–15:  "base"     (standard frosted glass)
 * - Lv.16–50: "tinted"   (subtle 6.5% jewel tint & soft rim)
 * - Lv.51–95: "refined"  (adds 2px hairline inner light guide)
 * - Lv.96+:   "prestige" (adds top specular hairline & corner quartz refraction)
 */
export function listeningBubbleTier(level = 1): BubblePrivilegeTier {
  const lv = Math.max(1, Math.floor(level) || 1);
  if (lv >= 96) return "prestige";
  if (lv >= 51) return "refined";
  if (lv >= 16) return "tinted";
  return "base";
}

/**
 * Studio entry silk-ribbon kicker text tailored to the entrant's chapter.
 */
export function listeningEntryKicker(level = 1): string {
  const chapter = listeningChapter(level);
  if (chapter >= 4) return "✦ 尊享知音入席 · LIVE STUDIO";
  if (chapter === 3) return "✦ 荣耀巨星入场 · LIVE STUDIO";
  return "♪ 同步跟听 · LIVE STUDIO";
}

export function listeningExp(ms: number): number {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  return Math.floor(safe / 1000);
}

export function levelCurrentExp(ms: number): number {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  return Math.floor((safe % levelInterval) / 1000);
}

export function levelRemainingExp(ms: number): number {
  return Math.max(0, levelExpInterval - levelCurrentExp(ms));
}

export interface MultiplierInput {
  listening: boolean;
  /** Number of unique listener accounts currently following this studio (excluding the host). */
  followers?: number;
  /** True when this user is the studio host broadcasting to at least 1 listener. */
  isHost?: boolean;
}

/**
 * Calculates real-time XP rate multiplier:
 * - Online idle: 1.0x (+1 EXP/s)
 * - Solo listening: 2.0x (+2 EXP/s)
 * - Studio resonance (host playing with >=1 follower): +0.5x per follower for everyone in the studio
 *   (plus +0.5x host incentive when followers >= 1), capped at 5.0x.
 */
export function calcExpMultiplier({ listening, followers = 0, isHost = false }: MultiplierInput): number {
  if (!listening) return 1;
  const count = Math.max(0, Math.floor(followers));
  if (count <= 0) return 2;
  const raw = 2 + count * 0.5 + (isHost ? 0.5 : 0);
  return Math.min(5, Math.round(raw * 10) / 10);
}

export function listeningTime(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const seconds = Math.floor(safe / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return (hours ? hours + " 小时 " : "") + (minutes ? minutes + " 分 " : "") + (seconds % 60) + " 秒";
}
