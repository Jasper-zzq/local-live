import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { generateVAPIDKeys, sendNotification, type PushSubscription, type VapidKeys } from "web-push";
import { httpsHost } from "./access.js";
import type { Session } from "./session.js";

const keyFile = new URL("../.local/web-push.json", import.meta.url);
let vapid: VapidKeys | undefined;
export function pushKey() {
  if (!vapid) {
    if (!httpsHost) return null;
    try {
      vapid = JSON.parse(readFileSync(keyFile, "utf8")) as VapidKeys;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      mkdirSync(new URL(".", keyFile), { recursive: true, mode: 0o700 });
      const keys = generateVAPIDKeys();
      writeFileSync(keyFile, JSON.stringify(keys), { mode: 0o600, flag: "wx" });
      vapid = keys;
    }
  }
  return vapid.publicKey;
}

// Never accept arbitrary outbound URLs from the subscription API.
export function subscription(input: unknown): PushSubscription | undefined {
  const data = input as PushSubscription;
  if (typeof data?.endpoint !== "string" || data.endpoint.length > 2048) return;
  let address: URL;
  try { address = new URL(data.endpoint); } catch { return; }
  const { hostname, pathname } = address;
  if (address.protocol !== "https:" || address.port || address.username || address.password || address.hash) return;
  if (!(hostname === "fcm.googleapis.com" && /^\/(fcm\/send|wp)\/.+/.test(pathname)) &&
      !(hostname === "updates.push.services.mozilla.com" && pathname.startsWith("/wpush/")) &&
      !(hostname === "web.push.apple.com" && pathname.length > 1) &&
      !(/^[a-z0-9-]+\.notify\.windows\.com$/.test(hostname) && pathname === "/w")) return;
  const { p256dh, auth } = data.keys ?? {};
  if (typeof p256dh !== "string" || !/^B[A-Za-z0-9_-]{86}$/.test(p256dh) ||
      typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return;
  return { endpoint: address.href, keys: { p256dh, auth } };
}

type Activity = "chat" | "song";
export async function sendActivity(target: PushSubscription, kind: Activity | "test") {
  if (!pushKey() || !vapid) throw new Error("推送服务未配置");
  await sendNotification(target, kind, {
    TTL: 90, topic: kind === "test" ? "music-test" : "music-room", timeout: 8000,
    vapidDetails: { ...vapid, subject: "https://" + httpsHost + ":" + (process.env.MUSIC_PORT || "3210") },
  });
}

export function notifyOffline(sessions: Iterable<Session>, online: Set<Session>, kind: Activity,
  save: () => void, deliver = sendActivity) {
  const now = Date.now();
  for (const session of sessions) {
    const target = session.push;
    if (!target || session.expires <= now || session.controller.signal.aborted || online.has(session) ||
        now - (session.lastPush ?? 0) < 30000) continue;
    session.lastPush = now;
    // Send only a category. Message content and user names never enter the push service.
    void deliver(target, kind).catch(error => {
      const status = error?.statusCode;
      if ((status === 404 || status === 410) && session.push === target) {
        session.push = undefined;
        save();
      } else console.warn("离线提醒发送失败", status ?? "network");
    }).catch(() => console.warn("离线提醒状态保存失败"));
  }
}
