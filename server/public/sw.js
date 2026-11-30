self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data?.json() ?? {}; } catch { /* message illisible */ }
  // Un navigateur exige une notification visible pour chaque envoi reçu.
  event.waitUntil(self.registration.showNotification(message.title ?? "Soldes Steam",
    { body: message.body ?? "", data: { url: message.url ?? "/" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url ?? "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    const open = windows.find((w) => w.url === target.href);
    return open ? open.focus() : self.clients.openWindow(target.href);
  })());
});
