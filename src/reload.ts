import nacl from "tweetnacl";
import { reloadGrace } from "../shared/room";

const storageKey = "music-web:reload:v1";
const decode = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
function encode(value: Uint8Array) {
  let bytes = "";
  for (let i = 0; i < value.length; i += 8192) bytes += String.fromCharCode(...value.subarray(i, i + 8192));
  return btoa(bytes);
}

// Synchronous because the old document is about to be destroyed. The random
// key lives only in memory and is returned to the same login on a short resume.
export function saveReload(id: string, key: string, state: object, view: unknown) {
  const at = Date.now();
  for (const snapshot of [{ ...state, view }, state]) {
    try {
      const data = new TextEncoder().encode(JSON.stringify(snapshot));
      if (data.byteLength > 2_000_000) continue;
      const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
      const body = nacl.secretbox(data, nonce, decode(key));
      sessionStorage.setItem(storageKey, JSON.stringify({ id, at, nonce: encode(nonce), body: encode(body) }));
      return true;
    } catch { /* An oversized search page can be omitted without losing the room. */ }
  }
  return false;
}

export function readReload() {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return;
    const { id, at, nonce, body } = JSON.parse(raw);
    if (!/^[a-f0-9-]{36}$/.test(id) || !Number.isFinite(at) || Math.abs(Date.now() - at) > reloadGrace) {
      clearReload();
      return;
    }
    return { id: String(id), open<T>(key: string): T | undefined {
      try {
        const bytes = nacl.secretbox.open(decode(body), decode(nonce), decode(key));
        if (bytes) return JSON.parse(new TextDecoder().decode(bytes));
      } catch { /* A corrupt or expired snapshot cannot be used. */ }
    } };
  } catch { return; }
}
export function clearReload() {
  try { sessionStorage.removeItem(storageKey); } catch { /* Storage may be disabled. */ }
}
