/* Service worker : notifications, et coquille de l'application disponible hors connexion.
   La liste des fichiers et leur version sont écrites ici à la construction. */
const SHELL = __SHELL__;
const CACHE = `soldes-coquille-${SHELL.version}`;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // « reload » : jamais une copie périmée du cache du navigateur.
    await cache.addAll(SHELL.files.map((path) => new Request(new URL(path, self.location.origin), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("soldes-coquille-") && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

const stored = async (path) => (await caches.open(CACHE)).match(path, { ignoreVary: true });

const PATIENCE_MS = 5000;

async function fromNetwork(request) {
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
    return (await stored("/index.html")) ?? response;
  } catch {
    return (await stored("/index.html")) ?? Response.error();
  }
}

/** Le réseau d'abord ; s'il traîne et qu'une page est en réserve, c'est elle qui s'ouvre. */
async function page(request) {
  const network = fromNetwork(request);
  let timer;
  const patience = new Promise((resolve) => {
    timer = setTimeout(async () => resolve((await stored("/index.html")) ?? network), PATIENCE_MS);
  });
  try {
    return await Promise.race([network, patience]);
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // L'API n'est jamais interceptée : ses réponses sont propres à un compte.
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") event.respondWith(page(request));
  else if (SHELL.files.includes(url.pathname)) {
    event.respondWith(stored(url.pathname).then((found) => found ?? fetch(request)));
  }
});

self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data?.json() ?? {}; } catch { /* message illisible */ }
  // Un navigateur exige une notification visible pour chaque envoi reçu.
  event.waitUntil(self.registration.showNotification(message.title ?? "Steam Promo Tracker",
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
