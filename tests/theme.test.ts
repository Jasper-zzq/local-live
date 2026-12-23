import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_THEME,
  THEME_OPTIONS,
  THEME_STORAGE_KEY,
  currentTheme,
  initTheme,
  normalizeTheme,
  setTheme,
} from "../src/theme.js";

test("默认主题为 3·深空钛灰 (titanium)，支持切换 1·冰透云白 (frost) 与 2·天光雾银 (sky) 并持久化", () => {
  assert.equal(DEFAULT_THEME, "titanium");
  assert.deepEqual(
    THEME_OPTIONS.map((t) => t.id),
    ["titanium", "frost", "sky"],
  );
  assert.equal(normalizeTheme(undefined), "titanium");
  assert.equal(normalizeTheme("unknown"), "titanium");
  assert.equal(normalizeTheme("frost"), "frost");
  assert.equal(normalizeTheme("sky"), "sky");

  const store = new Map<string, string>();
  const mockMeta = { content: "#1b1e26" };
  const mockDoc = {
    documentElement: {
      dataset: {} as Record<string, string>,
      style: { colorScheme: "" },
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
    assert.equal(mockDoc.documentElement.style.colorScheme, "dark");
    assert.equal(mockMeta.content, "#1b1e26");

    setTheme("frost");
    assert.equal(currentTheme.value, "frost");
    assert.equal(store.get(THEME_STORAGE_KEY), "frost");
    assert.equal(mockDoc.documentElement.dataset.theme, "frost");
    assert.equal(mockDoc.documentElement.style.colorScheme, "light");
    assert.equal(mockMeta.content, "#f2f3f7");

    setTheme("sky");
    assert.equal(currentTheme.value, "sky");
    assert.equal(store.get(THEME_STORAGE_KEY), "sky");
    assert.equal(mockDoc.documentElement.dataset.theme, "sky");
    assert.equal(mockDoc.documentElement.style.colorScheme, "light");
    assert.equal(mockMeta.content, "#e9eff6");

    setTheme("titanium");
    assert.equal(currentTheme.value, "titanium");
    assert.equal(mockDoc.documentElement.style.colorScheme, "dark");
  } finally {
    if (prevStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
  }
});
