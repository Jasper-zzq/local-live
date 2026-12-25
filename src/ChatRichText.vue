<script setup lang="ts">
import { computed, h, onBeforeUnmount, ref, type VNode } from "vue";
import { Check, Copy } from "lucide-vue-next";
import {
  parseChatRichText,
  type RichBlock,
  type RichInline,
} from "./chat-richtext";

const props = defineProps<{
  text: string;
  knownNames: string[];
  myNames: string[];
  mentionKey: string;
  chatReady: boolean;
  isMine?: boolean;
}>();

const emit = defineEmits<{
  mention: [name: string];
}>();

const copiedBlockIdx = ref(-1);
let copyTimer = 0;

onBeforeUnmount(() => {
  window.clearTimeout(copyTimer);
});

async function copyCode(code: string, idx: number) {
  try {
    await navigator.clipboard.writeText(code);
    copiedBlockIdx.value = idx;
    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copiedBlockIdx.value = -1;
    }, 1600);
  } catch {
    /* Clipboard API unavailable in non-secure context. */
  }
}

let lastCacheKey = "";
const blockCache = new Map<string, RichBlock[]>();

const blocks = computed<RichBlock[]>(() => {
  if (props.mentionKey !== lastCacheKey) {
    lastCacheKey = props.mentionKey;
    blockCache.clear();
  }
  const hit = blockCache.get(props.text);
  if (hit) return hit;
  const parsed = parseChatRichText(props.text, props.knownNames, props.myNames);
  if (blockCache.size >= 300) blockCache.clear();
  blockCache.set(props.text, parsed);
  return parsed;
});

const isSinglePlainParagraph = computed(
  () => blocks.value.length === 1 && blocks.value[0]?.type === "paragraph",
);

function renderInline(node: RichInline, key: string | number): VNode | string {
  switch (node.type) {
    case "text":
      return node.text;
    case "br":
      return h("br", { key });
    case "mention": {
      const clickable = !node.isMe && props.chatReady;
      return h(
        "span",
        {
          key,
          class: ["rt-mention", { "is-me": node.isMe, "is-clickable": clickable }],
          title: clickable ? `点击 @${node.mention}` : undefined,
          onClick: clickable ? () => emit("mention", node.mention) : undefined,
        },
        node.text,
      );
    }
    case "code":
      return h("code", { key, class: "rt-code" }, node.code);
    case "bold":
      return h(
        "strong",
        { key, class: "rt-bold" },
        node.children.map((child, idx) => renderInline(child, idx)),
      );
    case "italic":
      return h(
        "em",
        { key, class: "rt-italic" },
        node.children.map((child, idx) => renderInline(child, idx)),
      );
    case "underline":
      return h(
        "u",
        { key, class: "rt-underline" },
        node.children.map((child, idx) => renderInline(child, idx)),
      );
    case "strike":
      return h(
        "del",
        { key, class: "rt-strike" },
        node.children.map((child, idx) => renderInline(child, idx)),
      );
    case "mark":
      return h(
        "mark",
        { key, class: "rt-mark" },
        node.children.map((child, idx) => renderInline(child, idx)),
      );
    case "link":
      return h(
        "a",
        {
          key,
          class: "rt-link",
          href: node.href,
          target: "_blank",
          rel: "noopener noreferrer",
          onClick: (e: MouseEvent) => e.stopPropagation(),
        },
        node.children.map((child, idx) => renderInline(child, idx)),
      );
  }
}

function renderBlock(block: RichBlock, idx: number): VNode {
  switch (block.type) {
    case "paragraph":
      return h(
        "div",
        { key: idx, class: "rt-p" },
        block.inlines.map((inline, i) => renderInline(inline, i)),
      );
    case "heading":
      return h(
        `h${Math.min(4, block.level + 1)}`,
        { key: idx, class: ["rt-heading", `rt-h${block.level}`] },
        block.inlines.map((inline, i) => renderInline(inline, i)),
      );
    case "hr":
      return h("hr", { key: idx, class: "rt-hr" });
    case "blockquote":
      return h(
        "blockquote",
        { key: idx, class: "rt-quote" },
        block.inlines.map((inline, i) => renderInline(inline, i)),
      );
    case "code-block": {
      const copied = copiedBlockIdx.value === idx;
      return h("div", { key: idx, class: "rt-codeblock" }, [
        h("div", { class: "rt-codeblock__bar" }, [
          h("span", { class: "rt-codeblock__lang" }, block.lang || "code"),
          h(
            "button",
            {
              type: "button",
              class: ["rt-codeblock__copy", { "is-copied": copied }],
              ariaLabel: "复制代码",
              onClick: () => void copyCode(block.code, idx),
            },
            [
              h(copied ? Check : Copy, { size: 12 }),
              h("span", copied ? "已复制" : "复制"),
            ],
          ),
        ]),
        h("pre", { class: "rt-codeblock__pre" }, [h("code", block.code)]),
      ]);
    }
    case "list": {
      const listTag = block.ordered ? "ol" : "ul";
      const hasTasks = block.items.some((it) => typeof it.checked === "boolean");
      return h(
        listTag,
        {
          key: idx,
          class: ["rt-list", block.ordered ? "is-ordered" : "is-unordered", { "is-task-list": hasTasks }],
          start: block.ordered && block.start !== 1 ? block.start : undefined,
        },
        block.items.map((item, itemIdx) =>
          h(
            "li",
            {
              key: itemIdx,
              class: [
                "rt-li",
                typeof item.checked === "boolean" ? "is-task" : "",
                item.checked ? "is-checked" : "",
              ],
            },
            [
              ...(typeof item.checked === "boolean"
                ? [
                    h(
                      "span",
                      { class: ["rt-checkbox", { "is-checked": item.checked }], "aria-hidden": "true" },
                      item.checked ? "✓" : "",
                    ),
                  ]
                : []),
              h(
                "span",
                { class: "rt-li__body" },
                item.inlines.map((inline, i) => renderInline(inline, i)),
              ),
            ],
          ),
        ),
      );
    }
    case "table":
      return h("div", { key: idx, class: "rt-table-wrap" }, [
        h("table", { class: "rt-table" }, [
          h("thead", [
            h(
              "tr",
              block.headers.map((cell, cIdx) =>
                h(
                  "th",
                  { key: cIdx, style: { textAlign: block.aligns[cIdx] || "left" } },
                  cell.map((inline, i) => renderInline(inline, i)),
                ),
              ),
            ),
          ]),
          h(
            "tbody",
            block.rows.map((row, rIdx) =>
              h(
                "tr",
                { key: rIdx },
                row.map((cell, cIdx) =>
                  h(
                    "td",
                    { key: cIdx, style: { textAlign: block.aligns[cIdx] || "left" } },
                    cell.map((inline, i) => renderInline(inline, i)),
                  ),
                ),
              ),
            ),
          ),
        ]),
      ]);
  }
}

const RichContent = () =>
  isSinglePlainParagraph.value && blocks.value[0]?.type === "paragraph"
    ? blocks.value[0].inlines.map((inline, idx) => renderInline(inline, idx))
    : blocks.value.map((block, idx) => renderBlock(block, idx));
</script>

<template>
  <div
    class="chat-richtext"
    :class="{
      'is-mine': isMine,
      'is-structured': !isSinglePlainParagraph,
    }"
  >
    <RichContent />
  </div>
</template>

<style>
.chat-richtext {
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
  white-space: pre-wrap;
}

.chat-richtext.is-structured {
  display: flex;
  flex-direction: column;
  gap: 6px;
  white-space: normal;
}

.chat-richtext .rt-p {
  margin: 0;
  white-space: pre-wrap;
}

.chat-richtext .rt-heading {
  margin: 1px 0 0;
  font-weight: 700;
  line-height: 1.34;
  letter-spacing: -0.01em;
  color: inherit;
}

.chat-richtext .rt-h1 {
  font-size: 15.5px;
}

.chat-richtext .rt-h2 {
  font-size: 14.5px;
}

.chat-richtext .rt-h3,
.chat-richtext .rt-h4 {
  font-size: 13.8px;
}

.chat-richtext .rt-bold {
  font-weight: 700;
}

.chat-richtext .rt-italic {
  font-style: italic;
}

.chat-richtext .rt-underline {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.chat-richtext .rt-strike {
  text-decoration: line-through;
  opacity: 0.78;
}

.chat-richtext .rt-mark {
  padding: 0.5px 4px;
  border-radius: 4px;
  color: inherit;
  background: rgba(250, 204, 21, 0.28);
}

.chat-richtext.is-mine .rt-mark {
  background: color-mix(in srgb, var(--accent-fg) 22%, transparent);
}

.chat-richtext .rt-link {
  color: var(--highlight);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 2.5px;
  font-weight: 550;
  transition: opacity 140ms ease;
}

.chat-richtext .rt-link:hover {
  opacity: 0.84;
}

.chat-richtext.is-mine .rt-link {
  color: var(--accent-fg);
  text-decoration-thickness: 1.4px;
}

.chat-richtext .rt-code {
  display: inline;
  padding: 1.5px 5.5px;
  margin: 0 1px;
  border-radius: 5px;
  font-family: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  background: color-mix(in srgb, var(--fg) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--fg) 13%, transparent);
}

.chat-richtext.is-mine .rt-code {
  color: var(--accent-fg);
  background: color-mix(in srgb, var(--accent-fg) 15%, transparent);
  border-color: color-mix(in srgb, var(--accent-fg) 22%, transparent);
}

.chat-richtext .rt-quote {
  margin: 0;
  padding: 5px 10px;
  border-left: 2.5px solid color-mix(in srgb, currentColor 45%, transparent);
  border-radius: 3px 8px 8px 3px;
  background: color-mix(in srgb, currentColor 7%, transparent);
  white-space: pre-wrap;
  opacity: 0.93;
}

.chat-richtext .rt-hr {
  width: 100%;
  margin: 2px 0;
  border: 0;
  border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent);
}

.chat-richtext .rt-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.chat-richtext .rt-list.is-task-list {
  list-style: none;
  padding-left: 2px;
}

.chat-richtext .rt-li {
  line-height: 1.5;
}

.chat-richtext .rt-li.is-task {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.chat-richtext .rt-li.is-task.is-checked .rt-li__body {
  text-decoration: line-through;
  opacity: 0.76;
}

.chat-richtext .rt-li__body {
  white-space: pre-wrap;
  min-width: 0;
}

.chat-richtext .rt-checkbox {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  margin-top: 3px;
  border-radius: 4px;
  border: 1.2px solid color-mix(in srgb, currentColor 45%, transparent);
  display: inline-grid;
  place-items: center;
  font-size: 10px;
  font-weight: 750;
  line-height: 1;
}

.chat-richtext .rt-checkbox.is-checked {
  background: color-mix(in srgb, currentColor 20%, transparent);
  border-color: color-mix(in srgb, currentColor 65%, transparent);
}

.chat-richtext .rt-codeblock {
  width: 100%;
  min-width: 180px;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(13, 15, 21, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #edf0f7;
  text-align: left;
}

.chat-richtext .rt-codeblock__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px 4px 10px;
  background: rgba(255, 255, 255, 0.06);
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  font-size: 11px;
  color: rgba(237, 240, 247, 0.72);
}

.chat-richtext .rt-codeblock__lang {
  font-family: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace;
  text-transform: lowercase;
}

.chat-richtext .rt-codeblock__copy {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 21px;
  padding: 0 7px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: rgba(237, 240, 247, 0.82);
  font-size: 11px;
  cursor: pointer;
}

.chat-richtext .rt-codeblock__copy:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.chat-richtext .rt-codeblock__copy.is-copied {
  color: #4ade80;
}

.chat-richtext .rt-codeblock__pre {
  margin: 0;
  padding: 8px 10px;
  overflow-x: auto;
  font-family: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre;
  tab-size: 2;
}

.chat-richtext .rt-table-wrap {
  width: 100%;
  overflow-x: auto;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
}

.chat-richtext .rt-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  line-height: 1.45;
}

.chat-richtext .rt-table th,
.chat-richtext .rt-table td {
  padding: 5px 8px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 13%, transparent);
}

.chat-richtext .rt-table tr:last-child td {
  border-bottom: 0;
}

.chat-richtext .rt-table th {
  font-weight: 680;
  background: color-mix(in srgb, currentColor 8%, transparent);
}

.chat-richtext .rt-mention {
  display: inline;
  padding: 1px 5px;
  margin: 0 1px;
  border-radius: 5px;
  font-weight: 600;
  color: var(--highlight);
  background: var(--accent-soft);
}

.chat-richtext .rt-mention.is-clickable {
  cursor: pointer;
  transition:
    background-color 140ms ease,
    color 140ms ease;
}

.chat-richtext .rt-mention.is-clickable:hover {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
  color: var(--highlight);
}

.chat-richtext.is-mine .rt-mention {
  color: var(--accent-fg);
  background: color-mix(in srgb, var(--accent-fg) 16%, transparent);
}

.chat-richtext.is-mine .rt-mention.is-clickable:hover {
  background: color-mix(in srgb, var(--accent-fg) 24%, transparent);
  color: var(--accent-fg);
}

.chat-richtext .rt-mention.is-me {
  color: var(--highlight);
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  box-shadow: inset 0 0 0 1px var(--accent-border);
}
</style>
