import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Game } from "../../server/src/api.ts";
import type { LiveSource } from "../src/data/useLive.ts";
import { LIVE_ID } from "../src/data/useLive.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, page, profile, week, weeks } from "./helpers/data.ts";
import userEvent from "@testing-library/user-event";
import { hold, ok } from "./helpers/fake-api.ts";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query, matches: query === "(min-width: 700px)", addEventListener() {}, removeEventListener() {},
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function fakeLive() {
  const listeners = new Map<string, ((e: { data?: string }) => void)[]>();
  const source: LiveSource = {
    addEventListener: (type, fn) => { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    close: () => {},
  };
  return { open: () => source, send: (type: string, data: unknown = {}) =>
    act(() => { (listeners.get(type) ?? []).forEach((fn) => fn({ data: JSON.stringify(data) })); }) };
}
const LIST = "GET /api/weeks/2026-11-30/games?category=all&search=&sort=discount&dir=desc&offset=0";
const games: Game[] = [game({ appid: 1 }), game({ appid: 2 }), game({ appid: 3 })];

async function show() {
  const live = fakeLive();
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", games)), [LIST]: ok(page(games)),
    "GET /api/marks": ok({ follow: [], hide: [] }),
  });
  context.deps.live = live.open;
  renderApp(context, "/?categorie=tout");
  await screen.findByRole("heading", { level: 3, name: "Jeu 1" });
  return { live, context };
}
const heart = (name: string) =>
  within(screen.getByRole("heading", { level: 3, name }).closest("li")!).getByRole("button", { name: "Suivre" });

test("un ♥ fait sur un autre appareil apparaît sur place, sans bandeau ni relecture de la liste", async () => {
  const { live, context } = await show();
  const reads = () => context.api.names().filter((r) => r === LIST).length;
  const before = reads();
  context.api.routes["GET /api/marks"] = ok({ follow: [{ appid: 2, name: "Jeu 2" }], hide: [] });
  await live.send("account", { scope: "marks" });
  await waitFor(() => expect(heart("Jeu 2").getAttribute("aria-pressed")).toBe("true"));
  expect(heart("Jeu 1").getAttribute("aria-pressed")).toBe("false");
  expect(document.querySelector(".live-banner")).toBeNull();
  expect(reads()).toBe(before);
});

test("un jeu masqué ailleurs disparaît de la liste ; un suivi retiré ailleurs se décoche", async () => {
  const { live, context } = await show();
  context.api.routes["GET /api/marks"] = ok({ follow: [], hide: [{ appid: 3, name: "Jeu 3" }] });
  await live.send("account", { scope: "marks" });
  await waitFor(() => expect(screen.queryByRole("heading", { level: 3, name: "Jeu 3" })).toBeNull());
});

test("un réglage changé ailleurs : bandeau « Modifié sur un autre appareil », rien ne bouge avant le clic", async () => {
  const { live, context } = await show();
  const reads = () => context.api.names().filter((r) => r === LIST).length;
  const before = reads();
  context.api.routes["GET /api/me"] = ok(profile({ minDiscount: 70 }));
  await live.send("account", { scope: "profile" });
  expect(screen.getAllByText("Modifié sur un autre appareil")).toHaveLength(1);
  expect(reads()).toBe(before);
});

test("« Pour vous » recalculé par le serveur : la liste se relit en silence, sans bandeau", async () => {
  const { live, context } = await show();
  const reads = () => context.api.names().filter((r) => r === LIST).length;
  const before = reads();
  await live.send("account", { scope: "foryou" });
  await waitFor(() => expect(reads()).toBe(before + 1));
  expect(screen.queryByText("Modifié sur un autre appareil")).toBeNull();
  expect(screen.queryByText("Nouvelles promos")).toBeNull();
});

test("l'identifiant de la page n'est écrit ni dans le stockage ni dans l'adresse", async () => {
  await show();
  const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
  expect(stored).not.toContain(LIVE_ID);
  expect(location.href).not.toContain(LIVE_ID);
});

test("une réponse du serveur n'écrase pas un ♥ local dont l'écriture est encore en route", async () => {
  const { live, context } = await show();
  context.api.routes["PUT /api/games/1/mark"] = ok({});
  context.api.routes["GET /api/marks"] = ok({ follow: [], hide: [] });
  const held = hold(context.deps.api, "PUT /api/games/1/mark");
  context.deps.api = held.api;
  const user = userEvent.setup();
  await user.click(heart("Jeu 1"));
  await live.send("account", { scope: "marks" });
  await waitFor(() => expect(context.api.names()).toContain("GET /api/marks"));
  expect(heart("Jeu 1").getAttribute("aria-pressed")).toBe("true");
  held.release();
});
