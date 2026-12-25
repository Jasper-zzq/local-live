import assert from "node:assert/strict";
import { test } from "node:test";
import { createChatKeys } from "../src/chat-crypto.js";
import {
  parseChatRichText,
  parseRichInlines,
  sanitizeRichHref,
  type RichInline,
} from "../src/chat-richtext.js";

function collectTypes(nodes: RichInline[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    out.push(n.type);
    if ("children" in n && Array.isArray(n.children)) {
      out.push(...collectTypes(n.children));
    }
  }
  return out;
}

test("parseChatRichText 识别标题、加粗、斜体、删除线、高亮、引用、列表、任务项、表格与代码块", () => {
  const sample = [
    "# 今日歌单推荐",
    "> 适合晚上写代码时循环收听",
    "",
    "- [x] **周杰伦** - *晴天* `Hi-Res`",
    "- [ ] ~~淘汰曲目~~ ==重点推荐==",
    "",
    "| 歌名 | 时长 |",
    "| :--- | ---: |",
    "| 够钟 | 04:23 |",
    "",
    "```ts",
    "const song = '晴天';",
    "```",
  ].join("\n");

  const blocks = parseChatRichText(sample, ["科学家"], []);
  assert.equal(blocks[0]?.type, "heading");
  if (blocks[0]?.type === "heading") {
    assert.equal(blocks[0].level, 1);
  }
  assert.equal(blocks[1]?.type, "blockquote");
  assert.equal(blocks[2]?.type, "list");
  if (blocks[2]?.type === "list") {
    assert.equal(blocks[2].ordered, false);
    assert.equal(blocks[2].items.length, 2);
    assert.equal(blocks[2].items[0]?.checked, true);
    assert.equal(blocks[2].items[1]?.checked, false);
    const firstItemTypes = collectTypes(blocks[2].items[0]!.inlines);
    assert.ok(firstItemTypes.includes("bold"));
    assert.ok(firstItemTypes.includes("italic"));
    assert.ok(firstItemTypes.includes("code"));
    const secondItemTypes = collectTypes(blocks[2].items[1]!.inlines);
    assert.ok(secondItemTypes.includes("strike"));
    assert.ok(secondItemTypes.includes("mark"));
  }
  assert.equal(blocks[3]?.type, "table");
  if (blocks[3]?.type === "table") {
    assert.deepEqual(blocks[3].aligns, ["left", "right"]);
    assert.equal(blocks[3].rows.length, 1);
  }
  assert.equal(blocks[4]?.type, "code-block");
  if (blocks[4]?.type === "code-block") {
    assert.equal(blocks[4].lang, "ts");
    assert.equal(blocks[4].code, "const song = '晴天';");
  }
});

test("支持直接发送 HTML 富文本片段并安全转换为结构化节点，拒绝危险协议与脚本注入", () => {
  const htmlSample =
    '<h2>版本更新</h2><p>新增 <b>无损缓存</b> 与 <u>桌面歌词</u>，详见 <a href="https://example.com/release">更新说明</a></p><ul><li>第一项</li><li>第二项</li></ul>';
  const blocks = parseChatRichText(htmlSample);
  assert.equal(blocks[0]?.type, "heading");
  assert.equal(blocks[1]?.type, "paragraph");
  if (blocks[1]?.type === "paragraph") {
    const types = collectTypes(blocks[1].inlines);
    assert.ok(types.includes("bold"));
    assert.ok(types.includes("underline"));
    assert.ok(types.includes("link"));
  }
  assert.equal(blocks[2]?.type, "list");

  // XSS & unsafe protocol defense: never emit link nodes for javascript: or data: URLs
  assert.equal(sanitizeRichHref("javascript:alert(1)"), null);
  assert.equal(sanitizeRichHref("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(sanitizeRichHref("https://music.163.com/#/song?id=186016"), "https://music.163.com/#/song?id=186016");

  const xssAttempt =
    '<script>alert(1)</script>[点我](javascript:alert(1)) <a href="javascript:evil()">bad</a>';
  const xssInlines = parseRichInlines(xssAttempt);
  assert.equal(collectTypes(xssInlines).includes("link"), false);
});

test("裸链接自动剥离句末中英文标点，snake_case 不误判为斜体，@提及在富文本生效但在代码内隔离", () => {
  const inlines = parseRichInlines(
    "推荐听 https://example.com/music_(live)?id=1，变量 music_web_v2 很稳，**@科学家** 看 `@科学家`",
    ["科学家", "小北"],
    ["小北"],
  );

  const linkNode = inlines.find((n) => n.type === "link");
  assert.ok(linkNode && linkNode.type === "link");
  assert.equal(linkNode.href, "https://example.com/music_(live)?id=1");

  // snake_case_identifier must remain plain text, not italic
  assert.equal(inlines.some((n) => n.type === "italic"), false);

  // @科学家 inside **bold** becomes a clickable mention node
  const boldNode = inlines.find((n) => n.type === "bold");
  assert.ok(boldNode && boldNode.type === "bold");
  assert.equal(boldNode.children[0]?.type, "mention");

  // `@科学家` inside backtick code remains literal code, not a mention
  const codeNode = inlines.find((n) => n.type === "code");
  assert.ok(codeNode && codeNode.type === "code");
  assert.equal(codeNode.code, "@科学家");
});

test("长篇富文本（超过 1500 字）端到端加密往返完整不截断", () => {
  const alice = createChatKeys();
  const bob = createChatKeys();
  const longMarkdown =
    "# 歌单整理\n" +
    Array.from({ length: 45 }, (_, i) => `- **第 ${i + 1} 首**：《示例曲目 ${i + 1}》 \`FLAC\``).join("\n");
  assert.ok(longMarkdown.length > 1200 && longMarkdown.length <= 2400);

  const box = alice.seal(longMarkdown, bob.publicKey);
  const opened = bob.openRich(box, alice.publicKey);
  assert.deepEqual(opened, { text: longMarkdown });
});
