// PEEP in the background: shows the alarm when the app is closed, and opens the app without a
// network (the last copy it saw). Data from the server is never stored here.
const CACHE = "peep-shell";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(request)
      .then((res) => {
        if (res.status === 200) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {}));
        }
        return res;
      })
      .catch(async () => (await caches.match(request, { ignoreVary: true })) ?? (request.mode === "navigate" ? await caches.match(self.registration.scope) : undefined) ?? Response.error()),
  );
});

// The message is empty: it passes through Google or Apple, so it never says who is calling.
self.addEventListener("push", (e) => {
  e.waitUntil(
    self.registration.showNotification("Có người cần giúp", {
      body: "Chạm để mở PEEP và xem ai đang gọi.",
      tag: "peep-call",
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 150, 400, 150, 800],
      icon: "icon-192.png",
      badge: "icon-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
      const open = all.find((c) => c.url.startsWith(self.registration.scope) && !c.url.includes("demo="));
      return open ? open.focus() : self.clients.openWindow(self.registration.scope);
    }),
  );
});
