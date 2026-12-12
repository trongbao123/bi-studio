// Service worker của Bi-Studio: chỉ lo Web Push (không cache offline).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const notice = readPayload(event);
  event.waitUntil(
    self.registration.showNotification(notice.title, {
      body: notice.body,
      icon: "/icon.png",
      badge: "/icon.png",
      data: { url: notice.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(openOrFocus(target));
});

function readPayload(event) {
  try {
    const parsed = event.data ? event.data.json() : {};
    return { title: parsed.title || "Bi-Studio", body: parsed.body || "", url: parsed.url || "/" };
  } catch {
    return { title: "Bi-Studio", body: event.data ? event.data.text() : "", url: "/" };
  }
}

async function openOrFocus(target) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const sameOrigin = windows.find((w) => new URL(w.url).origin === self.location.origin);
  if (sameOrigin) {
    await sameOrigin.focus();
    if (sameOrigin.url === target) return;
    try {
      await sameOrigin.navigate(target);
      return;
    } catch {
      // Cửa sổ chưa do SW này kiểm soát không điều hướng được → mở cửa sổ mới bên dưới.
    }
  }
  await self.clients.openWindow(target);
}
