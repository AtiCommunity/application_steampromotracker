import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Category } from "../src/data/categories.ts";
import type { Game, ListResponse } from "../../server/src/api.ts";
import type { Api, ApiResult } from "../src/api/client.ts";
import { go } from "../src/router.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, page, profile, week, weeks } from "./helpers/data.ts";
import { expired, fail, offline, ok, type Answer } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const SLUGS: Record<Category, string> = {
  forYou: "pour-vous", topRated: "mieux-notes", discounts: "remises", news: "nouveautes", ending: "derniers-moments", gifts: "a-offrir", all: "tout", followed: "suivis", wishlist: "mes-envies",
};
const ADDRESS = "/api/weeks/2026-11-30/games";
const url = (offset = 0, { category = "all", search = "", letter = "", sort = "", dir = "", tags = "", maxPrice = 0 }: { category?: string; search?: string; letter?: string; sort?: string; dir?: string; tags?: string; maxPrice?: number } = {}) => {
  const fixed = category === "all";
  sort ||= fixed ? "discount" : "recommended"; if (!dir && fixed && sort === "discount") dir = "desc";
  return `GET ${ADDRESS}?${new URLSearchParams({ category, search, ...(letter ? { letter } : {}), sort, ...(dir ? { dir } : {}),
    ...(tags ? { tags } : {}), ...(maxPrice ? { maxPrice: String(maxPrice) } : {}), offset: String(offset) })}`;
};
const games = (from: number, count: number, over: Partial<Game> = {}): Game[] =>
  Array.from({ length: count }, (_, i) => game({ appid: from + i, ...over }));
const results = (from: number, count: number, total: number): ApiResult<ListResponse> => ok(page(games(from, count), total));

const routes = (over: Record<string, Answer> = {}): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()), "GET /api/weeks/2026-11-30": ok(week()),
  [url()]: results(1, 50, 120), [url(50)]: results(51, 50, 120), [url(100)]: results(101, 20, 120), ...over,
});
const show = async (context: ReturnType<typeof appDeps>, category: Category = "all") => {
  const view = renderApp(context, `/?categorie=${SLUGS[category]}`);
  await screen.findByRole("navigation", { name: "Catégories" });
  return view;
};
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const pagination = () => screen.queryByRole("navigation", { name: "Pages" });
const next = () => screen.getByRole("button", { name: "Suivant" }) as HTMLButtonElement;
const previous = () => screen.getByRole("button", { name: "Précédent" }) as HTMLButtonElement;
const goTo = (n: number) => screen.getByRole("button", { name: `Page ${n}` });
const letterKey = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const calls = (context: ReturnType<typeof appDeps>) => context.api.names().filter((n) => n.startsWith(`GET ${ADDRESS}`));
/** Les rubriques ne sont plus des onglets : on les ouvre par leur adresse, comme le fait « Tout voir ». */
const open = (category: Category) => act(async () => { go({ name: "week", weekStart: null, category, game: null }); });
const search = () => screen.getByRole("searchbox", { name: "Rechercher un jeu" }) as HTMLInputElement;
const sortBox = () => screen.getByRole("combobox", { name: "Trier" }) as HTMLSelectElement;
const SAVED_AT = "2026-12-01T04:00:00.000Z";

test.each(Object.entries(SLUGS) as [Category, string][])(
  "l'onglet %s lit sa catégorie, 50 jeux et le total, dans l'ordre de la catégorie", async (category, slug) => {
    const context = appDeps(routes({ [url(0, { category })]: results(1, 50, 120) }));
    await show(context, category);
    await waitFor(() => expect(names()).toHaveLength(50));
    expect(calls(context)).toEqual([url(0, { category })]);
    expect(screen.getByText("Jeux : 120")).toBeTruthy();
    expect(location.search).toBe(`?categorie=${slug}`);
    // « Tout » n'a que des tris fixes ; seule une rubrique garde son propre ordre.
    const statics = ["discount", "price", "reviews", "remaining", "added", "name"];
    expect(sortBox().options[sortBox().selectedIndex]!.textContent).toBe(category === "all" ? "Remise" : "Ordre de la rubrique");
    expect([...sortBox().options].map((o) => o.value)).toEqual(category === "all" ? statics : ["recommended", ...statics]);
  });

test("la pagination change de page : 50 jeux à la fois, remplacés et non ajoutés, sans bouton « Afficher plus »", async () => {
  const context = appDeps(routes());
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(screen.queryByRole("button", { name: "Afficher plus" })).toBeNull();
  expect(screen.getByText("Page 1 sur 3")).toBeTruthy();
  expect(previous().disabled).toBe(true);
  expect(goTo(1).getAttribute("aria-current")).toBe("page");
  await user.click(next());
  await waitFor(() => expect(names()[0]).toBe("Jeu 51"));
  expect(names()).toHaveLength(50);
  expect(goTo(2).getAttribute("aria-current")).toBe("page");
  await user.click(goTo(3));
  await waitFor(() => expect(names()).toHaveLength(20));
  expect(names()[0]).toBe("Jeu 101");
  expect(next().disabled).toBe(true);
  await user.click(previous());
  await waitFor(() => expect(names()[0]).toBe("Jeu 51"));
  expect(calls(context)).toEqual([url(0), url(50), url(100), url(50)]);
});

test("une liste qui tient sur une page n'a pas de pagination", async () => {
  const context = appDeps(routes({ [url()]: results(1, 50, 50) }));
  await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(pagination()).toBeNull();
});

test("l'alphabet : une lettre filtre sur la première lettre et repart de la première page ; un second clic la retire", async () => {
  const context = appDeps(routes({
    [url(0, { letter: "B" })]: results(700, 3, 3),
  }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(letterKey("Tous").getAttribute("aria-pressed")).toBe("true");
  expect(["0-9", "A", "Z", "#"].every((name) => letterKey(name))).toBe(true);
  await user.click(next());
  await waitFor(() => expect(names()[0]).toBe("Jeu 51"));
  await user.click(letterKey("B"));
  await waitFor(() => expect(names()).toEqual(["Jeu 700", "Jeu 701", "Jeu 702"]));
  expect(letterKey("B").getAttribute("aria-pressed")).toBe("true");
  expect(letterKey("Tous").getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText("Jeux : 3")).toBeTruthy();
  expect(pagination()).toBeNull();
  await user.click(letterKey("B"));
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(names()[0]).toBe("Jeu 1");
  expect(letterKey("Tous").getAttribute("aria-pressed")).toBe("true");
  expect(calls(context)).toEqual([url(0), url(50), url(0, { letter: "B" }), url(0)]);
});

test("une lettre se combine avec la recherche ; elle n'écrase pas la liste gardée", async () => {
  const context = appDeps(routes({ [url(0, { letter: "0-9" })]: results(900, 2, 2),
    [url(0, { letter: "0-9", search: "ab" })]: results(950, 1, 1) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(letterKey("0-9"));
  await waitFor(() => expect(names()).toEqual(["Jeu 900", "Jeu 901"]));
  await user.type(search(), "ab");
  await waitFor(() => expect(names()).toEqual(["Jeu 950"]));
  expect(context.deps.store.list("2026-11-30", "all")!.data.pages).toHaveLength(1);
  expect(context.deps.store.list("2026-11-30", "all")!.data.pages[0]!.games).toHaveLength(50);
});

test("changer d'onglet remet la lettre à « Tous »", async () => {
  const context = appDeps(routes({ [url(0, { letter: "C" })]: results(700, 1, 1), [url(0, { category: "forYou" })]: results(1, 3, 3) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(letterKey("C"));
  await waitFor(() => expect(names()).toEqual(["Jeu 700"]));
  await open("forYou");
  await waitFor(() => expect(names()).toEqual(["Jeu 1", "Jeu 2", "Jeu 3"]));
  expect(letterKey("Tous").getAttribute("aria-pressed")).toBe("true");
});

test("une ligne : nom, deux prix, remise ; en « Mieux notés », la place et le nombre d'avis", async () => {
  const rated = [game({ appid: 2, reviewPercent: 98, reviewCount: 12_500, discountPct: 60 }), game({ appid: 1, isNew: true })];
  const context = appDeps(routes({ [url(0, { category: "topRated" })]: ok(page(rated)) }));
  await show(context, "topRated");
  const [first, second] = await screen.findAllByRole("listitem");
  expect(first!.querySelector(".row-position")!.textContent).toBe("1");
  expect(second!.querySelector(".row-position")!.textContent).toBe("2");
  expect(first!.textContent).toContain("98 % d'avis positifs");
  expect(first!.querySelector(".row-count")!.textContent!.replace(/\s/g, " ")).toBe("12 500 avis");
  expect(first!.textContent).toContain("-60 %");
  expect(within(second!).getByText("Nouveau")).toBeTruthy();
});

test("en « Mieux notés », le rang suit la page : la page 2 commence à 51", async () => {
  const context = appDeps(routes({
    [url(0, { category: "topRated" })]: results(1, 50, 120), [url(50, { category: "topRated" })]: results(51, 50, 120),
  }));
  const { user } = await show(context, "topRated");
  await screen.findByRole("heading", { name: "Jeu 1" });
  expect(document.querySelector(".row-position")!.textContent).toBe("1");
  await user.click(next());
  await screen.findByRole("heading", { name: "Jeu 51" });
  const ranks = [...document.querySelectorAll(".row-position")].map((e) => e.textContent);
  expect(ranks[0]).toBe("51");
  expect(ranks.at(-1)).toBe("100");
});

test("en « Mieux notés », plus de numéro dès qu'une recherche ou un tri change l'ordre", async () => {
  const context = appDeps(routes({
    [url(0, { category: "topRated" })]: ok(page(games(1, 3))),
    [url(0, { category: "topRated", sort: "price", dir: "asc" })]: ok(page(games(1, 3))),
  }));
  const { user } = await show(context, "topRated");
  await screen.findByRole("heading", { name: "Jeu 1" });
  expect(document.querySelectorAll(".row-position")).toHaveLength(3);
  await user.selectOptions(sortBox(), "price");
  await waitFor(() => expect(calls(context)).toContain(url(0, { category: "topRated", sort: "price", dir: "asc" })));
  await waitFor(() => expect(document.querySelectorAll(".row-position")).toHaveLength(0));
});

test("une recherche repart de la première page après l'attente, dans la catégorie ouverte", async () => {
  const context = appDeps(routes({ [url(0, { category: "discounts", search: "zel" })]: results(500, 2, 2),
    [url(0, { category: "discounts" })]: results(1, 50, 120) }));
  const { user } = await show(context, "discounts");
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.type(search(), "zel");
  // Pendant la frappe, aucune requête de plus.
  expect(calls(context)).toEqual([url(0, { category: "discounts" })]);
  await waitFor(() => expect(names()).toEqual(["Jeu 500", "Jeu 501"]));
  expect(calls(context)).toEqual([url(0, { category: "discounts" }), url(0, { category: "discounts", search: "zel" })]);
  expect(screen.getByText("Jeux : 2")).toBeTruthy();
  expect(pagination()).toBeNull();
});

test("recherche et tri repartent à zéro d'un onglet à l'autre", async () => {
  const context = appDeps(routes({ [url(0, { category: "discounts", search: "a" })]: results(500, 1, 1),
    [url(0, { category: "discounts" })]: results(1, 3, 3), [url(0, { category: "forYou" })]: results(1, 3, 3) }));
  const { user } = await show(context, "discounts");
  await screen.findByRole("heading", { name: "Jeu 1" });
  await user.type(search(), "a");
  await screen.findByRole("heading", { name: "Jeu 500" });
  await open("forYou");
  await screen.findByRole("heading", { name: "Jeu 1" });
  expect(search().value).toBe("");
  expect(sortBox().value).toBe("recommended");
});

test("le sens du tri se choisit ; chaque tri prend d'abord le sien", async () => {
  const context = appDeps(routes({
    [url(0, { sort: "price", dir: "asc" })]: results(300, 3, 3),
    [url(0, { sort: "price", dir: "desc" })]: results(400, 3, 3),
  }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  const direction = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  // Le tri de départ de « Tout » est la remise, la plus forte d'abord.
  expect(direction("Décroissant").getAttribute("aria-pressed")).toBe("true");
  await user.selectOptions(sortBox(), "price");
  await waitFor(() => expect(names()).toEqual(["Jeu 300", "Jeu 301", "Jeu 302"]));
  expect(direction("Croissant").disabled).toBe(false);
  expect(direction("Croissant").getAttribute("aria-pressed")).toBe("true");
  await user.click(direction("Décroissant"));
  await waitFor(() => expect(names()).toEqual(["Jeu 400", "Jeu 401", "Jeu 402"]));
});

test("le tri se fait côté serveur et repart de la première page", async () => {
  const context = appDeps(routes({ [url(0, { sort: "price", dir: "asc" })]: results(300, 3, 3) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.selectOptions(sortBox(), "price");
  await waitFor(() => expect(names()).toEqual(["Jeu 300", "Jeu 301", "Jeu 302"]));
});

test("changer la remise appliquée recharge la liste", async () => {
  const context = appDeps(routes({
    "PATCH /api/me": ok(profile({ minDiscount: 70 })),
    "GET /api/weeks/2026-11-30": [ok(week()), ok(week("2026-11-30", undefined, { minDiscount: 70 }))],
  }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(screen.getByRole("button", { name: "70 % et plus" }));
  await waitFor(() => expect(calls(context)).toEqual([url(0), url(0)]));
});

test.each([
  ["news", "Aucune nouveauté cette semaine."],
  ["gifts", "Aucun de vos jeux n'est en promo cette semaine."],
  ["topRated", "Aucun jeu ne remplit les critères de cette catégorie cette semaine."],
  ["discounts", "Aucun jeu ne remplit les critères de cette catégorie cette semaine."],
] as [Category, string][])("la catégorie vide %s dit pourquoi", async (category, text) => {
  const context = appDeps(routes({ [url(0, { category })]: ok(page([])) }));
  await show(context, category);
  expect(await screen.findByText(text)).toBeTruthy();
  expect(pagination()).toBeNull();
});

test.each([
  ["private", "Votre liste de souhaits est privée ou vide : rendez-la publique sur Steam."],
  ["none", "Pas encore lue."],
  ["ok", "Aucun jeu de votre liste n'est en promo cette semaine."],
  ["stale", "Aucun jeu de votre liste n'est en promo cette semaine."],
] as const)("« Ma liste de souhaits Steam en promo » vide, liste de souhaits %s : le message dit pourquoi", async (wishlistState, text) => {
  const context = appDeps(routes({
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", undefined, { wishlistState })),
    [url(0, { category: "wishlist" })]: ok(page([])),
  }));
  await show(context, "wishlist");
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.getAllByText(/souhaits|lue\.|votre liste/i).filter((el) => el.tagName !== "H2")).toHaveLength(1);
  expect(pagination()).toBeNull();
});

test("« Ma liste de souhaits Steam en promo » avec des jeux : la liste, sans message d'état vide ; l'onglet existe", async () => {
  const context = appDeps(routes({
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", undefined, { wishlistState: "private" })),
    [url(0, { category: "wishlist" })]: ok(page([game({ appid: 7 })])),
  }));
  await show(context, "wishlist");
  expect(await screen.findByRole("heading", { level: 3, name: "Jeu 7" })).toBeTruthy();
  expect(screen.queryByText(/privée/)).toBeNull();
  expect(screen.getByRole("heading", { level: 2, name: "Ma liste de souhaits Steam en promo" })).toBeTruthy();
});

test("une recherche sans résultat le dit ; la remise masquant des jeux est signalée", async () => {
  const context = appDeps(routes({
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", undefined, { hidden: 4 })),
    [url(0, { search: "zzz" })]: ok(page([])), [url()]: ok(page([])),
  }));
  const { user } = await show(context);
  expect(await screen.findByText("Le filtre de remise masque des jeux de cette semaine.")).toBeTruthy();
  await user.type(search(), "zzz");
  expect(await screen.findByText("Aucun jeu ne correspond.")).toBeTruthy();
});

test("une semaine dont la remise masque tous les jeux : le message de remise", async () => {
  const context = appDeps(routes({
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [], { total: 0, hidden: 3 })), [url()]: ok(page([])),
  }));
  await show(context);
  expect(await screen.findByText("Aucun jeu de cette semaine n'atteint une remise de 50 %.")).toBeTruthy();
});

test("la réponse tardive d'une ancienne recherche est ignorée", async () => {
  const context = appDeps(routes({ [url(0, { search: "a" })]: results(700, 1, 1), [url(0, { search: "ab" })]: results(800, 1, 1) }));
  const inner = context.deps.api;
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => { releaseFirst = resolve; });
  context.deps.api = (async (method: string, address: string, body?: unknown) => {
    const result = await (inner as Api)(method as "GET", address, body);
    if (address === `${ADDRESS}?category=all&search=a&sort=discount&dir=desc&offset=0`) await gate;
    return result;
  }) as Api;
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.type(search(), "a");
  await waitFor(() => expect(calls(context)).toContain(url(0, { search: "a" })));
  await user.type(search(), "b");
  await waitFor(() => expect(names()).toEqual(["Jeu 800"]));
  await act(async () => { releaseFirst(); await gate; });
  expect(names()).toEqual(["Jeu 800"]);
});

test("session expirée en changeant de page : retour à la connexion", async () => {
  const context = appDeps(routes({ [url(50)]: expired }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(next());
  expect((await screen.findAllByRole("link", { name: /Steam/ })).length).toBeGreaterThan(0);
});

test("429 : le message de limite s'affiche et la liste déjà affichée reste", async () => {
  const context = appDeps(routes({ [url(50)]: fail("too_many_requests", 429) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(next());
  expect(await screen.findByText("Trop d'essais : attendez une minute.")).toBeTruthy();
  expect(names()[0]).toBe("Jeu 1");
  expect(pagination()).toBeTruthy();
});

test("la connexion se perd en changeant de page : l'erreur s'affiche, la page affichée reste", async () => {
  const context = appDeps(routes({ [url(50)]: offline }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(next());
  expect(await screen.findByText("Pas de connexion au réseau.")).toBeTruthy();
  expect(names()[0]).toBe("Jeu 1");
  expect(pagination()).toBeTruthy();
});

// --- Hors connexion : ce qui était affiché est gardé sur l'appareil ---

const keep = (context: ReturnType<typeof appDeps>, category: Category, shown: Game[], total: number, minDiscount = 50) => {
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), SAVED_AT);
  context.deps.store.saveWeek(week(), SAVED_AT);
  const pages = Array.from({ length: Math.ceil(shown.length / 50) }, (_, i) => ({ page: i + 1, games: shown.slice(i * 50, i * 50 + 50) }));
  context.deps.store.saveList("2026-11-30", category, { minDiscount, total, pages }, SAVED_AT);
};
const offlineRoutes = { "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline };

test("chaque page lue est gardée sur l'appareil, avec son numéro", async () => {
  const context = appDeps(routes({ [url(0, { category: "forYou" })]: results(1, 50, 120),
    [url(50, { category: "forYou" })]: results(51, 50, 120) }));
  const { user } = await show(context, "forYou");
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(next());
  await waitFor(() => expect(names()[0]).toBe("Jeu 51"));
  const kept = context.deps.store.list("2026-11-30", "forYou");
  expect(kept!.data.pages.map((p) => [p.page, p.games.length])).toEqual([[1, 50], [2, 50]]);
  expect([kept!.data.total, kept!.data.minDiscount, kept!.savedAt]).toEqual([120, 50, "2026-12-01T10:00:00.000Z"]);
});

test("une recherche ou un tri n'écrasent pas la liste gardée", async () => {
  const context = appDeps(routes({ [url(0, { search: "zel" })]: results(500, 2, 2) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.type(search(), "zel");
  await waitFor(() => expect(names()).toEqual(["Jeu 500", "Jeu 501"]));
  expect(context.deps.store.list("2026-11-30", "all")!.data.pages[0]!.games).toHaveLength(50);
});

test("hors connexion : la page gardée s'affiche, sans appel ; une page non gardée renvoie une erreur", async () => {
  const context = appDeps(offlineRoutes);
  keep(context, "discounts", games(1, 50), 300);
  const { user } = await show(context, "discounts");
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(screen.getByText(/Jeux : 300/)).toBeTruthy();
  expect(screen.getByText(/Données enregistrées sur cet appareil/)).toBeTruthy();
  expect(calls(context)).toEqual([]);
  expect(search().disabled).toBe(true);
  expect(sortBox().disabled).toBe(true);
  expect(letterKey("B").disabled).toBe(true);
  await user.click(next());
  expect(await screen.findByText("Pas de connexion au réseau.")).toBeTruthy();
  expect(names()[0]).toBe("Jeu 1");
  expect(calls(context)).toEqual([]);
});

test("hors connexion : une page déjà lue se rouvre", async () => {
  const context = appDeps(offlineRoutes);
  keep(context, "discounts", games(1, 80), 300);
  const { user } = await show(context, "discounts");
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(next());
  await waitFor(() => expect(names()).toHaveLength(30));
  expect(names()[0]).toBe("Jeu 51");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(calls(context)).toEqual([]);
});

test("hors connexion : une liste qui tenait sur une page n'a pas de pagination", async () => {
  const context = appDeps(offlineRoutes);
  keep(context, "news", games(1, 4), 4);
  await show(context, "news");
  await waitFor(() => expect(names()).toHaveLength(4));
  expect(pagination()).toBeNull();
});

test("hors connexion : une catégorie jamais ouverte le dit ; les autres restent consultables", async () => {
  const context = appDeps(offlineRoutes);
  keep(context, "forYou", games(1, 3), 3);
  const { user } = await show(context, "topRated");
  expect(await screen.findByText("Pas de connexion : cette liste n'a pas été gardée sur cet appareil.")).toBeTruthy();
  expect(calls(context)).toEqual([]);
  await open("forYou");
  await waitFor(() => expect(names()).toEqual(["Jeu 1", "Jeu 2", "Jeu 3"]));
});

test("hors connexion : une copie faite avec une autre remise n'est pas montrée", async () => {
  const context = appDeps(offlineRoutes);
  keep(context, "forYou", games(1, 3), 3, 80);
  await show(context, "forYou");
  expect(await screen.findByText("Pas de connexion : cette liste n'a pas été gardée sur cet appareil.")).toBeTruthy();
  expect(names()).toEqual([]);
});

test("le serveur injoignable à l'ouverture : la copie gardée est montrée, changer de page relit depuis le début", async () => {
  const context = appDeps(routes({ [url()]: [fail("unreachable", 0), results(1, 50, 120)] }));
  keep(context, "all", games(1000, 50), 120);
  const { user } = await show(context);
  await waitFor(() => expect(names()[0]).toBe("Jeu 1000"));
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(next());
  await waitFor(() => expect(names()[0]).toBe("Jeu 1"));
  expect(calls(context)).toEqual([url(), url()]);
});

test("une liste gardée d'un autre compte n'est jamais montrée", async () => {
  const context = appDeps({ ...offlineRoutes, "GET /api/me": ok(profile({ steamid: "76561190000000002" })) });
  keep(context, "forYou", games(1, 3), 3);
  await show(context, "forYou");
  await waitFor(() => expect(screen.queryByText("Chargement…")).toBeNull());
  expect(names()).toEqual([]);
});

// --- Fiche, aperçu et étiquettes ---

test("un jeu de la liste s'ouvre dans sa fiche", async () => {
  const context = appDeps(routes());
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(screen.getByRole("heading", { name: "Jeu 3" }));
  expect(location.search).toContain("jeu=3");
  expect((await screen.findAllByRole("heading", { name: "Jeu 3" })).length).toBeGreaterThan(1);
});

test("ouvrir puis fermer une fiche garde la recherche", async () => {
  const context = appDeps(routes({ [url(0, { search: "jeu 3" })]: results(3, 1, 1) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.type(search(), "jeu 3");
  await waitFor(() => expect(names()).toEqual(["Jeu 3"]));
  await user.click(document.querySelector<HTMLElement>("a[data-appid='3']")!);
  expect(location.search).toBe("?categorie=tout&jeu=3&pays=FR&langue=fr");
  expect(search().value).toBe("jeu 3");
});

test("un jeu à offrir s'ouvre par son adresse", async () => {
  const context = appDeps(routes({ [url(0, { category: "gifts" })]: ok(page([game({ appid: 7 })])) }));
  renderApp(context, "/?categorie=a-offrir&jeu=7");
  expect((await screen.findAllByRole("heading", { name: "Jeu 7" })).length).toBeGreaterThan(1);
  expect(location.search).toContain("jeu=7");
});

const NO_TASTE = "Pas assez de temps de jeu pour deviner vos goûts : cette liste suit les avis.";

test.each([
  ["forYou", false, true], ["forYou", true, false], ["topRated", false, false],
] as [Category, boolean, boolean][])("le message des goûts : %s, goûts %s → affiché %s", async (category, taste, shown) => {
  const context = appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week("2026-11-30", undefined, { taste })),
    [url(0, { category })]: ok(page(games(1, 2))) }));
  await show(context, category);
  await screen.findByRole("heading", { name: "Jeu 1" });
  expect(!!screen.queryByText(NO_TASTE)).toBe(shown);
});

test("une ligne de liste ne montre que les 5 étiquettes les plus votées ; la fiche les montre aussi, le « + » déplie", async () => {
  const tags = ["A", "B", "C", "D", "E", "F", "G"];
  const context = appDeps(routes({ [url(0, { category: "forYou" })]: ok(page([game({ appid: 1, tags })])) }));
  const { user } = await show(context, "forYou");
  await screen.findByRole("heading", { name: "Jeu 1" });
  const shownTags = () => screen.getAllByRole("list", { name: "Étiquettes" }).map((l) => within(l).getAllByRole("listitem").length);
  expect(shownTags()).toEqual([5]);
  await user.click(screen.getByRole("heading", { name: "Jeu 1" }));
  await waitFor(() => expect(shownTags()).toContain(6));
  await user.click(screen.getByRole("button", { name: "Voir les autres étiquettes" }));
  expect(shownTags()).toContain(8);
});

test("chaque ligne de liste montre les étiquettes du jeu", async () => {
  const context = appDeps(routes({ [url(0, { category: "forYou" })]:
    ok(page([game({ appid: 1, tags: ["Roguelike", "Action", "Pixel Art"] }), game({ appid: 2 })])) }));
  await show(context, "forYou");
  const list = await screen.findByRole("list", { name: "Étiquettes" });
  expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Roguelike", "Action", "Pixel Art"]);
  expect(screen.getAllByRole("list", { name: "Étiquettes" })).toHaveLength(1);
});

/** Simule la largeur de la fenêtre. */
function width(pixels: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query, matches: pixels >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity) || pixels <= Number(/max-width: ([\d.]+)px/.exec(query)?.[1] ?? -1),
    addEventListener() {}, removeEventListener() {},
  }));
}
const preview = () => screen.queryByRole("complementary", { name: "Aperçu du jeu" });
const previewed = () => within(preview()!).getByRole("heading", { level: 2 }).textContent;
const link = (appid: number) => document.querySelector<HTMLAnchorElement>(`a[data-appid="${appid}"]`)!;

test("grand écran : le premier jeu en aperçu sans toucher à l'adresse, puis le jeu choisi sans nouvelle entrée", async () => {
  width(1440);
  const context = appDeps(routes({ [url(0, { category: "discounts" })]: ok(page(games(1, 3))) }));
  const { user } = await show(context, "discounts");
  await screen.findByRole("heading", { name: "Jeu 1", level: 3 });
  expect(previewed()).toBe("Jeu 1");
  expect(link(1).getAttribute("aria-current")).toBe("true");
  expect(location.search).toBe("?categorie=remises");
  expect(within(preview()!).queryByRole("button", { name: "Fermer" })).toBeNull();
  const length = history.length;
  await user.click(link(2));
  expect(previewed()).toBe("Jeu 2");
  expect(location.search).toBe("?categorie=remises&jeu=2&pays=FR&langue=fr");
  expect(history.length).toBe(length);
  expect(document.querySelector(".sheet")).toBeNull();
});

test("grand écran : un jeu absent de la liste laisse la place au premier ; liste vide, pas d'aperçu", async () => {
  width(1440);
  const context = appDeps(routes({ [url(0, { category: "discounts" })]: ok(page(games(1, 3))),
    [url(0, { category: "discounts", search: "zzz" })]: ok(page([])) }));
  const { user } = await show(context, "discounts");
  await screen.findByRole("heading", { name: "Jeu 1", level: 3 });
  await user.type(search(), "zzz");
  expect(await screen.findByText("Aucun jeu ne correspond.")).toBeTruthy();
  expect(preview()).toBeNull();
});

test("sous 1100 px : la fiche, sans aperçu", async () => {
  width(900);
  const context = appDeps(routes({ [url(0, { category: "discounts" })]: ok(page(games(1, 3))) }));
  renderApp(context, "/?categorie=remises&jeu=2");
  await screen.findByRole("heading", { name: "Jeu 1", level: 3 });
  expect(preview()).toBeNull();
  expect(document.querySelector(".sheet")).toBeTruthy();
});

// --- Étiquettes et prix maximum ---

const TAGS_ROUTE = "GET /api/weeks/2026-11-30/tags";
const TAGS = { tags: [{ id: 7, name: "Action", count: 40 }, { id: 9, name: "Puzzle", count: 30 }, { id: 11, name: "Roguelike", count: 20 },
  { id: 13, name: "Détente", count: 10 }] };
const tagBox = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const maxPrice = () => screen.getByRole("spinbutton", { name: "Prix maximum (€)" }) as HTMLInputElement;

test("cocher une étiquette l'ajoute à la requête et repart de la première page ; la quatrième case se désactive", async () => {
  const context = appDeps(routes({ [TAGS_ROUTE]: ok(TAGS), [url(0, { tags: "7" })]: results(800, 4, 4),
    [url(0, { tags: "7,9" })]: results(810, 2, 2), [url(0, { tags: "7,9,11" })]: results(820, 1, 1), [url(0, { tags: "7,11" })]: results(830, 1, 1) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(next());
  await waitFor(() => expect(names()[0]).toBe("Jeu 51"));
  await user.click(await screen.findByRole("button", { name: /^Action/ }));
  await waitFor(() => expect(names()).toEqual(["Jeu 800", "Jeu 801", "Jeu 802", "Jeu 803"]));
  expect(tagBox(/^Action/).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: /^Action/, pressed: true })).toBeTruthy();
  expect(pagination()).toBeNull();
  await user.click(tagBox(/^Puzzle/));
  await waitFor(() => expect(names()).toEqual(["Jeu 810", "Jeu 811"]));
  expect(tagBox(/^Roguelike/).disabled).toBe(false);
  await user.click(tagBox(/^Roguelike/));
  await waitFor(() => expect(names()).toEqual(["Jeu 820"]));
  expect(tagBox(/^Détente/).disabled).toBe(true);
  expect(tagBox(/^Action/).disabled).toBe(false);
  expect(calls(context)).toEqual([url(0), url(50), url(0, { tags: "7" }), url(0, { tags: "7,9" }), url(0, { tags: "7,9,11" })]);
  await user.click(tagBox(/^Puzzle/));
  await waitFor(() => expect(calls(context).at(-1)).toBe(url(0, { tags: "7,11" })));
});

test("le prix maximum se saisit en unité entière, se convertit en centimes et se retire en vidant le champ", async () => {
  const context = appDeps(routes({ [url(0, { maxPrice: 1000 })]: results(900, 3, 3) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.type(maxPrice(), "10");
  await waitFor(() => expect(names()).toEqual(["Jeu 900", "Jeu 901", "Jeu 902"]));
  expect(calls(context)).toEqual([url(0), url(0, { maxPrice: 1000 })]);
  await user.clear(maxPrice());
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(calls(context).at(-1)).toBe(url(0));
  expect(context.deps.store.list("2026-11-30", "all")!.data.pages[0]!.games).toHaveLength(50);
});

test("changer d'onglet remet les étiquettes et le prix maximum à zéro", async () => {
  const context = appDeps(routes({ [TAGS_ROUTE]: ok(TAGS), [url(0, { tags: "7" })]: results(800, 1, 1),
    [url(0, { tags: "7", maxPrice: 500 })]: results(810, 1, 1), [url(0, { category: "forYou" })]: results(1, 3, 3) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  await user.click(await screen.findByRole("button", { name: /^Action/ }));
  await waitFor(() => expect(names()).toEqual(["Jeu 800"]));
  await user.type(maxPrice(), "5");
  await waitFor(() => expect(names()).toEqual(["Jeu 810"]));
  await open("forYou");
  await waitFor(() => expect(names()).toEqual(["Jeu 1", "Jeu 2", "Jeu 3"]));
  expect(screen.getByRole("button", { name: /^Action/ }).getAttribute("aria-pressed")).toBe("false");
  expect(maxPrice().value).toBe("");
});

test("hors connexion : les étiquettes et le prix maximum sont désactivés, sans appel", async () => {
  const context = appDeps(offlineRoutes);
  keep(context, "discounts", games(1, 50), 300);
  await show(context, "discounts");
  await waitFor(() => expect(names()).toHaveLength(50));
  expect((screen.getByRole("searchbox", { name: "Chercher une étiquette" }) as HTMLInputElement).disabled).toBe(true);
  expect(maxPrice().disabled).toBe(true);
  expect(context.api.names().filter((n) => n.endsWith("/tags"))).toEqual([]);
});

test("la liste des étiquettes est lue à l'affichage du panneau de filtres ; une erreur s'affiche", async () => {
  const context = appDeps(routes({ [TAGS_ROUTE]: [offline, ok(TAGS)] }));
  await show(context);
  expect(await screen.findByText("Pas de connexion au réseau.")).toBeTruthy();
  expect(context.api.names().filter((n) => n === TAGS_ROUTE)).toHaveLength(1);
});

test("sur écran étroit, les filtres sont dans une feuille : « Filtres (n) » l'ouvre, Échap la ferme, et la liste suit chaque filtre", async () => {
  width(400);
  const context = appDeps(routes({ [TAGS_ROUTE]: ok(TAGS), [url(0, { tags: "7" })]: results(800, 4, 4) }));
  const { user } = await show(context);
  await waitFor(() => expect(names()).toHaveLength(50));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Action/ })).toBeNull();
  const opener = screen.getByRole("button", { name: "Filtres (0)" });
  await user.click(opener);
  expect(screen.getByRole("dialog", { name: "Recherche et filtres" })).toBeTruthy();
  await user.click(await screen.findByRole("button", { name: /^Action/ }));
  await waitFor(() => expect(names()).toEqual(["Jeu 800", "Jeu 801", "Jeu 802", "Jeu 803"]));
  // Plus de bouton « Voir N jeux » : le nombre de jeux est affiché, et la liste suit chaque filtre.
  expect(screen.queryByRole("button", { name: /^Voir \d+ jeux/ })).toBeNull();
  expect(within(screen.getByRole("dialog")).getByText("Jeux : 4")).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Filtres (1)" })).toBe(document.activeElement);
});

test("sur écran étroit, hors connexion : le bouton « Filtres » est désactivé", async () => {
  width(400);
  const context = appDeps(offlineRoutes);
  keep(context, "discounts", games(1, 50), 300);
  await show(context, "discounts");
  await waitFor(() => expect(names()).toHaveLength(50));
  expect((screen.getByRole("button", { name: "Filtres (0)" }) as HTMLButtonElement).disabled).toBe(true);
});
