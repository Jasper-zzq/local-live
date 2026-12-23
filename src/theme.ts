import { ref } from "vue";

export type ThemeId = "titanium" | "frost" | "sky";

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
] as const;

const validThemes = new Set<string>(THEME_OPTIONS.map((item) => item.id));

export function normalizeTheme(value: unknown): ThemeId {
  return typeof value === "string" && validThemes.has(value) ? (value as ThemeId) : DEFAULT_THEME;
}

export function getThemeOption(id: ThemeId): ThemeOption {
  return THEME_OPTIONS.find((item) => item.id === id) ?? THEME_OPTIONS[0];
}

function readStoredTheme(): ThemeId {
  if (typeof localStorage === "undefined") return DEFAULT_THEME;
  try {
    return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyThemeDom(id: ThemeId) {
  if (typeof document === "undefined") return;
  const opt = getThemeOption(id);
  const root = document.documentElement;
  root.dataset.theme = opt.id;
  root.style.colorScheme = opt.mode;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = opt.themeColor;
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

export function initTheme() {
  const active = readStoredTheme();
  currentTheme.value = active;
  applyThemeDom(active);
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("storage", (event) => {
      if (event.key === THEME_STORAGE_KEY) {
        const synced = normalizeTheme(event.newValue);
        currentTheme.value = synced;
        applyThemeDom(synced);
      }
    });
  }
}
