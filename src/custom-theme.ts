import { reactive, ref, shallowRef } from "vue";
import type { StudioBackdrop } from "../shared/room";

export type CustomWallpaperMode = "blur" | "original";
export type CustomGlassMode = "dark" | "light";

export interface CustomThemeConfig {
  accent: string;
  canvasColor: string;
  mode: CustomGlassMode;
  glassOpacity: number;
  wallpaperMode: CustomWallpaperMode;
  blurAmount: number;
  dimAmount: number;
  hasWallpaper: boolean;
}

export interface CustomPalettePreset {
  id: string;
  name: string;
  accent: string;
  canvasColor: string;
  mode: CustomGlassMode;
}

export const CUSTOM_THEME_STORAGE_KEY = "music-web:custom-theme:v1";
const WALLPAPER_DB_NAME = "music-web-theme";
const WALLPAPER_STORE_NAME = "wallpaper";
const WALLPAPER_KEY = "current";
const MAX_WALLPAPER_BYTES = 20 * 1024 * 1024;
const MAX_WALLPAPER_EDGE = 2560;

export const DEFAULT_CUSTOM_THEME: Readonly<CustomThemeConfig> = {
  accent: "#8b5cf6",
  canvasColor: "#1d1830",
  mode: "dark",
  glassOpacity: 48,
  wallpaperMode: "original",
  blurAmount: 52,
  dimAmount: 16,
  hasWallpaper: false,
};

export const CUSTOM_PALETTE_PRESETS: readonly CustomPalettePreset[] = [
  { id: "aurora", name: "极光紫韵", accent: "#8b5cf6", canvasColor: "#1d1830", mode: "dark" },
  { id: "sunset", name: "落日绯霞", accent: "#ff5c7c", canvasColor: "#2a1724", mode: "dark" },
  { id: "ocean", name: "深海青碧", accent: "#06b6d4", canvasColor: "#11222e", mode: "dark" },
  { id: "emerald", name: "松石翠影", accent: "#10b981", canvasColor: "#122620", mode: "dark" },
  { id: "amber", name: "流金琥珀", accent: "#f59e0b", canvasColor: "#271e14", mode: "dark" },
  { id: "cyber", name: "午夜霓虹", accent: "#38bdf8", canvasColor: "#13192b", mode: "dark" },
  { id: "sakura", name: "樱雾云粉", accent: "#ec4899", canvasColor: "#f8edf4", mode: "light" },
  { id: "glacier", name: "冰川晴蓝", accent: "#2563eb", canvasColor: "#eaf1fb", mode: "light" },
] as const;

export function normalizeHexColor(input: unknown, fallback: string): string {
  if (typeof input !== "string") return fallback;
  const trimmed = input.trim();
  const shortMatch = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const fullMatch = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1].toLowerCase()}`;
  }
  return fallback;
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, "#000000").slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.min(255, Math.max(0, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.min(1, Math.max(0, s));
  const vn = Math.min(1, Math.max(0, v));
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHsv(r, g, b);
}

export function hsvToHex(h: number, s: number, v: number): string {
  const [r, g, b] = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.min(1, Math.max(0, s));
  const ln = Math.min(1, Math.max(0, l));
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  weightA: number,
): [number, number, number] {
  const w = Math.min(1, Math.max(0, weightA));
  return [
    Math.round(a[0] * w + b[0] * (1 - w)),
    Math.round(a[1] * w + b[1] * (1 - w)),
    Math.round(a[2] * w + b[2] * (1 - w)),
  ];
}

function rgba([r, g, b]: [number, number, number], alpha: number): string {
  const cleanAlpha = Math.round(Math.min(1, Math.max(0, alpha)) * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${cleanAlpha})`;
}

export function normalizeCustomThemeConfig(raw: unknown): CustomThemeConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const mode: CustomGlassMode = obj.mode === "light" ? "light" : "dark";
  const defaultCanvas = mode === "light" ? "#eef2f9" : DEFAULT_CUSTOM_THEME.canvasColor;
  return {
    accent: normalizeHexColor(obj.accent, DEFAULT_CUSTOM_THEME.accent),
    canvasColor: normalizeHexColor(obj.canvasColor, defaultCanvas),
    mode,
    glassOpacity: clampNum(obj.glassOpacity, 12, 92, DEFAULT_CUSTOM_THEME.glassOpacity),
    wallpaperMode: obj.wallpaperMode === "blur" ? "blur" : "original",
    blurAmount: clampNum(obj.blurAmount, 20, 96, DEFAULT_CUSTOM_THEME.blurAmount),
    dimAmount: clampNum(obj.dimAmount, 0, 75, DEFAULT_CUSTOM_THEME.dimAmount),
    hasWallpaper: Boolean(obj.hasWallpaper),
  };
}

function readStoredCustomTheme(): CustomThemeConfig {
  if (typeof localStorage === "undefined") return { ...DEFAULT_CUSTOM_THEME };
  try {
    const raw = localStorage.getItem(CUSTOM_THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CUSTOM_THEME };
    return normalizeCustomThemeConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CUSTOM_THEME };
  }
}

export const customTheme = reactive<CustomThemeConfig>(readStoredCustomTheme());
export const customWallpaperUrl = ref<string>("");
export const customWallpaperBlob = shallowRef<Blob | null>(null);
export const followedBackdrop = shallowRef<{
  hostId: string;
  hostName: string;
  backdrop: StudioBackdrop;
} | null>(null);

export function backdropToCustomConfig(backdrop: StudioBackdrop): CustomThemeConfig {
  return normalizeCustomThemeConfig({
    accent: backdrop.accent,
    canvasColor: backdrop.canvasColor,
    mode: backdrop.mode,
    glassOpacity: backdrop.glassOpacity,
    wallpaperMode: backdrop.wallpaperMode,
    blurAmount: backdrop.blurAmount,
    dimAmount: backdrop.dimAmount,
    hasWallpaper: Boolean(backdrop.wallpaperUrl),
  });
}

/**
 * Derives the complete Liquid Glass CSS custom property map from a user's palette & glass settings.
 */
export function deriveCustomThemeVars(config: CustomThemeConfig): {
  vars: Record<string, string>;
  themeColor: string;
} {
  const accentRgb = hexToRgb(config.accent);
  const canvasRgb = hexToRgb(config.canvasColor);
  const [ah, as, al] = rgbToHsl(...accentRgb);
  const accentLum = relativeLuminance(...accentRgb);

  // Automatic readable foreground on accent buttons & mine chat bubbles
  const accentFg = accentLum > 0.43 ? "#0b0d13" : "#ffffff";

  // Hover & highlight variants guaranteed legible against dark or light glass
  const hoverL = config.mode === "dark" ? Math.min(0.92, al + 0.065) : Math.max(0.14, al - 0.065);
  const accentHover = rgbToHex(...hslToRgb(ah, as, hoverL));

  const highlightL =
    config.mode === "dark"
      ? Math.max(0.62, Math.min(0.92, al + 0.08))
      : Math.min(0.46, Math.max(0.18, al - 0.06));
  const highlight = rgbToHex(...hslToRgb(ah, Math.max(as, 0.25), highlightL));

  const expNeighbor = rgbToHex(
    ...hslToRgb((ah + 28) % 360, Math.min(1, Math.max(0.55, as)), Math.min(0.76, Math.max(0.48, al + 0.06))),
  );
  const expEnd = rgbToHex(
    ...hslToRgb((ah + 54) % 360, Math.min(1, Math.max(0.6, as)), Math.min(0.82, Math.max(0.55, al + 0.12))),
  );

  const paneAlpha = config.glassOpacity / 100;
  const wpActive = config.hasWallpaper;

  if (config.mode === "light") {
    const baseBg = mixRgb(canvasRgb, [244, 246, 251], 0.36);
    const topBg = mixRgb(baseBg, [255, 255, 255], 0.55);
    const deepBg = mixRgb(baseBg, [224, 231, 243], 0.55);
    const paneTop = mixRgb(canvasRgb, [255, 255, 255], 0.14);
    const paneBot = mixRgb(canvasRgb, [250, 252, 255], 0.2);
    const bgHex = rgbToHex(...baseBg);
    const effectivePaneAlpha = wpActive ? paneAlpha * 0.76 : paneAlpha;
    const cardAlpha = wpActive
      ? Math.min(0.68, Math.max(0.24, paneAlpha * 0.62))
      : Math.min(0.9, Math.max(0.42, paneAlpha - 0.04));
    const cardHoverAlpha = wpActive
      ? Math.min(0.82, Math.max(0.36, paneAlpha * 0.76))
      : Math.min(0.96, Math.max(0.62, paneAlpha + 0.16));

    return {
      themeColor: bgHex,
      vars: {
        "--bg": bgHex,
        "--bg-canvas": `linear-gradient(155deg, ${rgbToHex(...topBg)} 0%, ${bgHex} 50%, ${rgbToHex(...deepBg)} 100%)`,
        "--bg-orb-a": "rgba(255, 255, 255, 0.82)",
        "--bg-orb-b": rgba(accentRgb, 0.12),
        "--fg": "#181d26",
        "--fg-strong": "#0b1019",
        "--panel": rgba(paneTop, Math.min(0.94, effectivePaneAlpha + 0.04)),
        "--surface-1": rgba(paneTop, Math.min(0.96, effectivePaneAlpha + 0.1)),
        "--surface-2": "rgba(15, 23, 42, 0.055)",
        "--surface-3": "rgba(15, 23, 42, 0.092)",
        "--surface-hover": "rgba(15, 23, 42, 0.098)",
        "--line": "rgba(15, 23, 42, 0.078)",
        "--line-strong": "rgba(15, 23, 42, 0.138)",
        "--metal": "#353e4f",
        "--muted": "#5e687a",
        "--placeholder": "#828d9f",
        "--accent": config.accent,
        "--accent-hover": accentHover,
        "--accent-fg": accentFg,
        "--highlight": highlight,
        "--accent-soft": rgba(accentRgb, 0.12),
        "--accent-border": rgba(accentRgb, 0.28),
        "--accent-ring": rgba(accentRgb, 0.17),
        "--gold": "#d97706",
        "--exp-fill": `linear-gradient(90deg, ${config.accent} 0%, ${expNeighbor} 58%, ${expEnd} 100%)`,
        "--glass-pane": `linear-gradient(180deg, ${rgba(paneTop, Math.min(0.95, effectivePaneAlpha + 0.05))} 0%, ${rgba(paneBot, Math.max(0.14, effectivePaneAlpha - 0.08))} 100%)`,
        "--glass-workspace": wpActive
          ? `linear-gradient(180deg, ${rgba(paneTop, Math.min(0.72, Math.max(0.12, paneAlpha * 0.46)))} 0%, ${rgba(paneBot, Math.min(0.66, Math.max(0.08, paneAlpha * 0.36)))} 100%)`
          : `linear-gradient(180deg, ${rgba(paneTop, Math.min(0.95, paneAlpha + 0.06))} 0%, ${rgba(paneBot, Math.max(0.32, paneAlpha - 0.08))} 100%)`,
        "--glass-bar": rgba(paneTop, wpActive ? Math.min(0.84, Math.max(0.22, paneAlpha * 0.68)) : Math.min(0.94, paneAlpha + 0.04)),
        "--glass-floating": rgba(paneTop, Math.min(0.96, Math.max(0.78, effectivePaneAlpha + 0.2))),
        "--glass-card": rgba([255, 255, 255], cardAlpha),
        "--glass-card-hover": rgba([255, 255, 255], cardHoverAlpha),
        "--glass-subtle": "rgba(15, 23, 42, 0.036)",
        "--glass-control": "rgba(15, 23, 42, 0.058)",
        "--glass-control-hover": "rgba(15, 23, 42, 0.1)",
        "--glass-input": rgba([255, 255, 255], wpActive ? Math.min(0.78, Math.max(0.36, paneAlpha * 0.72)) : Math.min(0.92, Math.max(0.56, paneAlpha + 0.06))),
        "--glass-input-hover": wpActive ? "rgba(255, 255, 255, 0.82)" : "rgba(255, 255, 255, 0.94)",
        "--glass-input-focus": wpActive ? "rgba(255, 255, 255, 0.92)" : "#ffffff",
        "--glass-active": wpActive ? "rgba(255, 255, 255, 0.74)" : "rgba(255, 255, 255, 0.96)",
        "--glass-active-border": "rgba(15, 23, 42, 0.09)",
        "--glass-active-shadow": "inset 0 1px 0 #ffffff, 0 3px 11px rgba(15, 23, 42, 0.08)",
        "--peer-bubble-bg": rgba([255, 255, 255], wpActive ? Math.min(0.82, Math.max(0.48, paneAlpha * 0.78)) : Math.min(0.94, Math.max(0.72, paneAlpha + 0.14))),
        "--glass-border": "rgba(15, 23, 42, 0.09)",
        "--glass-border-strong": "rgba(15, 23, 42, 0.16)",
        "--glass-specular": "inset 0 1.5px 0 rgba(255, 255, 255, 0.94), inset 0 -0.5px 0 rgba(15, 23, 42, 0.03)",
        "--glass-specular-strong": "inset 0 1.5px 0 #ffffff, inset 0 -0.5px 0 rgba(15, 23, 42, 0.05)",
        "--glass-pane-shadow": "var(--glass-specular), 0 14px 34px rgba(15, 23, 42, 0.08)",
        "--glass-shadow": "0 22px 52px rgba(15, 23, 42, 0.15)",
        "--glass-shadow-sm": "0 6px 18px rgba(15, 23, 42, 0.08)",
        "--card-elev-shadow": "0 8px 20px rgba(15, 23, 42, 0.085)",
        "--card-elev-shadow-hover": "0 14px 30px rgba(15, 23, 42, 0.15)",
        "--backdrop-scrim": "rgba(15, 23, 42, 0.28)",
        "--track-bg": "rgba(15, 23, 42, 0.13)",
        "--track-bg-hover": "rgba(15, 23, 42, 0.19)",
        "--control-track": "rgba(15, 23, 42, 0.16)",
        "--slider-thumb-bg": "#ffffff",
        "--slider-thumb-shadow": "0 1px 4px rgba(15, 23, 42, 0.26), 0 0 0 0.5px rgba(15, 23, 42, 0.12)",
        "--cover-placeholder": `linear-gradient(145deg, ${rgbToHex(...topBg)} 0%, ${rgbToHex(...deepBg)} 100%)`,
        "--scrollbar-thumb": "rgba(15, 23, 42, 0.18)",
        "--scrollbar-thumb-hover": "rgba(15, 23, 42, 0.32)",
        "--status-ok-fg": "#047857",
        "--status-ok-bg": "rgba(16, 185, 129, 0.12)",
        "--status-ok-border": "rgba(16, 185, 129, 0.28)",
        "--status-warn-fg": "#b45309",
        "--status-warn-bg": "rgba(245, 158, 11, 0.13)",
        "--status-warn-border": "rgba(245, 158, 11, 0.3)",
        "--status-bad-fg": "#be123c",
        "--status-bad-bg": "rgba(244, 63, 94, 0.11)",
        "--status-bad-border": "rgba(244, 63, 94, 0.28)",
        "--danger-fg": "#dc2626",
        "--stage-vignette": `radial-gradient(circle at 50% 42%, ${rgba(topBg, 0.58)}, ${rgba(deepBg, 0.86)} 76%)`,
      },
    };
  }

  // Dark Smoked Glass Base (neutral smoked quartz when a wallpaper photo is active so warm/cool photos aren't tinted navy)
  const baseBg = wpActive ? mixRgb(canvasRgb, [20, 22, 26], 0.16) : mixRgb(canvasRgb, [18, 20, 28], 0.45);
  const topBg = mixRgb(baseBg, accentRgb, 0.9);
  const deepBg = mixRgb(baseBg, [8, 10, 14], 0.52);
  const paneTop = wpActive ? mixRgb(canvasRgb, [30, 32, 38], 0.14) : mixRgb(baseBg, [44, 49, 64], 0.52);
  const paneBot = wpActive ? mixRgb(canvasRgb, [18, 20, 24], 0.14) : mixRgb(baseBg, [24, 27, 36], 0.58);
  const bgHex = rgbToHex(...baseBg);
  const effectivePaneAlpha = wpActive ? paneAlpha * 0.78 : paneAlpha;

  return {
    themeColor: bgHex,
    vars: {
      "--bg": bgHex,
      "--bg-canvas": `linear-gradient(155deg, ${rgbToHex(...topBg)} 0%, ${bgHex} 52%, ${rgbToHex(...deepBg)} 100%)`,
      "--bg-orb-a": rgba(accentRgb, 0.14),
      "--bg-orb-b": rgba(canvasRgb, 0.24),
      "--fg": "#f4f5f8",
      "--fg-strong": "#ffffff",
      "--panel": rgba(paneTop, effectivePaneAlpha),
      "--surface-1": rgba(paneTop, Math.min(0.92, effectivePaneAlpha + 0.08)),
      "--surface-2": "rgba(255, 255, 255, 0.076)",
      "--surface-3": "rgba(255, 255, 255, 0.12)",
      "--surface-hover": "rgba(255, 255, 255, 0.132)",
      "--line": "rgba(255, 255, 255, 0.092)",
      "--line-strong": "rgba(255, 255, 255, 0.155)",
      "--metal": "rgba(234, 237, 246, 0.86)",
      "--muted": "rgba(198, 204, 218, 0.68)",
      "--placeholder": "rgba(164, 172, 188, 0.56)",
      "--accent": config.accent,
      "--accent-hover": accentHover,
      "--accent-fg": accentFg,
      "--highlight": highlight,
      "--accent-soft": rgba(accentRgb, 0.16),
      "--accent-border": rgba(accentRgb, 0.38),
      "--accent-ring": rgba(accentRgb, 0.22),
      "--gold": "#f59e0b",
      "--exp-fill": `linear-gradient(90deg, ${config.accent} 0%, ${expNeighbor} 58%, ${expEnd} 100%)`,
      "--glass-pane": `linear-gradient(180deg, ${rgba(paneTop, Math.min(0.92, effectivePaneAlpha + 0.02))} 0%, ${rgba(paneBot, Math.max(0.14, effectivePaneAlpha - 0.07))} 100%)`,
      "--glass-workspace": wpActive
        ? `linear-gradient(180deg, ${rgba(paneTop, Math.min(0.68, Math.max(0.08, paneAlpha * 0.42)))} 0%, ${rgba(paneBot, Math.min(0.62, Math.max(0.06, paneAlpha * 0.32)))} 100%)`
        : `linear-gradient(180deg, ${rgba(paneTop, Math.min(0.92, paneAlpha + 0.03))} 0%, ${rgba(paneBot, Math.max(0.28, paneAlpha - 0.07))} 100%)`,
      "--glass-bar": rgba(paneBot, wpActive ? Math.min(0.84, Math.max(0.22, paneAlpha * 0.68)) : Math.min(0.92, paneAlpha + 0.04)),
      "--glass-floating": rgba(paneTop, Math.min(0.95, Math.max(0.76, effectivePaneAlpha + 0.18))),
      "--glass-card": wpActive ? rgba([14, 18, 28], Math.min(0.54, Math.max(0.18, paneAlpha * 0.46))) : "rgba(255, 255, 255, 0.056)",
      "--glass-card-hover": wpActive ? rgba([18, 22, 34], Math.min(0.66, Math.max(0.28, paneAlpha * 0.58))) : "rgba(255, 255, 255, 0.094)",
      "--glass-subtle": "rgba(255, 255, 255, 0.036)",
      "--glass-control": "rgba(255, 255, 255, 0.078)",
      "--glass-control-hover": "rgba(255, 255, 255, 0.132)",
      "--glass-input": "rgba(255, 255, 255, 0.062)",
      "--glass-input-hover": "rgba(255, 255, 255, 0.09)",
      "--glass-input-focus": "rgba(255, 255, 255, 0.118)",
      "--glass-active": "rgba(255, 255, 255, 0.135)",
      "--glass-active-border": "rgba(255, 255, 255, 0.21)",
      "--glass-active-shadow": "inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 4px 12px rgba(8, 10, 16, 0.26)",
      "--peer-bubble-bg": rgba(paneTop, Math.min(0.88, Math.max(0.52, paneAlpha))),
      "--glass-border": "rgba(255, 255, 255, 0.13)",
      "--glass-border-strong": "rgba(255, 255, 255, 0.22)",
      "--glass-specular": "inset 0 1px 0 rgba(255, 255, 255, 0.17), inset 0 -0.5px 0 rgba(255, 255, 255, 0.04)",
      "--glass-specular-strong": "inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 -0.5px 0 rgba(255, 255, 255, 0.06)",
      "--glass-pane-shadow": "var(--glass-specular), 0 16px 40px rgba(6, 8, 14, 0.32)",
      "--glass-shadow": "0 22px 54px rgba(5, 7, 13, 0.52)",
      "--glass-shadow-sm": "0 8px 22px rgba(5, 7, 13, 0.3)",
      "--card-elev-shadow": "0 8px 20px rgba(5, 7, 13, 0.26)",
      "--card-elev-shadow-hover": "0 16px 34px rgba(5, 7, 13, 0.42)",
      "--backdrop-scrim": "rgba(6, 8, 14, 0.58)",
      "--track-bg": "rgba(255, 255, 255, 0.17)",
      "--track-bg-hover": "rgba(255, 255, 255, 0.25)",
      "--control-track": "rgba(255, 255, 255, 0.19)",
      "--slider-thumb-bg": "#ffffff",
      "--slider-thumb-shadow": "0 1px 4px rgba(0, 0, 0, 0.48)",
      "--cover-placeholder": `linear-gradient(145deg, ${rgbToHex(...paneTop)} 0%, ${rgbToHex(...deepBg)} 100%)`,
      "--scrollbar-thumb": "rgba(255, 255, 255, 0.2)",
      "--scrollbar-thumb-hover": "rgba(255, 255, 255, 0.34)",
      "--status-ok-fg": "#9ef0c8",
      "--status-ok-bg": "rgba(52, 211, 153, 0.14)",
      "--status-ok-border": "rgba(52, 211, 153, 0.28)",
      "--status-warn-fg": "#fde68a",
      "--status-warn-bg": "rgba(245, 158, 11, 0.15)",
      "--status-warn-border": "rgba(251, 191, 36, 0.32)",
      "--status-bad-fg": "#fecaca",
      "--status-bad-bg": "rgba(242, 87, 73, 0.14)",
      "--status-bad-border": "rgba(242, 87, 73, 0.32)",
      "--danger-fg": "#ff9d8e",
      "--stage-vignette": `radial-gradient(circle at 50% 42%, ${rgba(baseBg, 0.42)}, ${rgba(deepBg, 0.86)} 76%)`,
    },
  };
}

let appliedCustomVarKeys: string[] = [];

export function applyCustomThemeVarsToElement(el: HTMLElement, config: CustomThemeConfig = customTheme): string {
  const { vars, themeColor } = deriveCustomThemeVars(config);
  const style = el.style as CSSStyleDeclaration & { setProperty?: (k: string, v: string) => void };
  if (typeof style.setProperty === "function") {
    for (const [key, val] of Object.entries(vars)) {
      style.setProperty(key, val);
    }
  }
  appliedCustomVarKeys = Object.keys(vars);
  return themeColor;
}

export function clearCustomThemeVarsFromElement(el: HTMLElement) {
  if (!appliedCustomVarKeys.length) return;
  const style = el.style as CSSStyleDeclaration & { removeProperty?: (k: string) => void };
  if (typeof style.removeProperty === "function") {
    for (const key of appliedCustomVarKeys) {
      style.removeProperty(key);
    }
  }
  appliedCustomVarKeys = [];
}

export function persistCustomTheme() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify({ ...customTheme }));
  } catch {
    /* Quota / privacy mode fallback. */
  }
}

export function reloadStoredCustomTheme() {
  Object.assign(customTheme, readStoredCustomTheme());
}

// ---------- IndexedDB Custom Wallpaper Storage & Dominant Palette Extraction ----------

function openWallpaperDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前环境不支持本地图片存储"));
      return;
    }
    const req = indexedDB.open(WALLPAPER_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(WALLPAPER_STORE_NAME)) {
        req.result.createObjectStore(WALLPAPER_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error("无法打开主题壁纸存储"));
  });
}

let uploadedBlobRef: Blob | null = null;
let uploadedRemoteUrl = "";
let uploadPromise: Promise<string> | null = null;

export function invalidateUploadedRoomWallpaper() {
  uploadedBlobRef = null;
  uploadedRemoteUrl = "";
  uploadPromise = null;
}

export async function ensureRoomWallpaperUploaded(): Promise<string> {
  const blob = customWallpaperBlob.value;
  if (!blob) {
    invalidateUploadedRoomWallpaper();
    return "";
  }
  if (blob === uploadedBlobRef && uploadedRemoteUrl) {
    return uploadedRemoteUrl;
  }
  if (uploadPromise && blob === uploadedBlobRef) {
    return uploadPromise;
  }
  uploadedBlobRef = blob;
  const currentAttempt = (async () => {
    const res = await fetch("/api/room/wallpaper", {
      method: "PUT",
      body: blob,
      headers: {
        "Content-Type": blob.type || "image/webp",
      },
    });
    if (!res.ok) {
      throw new Error("壁纸同步上传失败");
    }
    const data = (await res.json()) as { url?: string };
    if (typeof data?.url === "string" && data.url.startsWith("/api/room/wallpaper/")) {
      if (customWallpaperBlob.value === blob) {
        uploadedRemoteUrl = data.url;
      }
      return data.url;
    }
    return "";
  })();
  uploadPromise = currentAttempt;
  try {
    return await currentAttempt;
  } catch {
    if (uploadedBlobRef === blob) {
      uploadedBlobRef = null;
      uploadedRemoteUrl = "";
    }
    return "";
  } finally {
    if (uploadPromise === currentAttempt) {
      uploadPromise = null;
    }
  }
}

function replaceWallpaperObjectUrl(nextBlob: Blob | null) {
  customWallpaperBlob.value = nextBlob;
  if (!nextBlob) {
    invalidateUploadedRoomWallpaper();
  }
  if (customWallpaperUrl.value) {
    try {
      URL.revokeObjectURL(customWallpaperUrl.value);
    } catch {
      /* Ignore revoke error. */
    }
  }
  customWallpaperUrl.value = nextBlob ? URL.createObjectURL(nextBlob) : "";
}

export async function loadSavedWallpaper(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openWallpaperDb();
    const blob = await new Promise<Blob | null>((resolve) => {
      const req = db.transaction(WALLPAPER_STORE_NAME, "readonly").objectStore(WALLPAPER_STORE_NAME).get(WALLPAPER_KEY);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    });
    db.close();
    replaceWallpaperObjectUrl(blob);
    const exists = Boolean(blob);
    if (customTheme.hasWallpaper !== exists) {
      customTheme.hasWallpaper = exists;
      persistCustomTheme();
    }
  } catch {
    /* Ignore IndexedDB unavailable in private contexts or unit tests. */
  }
}

function loadHtmlImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法解析该图片文件"));
    img.src = url;
  });
}

/**
 * Extracts a vibrant accent color and harmonious ambient canvas color from an HTMLImageElement.
 */
export function samplePaletteFromImageElement(
  img: HTMLImageElement,
  mode: CustomGlassMode,
): { accent: string; canvasColor: string } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const size = 48;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  let bestScore = -1;
  let bestRgb: [number, number, number] = [139, 92, 246];

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    sumR += r;
    sumG += g;
    sumB += b;
    count++;

    const { s, v } = rgbToHsv(r, g, b);
    // Prefer vibrant mid-to-bright colors avoiding pure white/black
    const brightnessPenalty = 1 - Math.abs(v - 0.72) * 0.7;
    const score = s * 1.45 * Math.max(0.15, brightnessPenalty);
    if (score > bestScore && v > 0.2 && s > 0.14) {
      bestScore = score;
      bestRgb = [r, g, b];
    }
  }

  if (!count) return null;
  const avgR = Math.round(sumR / count);
  const avgG = Math.round(sumG / count);
  const avgB = Math.round(sumB / count);
  const { h: avgH, s: avgS } = rgbToHsv(avgR, avgG, avgB);

  const canvasColor =
    mode === "light"
      ? hsvToHex(avgH, Math.min(0.14, avgS * 0.4), 0.96)
      : hsvToHex(avgH, Math.min(0.48, Math.max(0.16, avgS * 0.75)), 0.18);

  // Boost saturation slightly if photo was muted
  const bestHsv = rgbToHsv(...bestRgb);
  const accent =
    bestScore > 0
      ? hsvToHex(bestHsv.h, Math.min(0.9, Math.max(0.48, bestHsv.s)), Math.min(0.94, Math.max(0.58, bestHsv.v)))
      : hsvToHex(avgH, Math.max(0.5, avgS), 0.78);

  return { accent, canvasColor };
}

export async function extractPaletteFromCurrentWallpaper(
  mode: CustomGlassMode = customTheme.mode,
): Promise<{ accent: string; canvasColor: string } | null> {
  if (!customWallpaperUrl.value) return null;
  const img = await loadHtmlImg(customWallpaperUrl.value);
  return samplePaletteFromImageElement(img, mode);
}

/**
 * Optimizes and saves a user-selected wallpaper to IndexedDB, returning extracted palette suggestion.
 */
export async function saveCustomWallpaper(
  file: File | Blob,
  mode: CustomGlassMode = customTheme.mode,
): Promise<{ accent: string; canvasColor: string } | null> {
  if (file.size > MAX_WALLPAPER_BYTES) {
    throw new Error("背景图片不能超过 20 MB");
  }
  const mime = (file.type || "").toLowerCase();
  const tempUrl = URL.createObjectURL(file);
  let storeBlob: Blob = file;
  let suggested: { accent: string; canvasColor: string } | null = null;

  try {
    const img = await loadHtmlImg(tempUrl);
    suggested = samplePaletteFromImageElement(img, mode);
    const w = Math.max(1, img.naturalWidth || img.width || 1);
    const h = Math.max(1, img.naturalHeight || img.height || 1);
    const isGif = mime === "image/gif";

    if (!isGif && (Math.max(w, h) > MAX_WALLPAPER_EDGE || file.size > 3 * 1024 * 1024)) {
      const scale = Math.min(1, MAX_WALLPAPER_EDGE / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), "image/webp", 0.9),
        );
        if (compressed && compressed.size < file.size) {
          storeBlob = compressed;
        }
      }
    }
  } finally {
    URL.revokeObjectURL(tempUrl);
  }

  const db = await openWallpaperDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WALLPAPER_STORE_NAME, "readwrite");
      tx.objectStore(WALLPAPER_STORE_NAME).put(storeBlob, WALLPAPER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("背景图片保存失败，可能浏览器存储空间不足"));
      tx.onabort = () => reject(new Error("背景图片保存已取消"));
    });
  } finally {
    db.close();
  }

  replaceWallpaperObjectUrl(storeBlob);
  customTheme.hasWallpaper = true;
  persistCustomTheme();
  return suggested;
}

export async function clearCustomWallpaper(): Promise<void> {
  replaceWallpaperObjectUrl(null);
  customTheme.hasWallpaper = false;
  persistCustomTheme();
  if (typeof indexedDB === "undefined") return;
  const db = await openWallpaperDb().catch(() => null);
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(WALLPAPER_STORE_NAME, "readwrite");
      tx.objectStore(WALLPAPER_STORE_NAME).delete(WALLPAPER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}
