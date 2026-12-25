import { parseMentionSegments } from "../shared/mentions";

export type RichAlign = "left" | "center" | "right";

export type RichInline =
  | { type: "text"; text: string }
  | { type: "mention"; text: string; mention: string; isMe: boolean }
  | { type: "br" }
  | { type: "code"; code: string }
  | { type: "bold"; children: RichInline[] }
  | { type: "italic"; children: RichInline[] }
  | { type: "underline"; children: RichInline[] }
  | { type: "strike"; children: RichInline[] }
  | { type: "mark"; children: RichInline[] }
  | { type: "link"; href: string; children: RichInline[] };

export interface RichListItem {
  checked?: boolean;
  inlines: RichInline[];
}

export type RichBlock =
  | { type: "paragraph"; inlines: RichInline[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4; inlines: RichInline[] }
  | { type: "code-block"; lang: string; code: string }
  | { type: "blockquote"; inlines: RichInline[] }
  | { type: "list"; ordered: boolean; start: number; items: RichListItem[] }
  | {
      type: "table";
      headers: RichInline[][];
      aligns: RichAlign[];
      rows: RichInline[][][];
    }
  | { type: "hr" };

const MAX_INLINE_DEPTH = 6;
const TRAILING_URL_PUNCT_RE = /[，。！？；：、）》】”’.,!?;:'"\]]+$/;

export function sanitizeRichHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function trimBareUrl(raw: string): { cleanUrl: string; trailing: string } {
  let url = raw;
  let trailing = "";

  while (url.length > 8) {
    const punct = url.match(TRAILING_URL_PUNCT_RE);
    if (punct) {
      url = url.slice(0, -punct[0].length);
      trailing = punct[0] + trailing;
      continue;
    }
    if (url.endsWith(")")) {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes > opens) {
        url = url.slice(0, -1);
        trailing = ")" + trailing;
        continue;
      }
    }
    break;
  }
  return { cleanUrl: url, trailing };
}

function collapseHtmlBlockContent(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/\r?\n+/g, " ")
    .trim();
}

/**
 * Normalizes recognized safe block-level HTML tags (outside fenced code blocks)
 * into clean Markdown block equivalents. Never executes or trusts arbitrary HTML;
 * unrecognized or dangerous tags such as <script> remain inert literal text.
 */
function normalizeSafeHtmlBlocks(input: string): string {
  if (!input.includes("<")) return input;
  const parts = input.split(/(^ {0,3}(?:`{3,}|~{3,})[\s\S]*?^ {0,3}(?:`{3,}|~{3,})\s*$)/gm);
  return parts
    .map((segment, idx) => {
      if (idx % 2 === 1 || !segment.includes("<")) return segment;
      let s = segment;

      // <pre><code class="language-xx">...</code></pre> or <pre>...</pre>
      s = s.replace(
        /<pre(?:\s+[^>]*)?>\s*<code(?:\s+[^>]*class=["'][^"']*language-([a-zA-Z0-9_+#.-]+)[^"']*["'])?(?:\s+[^>]*)?>([\s\S]*?)<\/code>\s*<\/pre>/gi,
        (_m, lang: string | undefined, code: string) =>
          `\n\`\`\`${lang || ""}\n${decodeBasicEntities(code.replace(/<br\s*\/?>/gi, "\n")).replace(/^\n+|\n+$/g, "")}\n\`\`\`\n`,
      );
      s = s.replace(/<pre(?:\s+[^>]*)?>([\s\S]*?)<\/pre>/gi, (_m, code: string) => {
        const cleaned = decodeBasicEntities(
          code.replace(/<br\s*\/?>/gi, "\n").replace(/<\/?(?:code|span)(?:\s+[^>]*)?>/gi, ""),
        ).replace(/^\n+|\n+$/g, "");
        return `\n\`\`\`\n${cleaned}\n\`\`\`\n`;
      });

      // <h1>..<h6>
      s = s.replace(/<h([1-6])(?:\s+[^>]*)?>([\s\S]*?)<\/h\1>/gi, (_m, lv: string, body: string) => {
        const hashes = "#".repeat(Math.min(4, Math.max(1, Number(lv))));
        return `\n${hashes} ${collapseHtmlBlockContent(body)}\n`;
      });

      // <blockquote>...</blockquote>
      s = s.replace(/<blockquote(?:\s+[^>]*)?>([\s\S]*?)<\/blockquote>/gi, (_m, body: string) => {
        const lines = body
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<\/?p(?:\s+[^>]*)?>/gi, "\n")
          .trim()
          .split(/\r?\n/)
          .map((line) => `> ${line.trim()}`);
        return `\n${lines.join("\n")}\n`;
      });

      // <ol><li>...</li></ol> and <ul><li>...</li></ul>
      s = s.replace(/<ol(?:\s+[^>]*)?>([\s\S]*?)<\/ol>/gi, (_m, body: string) => {
        let index = 1;
        const items: string[] = [];
        body.replace(/<li(?:\s+[^>]*)?>([\s\S]*?)<\/li>/gi, (_lm, item: string) => {
          items.push(`${index++}. ${collapseHtmlBlockContent(item)}`);
          return "";
        });
        return items.length ? `\n${items.join("\n")}\n` : body;
      });
      s = s.replace(/<ul(?:\s+[^>]*)?>([\s\S]*?)<\/ul>/gi, (_m, body: string) => {
        const items: string[] = [];
        body.replace(/<li(?:\s+[^>]*)?>([\s\S]*?)<\/li>/gi, (_lm, item: string) => {
          items.push(`- ${collapseHtmlBlockContent(item)}`);
          return "";
        });
        return items.length ? `\n${items.join("\n")}\n` : body;
      });

      // <hr> and <br> and matched <p>...</p>
      s = s.replace(/<hr\s*\/?>/gi, "\n---\n");
      s = s.replace(/<br\s*\/?>/gi, "\n");
      s = s.replace(/<p(?:\s+[^>]*)?>([\s\S]*?)<\/p>/gi, "\n\n$1\n\n");

      return s.replace(/\n{3,}/g, "\n\n");
    })
    .join("");
}

function appendPlainWithMentions(
  out: RichInline[],
  plain: string,
  knownNames: string[],
  myNames: string[],
) {
  if (!plain) return;
  if (!plain.includes("@") || (!knownNames.length && !myNames.length)) {
    const prev = out.at(-1);
    if (prev?.type === "text") prev.text += plain;
    else out.push({ type: "text", text: plain });
    return;
  }
  const segs = parseMentionSegments(plain, knownNames, myNames);
  for (const seg of segs) {
    if (seg.mention) {
      out.push({
        type: "mention",
        text: seg.text,
        mention: seg.mention,
        isMe: Boolean(seg.isMe),
      });
    } else if (seg.text) {
      const prev = out.at(-1);
      if (prev?.type === "text") prev.text += seg.text;
      else out.push({ type: "text", text: seg.text });
    }
  }
}

const INLINE_TOKEN_RE = new RegExp(
  [
    "(?<nl>\\n)",
    "\\\\(?<esc>[\\\\`*_{}\\[\\]()#+\\-.!~|<>])",
    "(?<ticks>`+)(?<tickCode>[^`\\n]+?)\\k<ticks>",
    "<code(?:\\s+[^>]*)?>(?<htmlCode>[\\s\\S]+?)<\\/code>",
    "\\[(?<mdLinkLabel>[^\\[\\]\\n]{1,240})\\]\\(\\s*(?<mdLinkUrl>https?:\\/\\/[^\\s)]+)\\s*\\)",
    "<a\\s+[^>]*href=[\"'](?<htmlLinkUrl>https?:\\/\\/[^\"'\\s<>]+)[\"'][^>]*>(?<htmlLinkLabel>[\\s\\S]{1,240}?)<\\/a>",
    "(?<bareUrl>https?:\\/\\/[^\\s<>\"`，。！？；：、（）《》【】“”‘’「」『』]+)",
    "\\*\\*\\*(?=\\S)(?<boldItalic>[^\\n]+?\\S)\\*\\*\\*",
    "\\*\\*(?=\\S)(?<mdBold>[\\s\\S]+?\\S|\\S)\\*\\*",
    "(?<![A-Za-z0-9_])__(?=\\S)(?<mdBold2>[\\s\\S]+?\\S|\\S)__(?![A-Za-z0-9_])",
    "<(?<btag>strong|b)(?:\\s+[^>]*)?>(?<htmlBold>[\\s\\S]+?)<\\/\\k<btag>>",
    "~~(?=\\S)(?<mdStrike>[\\s\\S]+?\\S|\\S)~~",
    "<(?<stag>del|s|strike)(?:\\s+[^>]*)?>(?<htmlStrike>[\\s\\S]+?)<\\/\\k<stag>>",
    "==(?=\\S)(?<mdMark>[\\s\\S]+?\\S|\\S)==",
    "<mark(?:\\s+[^>]*)?>(?<htmlMark>[\\s\\S]+?)<\\/mark>",
    "<u(?:\\s+[^>]*)?>(?<htmlUnderline>[\\s\\S]+?)<\\/u>",
    "(?<!\\*)\\*(?=\\S)(?<mdItalic>[^\\n*]+?\\S|[^\\s*])\\*(?!\\*)",
    "(?<![A-Za-z0-9_])_(?=\\S)(?<mdItalic2>[^\\n_]+?\\S|[^\\s_])_(?![A-Za-z0-9_])",
    "<(?<itag>em|i)(?:\\s+[^>]*)?>(?<htmlItalic>[\\s\\S]+?)<\\/\\k<itag>>",
  ].join("|"),
  "gi",
);

export function parseRichInlines(
  source: string,
  knownNames: string[] = [],
  myNames: string[] = [],
  depth = 0,
): RichInline[] {
  if (!source) return [];
  if (depth >= MAX_INLINE_DEPTH) {
    const out: RichInline[] = [];
    appendPlainWithMentions(out, source, knownNames, myNames);
    return out;
  }

  const out: RichInline[] = [];
  const regex = new RegExp(INLINE_TOKEN_RE.source, "gi");
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(source)) !== null) {
    if (match.index > cursor) {
      appendPlainWithMentions(out, source.slice(cursor, match.index), knownNames, myNames);
    }
    cursor = match.index + match[0].length;
    const g = match.groups || {};

    if (g.nl !== undefined) {
      out.push({ type: "br" });
    } else if (g.esc !== undefined) {
      appendPlainWithMentions(out, g.esc, knownNames, myNames);
    } else if (g.tickCode !== undefined) {
      out.push({ type: "code", code: g.tickCode });
    } else if (g.htmlCode !== undefined) {
      out.push({ type: "code", code: decodeBasicEntities(g.htmlCode) });
    } else if (g.mdLinkLabel !== undefined && g.mdLinkUrl !== undefined) {
      const href = sanitizeRichHref(g.mdLinkUrl);
      if (href) {
        out.push({
          type: "link",
          href,
          children: parseRichInlines(g.mdLinkLabel, knownNames, myNames, depth + 1),
        });
      } else {
        appendPlainWithMentions(out, match[0], knownNames, myNames);
      }
    } else if (g.htmlLinkUrl !== undefined && g.htmlLinkLabel !== undefined) {
      const href = sanitizeRichHref(decodeBasicEntities(g.htmlLinkUrl));
      const cleanLabel = decodeBasicEntities(g.htmlLinkLabel.replace(/<\/?[a-z][^>]*>/gi, "")).trim();
      if (href && cleanLabel) {
        out.push({
          type: "link",
          href,
          children: parseRichInlines(cleanLabel, knownNames, myNames, depth + 1),
        });
      } else {
        appendPlainWithMentions(out, match[0], knownNames, myNames);
      }
    } else if (g.bareUrl !== undefined) {
      const { cleanUrl, trailing } = trimBareUrl(g.bareUrl);
      const href = sanitizeRichHref(cleanUrl);
      if (href) {
        out.push({
          type: "link",
          href,
          children: [{ type: "text", text: cleanUrl }],
        });
        if (trailing) {
          appendPlainWithMentions(out, trailing, knownNames, myNames);
        }
      } else {
        appendPlainWithMentions(out, g.bareUrl, knownNames, myNames);
      }
    } else if (g.boldItalic !== undefined) {
      out.push({
        type: "bold",
        children: [
          {
            type: "italic",
            children: parseRichInlines(g.boldItalic, knownNames, myNames, depth + 1),
          },
        ],
      });
    } else if (g.mdBold !== undefined || g.mdBold2 !== undefined || g.htmlBold !== undefined) {
      const inner = g.mdBold ?? g.mdBold2 ?? decodeBasicEntities(g.htmlBold!);
      out.push({
        type: "bold",
        children: parseRichInlines(inner, knownNames, myNames, depth + 1),
      });
    } else if (g.mdStrike !== undefined || g.htmlStrike !== undefined) {
      const inner = g.mdStrike ?? decodeBasicEntities(g.htmlStrike!);
      out.push({
        type: "strike",
        children: parseRichInlines(inner, knownNames, myNames, depth + 1),
      });
    } else if (g.mdMark !== undefined || g.htmlMark !== undefined) {
      const inner = g.mdMark ?? decodeBasicEntities(g.htmlMark!);
      out.push({
        type: "mark",
        children: parseRichInlines(inner, knownNames, myNames, depth + 1),
      });
    } else if (g.htmlUnderline !== undefined) {
      out.push({
        type: "underline",
        children: parseRichInlines(decodeBasicEntities(g.htmlUnderline), knownNames, myNames, depth + 1),
      });
    } else if (g.mdItalic !== undefined || g.mdItalic2 !== undefined || g.htmlItalic !== undefined) {
      const inner = g.mdItalic ?? g.mdItalic2 ?? decodeBasicEntities(g.htmlItalic!);
      out.push({
        type: "italic",
        children: parseRichInlines(inner, knownNames, myNames, depth + 1),
      });
    } else {
      appendPlainWithMentions(out, match[0], knownNames, myNames);
    }
  }

  if (cursor < source.length) {
    appendPlainWithMentions(out, source.slice(cursor), knownNames, myNames);
  }
  return out;
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})\s*([a-zA-Z0-9_+#.-]{0,24})?\s*$/;
const HR_RE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.+?)\s*#*$/;
const QUOTE_RE = /^ {0,3}>\s?(.*)$/;
const UL_RE = /^ {0,3}[-*+•]\s+(.+)$/;
const OL_RE = /^ {0,3}(\d{1,4})[.)]\s+(.+)$/;
const TASK_RE = /^\[([ xX])\]\s+([\s\S]+)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?(?:\s*\|\s*:?-{2,}:?)+\s*\|?\s*$/;

function splitTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function parseTableAligns(sepLine: string, colCount: number): RichAlign[] {
  const raw = splitTableCells(sepLine);
  const aligns: RichAlign[] = [];
  for (let i = 0; i < colCount; i++) {
    const token = raw[i] || "";
    const left = token.startsWith(":");
    const right = token.endsWith(":");
    aligns.push(left && right ? "center" : right ? "right" : "left");
  }
  return aligns;
}

function isBlockStarter(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line || !line.trim()) return true;
  if (
    FENCE_OPEN_RE.test(line) ||
    HR_RE.test(line) ||
    HEADING_RE.test(line) ||
    QUOTE_RE.test(line) ||
    UL_RE.test(line) ||
    OL_RE.test(line)
  ) {
    return true;
  }
  if (line.includes("|") && index + 1 < lines.length && TABLE_SEP_RE.test(lines[index + 1])) {
    return true;
  }
  return false;
}

export function parseChatRichText(
  rawText: string,
  knownNames: string[] = [],
  myNames: string[] = [],
): RichBlock[] {
  if (!rawText) return [];
  const normalized = normalizeSafeHtmlBlocks(rawText.replace(/\r\n?/g, "\n"));

  // Fast path for single-line plain messages without block syntax
  if (
    !normalized.includes("\n") &&
    !FENCE_OPEN_RE.test(normalized) &&
    !HR_RE.test(normalized) &&
    !HEADING_RE.test(normalized) &&
    !QUOTE_RE.test(normalized) &&
    !UL_RE.test(normalized) &&
    !OL_RE.test(normalized)
  ) {
    return [
      {
        type: "paragraph",
        inlines: parseRichInlines(normalized, knownNames, myNames),
      },
    ];
  }

  const lines = normalized.split("\n");
  const blocks: RichBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    // 1. Fenced Code Block
    const fence = line.match(FENCE_OPEN_RE);
    if (fence) {
      const markerChar = fence[1][0];
      const markerLen = fence[1].length;
      const lang = (fence[2] || "").trim();
      const closeRe = new RegExp(`^ {0,3}${markerChar}{${markerLen},}\\s*$`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({
        type: "code-block",
        lang,
        code: codeLines.join("\n"),
      });
      continue;
    }

    // 2. Horizontal Rule
    if (HR_RE.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // 3. Heading
    const heading = line.match(HEADING_RE);
    if (heading) {
      const level = Math.min(4, heading[1].length) as 1 | 2 | 3 | 4;
      blocks.push({
        type: "heading",
        level,
        inlines: parseRichInlines(heading[2].trim(), knownNames, myNames),
      });
      i++;
      continue;
    }

    // 4. Pipe Table
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1])) {
      const headerCells = splitTableCells(line);
      if (headerCells.length >= 2) {
        const colCount = headerCells.length;
        const aligns = parseTableAligns(lines[i + 1], colCount);
        const headers = headerCells.map((cell) => parseRichInlines(cell, knownNames, myNames));
        const rows: RichInline[][][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          const rawCells = splitTableCells(lines[i]);
          const row: RichInline[][] = [];
          for (let c = 0; c < colCount; c++) {
            row.push(parseRichInlines(rawCells[c] || "", knownNames, myNames));
          }
          rows.push(row);
          i++;
        }
        blocks.push({ type: "table", headers, aligns, rows });
        continue;
      }
    }

    // 5. Blockquote
    const quote = line.match(QUOTE_RE);
    if (quote) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(QUOTE_RE);
        if (!m) break;
        quoteLines.push(m[1]);
        i++;
      }
      blocks.push({
        type: "blockquote",
        inlines: parseRichInlines(quoteLines.join("\n").trim(), knownNames, myNames),
      });
      continue;
    }

    // 6. Unordered / Task List
    const ul = line.match(UL_RE);
    if (ul) {
      const items: RichListItem[] = [];
      while (i < lines.length) {
        const m = lines[i].match(UL_RE);
        if (!m) break;
        const content = m[1].trim();
        const task = content.match(TASK_RE);
        if (task) {
          items.push({
            checked: task[1].toLowerCase() === "x",
            inlines: parseRichInlines(task[2], knownNames, myNames),
          });
        } else {
          items.push({
            inlines: parseRichInlines(content, knownNames, myNames),
          });
        }
        i++;
      }
      blocks.push({ type: "list", ordered: false, start: 1, items });
      continue;
    }

    // 7. Ordered List
    const ol = line.match(OL_RE);
    if (ol) {
      const start = Math.max(1, Number(ol[1]) || 1);
      const items: RichListItem[] = [];
      while (i < lines.length) {
        const m = lines[i].match(OL_RE);
        if (!m) break;
        items.push({
          inlines: parseRichInlines(m[2].trim(), knownNames, myNames),
        });
        i++;
      }
      blocks.push({ type: "list", ordered: true, start, items });
      continue;
    }

    // 8. Paragraph
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && !isBlockStarter(lines, i)) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({
      type: "paragraph",
      inlines: parseRichInlines(paraLines.join("\n"), knownNames, myNames),
    });
  }

  return blocks;
}

const SEMANTIC_CLIPBOARD_HTML_RE =
  /<(?:h[1-6]|strong|b|em|i|u|s|del|strike|mark|code|pre|blockquote|ul|ol|li|table|hr)\b|<a\s+[^>]*href=["']https?:\/\//i;
const ALREADY_MARKDOWN_RE =
  /(?:^|\n)\s*(?:#{1,6}\s+|```|~~~|>\s+|[-*+]\s+\[[ xX]\]|\|.+\|\n\s*\|?\s*:?-{2,})|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)/;

function serializeDomChildren(parent: Node): string {
  let acc = "";
  parent.childNodes.forEach((child) => {
    acc += serializeDomNode(child);
  });
  return acc;
}

function serializeDomNode(node: Node): string {
  if (node.nodeType === 3) {
    return (node.nodeValue || "").replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== 1) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "script" || tag === "style" || tag === "noscript" || tag === "svg") {
    return "";
  }
  if (tag === "br") return "\n";
  if (tag === "hr") return "\n\n---\n\n";

  if (/^h[1-6]$/.test(tag)) {
    const level = Math.min(4, Number(tag[1]) || 2);
    const text = serializeDomChildren(el).replace(/\s*\n+\s*/g, " ").trim();
    return text ? `\n\n${"#".repeat(level)} ${text}\n\n` : "";
  }

  if (tag === "pre") {
    const codeEl = el.querySelector("code");
    const classAttr = codeEl?.getAttribute("class") || el.getAttribute("class") || "";
    const lang = classAttr.match(/language-([a-zA-Z0-9_+#.-]+)/)?.[1] || "";
    const rawCode = (el.textContent || "").replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
    return rawCode ? `\n\n\`\`\`${lang}\n${rawCode}\n\`\`\`\n\n` : "";
  }

  if (tag === "code") {
    const text = (el.textContent || "").replace(/\r?\n/g, " ").trim();
    if (!text) return "";
    const fence = text.includes("`") ? "``" : "`";
    return `${fence}${text}${fence}`;
  }

  if (tag === "strong" || tag === "b") {
    const inner = serializeDomChildren(el).trim();
    return inner ? `**${inner}**` : "";
  }
  if (tag === "em" || tag === "i") {
    const inner = serializeDomChildren(el).trim();
    return inner ? `*${inner}*` : "";
  }
  if (tag === "del" || tag === "s" || tag === "strike") {
    const inner = serializeDomChildren(el).trim();
    return inner ? `~~${inner}~~` : "";
  }
  if (tag === "mark") {
    const inner = serializeDomChildren(el).trim();
    return inner ? `==${inner}==` : "";
  }
  if (tag === "u") {
    const inner = serializeDomChildren(el).trim();
    return inner ? `<u>${inner}</u>` : "";
  }

  if (tag === "a") {
    const href = sanitizeRichHref(el.getAttribute("href") || "");
    const label = serializeDomChildren(el).replace(/\s*\n+\s*/g, " ").trim();
    if (!href) return label;
    if (!label || label === href) return href;
    return `[${label}](${href})`;
  }

  if (tag === "blockquote") {
    const inner = serializeDomChildren(el).trim();
    if (!inner) return "";
    const quoted = inner
      .split(/\n/)
      .map((line) => `> ${line}`)
      .join("\n");
    return `\n\n${quoted}\n\n`;
  }

  if (tag === "ul" || tag === "ol") {
    const ordered = tag === "ol";
    let idx = Math.max(1, Number(el.getAttribute("start")) || 1);
    const items: string[] = [];
    Array.from(el.children).forEach((child) => {
      if (child.tagName.toLowerCase() !== "li") return;
      const checkbox = child.querySelector("input[type='checkbox']") as HTMLInputElement | null;
      const text = serializeDomChildren(child).replace(/\s*\n+\s*/g, " ").trim();
      if (!text) return;
      if (checkbox) {
        items.push(`- [${checkbox.checked ? "x" : " "}] ${text}`);
      } else if (ordered) {
        items.push(`${idx++}. ${text}`);
      } else {
        items.push(`- ${text}`);
      }
    });
    return items.length ? `\n\n${items.join("\n")}\n\n` : "";
  }

  if (tag === "table") {
    const rows = Array.from(el.querySelectorAll("tr"))
      .map((tr) =>
        Array.from(tr.querySelectorAll("th, td")).map((cell) =>
          serializeDomChildren(cell).replace(/\s*\n+\s*/g, " ").replace(/\|/g, "\\|").trim(),
        ),
      )
      .filter((r) => r.length > 0 && r.some(Boolean));
    if (rows.length >= 1) {
      const cols = Math.max(...rows.map((r) => r.length));
      if (cols >= 2) {
        const padRow = (r: string[]) =>
          `| ${Array.from({ length: cols }, (_, i) => r[i] || "").join(" | ")} |`;
        const sep = `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`;
        const out = [padRow(rows[0]), sep, ...rows.slice(1).map(padRow)];
        return `\n\n${out.join("\n")}\n\n`;
      }
    }
  }

  if (tag === "p" || tag === "div" || tag === "section" || tag === "article") {
    const inner = serializeDomChildren(el).trim();
    return inner ? `\n\n${inner}\n\n` : "";
  }

  return serializeDomChildren(el);
}

/**
 * Converts copied visually-formatted clipboard HTML (from Feishu, Notion, Webpages, AI chats)
 * into clean plain-text Markdown for the plain <textarea> composer, while leaving plain text
 * and IDE code copies completely untouched.
 */
export function clipboardHtmlToMarkdown(html: string, plain: string): string | null {
  if (!html || typeof DOMParser === "undefined") return null;
  // Ignore VS Code / IDE syntax-highlighted code clipboard wrappers
  if (/data-metadata=|vscode-editor|ace_editor|monaco-editor/i.test(html)) return null;
  if (!SEMANTIC_CLIPBOARD_HTML_RE.test(html)) return null;
  if (plain && ALREADY_MARKDOWN_RE.test(plain)) return null;

  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (!doc?.body) return null;
    const converted = serializeDomChildren(doc.body)
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!converted) return null;
    const normalizedPlain = (plain || "").replace(/\r\n?/g, "\n").trim();
    if (converted === normalizedPlain) return null;
    return converted;
  } catch {
    return null;
  }
}
