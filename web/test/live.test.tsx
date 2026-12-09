import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { nowMs, resetServerOffset, setServerOffset } from "../src/data/clock.ts";
import type { LiveSource } from "../src/data/useLive.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); resetServerOffset(); });

/** Un faux flux : le test envoie les messages à la main. */
function fakeLive() {
  const listeners = new Map<string, ((e: { data?: string }) => void)[]>();
  const opened: string[] = [];
  const source: LiveSource = {
    addEventListener: (type, fn) => { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    close: () => {},
  };
  const send = (type: string, data: unknown = {}) =>
    act(() => { (listeners.get(type) ?? []).forEach((fn) => fn({ data: JSON.stringify(data) })); });
  return { open: (url: string) => { opened.push(url); return source; }, send, opened };
}

async function show(withLive = true) {
  const live = fakeLive();
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10 })])),
  });
  if (withLive) context.deps.live = live.open;
  const view = renderApp(context);
  await screen.findByRole("navigation", { name: "Catégories" });
  await waitFor(() => expect(screen.queryByText("Chargement…")).toBeNull());
  const reads = () => context.api.names().filter((r) => r === "GET /api/weeks/2026-11-30").length;
  return { ...view, live, reads, context };
}
const banner = () => screen.queryAllByText("Nouvelles promos");

test("le flux s'ouvre avec l'identifiant de la page, jamais celui du compte", async () => {
  const { live } = await show();
  expect(live.opened).toHaveLength(1);
  expect(live.opened[0]).toMatch(/^\/api\/events\?id=[0-9a-f]{32}$/);
});

test("un signal de collecte affiche le bandeau ; trois signaux n'en font qu'un", async () => {
  const { live } = await show();
  expect(banner()).toHaveLength(0);
  await live.send("collected"); await live.send("collected"); await live.send("collected");
  expect(banner()).toHaveLength(1);
});

test("Actualiser relit la semaine une fois puis masque le bandeau", async () => {
  const { live, user, reads } = await show();
  const before = reads();
  await live.send("collected");
  await user.click(document.querySelector<HTMLButtonElement>(".live-banner button")!);
  await waitFor(() => expect(reads()).toBe(before + 1));
  expect(banner()).toHaveLength(0);
});

test("fermer le bandeau le masque jusqu'au signal suivant", async () => {
  const { live, user } = await show();
  await live.send("collected");
  await user.click(screen.getByRole("button", { name: "Fermer" }));
  expect(banner()).toHaveLength(0);
  await live.send("collected");
  expect(banner()).toHaveLength(1);
});

test("retour sur l'onglet avec du nouveau : une seule relecture ; sans nouveau : aucune", async () => {
  const { live, reads } = await show();
  const before = reads();
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(reads()).toBe(before);
  await live.send("collected");
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await waitFor(() => expect(reads()).toBe(before + 1));
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(reads()).toBe(before + 1);
  expect(banner()).toHaveLength(0);
});

test("flux coupé puis rétabli : relecture silencieuse, sans bandeau, une seule fois par coupure", async () => {
  const { live, reads } = await show();
  const before = reads();
  await live.send("hello", { serverTime: new Date().toISOString() });
  await live.send("error");
  await live.send("hello", { serverTime: new Date().toISOString() });
  await waitFor(() => expect(reads()).toBe(before + 1));
  expect(banner()).toHaveLength(0);
  await live.send("hello", { serverTime: new Date().toISOString() });
  expect(reads()).toBe(before + 1);
});

test("hello cale l'horloge du site sur celle du serveur", async () => {
  const { live } = await show();
  await live.send("hello", { serverTime: new Date(Date.now() + 600_000).toISOString() });
  expect(Math.abs(nowMs() - Date.now() - 600_000)).toBeLessThan(2000);
});

test("un changement du profil sur un autre appareil : bandeau « Modifié sur un autre appareil »", async () => {
  const { live, context } = await show();
  context.api.routes["GET /api/me"] = ok(profile({ minDiscount: 70 }));
  await live.send("account", { scope: "profile" });
  expect(screen.getAllByText("Modifié sur un autre appareil")).toHaveLength(1);
});

test("sans flux (navigateur ancien), aucune erreur et pas de bandeau", async () => {
  await show(false);
  expect(banner()).toHaveLength(0);
});
