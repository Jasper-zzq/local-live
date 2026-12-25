import { computed, ref, watch } from "vue";
import type { StudioBackdrop } from "../shared/room";
import {
  CUSTOM_THEME_STORAGE_KEY,
  DEFAULT_CUSTOM_THEME,
  applyCustomThemeVarsToElement,
  clearCustomThemeVarsFromElement,
  customTheme,
  customWallpaperUrl,
  followedBackdrop,
  loadSavedWallpaper,
  normalizeCustomThemeConfig,
  persistCustomTheme,
  reloadStoredCustomTheme,
  type CustomThemeConfig,
} from "./custom-theme";

export type ThemeId = "titanium" | "frost" | "sky" | "mono" | "custom";

export const DEFAULT_THEME: ThemeId = "titanium";
export const THEME_STORAGE_KEY = "music-web:theme";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  subtitle: string;
  mode: "dark" | "light";
  swatches: readonly [string, string, string];
  themeColor: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: "titanium",
    name: "深空钛灰",
    subtitle: "默认 · 烟熏石英玻璃与暖珊瑚橙",
    mode: "dark",
    swatches: ["#1b1e26", "#323746", "#ff553e"],
    themeColor: "#1b1e26",
  },
  {
    id: "frost",
    name: "冰透云白",
    subtitle: "Apple Music 冰晶白与经典绯红",
    mode: "light",
    swatches: ["#f2f3f7", "#ffffff", "#fa233b"],
    themeColor: "#f2f3f7",
  },
  {
    id: "sky",
    name: "天光雾银",
    subtitle: "visionOS 雾银玻璃与晴空蔚蓝",
    mode: "light",
    swatches: ["#e9eff6", "#ffffff", "#007aff"],
    themeColor: "#e9eff6",
  },
  {
    id: "mono",
    name: "曜黑素白",
    subtitle: "极简黑白 · 纯深底色与素白高反差撞色",
    mode: "dark",
    swatches: ["#0c0d10", "#1c1e24", "#f4f5f7"],
    themeColor: "#0c0d10",
  },
  {
    id: "custom",
    name: "流光自定",
    subtitle: "自由色板取色 · 原图与流光模糊壁纸",
    mode: "dark",
    swatches: ["#1d1830", "#352b54", "#8b5cf6"],
    themeColor: "#1d1830",
  },
] as const;

const validThemes = new Set<string>(THEME_OPTIONS.map((item) => item.id));

export function normalizeTheme(value: unknown): ThemeId {
  return typeof value === "string" && validThemes.has(value) ? (value as ThemeId) : DEFAULT_THEME;
}

export function getThemeOption(id: ThemeId): ThemeOption {
  const base = THEME_OPTIONS.find((item) => item.id === id) ?? THEME_OPTIONS[0];
  if (id === "custom") {
    return {
      ...base,
      mode: customTheme.mode,
      swatches: [customTheme.canvasColor, customTheme.canvasColor, customTheme.accent],
      themeColor: customTheme.canvasColor,
    };
  }
  return base;
}

function readStoredTheme(): ThemeId {
  if (typeof localStorage === "undefined") return DEFAULT_THEME;
  try {
    return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyThemeDom(id: ThemeId = currentTheme.value) {
  if (typeof document === "undefined") return;
  const opt = THEME_OPTIONS.find((item) => item.id === id) ?? THEME_OPTIONS[0];
  const root = document.documentElement;
  root.dataset.theme = id;
  const activeMode = id === "custom" ? customTheme.mode : opt.mode;
  root.dataset.themeMode = activeMode;
  root.style.colorScheme = activeMode;

  let themeColor = opt.themeColor;
  if (id === "custom") {
    themeColor = applyCustomThemeVarsToElement(root, customTheme);
  } else {
    clearCustomThemeVarsFromElement(root);
  }

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = themeColor;
  syncWallpaperDom(id);
}

export const pureMode = ref(false);

export const hasActiveWallpaper = computed(() => {
  if (followedBackdrop.value?.backdrop.wallpaperUrl) return true;
  if (currentTheme.value === "custom") {
    return Boolean(customWallpaperUrl.value) || customTheme.hasWallpaper;
  }
  return false;
});

export const activeWallpaperMode = computed<"original" | "blur">(() => {
  const followed = followedBackdrop.value?.backdrop;
  if (followed?.wallpaperUrl) {
    return followed.wallpaperMode === "blur" ? "blur" : "original";
  }
  return customTheme.wallpaperMode === "blur" ? "blur" : "original";
});

export function syncWallpaperDom(id: ThemeId = currentTheme.value) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const followedUrl = Boolean(followedBackdrop.value?.backdrop.wallpaperUrl);
  const customHasImg = id === "custom" && (Boolean(customWallpaperUrl.value) || customTheme.hasWallpaper);
  if (followedUrl || customHasImg) {
    root.dataset.wallpaper = "active";
    root.dataset.wallpaperMode = followedUrl
      ? followedBackdrop.value?.backdrop.wallpaperMode === "blur"
        ? "blur"
        : "original"
      : customTheme.wallpaperMode === "blur"
        ? "blur"
        : "original";
  } else {
    delete root.dataset.wallpaper;
    delete root.dataset.wallpaperMode;
  }
}

export function setFollowedBackdrop(
  next: { hostId: string; hostName: string; backdrop: StudioBackdrop } | null,
) {
  const prev = followedBackdrop.value;
  if (!prev && !next) return;
  if (
    prev &&
    next &&
    prev.hostId === next.hostId &&
    prev.hostName === next.hostName &&
    JSON.stringify(prev.backdrop) === JSON.stringify(next.backdrop)
  ) {
    return;
  }
  // Only updates the reactive followed backdrop state for CustomWallpaperStage (wallpaper image only);
  // never overrides the listener's own active UI theme or palette variables.
  followedBackdrop.value = next;
  syncWallpaperDom();
}

export function buildMyStudioBackdrop(uploadedWallpaperUrl?: string): StudioBackdrop {
  if (currentTheme.value !== "custom") {
    return { theme: currentTheme.value };
  }
  return {
    theme: "custom",
    accent: customTheme.accent,
    canvasColor: customTheme.canvasColor,
    mode: customTheme.mode,
    glassOpacity: customTheme.glassOpacity,
    wallpaperMode: customTheme.wallpaperMode,
    blurAmount: customTheme.blurAmount,
    dimAmount: customTheme.dimAmount,
    ...(uploadedWallpaperUrl ? { wallpaperUrl: uploadedWallpaperUrl } : {}),
  };
}

export const currentTheme = ref<ThemeId>(readStoredTheme());

export function setTheme(next: unknown): ThemeId {
  const resolved = normalizeTheme(next);
  currentTheme.value = resolved;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, resolved);
    } catch {
      /* Storage quota or privacy mode fallback. */
    }
  }
  applyThemeDom(resolved);
  return resolved;
}

export function updateCustomTheme(patch: Partial<CustomThemeConfig>) {
  const merged = normalizeCustomThemeConfig({ ...customTheme, ...patch });
  Object.assign(customTheme, merged);
  persistCustomTheme();
  if (currentTheme.value === "custom") {
    applyThemeDom(currentTheme.value);
  }
}

export function resetCustomTheme() {
  updateCustomTheme({
    ...DEFAULT_CUSTOM_THEME,
    hasWallpaper: customTheme.hasWallpaper,
  });
}

let listenerRegistered = false;

watch([customWallpaperUrl, () => customTheme.hasWallpaper], () => {
  if (currentTheme.value === "custom") {
    applyThemeDom("custom");
  } else {
    syncWallpaperDom();
  }
});

export function initTheme() {
  reloadStoredCustomTheme();
  const active = readStoredTheme();
  currentTheme.value = active;
  applyThemeDom(active);
  void loadSavedWallpaper();
  if (!listenerRegistered && typeof window !== "undefined" && typeof window.addEventListener === "function") {
    listenerRegistered = true;
    window.addEventListener("storage", (event) => {
      if (event.key === THEME_STORAGE_KEY) {
        const synced = normalizeTheme(event.newValue);
        currentTheme.value = synced;
        applyThemeDom(synced);
      } else if (event.key === CUSTOM_THEME_STORAGE_KEY) {
        reloadStoredCustomTheme();
        if (currentTheme.value === "custom") applyThemeDom("custom");
      }
    });
  }
}
