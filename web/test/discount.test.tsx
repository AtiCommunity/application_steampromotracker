import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Game } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, page, profile, week, weeks } from "./helpers/data.ts";
import { expired, fail, hold, ok, offline, type Answer } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const WEEK = "GET /api/weeks/2026-11-30";
const GAMES: Game[] = [game({ appid: 1, discountPct: 55 }), game({ appid: 2, discountPct: 90 })];
const filtered = (minDiscount: number, games: Game[], hidden: number) =>
  ok(week("2026-11-30", games, { minDiscount, hidden }));
const LIST = (category: string, search = "") =>
  `GET /api/weeks/2026-11-30/games?category=${category}&search=${search}&${category === "all" ? "sort=discount&dir=desc" : "sort=recommended"}&offset=0`;
/** Le serveur filtre : après l'enregistrement, la semaine relue est la seconde réponse. */
const routes = (over: Record<string, Answer> = {}): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }), "GET /api/weeks": ok(weeks()),
  [WEEK]: [filtered(50, GAMES, 0), filtered(75, [GAMES[1]!], 1)],
  [LIST("forYou")]: [ok(page(GAMES)), ok(page([GAMES[1]!]))],
  "PATCH /api/me": ok(profile({ minDiscount: 75 })), ...over,
});
async function show(url = "/", over: Record<string, Answer> = {}) {
  const context = appDeps(routes(over));
  const view = renderApp(context, url);
  // L'accueil a la remise dans son en-tête (une liste), les listes dans leur panneau de filtres (des paliers).
  await waitFor(() => expect(screen.queryByRole("combobox", { name: "Remise" }) ?? screen.queryByRole("button", { name: /\d % et plus$/, pressed: true })).toBeTruthy());
  return { ...context, ...view };
}
const step = (min: number) => screen.getByRole("button", { name: `${min} % et plus` }) as HTMLButtonElement;
const filter = () => screen.getByRole("combobox", { name: "Remise" }) as HTMLSelectElement;
const shows = (appid: number) => screen.queryAllByRole("heading", { level: 3, name: `Jeu ${appid}` }).length > 0;
const patches = (context: Awaited<ReturnType<typeof show>>) =>
  context.api.calls.filter((c) => c.route === "PATCH /api/me").map((c) => c.body);

test("/ : choisir une remise l'enregistre sur le compte et recharge la liste", async () => {
  const context = await show("/");
  expect(filter().value).toBe("50");
  expect([...filter().options].map((o) => o.textContent!.replace(/\s/g, " "))).toEqual(
    ["1 % et plus", "10 % et plus", "25 % et plus", "50 % et plus", "60 % et plus", "70 % et plus", "75 % et plus", "80 % et plus", "90 % et plus", "100 % et plus"]);
  await waitFor(() => expect(shows(1)).toBe(true));
  const select = filter();
  select.focus();
  await context.user.selectOptions(select, "75");
  await waitFor(() => expect(shows(1)).toBe(false));
  expect(shows(2)).toBe(true);
  expect(patches(context)).toEqual([{ minDiscount: 75 }]);
  expect(context.deps.store.profile()?.minDiscount).toBe(75);
  // Le même élément : le clavier ne perd pas sa place.
  expect(filter()).toBe(select);
  expect(filter().value).toBe("75");
});

test("/?categorie=pour-vous : choisir un palier l'enregistre sur le compte et recharge la liste", async () => {
  const context = await show("/?categorie=pour-vous");
  expect(step(50).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(shows(1)).toBe(true));
  await context.user.click(step(75));
  await waitFor(() => expect(shows(1)).toBe(false));
  expect(shows(2)).toBe(true);
  expect(patches(context)).toEqual([{ minDiscount: 75 }]);
  expect(context.deps.store.profile()?.minDiscount).toBe(75);
  expect(step(75).getAttribute("aria-pressed")).toBe("true");
});

test("une valeur déjà enregistrée hors des paliers reste proposée et choisie", async () => {
  await show("/", { [WEEK]: filtered(65, GAMES, 1) });
  expect(filter().value).toBe("65");
  expect([...filter().options].map((o) => o.value)).toEqual(["1", "10", "25", "50", "60", "65", "70", "75", "80", "90", "100"]);
});

test("le filtre montre la valeur appliquée à la liste, même si le profil de l'appareil est en retard", async () => {
  await show("/", { [WEEK]: filtered(80, [GAMES[1]!], 1) });
  expect(filter().value).toBe("80");
});

test("pendant l'enregistrement, le filtre est inactif et un second choix est ignoré", async () => {
  const context = appDeps(routes());
  const held = hold(context.deps.api, "PATCH /api/me");
  context.deps.api = held.api;
  const { user } = renderApp(context, "/");
  await screen.findByRole("combobox", { name: "Remise" });
  await user.selectOptions(filter(), "75");
  expect(filter().getAttribute("aria-disabled")).toBe("true");
  expect(filter().value).toBe("75");
  await user.selectOptions(filter(), "90");
  held.release();
  await waitFor(() => expect(filter().getAttribute("aria-disabled")).toBe("false"));
  expect(context.api.calls.filter((c) => c.route === "PATCH /api/me")).toHaveLength(1);
});

test("échec : l'ancienne valeur reste et l'erreur s'affiche", async () => {
  const context = await show("/", { "PATCH /api/me": fail("internal", 500) });
  await context.user.selectOptions(filter(), "75");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(filter().value).toBe("50");
  expect(shows(1)).toBe(true);
});

test("session expirée : retour à l'écran de connexion", async () => {
  const context = await show("/", { "PATCH /api/me": expired });
  await context.user.selectOptions(filter(), "75");
  expect(await screen.findByText(/session est terminée/)).toBeTruthy();
});

test("hors connexion : le filtre est inactif", async () => {
  const context = appDeps(routes());
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), "2026-12-01T05:00:00.000Z");
  context.deps.store.saveWeek(week("2026-11-30", GAMES), "2026-12-01T05:00:00.000Z");
  Object.assign(context.api.routes, { "GET /api/me": offline, "GET /api/weeks": offline, [WEEK]: offline });
  renderApp(context, "/");
  await waitFor(() => expect(filter().disabled).toBe(true));
});

test.each(["/", "/?categorie=pour-vous"])("%s : tout masqué, la liste le dit et le filtre permet de baisser", async (url) => {
  const context = await show(url, {
    [WEEK]: [filtered(90, [], 2), filtered(50, GAMES, 0)], [LIST("forYou")]: [ok(page([])), ok(page(GAMES))],
    "PATCH /api/me": ok(profile({ minDiscount: 50 })),
  });
  expect(screen.getByText("Aucun jeu de cette semaine n'atteint une remise de 90 %.")).toBeTruthy();
  expect(screen.queryByText("Aucun jeu cette semaine.")).toBeNull();
  expect(screen.queryByRole("link", { name: /remise minimale/ })).toBeNull();
  if (url === "/") {
    const select = filter();
    await context.user.selectOptions(select, "50");
    await waitFor(() => expect(shows(1)).toBe(true));
    expect(filter()).toBe(select);
  } else {
    await context.user.click(step(50));
    await waitFor(() => expect(shows(1)).toBe(true));
    expect(step(50).getAttribute("aria-pressed")).toBe("true");
  }
});

test("catégorie vidée par le filtre : le message le dit, et le filtre garde sa place", async () => {
  const news = game({ appid: 3, isNew: true, discountPct: 55 });
  const context = await show("/?categorie=nouveautes", {
    [WEEK]: [filtered(50, [news, GAMES[1]!], 0), filtered(75, [GAMES[1]!], 1)],
    [LIST("news")]: [ok(page([news])), ok(page([]))],
  });
  await context.user.click(step(75));
  expect(await screen.findByText("Aucune nouveauté cette semaine.")).toBeTruthy();
  expect(screen.getByText("Le filtre de remise masque des jeux de cette semaine.")).toBeTruthy();
  expect(step(75).getAttribute("aria-pressed")).toBe("true");
});

test("une recherche sans résultat n'enregistre aucune remise et rappelle que le filtre masque des jeux", async () => {
  const context = await show("/?categorie=pour-vous", {
    [WEEK]: filtered(75, [GAMES[1]!], 1), [LIST("forYou")]: ok(page([GAMES[1]!])), [LIST("forYou", "absent")]: ok(page([])),
  });
  await context.user.type(screen.getByRole("searchbox", { name: "Rechercher un jeu" }), "absent");
  expect(await screen.findByText("Aucun jeu ne correspond.")).toBeTruthy();
  expect(screen.getByText("Le filtre de remise masque des jeux de cette semaine.")).toBeTruthy();
  expect(step(75).getAttribute("aria-pressed")).toBe("true");
  expect(patches(context)).toEqual([]);
});

test("une semaine vraiment vide n'a pas de filtre", async () => {
  renderApp(appDeps(routes({ [WEEK]: filtered(75, [], 0) })), "/");
  expect(await screen.findByText("Aucun jeu cette semaine.")).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: "Remise" })).toBeNull();
});

test.each([
  [75, "Nombres filtrés : remise de 75 % et plus."],
  [50, null],
])("historique avec un filtre à %i %%", async (minDiscount, line) => {
  // La valeur du serveur l'emporte sur le profil gardé par l'appareil.
  renderApp(appDeps(routes({ "GET /api/weeks": ok(weeks({ minDiscount })) })), "/historique");
  await screen.findByRole("link", { name: /Semaine du 30 novembre/ });
  const text = within(screen.getByRole("main")).queryByText(/Nombres filtrés/)?.textContent?.replace(/\s/g, " ");
  expect(text ?? null).toBe(line);
});

test("les paramètres n'ont plus de champ de remise", async () => {
  renderApp(appDeps(routes()), "/parametres");
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  expect(screen.queryByRole("spinbutton")).toBeNull();
  expect(screen.queryByRole("button", { name: "Enregistrer la remise" })).toBeNull();
  expect(screen.queryByText(/La remise minimale se règle directement dans les listes/)).toBeNull();
});
