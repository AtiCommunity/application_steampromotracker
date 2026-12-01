// @vitest-environment node
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, test } from "vitest";
import { injectShell } from "../build/shell.ts";

const ORIGIN = "https://soldes.test";
const SOURCE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const FILES = ["/index.html", "/assets/app.js"];

/** Faux service worker : réserves en mémoire, réseau réglable. */
function worker(existing: string[] = []) {
  const code = injectShell(SOURCE, FILES.map((path) => ({ path, content: path })));
  const listeners = new Map<string, (event: any) => void>();
  const stores = new Map<string, Map<string, string>>(existing.map((name) => [name, new Map()]));
  const fetched: string[] = [];
  const done: string[] = [];
  const shown: { title: string; options: any }[] = [];
  const windows: { url: string; focus(): void }[] = [];
  let network: (path: string) => Promise<Response> = async (path) => new Response(`réseau ${path}`);
  const pathOf = (key: any) => new URL(typeof key === "string" ? key : key.url, ORIGIN).pathname;
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, string>();
      stores.set(name, store);
      return {
        addAll: async (requests: Request[]) => {
          for (const r of requests) store.set(pathOf(r), `réserve ${pathOf(r)} (${r.cache})`);
        },
        match: async (key: unknown) => (store.has(pathOf(key)) ? new Response(store.get(pathOf(key))) : undefined),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, listener: (event: any) => void) => listeners.set(type, listener),
    skipWaiting: async () => { done.push("skipWaiting"); },
    registration: { showNotification: async (title: string, options: unknown) => { shown.push({ title, options }); } },
    clients: {
      claim: async () => { done.push("claim"); },
      matchAll: async () => windows,
      openWindow: async (url: string) => { done.push(`open ${url}`); },
    },
  };
  vm.runInNewContext(code, {
    self, caches, URL, Request, Response, Promise,
    fetch: async (request: { url: string }) => { fetched.push(pathOf(request)); return network(pathOf(request)); },
  });

  async function emit(type: string, init: Record<string, unknown> = {}) {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    listeners.get(type)!({
      ...init, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => { answer = p; },
    });
    await Promise.all(waits);
    return answer;
  }
  const ask = (path: string, over: { method?: string; mode?: string; origin?: string } = {}) =>
    emit("fetch", { request: { url: `${over.origin ?? ORIGIN}${path}`, method: over.method ?? "GET", mode: over.mode ?? "cors" } });

  return {
    emit, ask, stores, fetched, done, shown, windows,
    network: (next: typeof network) => { network = next; },
    version: () => [...stores.keys()].find((n) => n.startsWith("soldes-coquille-"))!,
  };
}
const unreachable = async (): Promise<Response> => { throw new TypeError("hors réseau"); };

test("installation : toute la coquille est mise en réserve, relue du serveur, puis le relais est immédiat", async () => {
  const sw = worker();
  await sw.emit("install");
  expect(sw.version()).toMatch(/^soldes-coquille-[0-9a-f]{12}$/);
  expect([...sw.stores.get(sw.version())!.values()]).toEqual([...FILES].sort().map((f) => `réserve ${f} (reload)`));
  expect(sw.done).toEqual(["skipWaiting"]);
});

test("activation : une ancienne réserve disparaît, une réserve étrangère reste", async () => {
  const sw = worker(["soldes-coquille-ancienne", "autre-application"]);
  await sw.emit("install");
  await sw.emit("activate");
  expect([...sw.stores.keys()]).toEqual(["autre-application", expect.stringMatching(/^soldes-coquille-[0-9a-f]{12}$/)]);
  expect(sw.done).toContain("claim");
});

test("l'API n'est jamais interceptée ni mise en réserve", async () => {
  const sw = worker();
  await sw.emit("install");
  sw.network(unreachable);
  expect(await sw.ask("/api/weeks")).toBeUndefined();
  expect(await sw.ask("/api/auth/steam/start", { mode: "navigate" })).toBeUndefined();
  expect([...sw.stores.get(sw.version())!.keys()].some((k) => k.startsWith("/api/"))).toBe(false);
});

test("une image d'un autre site, un POST et un fichier hors coquille passent au réseau sans intervention", async () => {
  const sw = worker();
  await sw.emit("install");
  expect(await sw.ask("/store_item_assets/10.jpg", { origin: "https://shared.akamai.steamstatic.com" })).toBeUndefined();
  expect(await sw.ask("/assets/app.js", { method: "POST" })).toBeUndefined();
  expect(await sw.ask("/robots.txt")).toBeUndefined();
});

test("un fichier de la coquille vient de la réserve", async () => {
  const sw = worker();
  await sw.emit("install");
  const answer = await sw.ask("/assets/app.js");
  expect(await answer!.text()).toBe("réserve /assets/app.js (reload)");
  expect(sw.fetched).toEqual([]);
});

test("navigation en ligne : la réponse du réseau, même une erreur 404", async () => {
  const sw = worker();
  await sw.emit("install");
  expect(await (await sw.ask("/historique", { mode: "navigate" }))!.text()).toBe("réseau /historique");
  sw.network(async () => new Response("absent", { status: 404 }));
  expect((await sw.ask("/x", { mode: "navigate" }))!.status).toBe(404);
});

test.each([
  ["hors réseau", unreachable],
  ["réponse 502", async () => new Response("passerelle", { status: 502 })],
])("navigation %s : la page en réserve", async (_name, network) => {
  const sw = worker();
  await sw.emit("install");
  sw.network(network);
  expect(await (await sw.ask("/semaines/2026-11-30", { mode: "navigate" }))!.text()).toBe("réserve /index.html (reload)");
});

const push = (data: unknown) => ({ data });

test("une notification s'affiche toujours, même avec une charge illisible", async () => {
  const sw = worker();
  await sw.emit("push", push({ json: () => ({ title: "Essai", body: "Corps", url: "/historique" }) }));
  await sw.emit("push", push({ json: () => { throw new SyntaxError("illisible"); } }));
  await sw.emit("push", push(undefined));
  expect(sw.shown.map((n) => n.title)).toEqual(["Essai", "Soldes Steam", "Soldes Steam"]);
  expect(sw.shown[0]!.options.data.url).toBe("/historique");
});

test("l'appui sur une notification ouvre une adresse du site seulement", async () => {
  const sw = worker();
  const click = (url: string) => sw.emit("notificationclick", { notification: { data: { url }, close() {} } });
  await click("https://ailleurs.test/piege");
  expect(sw.done).toEqual([]);
  await click("/historique");
  expect(sw.done).toEqual([`open ${ORIGIN}/historique`]);
  let focused = false;
  sw.windows.push({ url: `${ORIGIN}/historique`, focus: () => { focused = true; } });
  await click("/historique");
  expect(focused).toBe(true);
});
