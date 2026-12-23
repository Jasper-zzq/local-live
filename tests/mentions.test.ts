import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMention,
  filterMentionCandidates,
  findActiveMention,
  hasMentionForMe,
  insertQuickMention,
  parseMentionSegments,
} from "../shared/mentions.js";

test("findActiveMention 支持半角/全角 @ 与中文紧邻触发，且忽略邮箱地址与跨行", () => {
  assert.deepEqual(findActiveMention("@", 1), { start: 0, end: 1, query: "" });
  assert.deepEqual(findActiveMention("你好＠星弦", 5), { start: 2, end: 5, query: "星弦" });
  assert.deepEqual(findActiveMention("联系 foo@bar.com", 14), null);
  assert.deepEqual(findActiveMention("user_1@test", 11), null);
  assert.deepEqual(findActiveMention("@星弦\n下一行", 7), null);
});

test("filterMentionCandidates 优先前缀匹配，支持带空格重名后缀并在正常输入正文后收起", () => {
  const users = [
    { id: "1", name: "阿杰" },
    { id: "2", name: "杰伦乐迷" },
    { id: "3", name: "星弦乐迷" },
    { id: "4", name: "星弦乐迷 (2)" },
  ];

  // 前缀匹配优先于子串匹配
  assert.deepEqual(
    filterMentionCandidates(users, "杰").map((u) => u.name),
    ["杰伦乐迷", "阿杰"],
  );

  // 带空格重名后缀可通过前缀继续筛选
  assert.deepEqual(
    filterMentionCandidates(users, "星弦乐迷 (").map((u) => u.name),
    ["星弦乐迷 (2)"],
  );

  // 已完成 @提及 并继续输入正文后自动无候选收起
  assert.deepEqual(filterMentionCandidates(users, "星弦乐迷 这首歌真好听"), []);
});

test("applyMention 与 insertQuickMention 自动补齐空格、保持光标位置并防止重复连点", () => {
  const inserted = applyMention("你好 @星", 3, 5, "星弦乐迷");
  assert.equal(inserted.text, "你好 @星弦乐迷 ");
  assert.equal(inserted.caret, "你好 @星弦乐迷 ".length);

  // 后方已有空格时不重复插入双空格，且光标越过该空格
  const withAfterSpace = applyMention("@星 好听", 0, 2, "星弦");
  assert.equal(withAfterSpace.text, "@星弦 好听");
  assert.equal(withAfterSpace.caret, 4);

  // 快捷点击昵称自动与前文隔开，连续点击同一人不会重复堆叠
  const quick1 = insertQuickMention("这首真棒", 4, "阿杰");
  assert.equal(quick1.text, "这首真棒 @阿杰 ");
  const quick2 = insertQuickMention(quick1.text, quick1.caret, "阿杰");
  assert.equal(quick2.text, "这首真棒 @阿杰 ");
});

test("parseMentionSegments 与 hasMentionForMe 最长昵称优先、识别 @我 且避免英文单词误判", () => {
  const known = ["星弦乐迷", "星弦乐迷 (2)", "Alice", "阿杰"];
  const segs = parseMentionSegments(
    "hi @星弦乐迷 (2) 和 ＠阿杰这首好听，@Alice123 不算但 @Alice 算，邮箱 a@Alice 也不算",
    known,
    ["阿杰"],
  );

  const mentions = segs.filter((s) => s.mention);
  assert.deepEqual(
    mentions.map((m) => ({ text: m.text, mention: m.mention, isMe: m.isMe })),
    [
      { text: "@星弦乐迷 (2)", mention: "星弦乐迷 (2)", isMe: false },
      { text: "@阿杰", mention: "阿杰", isMe: true },
      { text: "@Alice", mention: "Alice", isMe: false },
    ],
  );
  assert.equal(segs.map((s) => s.text.replace(/^@/, "")).length > 0, true);
  assert.equal(hasMentionForMe("呼叫 @星弦乐迷 一起听", ["阿杰"], ["星弦乐迷"]), true);
  assert.equal(hasMentionForMe("普通聊天内容", known, ["星弦乐迷"]), false);
});
