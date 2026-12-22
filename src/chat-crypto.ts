import nacl from "tweetnacl";
import type { ChatBox } from "../shared/room";

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

// A fresh identity per connection. Only the public key is registered with the relay.
export function createChatKeys() {
  const pair = nacl.box.keyPair();
  return {
    publicKey: encode(pair.publicKey),
    seal(text: string, recipient: string): ChatBox {
      const nonce = nacl.randomBytes(nacl.box.nonceLength);
      const body = nacl.box(new TextEncoder().encode(text), nonce, decode(recipient), pair.secretKey);
      return { nonce: encode(nonce), body: encode(body) };
    },
    open(box: ChatBox, sender: string) {
      try {
        const bytes = nacl.box.open(decode(box.body), decode(box.nonce), decode(sender), pair.secretKey);
        if (!bytes) return null;
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim();
        return text && text.length <= 500 ? text : null;
      } catch { return null; }
    },
  };
}
