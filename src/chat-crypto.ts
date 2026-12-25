import nacl from "tweetnacl";
import { maxChatImages, maxChatTextLength, type ChatBox, type ChatImage } from "../shared/room";

const RICH_PREFIX = "\0IMG:";
const IMAGE_URL_RE = /^\/api\/room\/image\/[a-f0-9-]{36}$/;

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export interface RichChatPayload {
  text: string;
  images?: ChatImage[];
}

function sanitizeChatImages(raw: unknown): ChatImage[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > maxChatImages) return undefined;
  const clean: ChatImage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return undefined;
    const { url, width, height } = item as Record<string, unknown>;
    if (typeof url !== "string" || !IMAGE_URL_RE.test(url)) return undefined;
    const w = Number(width);
    const h = Number(height);
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > 16384 || h > 16384) {
      return undefined;
    }
    clean.push({ url, width: w, height: h });
  }
  return clean;
}

// A fresh identity per connection. Only the public key is registered with the relay.
export function createChatKeys() {
  const pair = nacl.box.keyPair();

  function seal(text: string, recipient: string): ChatBox {
    const nonce = nacl.randomBytes(nacl.box.nonceLength);
    const body = nacl.box(new TextEncoder().encode(text), nonce, decode(recipient), pair.secretKey);
    return { nonce: encode(nonce), body: encode(body) };
  }

  function sealRich(payload: RichChatPayload, recipient: string): ChatBox {
    if (!payload.images?.length) {
      return seal(payload.text, recipient);
    }
    const envelope =
      RICH_PREFIX +
      JSON.stringify({
        text: payload.text.trim(),
        images: payload.images.slice(0, maxChatImages),
      });
    return seal(envelope, recipient);
  }

  function openRich(box: ChatBox, sender: string): RichChatPayload | null {
    try {
      const bytes = nacl.box.open(decode(box.body), decode(box.nonce), decode(sender), pair.secretKey);
      if (!bytes) return null;
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (decoded.startsWith(RICH_PREFIX)) {
        const parsed = JSON.parse(decoded.slice(RICH_PREFIX.length)) as Record<string, unknown>;
        const text = typeof parsed?.text === "string" ? parsed.text.trim() : "";
        if (text.length > maxChatTextLength) return null;
        const images = sanitizeChatImages(parsed?.images);
        if (!images) return null;
        return { text, images };
      }
      const text = decoded.trim();
      return text && text.length <= maxChatTextLength ? { text } : null;
    } catch {
      return null;
    }
  }

  function open(box: ChatBox, sender: string): string | null {
    const opened = openRich(box, sender);
    if (!opened) return null;
    if (opened.images?.length) return opened.text || "[图片]";
    return opened.text || null;
  }

  return {
    publicKey: encode(pair.publicKey),
    seal,
    sealRich,
    open,
    openRich,
  };
}
