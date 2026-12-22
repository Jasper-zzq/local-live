// Notifications only. Never intercept or cache requests, chat or audio.
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("push", event => {
  if (event.data?.text() === "test") {
    event.waitUntil(self.registration.showNotification("Music Web · 关页推送测试", {
      body: "推送服务已连通，点击进入聊天室", tag: "music-test", icon: "/room-icon.svg",
    }));
    return;
  }
  const title = event.data?.text() === "song" ? "Music Web · 群里有新点歌" : "Music Web · 聊天室有新消息";
  event.waitUntil(self.registration.showNotification(title, {
    body: "点击回到聊天室，离线期间的消息不保留正文",
    tag: "music-web-chat", icon: "/room-icon.svg",
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const page = windows.find(w => w.focused) || windows[0];
    if (page) {
      await page.focus();
      page.postMessage({ type: "open-music-chat" });
    } else {
      await self.clients.openWindow("/?chat=1");
    }
  })());
});
