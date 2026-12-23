import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { ChatMessage } from "../shared/room";
import { useChime } from "./message-chime";
import { useNotifications } from "./system-notifications";
import { clearTabAlert, setTabAlert } from "./tab-title";

export function useRoomAlerts(openChat: () => void) {
  const open = ref(false);
  const atBottom = ref(true);
  const unread = ref(0);
  const jump = ref(0);
  const banner = shallowRef<ChatMessage | null>(null);
  const focused = ref(!document.hidden && document.hasFocus());
  const reading = computed(() => open.value && atBottom.value && focused.value);
  const { display, clearDesktop, controls } = useNotifications(showMessages);
  const { ring, ...sounds } = useChime();
  const badge = document.querySelector<HTMLLinkElement>("#site-icon");
  const originalIcon = badge?.href;
  let tabCount = 0;
  let toastTimer = 0;
  let blinkTimer = 0;
  let blinkVisible = false;
  let lastWasSong = false;
  let lastWasMention = false;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  function dismiss() {
    window.clearTimeout(toastTimer);
    banner.value = null;
  }
  function showMessages() {
    openChat();
    jump.value++;
    dismiss();
  }
  function clearTab() {
    tabCount = 0;
    lastWasMention = false;
    blinkVisible = false;
    if (badge && originalIcon && badge.href !== originalIcon) badge.href = originalIcon;
    window.clearInterval(blinkTimer);
    blinkTimer = 0;
    clearTabAlert();
  }
  function refreshFocus(event?: Event) {
    focused.value = !document.hidden && document.hasFocus();
    if (focused.value || (event?.type === "visibilitychange" && !document.hidden)) clearTab();
  }
  function alertPrefix() {
    return (
      "【" +
      (lastWasMention ? "有人@你 · " : "") +
      tabCount +
      (lastWasSong ? " 条未读 · 点歌" : " 条新消息") +
      "】"
    );
  }
  function flash(song: boolean, mentioned = false) {
    lastWasSong = song;
    if (mentioned) lastWasMention = true;
    updateBadge(++tabCount);
    blinkVisible = true;
    setTabAlert(alertPrefix(), true);
    if (blinkTimer || reduce.matches) return;
    blinkTimer = window.setInterval(() => {
      blinkVisible = !blinkVisible;
      setTabAlert(alertPrefix(), blinkVisible);
    }, 1100);
  }
  function incoming(message: ChatMessage, toHost = false) {
    refreshFocus();
    const mentioned = Boolean(message.mentionedMe);
    if (reading.value) return;
    unread.value++;
    if (!focused.value) flash(!!message.song, mentioned);
    const silent = ring(!!message.song || mentioned);
    if (!focused.value || !open.value) {
      const label = mentioned
        ? `${message.author.name} 在聊天室 @ 了你`
        : toHost
          ? "有人向你点歌"
          : message.song
            ? "群里有新点歌"
            : "聊天室有新消息";
      void display("Music Web · " + label, "你有 " + unread.value + " 条未读消息，点击进入聊天室", false, silent);
    }
    if (!open.value) {
      dismiss();
      banner.value = message;
      toastTimer = window.setTimeout(dismiss, mentioned ? 9000 : 7000);
    }
  }

  watch([reading, unread], ([isReading, count]) => {
    if (isReading && count) {
      clearDesktop();
      unread.value = 0;
      clearTab();
      dismiss();
    }
  });
  function updateBadge(count: number) {
    if (!badge) return;
    const label = count > 99 ? "99+" : String(count);
    const size = label.length === 3 ? 15 : 21;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#d93324"/><text x="16" y="16" font-family="sans-serif" font-size="${size}" font-weight="bold" fill="white" text-anchor="middle" dominant-baseline="central">${label}</text></svg>`;
    badge.href = "data:image/svg+xml," + encodeURIComponent(svg);
  }

  function suspend() {
    clearDesktop();
    clearTab();
    dismiss();
  }
  onMounted(() => {
    window.addEventListener("focus", refreshFocus);
    window.addEventListener("blur", refreshFocus);
    document.addEventListener("visibilitychange", refreshFocus);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", refreshFocus);
  });
  onUnmounted(() => {
    window.removeEventListener("focus", refreshFocus);
    window.removeEventListener("blur", refreshFocus);
    document.removeEventListener("visibilitychange", refreshFocus);
    window.removeEventListener("pagehide", suspend);
    window.removeEventListener("pageshow", refreshFocus);
    suspend();
  });
  return { incoming, open, atBottom, unread, jump, banner, dismiss, showMessages, ...sounds, ...controls };
}
