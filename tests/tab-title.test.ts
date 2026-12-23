import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_TAB_TITLE, formatTabTitle } from "../shared/tab-title.js";
import { clearTabAlert, getBaseTabTitle, setBaseTabTitle, setTabAlert } from "../src/tab-title.js";

test("formatTabTitle 正确格式化播放中歌曲、《》精简歌名、隐藏歌名跟听与空闲标题", () => {
  assert.equal(formatTabTitle(), DEFAULT_TAB_TITLE);
  assert.equal(formatTabTitle({ track: null }), "Music Web");

  assert.equal(
    formatTabTitle({
      track: { title: "晴天", artist: "周杰伦" },
    }),
    "晴天 - 周杰伦 · Music Web",
  );

  assert.equal(
    formatTabTitle({
      track: {
        title: "在百万豪装录音棚大声听 周柏豪《够钟》【Hi-res】",
        artist: "JLRS-LeoFM",
      },
    }),
    "够钟 - JLRS-LeoFM · Music Web",
  );

  assert.equal(
    formatTabTitle({
      track: {
        title: "电影《头文字D》插曲《一路向北》",
        artist: "周杰伦",
      },
    }),
    "一路向北 - 周杰伦 · Music Web",
  );

  assert.equal(
    formatTabTitle({
      track: { title: "未命名录音", artist: "  " },
    }),
    "未命名录音 · Music Web",
  );

  assert.equal(
    formatTabTitle({
      track: { title: "歌名已隐藏", artist: "" },
      followingName: "阿狸",
      hideTitle: true,
    }),
    "跟听 · 阿狸 · Music Web",
  );

  assert.equal(
    formatTabTitle({
      track: null,
      followingName: "阿狸",
    }),
    "跟听 · 阿狸 · Music Web",
  );
});

test("tab-title 协调器支持播放切歌与后台未读消息闪烁叠加，恢复焦点后保留当前歌曲标题", () => {
  const mockDoc = { title: DEFAULT_TAB_TITLE };
  const prevDocument = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = mockDoc;

  try {
    setBaseTabTitle(
      formatTabTitle({
        track: { title: "薛之谦《像风一样》百万豪装录音棚大声听【Hi-res】", artist: "JLRS-LeoFM" },
      }),
    );
    assert.equal(getBaseTabTitle(), "像风一样 - JLRS-LeoFM · Music Web");
    assert.equal(mockDoc.title, "像风一样 - JLRS-LeoFM · Music Web");

    // 后台收到新消息闪烁开启
    setTabAlert("【2 条新消息】", true);
    assert.equal(mockDoc.title, "【2 条新消息】像风一样 - JLRS-LeoFM · Music Web");

    // 后台闪烁期间自动切到下一首歌，通知前缀应自动叠加到新歌名上
    setBaseTabTitle(
      formatTabTitle({
        track: { title: "《开不了口》-周杰伦", artist: "维登音乐" },
      }),
    );
    assert.equal(mockDoc.title, "【2 条新消息】开不了口 - 维登音乐 · Music Web");

    // 闪烁间隔切到不显示前缀的一拍
    setTabAlert("【2 条新消息】", false);
    assert.equal(mockDoc.title, "开不了口 - 维登音乐 · Music Web");

    // 回到前台清除未读提醒后，保持当前正在听的歌名而非退回静态 Music Web
    setTabAlert("【2 条新消息】", true);
    clearTabAlert();
    assert.equal(mockDoc.title, "开不了口 - 维登音乐 · Music Web");

    // 停止播放后恢复默认标题
    setBaseTabTitle(formatTabTitle({ track: null }));
    assert.equal(mockDoc.title, "Music Web");
  } finally {
    clearTabAlert();
    setBaseTabTitle(DEFAULT_TAB_TITLE);
    if (prevDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  }
});
