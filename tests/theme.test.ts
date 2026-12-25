import assert from "node:assert/strict";
import test from "node:test";
import {
  CUSTOM_THEME_STORAGE_KEY,
  customTheme,
  deriveCustomThemeVars,
  followedBackdrop,
  hexToHsv,
  hsvToHex,
  normalizeCustomThemeConfig,
} from "../src/custom-theme.js";
import {
  DEFAULT_THEME,
  THEME_OPTIONS,
  THEME_STORAGE_KEY,
  currentTheme,
  initTheme,
  normalizeTheme,
  setFollowedBackdrop,
  setTheme,
  updateCustomTheme,
} from "../src/theme.js";
import { app } from "../server/app.js";
import { authenticatedRequest } from "./session-helper.js";

test("默认主题为 深空钛灰 (titanium)，支持切换 冰透云白 (frost)、天光雾银 (sky)、曜黑素白 (mono) 与 流光自定 (custom) 并持久化", () => {
  assert.equal(DEFAULT_THEME, "titanium");
  assert.deepEqual(
    THEME_OPTIONS.map((t) => t.id),
    ["titanium", "frost", "sky", "mono", "custom"],
  );
  assert.equal(normalizeTheme(undefined), "titanium");
  assert.equal(normalizeTheme("unknown"), "titanium");
  assert.equal(normalizeTheme("frost"), "frost");
  assert.equal(normalizeTheme("sky"), "sky");
  assert.equal(normalizeTheme("mono"), "mono");
  assert.equal(normalizeTheme("custom"), "custom");

  const store = new Map<string, string>();
  const inlineVars = new Map<string, string>();
  const mockMeta = { content: "#1b1e26" };
  const mockDoc = {
    documentElement: {
      dataset: {} as Record<string, string>,
      style: {
        colorScheme: "",
        setProperty(k: string, v: string) {
          inlineVars.set(k, v);
        },
        removeProperty(k: string) {
          inlineVars.delete(k);
        },
      },
    },
    querySelector(sel: string) {
      return sel === 'meta[name="theme-color"]' ? mockMeta : null;
    },
  };

  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  (globalThis as { document?: unknown }).document = mockDoc;

  try {
    initTheme();
    assert.equal(currentTheme.value, "titanium");
    assert.equal(mockDoc.documentElement.dataset.theme, "titanium");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "dark");
    assert.equal(mockDoc.documentElement.style.colorScheme, "dark");
    assert.equal(mockMeta.content, "#1b1e26");

    setTheme("frost");
    assert.equal(currentTheme.value, "frost");
    assert.equal(store.get(THEME_STORAGE_KEY), "frost");
    assert.equal(mockDoc.documentElement.dataset.theme, "frost");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "light");
    assert.equal(mockDoc.documentElement.style.colorScheme, "light");
    assert.equal(mockMeta.content, "#f2f3f7");

    setTheme("sky");
    assert.equal(currentTheme.value, "sky");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "light");
    assert.equal(mockMeta.content, "#e9eff6");

    setTheme("mono");
    assert.equal(currentTheme.value, "mono");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "dark");
    assert.equal(mockMeta.content, "#0c0d10");

    // Custom theme applies derived CSS variables & persists palette + wallpaper mode
    setTheme("custom");
    updateCustomTheme({
      accent: "#facc15", // bright yellow -> should auto-flip --accent-fg to dark ink
      canvasColor: "#191c2b",
      mode: "dark",
      wallpaperMode: "original",
      blurAmount: 68,
      dimAmount: 32,
      glassOpacity: 64,
    });
    assert.equal(currentTheme.value, "custom");
    assert.equal(mockDoc.documentElement.dataset.theme, "custom");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "dark");
    assert.equal(inlineVars.get("--accent"), "#facc15");
    assert.equal(inlineVars.get("--accent-fg"), "#0b0d13");
    assert.equal(customTheme.wallpaperMode, "original");
    assert.ok(store.get(CUSTOM_THEME_STORAGE_KEY)?.includes("#facc15"));

    // Switching custom glass base to light updates data-theme-mode & colorScheme
    updateCustomTheme({ accent: "#2563eb", canvasColor: "#eef3fb", mode: "light", wallpaperMode: "blur" });
    assert.equal(mockDoc.documentElement.dataset.themeMode, "light");
    assert.equal(mockDoc.documentElement.style.colorScheme, "light");
    assert.equal(inlineVars.get("--accent"), "#2563eb");
    assert.equal(inlineVars.get("--accent-fg"), "#ffffff");
    assert.equal(customTheme.wallpaperMode, "blur");

    // Switching back to preset theme removes inline custom CSS variables cleanly
    setTheme("titanium");
    assert.equal(currentTheme.value, "titanium");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "dark");
    assert.equal(inlineVars.size, 0);
  } finally {
    if (prevStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test("二维色板 HSV <-> HEX 往返精度与自定义主题边界归一化校验", () => {
  for (const hex of ["#8b5cf6", "#ff553e", "#06b6d4", "#10b981", "#ffffff", "#0c0d10"]) {
    const { h, s, v } = hexToHsv(hex);
    assert.equal(hsvToHex(h, s, v), hex);
  }

  const normalized = normalizeCustomThemeConfig({
    accent: "ABC",
    canvasColor: "not-a-color",
    mode: "light",
    glassOpacity: 150,
    wallpaperMode: "original",
    blurAmount: 4,
    dimAmount: 99,
  });
  assert.equal(normalized.accent, "#aabbcc");
  assert.equal(normalized.mode, "light");
  assert.equal(normalized.glassOpacity, 92);
  assert.equal(normalized.wallpaperMode, "original");
  assert.equal(normalized.blurAmount, 20);
  assert.equal(normalized.dimAmount, 75);

  const lowGlass = normalizeCustomThemeConfig({
    glassOpacity: 5,
    hasWallpaper: true,
    wallpaperMode: "original",
  });
  assert.equal(lowGlass.glassOpacity, 12);
  assert.equal(lowGlass.hasWallpaper, true);

  const darkDerived = deriveCustomThemeVars(normalized);
  assert.equal(darkDerived.vars["--accent"], "#aabbcc");
  assert.ok(darkDerived.vars["--glass-workspace"]);

  const wpDerived = deriveCustomThemeVars({
    ...normalized,
    glassOpacity: 42,
    hasWallpaper: true,
  });
  assert.notEqual(wpDerived.vars["--glass-card"], darkDerived.vars["--glass-card"]);
  assert.notEqual(wpDerived.vars["--glass-workspace"], darkDerived.vars["--glass-workspace"]);
});

test("跟听房主时仅同步房主背景图，不覆盖听众本地界面主题与配色", () => {
  const store = new Map<string, string>();
  const inlineVars = new Map<string, string>();
  const mockMeta = { content: "#1b1e26" };
  const mockDoc = {
    documentElement: {
      dataset: {} as Record<string, string>,
      style: {
        colorScheme: "",
        setProperty(k: string, v: string) {
          inlineVars.set(k, v);
        },
        removeProperty(k: string) {
          inlineVars.delete(k);
        },
      },
    },
    querySelector(sel: string) {
      return sel === 'meta[name="theme-color"]' ? mockMeta : null;
    },
  };

  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  (globalThis as { document?: unknown }).document = mockDoc;

  try {
    initTheme();
    // 听众 B 本地使用浅色冰透云白 (frost)
    setTheme("frost");
    assert.equal(currentTheme.value, "frost");
    assert.equal(mockDoc.documentElement.dataset.theme, "frost");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "light");

    // 听众 B 加入使用深色自定义主题 + 自定义壁纸的房主 A
    const wpUrl = "/api/room/wallpaper/0123456789abcdef-fedcba9876543210";
    setFollowedBackdrop({
      hostId: "host-a",
      hostName: "A",
      backdrop: {
        theme: "custom",
        accent: "#ff5c7c",
        canvasColor: "#2a1724",
        mode: "dark",
        glassOpacity: 60,
        wallpaperMode: "blur",
        blurAmount: 64,
        dimAmount: 24,
        wallpaperUrl: wpUrl,
      },
    });
    // 背景图状态已同步给壁纸舞台，并标记 data-wallpaper 以启用前景透景玻璃；听众 B 的 DOM 主题、明暗模式与配色变量保持本地 frost 不被覆盖
    assert.equal(followedBackdrop.value?.backdrop.wallpaperUrl, wpUrl);
    assert.equal(mockDoc.documentElement.dataset.wallpaper, "active");
    assert.equal(mockDoc.documentElement.dataset.wallpaperMode, "blur");
    assert.equal(currentTheme.value, "frost");
    assert.equal(mockDoc.documentElement.dataset.theme, "frost");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "light");
    assert.equal(mockMeta.content, "#f2f3f7");
    assert.equal(inlineVars.has("--accent"), false);

    // 跟听期间听众 B 自行切换主题（如曜黑素白 mono）立即生效，仍保持壁纸透景标记
    setTheme("mono");
    assert.equal(mockDoc.documentElement.dataset.theme, "mono");
    assert.equal(mockDoc.documentElement.dataset.themeMode, "dark");
    assert.equal(mockDoc.documentElement.dataset.wallpaper, "active");
    assert.equal(followedBackdrop.value?.backdrop.wallpaperUrl, wpUrl);

    // 退出跟听后清除房主背景图引用与壁纸透景标记
    setFollowedBackdrop(null);
    assert.equal(followedBackdrop.value, null);
    assert.equal(mockDoc.documentElement.dataset.wallpaper, undefined);
    assert.equal(mockDoc.documentElement.dataset.theme, "mono");
  } finally {
    setFollowedBackdrop(null);
    if (prevStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test("房主背景壁纸上传接口鉴权、魔数校验及同账号旧壁纸自动替换清理", async () => {
  const pngA = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  ]);
  const webpB = Uint8Array.from([
    0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c,
  ]);

  // Unauthenticated rejected
  const unauth = await app.request("http://localhost/api/room/wallpaper", {
    method: "PUT",
    body: pngA,
  });
  assert.equal(unauth.status, 401);

  // SVG rejected
  const svgRes = await authenticatedRequest("http://localhost/api/room/wallpaper", {
    method: "PUT",
    body: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  });
  assert.equal(svgRes.status, 415);

  // Upload first wallpaper
  const up1 = await authenticatedRequest("http://localhost/api/room/wallpaper", {
    method: "PUT",
    body: pngA,
  });
  assert.equal(up1.status, 200);
  const { url: url1 } = (await up1.json()) as { url: string };
  assert.match(url1, /^\/api\/room\/wallpaper\/[a-f0-9]{16}-[a-f0-9]{16}$/);

  const get1 = await authenticatedRequest(`http://localhost${url1}`);
  assert.equal(get1.status, 200);
  assert.equal(get1.headers.get("content-type"), "image/png");

  // Uploading a new wallpaper for the same owner replaces and frees the old wallpaper slot
  const up2 = await authenticatedRequest("http://localhost/api/room/wallpaper", {
    method: "PUT",
    body: webpB,
  });
  assert.equal(up2.status, 200);
  const { url: url2 } = (await up2.json()) as { url: string };
  assert.notEqual(url2, url1);

  const oldGet = await authenticatedRequest(`http://localhost${url1}`);
  assert.equal(oldGet.status, 404);
  const newGet = await authenticatedRequest(`http://localhost${url2}`);
  assert.equal(newGet.status, 200);
  assert.equal(newGet.headers.get("content-type"), "image/webp");
});
