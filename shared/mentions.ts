export interface ActiveMention {
  start: number;
  end: number;
  query: string;
}

export interface MentionSegment {
  text: string;
  mention?: string;
  isMe?: boolean;
}

const ASCII_WORD_RE = /[A-Za-z0-9_]/;
const MAX_MENTION_QUERY_LEN = 26;

function isAtChar(ch: string): boolean {
  return ch === "@" || ch === "＠";
}

/**
 * Locate an active `@query` (or full-width `＠query`) token right before `caret`.
 * Ignores email-like patterns where `@` is preceded by an ASCII word character.
 */
export function findActiveMention(text: string, caret: number): ActiveMention | null {
  const pos = Math.max(0, Math.min(caret, text.length));
  for (let i = pos - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === "\n" || ch === "\r") return null;
    if (isAtChar(ch)) {
      const prev = i > 0 ? text[i - 1] : "";
      if (prev && ASCII_WORD_RE.test(prev)) return null;
      const query = text.slice(i + 1, pos);
      if (query.length > MAX_MENTION_QUERY_LEN) return null;
      return { start: i, end: pos, query };
    }
  }
  return null;
}

/**
 * Filter online room candidates against the current `@query`.
 * - Empty query returns all candidates.
 * - Multi-word query (with spaces, e.g. `Alex (`) matches prefix only so
 *   regular text after a completed `@name ` naturally yields no matches.
 * - Single-token query ranks prefix matches ahead of substring matches.
 */
export function filterMentionCandidates<T extends { name: string }>(
  users: readonly T[],
  query: string,
): T[] {
  const q = query.toLowerCase();
  if (!q) return [...users];
  if (/\s/.test(q)) {
    return users.filter((u) => u.name.toLowerCase().startsWith(q));
  }
  const prefix: T[] = [];
  const contains: T[] = [];
  for (const user of users) {
    const lower = user.name.toLowerCase();
    if (lower.startsWith(q)) prefix.push(user);
    else if (lower.includes(q)) contains.push(user);
  }
  return [...prefix, ...contains];
}

/**
 * Replace an active `@query` span `[start, end)` with `@name ` and return the new caret position.
 */
export function applyMention(
  text: string,
  start: number,
  end: number,
  name: string,
  maxLength = 500,
): { text: string; caret: number } {
  const cleanName = name.trim();
  if (!cleanName) return { text, caret: end };
  const before = text.slice(0, start);
  const after = text.slice(end);
  const afterHasSpace = /^[ \t]/.test(after);
  const inserted = `@${cleanName}${afterHasSpace ? "" : " "}`;
  const nextText = before + inserted + after;
  if (nextText.length > maxLength) return { text, caret: end };
  const caret = before.length + inserted.length + (afterHasSpace ? 1 : 0);
  return { text: nextText, caret };
}

/**
 * Insert `@name ` at `caret` (e.g. when clicking an online member's name in chat),
 * avoiding duplicate back-to-back mentions of the same user.
 */
export function insertQuickMention(
  text: string,
  caret: number,
  name: string,
  maxLength = 500,
): { text: string; caret: number } {
  const cleanName = name.trim();
  if (!cleanName) return { text, caret };
  const pos = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, pos);
  const after = text.slice(pos);
  const lowerBefore = before.toLowerCase();
  const targetToken = `@${cleanName.toLowerCase()}`;
  if (lowerBefore.endsWith(`${targetToken} `) || lowerBefore.endsWith(`＠${cleanName.toLowerCase()} `)) {
    return { text, caret: pos };
  }
  if (lowerBefore.endsWith(targetToken) || lowerBefore.endsWith(`＠${cleanName.toLowerCase()}`)) {
    const pad = /^[ \t]/.test(after) ? "" : " ";
    const nextText = before + pad + after;
    if (nextText.length > maxLength) return { text, caret: pos };
    return { text: nextText, caret: pos + 1 };
  }
  const prev = pos > 0 ? before[pos - 1] : "";
  const leading = prev && !/\s/.test(prev) ? " " : "";
  const trailing = /^[ \t]/.test(after) ? "" : " ";
  const inserted = `${leading}@${cleanName}${trailing}`;
  const nextText = before + inserted + after;
  if (nextText.length > maxLength) return { text, caret: pos };
  return { text: nextText, caret: before.length + inserted.length + (trailing ? 0 : 1) };
}

/**
 * Split a chat message into plain-text and `@mention` segments using known room member names.
 * Longest names match first so deduplicated names like `星弦乐迷 (2)` take precedence over `星弦乐迷`.
 */
export function parseMentionSegments(
  text: string,
  knownNames: Iterable<string>,
  myNames: Iterable<string> = [],
): MentionSegment[] {
  if (!text) return [];
  const myLowerSet = new Set<string>();
  const nameMap = new Map<string, string>();
  for (const mine of myNames) {
    const trimmed = mine?.trim();
    if (trimmed) {
      const lower = trimmed.toLowerCase();
      myLowerSet.add(lower);
      nameMap.set(lower, trimmed);
    }
  }
  for (const raw of knownNames) {
    const trimmed = raw?.trim();
    if (trimmed) {
      const lower = trimmed.toLowerCase();
      if (!nameMap.has(lower)) nameMap.set(lower, trimmed);
    }
  }
  if (!nameMap.size) return [{ text }];

  const sorted = [...nameMap.entries()].sort((a, b) => b[1].length - a[1].length);
  const lowerText = text.toLowerCase();
  const segments: MentionSegment[] = [];
  let plainStart = 0;
  let i = 0;

  while (i < text.length) {
    if (isAtChar(text[i])) {
      const prev = i > 0 ? text[i - 1] : "";
      if (!prev || !ASCII_WORD_RE.test(prev)) {
        let matchedCanonical: string | undefined;
        let matchedLower: string | undefined;
        let matchedEnd = -1;

        for (const [lowerName, canonical] of sorted) {
          const end = i + 1 + canonical.length;
          if (end > text.length) continue;
          if (lowerText.slice(i + 1, end) !== lowerName) continue;
          const lastChar = canonical[canonical.length - 1];
          const nextChar = end < text.length ? text[end] : "";
          if (nextChar && ASCII_WORD_RE.test(lastChar) && ASCII_WORD_RE.test(nextChar)) {
            continue;
          }
          matchedCanonical = canonical;
          matchedLower = lowerName;
          matchedEnd = end;
          break;
        }

        if (matchedCanonical && matchedLower && matchedEnd > i) {
          if (i > plainStart) {
            segments.push({ text: text.slice(plainStart, i) });
          }
          segments.push({
            text: `@${text.slice(i + 1, matchedEnd)}`,
            mention: matchedCanonical,
            isMe: myLowerSet.has(matchedLower),
          });
          i = matchedEnd;
          plainStart = matchedEnd;
          continue;
        }
      }
    }
    i++;
  }

  if (plainStart < text.length) {
    segments.push({ text: text.slice(plainStart) });
  }
  return segments;
}

export function hasMentionForMe(
  text: string,
  knownNames: Iterable<string>,
  myNames: Iterable<string>,
): boolean {
  return parseMentionSegments(text, knownNames, myNames).some((seg) => Boolean(seg.isMe));
}
