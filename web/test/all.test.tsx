import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { AllResponse, Game } from "../../server/src/api.ts";
import type { Api, ApiResult } from "../src/api/client.ts";
import { keysOf } from "./helpers/storage.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { expired, fail, offline, ok, type Answer } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const BASE = "GET /api/weeks/2026-11-30/all";
const url = (offset: number, { search = "", sort = "discount" } = {}) =>
  `${BASE}?search=${encodeURIComponent(search)}&sort=${sort}&offset=${offset}`;
const games = (from: number, count: number): Game[] =>
  Array.from({ length: count }, (_, i) => game({ appid: from + i, forYou: false }));
const page = (from: number, count: number, total: number): ApiResult<AllResponse> => ok({ total, games: games(from, count) });

const routes = (over: Record<string, Answer> = {}): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()), "GET /api/weeks/2026-11-30": ok(week()),
  [url(0)]: page(1, 50, 120), [url(50)]: page(51, 50, 120), [url(100)]: page(101, 20, 120), ...over,
});
const show = async (context: ReturnType<typeof appDeps>) => {
  const view = renderApp(context, "/?categorie=tout");
  await screen.findByRole("navigation", { name: "Catégories" });
  return view;
};
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const more = () => screen.queryByRole("button", { name: "Afficher plus" });
const allCalls = (context: ReturnType<typeof appDeps>) => context.api.names().filter((n) => n.startsWith(BASE));

test("la première page montre 50 jeux et le total", async () => {
  const context = appDeps(routes());
  await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(screen.getByText("Jeux : 120")).toBeTruthy();
  expect(names()[0]).toBe("Jeu 1");
  expect(screen.getByRole("link", { name: "Tout" }).getAttribute("aria-current")).toBe("page");
});

test("« Afficher plus » ajoute la page suivante, sans aucun nombre, et disparaît quand tout est affiché", async () => {
  const context = appDeps(routes());
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(more()!.textContent).toBe("Afficher plus");
  await user.click(more()!);
  await waitFor(() => expect(names()).toHaveLength(100));
  await user.click(more()!);
  await waitFor(() => expect(names()).toHaveLength(120));
  expect(more()).toBeNull();
  expect(new Set(names()).size).toBe(120);
  expect(allCalls(context)).toEqual([url(0), url(50), url(100)]);
});

test("une recherche repart de la première page après l'attente", async () => {
  const context = appDeps(routes({ [url(0, { search: "zel" })]: page(500, 2, 2) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.type(screen.getByRole("searchbox", { name: "Rechercher un jeu" }), "zel");
  // Pendant la frappe, aucune requête de plus.
  expect(allCalls(context)).toEqual([url(0)]);
  await waitFor(() => expect(names()).toEqual(["Jeu 500", "Jeu 501"]));
  expect(allCalls(context)).toEqual([url(0), url(0, { search: "zel" })]);
  expect(screen.getByText("Jeux : 2")).toBeTruthy();
  expect(more()).toBeNull();
});

test("le tri se fait côté serveur et repart de la première page", async () => {
  const context = appDeps(routes({ [url(0, { sort: "price" })]: page(300, 3, 3) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  const sort = screen.getByRole("combobox", { name: "Trier" }) as HTMLSelectElement;
  expect([...sort.options].map((o) => o.value)).toEqual(["discount", "price", "reviews", "name"]);
  await user.selectOptions(sort, "price");
  await waitFor(() => expect(names()).toEqual(["Jeu 300", "Jeu 301", "Jeu 302"]));
});

test("changer la remise appliquée recharge la liste", async () => {
  const context = appDeps(routes({
    "PATCH /api/me": ok(profile({ minDiscount: 70 })),
    "GET /api/weeks/2026-11-30": [ok(week()), ok({ ...week(), minDiscount: 70 })],
  }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.selectOptions(screen.getByRole("combobox", { name: "Remise" }), "70");
  await waitFor(() => expect(allCalls(context)).toEqual([url(0), url(0)]));
});

test("un état vide a son message", async () => {
  const context = appDeps(routes({ [url(0)]: ok({ total: 0, games: [] }) }));
  await show(context);
  expect(await screen.findByText("Aucun jeu ne correspond.")).toBeTruthy();
  expect(more()).toBeNull();
});

test("hors connexion : le message et aucun appel ; les autres catégories restent consultables", async () => {
  const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline });
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), "2026-12-01T04:00:00.000Z");
  context.deps.store.saveWeek(week(), "2026-12-01T04:00:00.000Z");
  const { user } = await show(context);
  expect(await screen.findByText("Cette liste demande une connexion.")).toBeTruthy();
  expect(allCalls(context)).toEqual([]);
  await user.click(within(screen.getByRole("navigation", { name: "Catégories" })).getByRole("link", { name: "Pour vous" }));
  expect(await screen.findByRole("heading", { name: "Jeu 10" })).toBeTruthy();
});

test("la réponse tardive d'une ancienne recherche est ignorée", async () => {
  const context = appDeps(routes({ [url(0, { search: "a" })]: page(700, 1, 1), [url(0, { search: "ab" })]: page(800, 1, 1) }));
  const inner = context.deps.api;
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => { releaseFirst = resolve; });
  context.deps.api = (async (method: string, address: string, body?: unknown) => {
    const result = await (inner as Api)(method as "GET", address, body);
    if (address === `/api/weeks/2026-11-30/all?search=a&sort=discount&offset=0`) await gate;
    return result;
  }) as Api;
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  const box = screen.getByRole("searchbox", { name: "Rechercher un jeu" });
  await user.type(box, "a");
  await waitFor(() => expect(allCalls(context)).toContain(url(0, { search: "a" })));
  await user.type(box, "b");
  await waitFor(() => expect(names()).toEqual(["Jeu 800"]));
  await act(async () => { releaseFirst(); await gate; });
  expect(names()).toEqual(["Jeu 800"]);
});

test("session expirée pendant « Afficher plus » : retour à la connexion", async () => {
  const context = appDeps(routes({ [url(50)]: expired }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(more()!);
  expect(await screen.findByRole("link", { name: /Steam/ })).toBeTruthy();
});

test("429 : le message de limite s'affiche et la liste déjà affichée reste", async () => {
  const context = appDeps(routes({ [url(50)]: fail("too_many_requests", 429) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(more()!);
  expect(await screen.findByText("Trop d'essais : attendez une minute.")).toBeTruthy();
  expect(names()).toHaveLength(50);
  expect(more()).toBeTruthy();
});

test("rien n'est écrit dans le stockage de l'appareil", async () => {
  const context = appDeps(routes());
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  const before = keysOf(context.storage);
  const snapshot = JSON.stringify(before.map((k) => context.storage.getItem(k)));
  await user.click(more()!);
  await waitFor(() => expect(names()).toHaveLength(100));
  expect(keysOf(context.storage)).toEqual(before);
  expect(JSON.stringify(before.map((k) => context.storage.getItem(k)))).toBe(snapshot);
  expect(snapshot).not.toContain("Jeu 60");
});

test("un jeu de « Tout » s'ouvre dans sa fiche", async () => {
  const context = appDeps(routes());
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(screen.getByRole("heading", { name: "Jeu 3" }));
  expect(location.search).toContain("jeu=3");
  expect((await screen.findAllByRole("heading", { name: "Jeu 3" })).length).toBeGreaterThan(1);
});
