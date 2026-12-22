import { onMounted, onUnmounted, ref } from "vue";
import { api } from "./api";
import { notify } from "./store";

const preference = "music-web:desktop-alerts";
const tag = "music-web-chat";
export function useNotifications(showMessages: () => void) {
  const canNotify = window.isSecureContext && typeof Notification !== "undefined" &&
    typeof Notification.requestPermission === "function";
  const canPush = canNotify && location.protocol === "https:" &&
    "serviceWorker" in navigator && "PushManager" in window;
  const desktop = ref(false);
  const offline = ref(false);
  const busy = ref(false);
  const testing = ref(false);
  const blocked = ref(canNotify && Notification.permission === "denied");
  let active: Notification | undefined;
  let worker: ServiceWorkerRegistration | undefined;
  let cleared = 0;
  let lastBanner = 0;

  function restore() {
    if (!canNotify) return;
    blocked.value = Notification.permission === "denied";
    try {
      desktop.value = Notification.permission === "granted" && localStorage.getItem(preference) === "on";
    } catch { /* The preference will last for this tab. */ }
  }
  restore();
  async function register() {
    if (!("serviceWorker" in navigator) || worker) return;
    await navigator.serviceWorker.register("/room-worker.js");
    worker = await navigator.serviceWorker.ready;
  }
  function clearDesktop() {
    cleared++;
    lastBanner = 0;
    active?.close();
    active = undefined;
    if (worker) void worker.getNotifications({ tag }).then(items => items.forEach(n => n.close())).catch(() => {});
  }
  async function display(title: string, body: string, test = false, silent = false) {
    if (!desktop.value || !canNotify || Notification.permission !== "granted") return;
    const before = cleared;
    const now = Date.now();
    const renotify = test || now - lastBanner >= 8000;
    if (!test && renotify) lastBanner = now;
    const options = { body, tag: test ? "music-test" : tag, icon: "/room-icon.svg", renotify, silent };
    try {
      if (worker) {
        await worker.showNotification(title, options);
        if (before !== cleared && !test && !lastBanner) clearDesktop();
        return;
      }
      active = new Notification(title, options);
      active.onclick = () => {
        window.focus();
        showMessages();
        clearDesktop();
      };
    } catch { notify("无法显示系统通知，请检查浏览器和系统的通知权限"); }
  }
  function testNotification() {
    return display("Music Web · 测试通知", "提醒已开启，点击进入聊天室", true);
  }
  async function testPush() {
    if (testing.value || !offline.value) return;
    testing.value = true;
    try {
      await api("session/push/test", {}, AbortSignal.timeout(13000));
      notify("浏览器推送服务已接受测试通知");
    } catch (error) {
      notify(error instanceof Error && error.name === "Error" ? error.message : "关页推送未连通，网页开着时仍可提醒");
    } finally { testing.value = false; }
  }
  async function loadPush() {
    if (!canPush) return;
    const { enabled } = await api("session/push");
    offline.value = enabled;
  }
  async function disablePush() {
    await api("session/push", { subscription: null });
    offline.value = false;
    const sub = await worker?.pushManager.getSubscription().catch(() => null);
    await sub?.unsubscribe().catch(() => false);
  }
  async function togglePush() {
    if (busy.value || !desktop.value || !canPush) return;
    busy.value = true;
    try {
      if (offline.value) return await disablePush();
      await register();
      const { publicKey } = await api("session/push");
      if (!worker || !publicKey) throw new Error();
      const sub = await worker.pushManager.getSubscription() ||
        await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      await api("session/push", { subscription: sub.toJSON() });
      offline.value = true;
      notify("已开启关页推送，离线时只提醒有新动态");
    } catch {
      notify(offline.value ? "未能关闭推送，请稍后重试" : "无法订阅推送，请检查浏览器推送服务。页面打开时仍会提醒");
    } finally { busy.value = false; }
  }
  async function toggleDesktop() {
    if (!canNotify || busy.value) return;
    busy.value = true;
    try {
      if (desktop.value) {
        if (canPush) await disablePush();
        clearDesktop();
        desktop.value = false;
      } else {
        const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        blocked.value = permission === "denied";
        if (permission !== "granted") return notify("未获得通知权限，仍保留站内和标签页提醒");
        desktop.value = true;
        await register().catch(() => {});
        await loadPush().catch(() => {});
      }
      try { localStorage.setItem(preference, desktop.value ? "on" : "off"); } catch { /* This tab only. */ }
      if (desktop.value) await testNotification();
    } catch { notify("设置未保存，请检查通知权限和网络"); }
    finally { busy.value = false; }
  }
  function onWorkerMessage(event: MessageEvent) {
    if (event.data?.type === "open-music-chat") showMessages();
  }
  function refreshPermissions() {
    if (!canNotify || busy.value) return;
    blocked.value = Notification.permission === "denied";
    if (Notification.permission !== "granted") desktop.value = false;
  }
  onMounted(() => {
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    window.addEventListener("focus", refreshPermissions);
    if (desktop.value) {
      void register().catch(() => {});
      void loadPush().catch(() => {});
    }
    const url = new URL(location.href);
    if (url.searchParams.get("chat") === "1") {
      url.searchParams.delete("chat");
      history.replaceState(history.state, "", url);
      showMessages();
    }
  });
  onUnmounted(() => {
    navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
    window.removeEventListener("focus", refreshPermissions);
  });
  return { display, clearDesktop, controls: { desktop, offline, busy, canNotify, canPush, blocked, toggleDesktop, togglePush, testNotification, testing, testPush } };
}
