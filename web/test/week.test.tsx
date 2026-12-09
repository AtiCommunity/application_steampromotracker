import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, page, profile, week, weeks } from "./helpers/data.ts";
import type { Game } from "../../server/src/api.ts";
import { expired, fakeApi, offline, ok, type Answer } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const LAST = "2026-12-01T04:00:00.000Z";
const CATEGORIES = ["forYou", "topRated", "discounts", "news", "gifts", "all"];
const listRoute = (category: string, search = "", weekStart = "2026-11-30") =>
  `GET /api/weeks/${weekStart}/games?category=${category}&search=${encodeURIComponent(search).replace(/%20/g, "+")}${weekStart === "2026-11-30" ? "&sort=recommended" : "&sort=discount&dir=desc"}&offset=0`;
/** Une semaine et, pour chaque catégorie, les mêmes jeux. */
const withGames = (games: Game[], weekStart = "2026-11-30"): Record<string, Answer> => ({
  [`GET /api/weeks/${weekStart}`]: ok(week(weekStart, games)),
  ...Object.fromEntries(CATEGORIES.map((category) => [listRoute(category, "", weekStart), ok(page(games))])),
});
const GAMES = [game({ appid: 10 }), game({ appid: 20 })];
const routes = (over: Record<string, Answer> = {}): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()), ...withGames(GAMES), ...over,
});
const TAB = "/?categorie=pour-vous";
/** La liste détaillée, où se trouvent la recherche et les filtres. */
const show = (context: ReturnType<typeof appDeps>, url = TAB) => renderApp(context, url);
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);

test("la semaine la plus récente, avec pour chaque jeu son nom, sa remise et ses deux prix", async () => {
  show(appDeps(routes(withGames([
    game({ appid: 10, isNew: true }), game({ appid: 20, endedAt: LAST, reviewPercent: null }),
  ]))));
  expect(await screen.findByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeTruthy();
  await screen.findByRole("heading", { name: "Jeu 10" });
  const [first, second] = screen.getAllByRole("listitem");
  expect(first!.textContent).toContain("-75 %");
  expect(first!.querySelector("s")?.textContent?.replace(/\s/g, " ")).toBe("19,99 €");
  expect(first!.textContent).toContain("4,99€");
  expect(first!.textContent).toContain("92 % d'avis positifs");
  expect(within(first!).getByText("Nouveau")).toBeTruthy();
  // L'étiquette est collée au coin de la carte, plus au milieu de la ligne des avis.
  expect(within(first!).getByText("Nouveau").closest(".tile-meta")).toBeNull();
  expect(within(first!).getByText("Nouveau").parentElement!.classList.contains("tile")).toBe(true);
  expect(within(second!).getByText("Terminée").parentElement!.classList.contains("tile")).toBe(true);
  expect(second!.textContent).toContain("Terminée");
  expect(second!.textContent).toContain("Aucun avis");
  expect(within(first!).getByRole("link").getAttribute("href")).toBe("/?categorie=pour-vous&jeu=10&pays=FR&langue=fr");
});

test("image absente ou en erreur : le nom la remplace", async () => {
  show(appDeps(routes(withGames([game({ appid: 10 }), game({ appid: 20, imageUrl: null })]))));
  await screen.findByRole("heading", { name: "Jeu 10" });
  expect(document.querySelectorAll("main img")).toHaveLength(1);
  expect(document.querySelectorAll(".art-missing")).toHaveLength(1);
  fireEvent.error(document.querySelector("main img")!);
  expect(document.querySelectorAll("main img")).toHaveLength(0);
  expect([...document.querySelectorAll(".art-missing")].map((e) => e.textContent)).toEqual(["Jeu 10", "Jeu 20"]);
});

test("collecte en échec : l'ancienne liste reste, avec la date de la dernière réussite", async () => {
  show(appDeps(routes({ "GET /api/weeks": ok(weeks({ lastFailure: { at: LAST, reason: "steam_unavailable" } })) })));
  expect(await screen.findByText(/Steam ne répondait pas/)).toBeTruthy();
  expect(screen.getByText(/dernière liste reçue le 1er décembre/)).toBeTruthy();
  expect(await screen.findByRole("heading", { name: "Jeu 10" })).toBeTruthy();
});

test("bibliothèque inaccessible : explication et lien vers les paramètres", async () => {
  show(appDeps(routes({ "GET /api/weeks": ok(weeks({
    weeks: [], lastSuccessAt: null, lastFailure: { at: LAST, reason: "library_inaccessible" },
  })) })));
  expect(await screen.findByText(/Détails des jeux/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "ajoutez votre clé dans les paramètres" }).getAttribute("href")).toBe("/parametres");
});

test("recherche sans résultat : le message, et effacer la recherche rend la liste", async () => {
  const { user } = show(appDeps(routes({ [listRoute("forYou", "zzz")]: ok(page([])) })));
  await screen.findByRole("heading", { name: "Jeu 10" });
  const box = screen.getByRole("searchbox", { name: "Rechercher un jeu" });
  await user.type(box, "zzz");
  expect(await screen.findByText("Aucun jeu ne correspond.")).toBeTruthy();
  await user.clear(box);
  await waitFor(() => expect(names()).toEqual(["Jeu 10", "Jeu 20"]));
});

test("semaine sans jeu : message", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [])) })), "/");
  expect(await screen.findByText("Aucun jeu cette semaine.")).toBeTruthy();
});

test("hors connexion : la liste de l'appareil, avec sa date", async () => {
  const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline });
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), LAST);
  context.deps.store.saveWeek(week(), LAST);
  context.deps.store.saveList("2026-11-30", "forYou", { minDiscount: 50, total: 2, pages: [{ page: 1, games: GAMES }] }, LAST);
  show(context);
  expect(await screen.findByRole("heading", { name: "Jeu 10" })).toBeTruthy();
  expect(screen.getByText(/Données enregistrées sur cet appareil le 1er décembre/)).toBeTruthy();
});

test("semaine jamais chargée et pas de réseau : message", async () => {
  const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-02": offline });
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), LAST);
  show(context, "/semaines/2026-11-02");
  expect(await screen.findByText("Pas de connexion au réseau.")).toBeTruthy();
});

test("session expirée pendant l'usage : retour à la connexion, appareil vidé", async () => {
  const context = appDeps(routes({ "GET /api/weeks": expired }));
  show(context);
  expect(await screen.findByText(/session est terminée/)).toBeTruthy();
  expect(context.deps.store.profile()).toBeNull();
});

test("Actualiser recharge la liste et le profil", async () => {
  const context = appDeps(routes({
    "GET /api/me": [ok(profile()), ok(profile({ hasPersonalKey: true, personalKeyInvalid: true }))],
  }));
  const { user } = show(context);
  await screen.findByRole("heading", { name: "Jeu 10" });
  await user.click(screen.getByRole("button", { name: "Actualiser" }));
  expect(await screen.findByText(/clé personnelle est refusée/)).toBeTruthy();
  expect(context.api.names().filter((n) => n === "GET /api/weeks")).toHaveLength(2);
});

const NOTHING = ok(weeks({ weeks: [], lastSuccessAt: null }));
const asked = (api: ReturnType<typeof fakeApi>) => api.names().filter((n) => n === "GET /api/weeks").length;
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

test("première collecte : revérification toutes les 5 s, arrêtée à l'arrivée de la liste", async () => {
  vi.useFakeTimers();
  const context = appDeps(routes({ "GET /api/weeks": [NOTHING, NOTHING, ok(weeks())] }));
  show(context);
  await advance(0);
  expect(screen.getByText(/Première collecte en cours/)).toBeTruthy();
  expect(asked(context.api)).toBe(1);
  await advance(5000);
  expect(asked(context.api)).toBe(2);
  await advance(5000);
  expect(screen.getByRole("heading", { name: "Jeu 10" })).toBeTruthy();
  await advance(60_000);
  expect(asked(context.api)).toBe(3);
});

test("première collecte : abandon après 3 minutes, le bouton reste ; aucune minuterie après le départ", async () => {
  vi.useFakeTimers();
  const context = appDeps(routes({ "GET /api/weeks": NOTHING }));
  const { unmount } = show(context);
  await advance(0);
  // Pas à pas : React ne rejoue ses effets qu'à la sortie de chaque `act`.
  for (let step = 0; step < 40; step++) await advance(5000);
  const stopped = asked(context.api);
  expect(stopped).toBe(37);
  await advance(60_000);
  expect(asked(context.api)).toBe(stopped);
  expect(screen.getByRole("button", { name: "Actualiser" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Actualiser" }));
  await advance(0);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

test("au retour au premier plan, la liste est rechargée si elle a plus de 5 minutes", async () => {
  const context = appDeps(routes());
  let now = new Date("2026-12-01T10:00:00Z");
  context.deps.now = () => now;
  show(context);
  await screen.findByRole("heading", { name: "Jeu 10" });
  const comeBack = () => act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  now = new Date("2026-12-01T10:04:00Z");
  await comeBack();
  expect(asked(context.api)).toBe(1);
  now = new Date("2026-12-01T10:06:00Z");
  await comeBack();
  await waitFor(() => expect(asked(context.api)).toBe(2));
});

const tabs = () => within(screen.getByRole("navigation", { name: "Catégories" }));
const tab = (name: string) => tabs().getByRole("link", { name });
const back = async () => { await act(async () => { history.back(); }); };
const OLDER = weeks({ weeks: [{ weekStart: "2026-11-30", count: 2 }, { weekStart: "2026-11-23", count: 2 }] });

test("deux onglets, l'ouvert annoncé ; « Tout voir » ouvre Tout réglé comme la rubrique, sans redemander la semaine", async () => {
  const context = appDeps(routes());
  const { user } = renderApp(context);
  await screen.findByRole("heading", { name: "Jeu 10" });
  expect(tabs().getAllByRole("link").map((l) => l.textContent)).toEqual(["Rubriques", "Tout"]);
  expect(tab("Rubriques").getAttribute("aria-current")).toBe("page");
  await user.click(screen.getByRole("link", { name: "Tout voir : Pour vous" }));
  expect(location.pathname + location.search).toBe("/?categorie=tout&tri=recommended");
  expect(screen.queryByRole("heading", { level: 2, name: "Pour vous" })).toBeNull();
  expect(tab("Rubriques").hasAttribute("aria-current")).toBe(false);
  expect(tab("Tout").getAttribute("aria-current")).toBe("page");
  expect(context.api.names().filter((n) => n === "GET /api/weeks/2026-11-30")).toHaveLength(1);
  await user.click(tab("Rubriques"));
  expect(location.search).toBe("");
  await waitFor(() => expect(tab("Rubriques").getAttribute("aria-current")).toBe("page"));
  await user.click(tab("Tout"));
  expect(tab("Tout").getAttribute("aria-current")).toBe("page");
  expect(screen.queryByRole("link", { name: "← Accueil" })).toBeNull();
});

test("dans Tout, « Afficher » change de sous-ensemble sans quitter Tout", async () => {
  const { user } = renderApp(appDeps(routes()), "/?categorie=tout");
  await screen.findByRole("searchbox", { name: "Rechercher un jeu" });
  await user.click(screen.getByRole("button", { name: "Dernières nouveautés" }));
  expect(location.search).toBe("?categorie=tout&afficher=nouveautes");
  expect(tab("Tout").getAttribute("aria-current")).toBe("page");
});

test("une semaine passée n'a que « Tout » : pas d'onglets, retour à l'Historique, les jeux gardent la semaine", async () => {
  renderApp(appDeps(routes({ "GET /api/weeks": ok(OLDER), ...withGames([game({ appid: 10 })], "2026-11-23") })),
    "/semaines/2026-11-23?categorie=tout");
  await screen.findByRole("heading", { name: "Jeu 10" });
  expect(screen.queryByRole("navigation", { name: "Catégories" })).toBeNull();
  expect(screen.getByRole("link", { name: "← Historique" }).getAttribute("href")).toBe("/historique");
  expect(screen.getByRole("link", { name: "Historique" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Accueil" }).hasAttribute("aria-current")).toBe(false);
  expect(document.querySelector("a[data-appid='10']")!.getAttribute("href"))
    .toBe("/semaines/2026-11-23?categorie=tout&jeu=10&pays=FR&langue=fr");
});

test("revenir à l'Accueil depuis une semaine passée montre la semaine courante, pas la semaine passée", async () => {
  const context = appDeps(routes({
    "GET /api/weeks": ok(OLDER), ...withGames([game({ appid: 10, name: "Récent" })]), ...withGames([game({ appid: 11, name: "Ancien" })], "2026-11-23"),
  }));
  const { user } = renderApp(context, "/historique");
  await user.click(await screen.findByRole("link", { name: /23 novembre/ }));
  expect(await screen.findByRole("heading", { level: 1, name: "Semaine du 23 novembre 2026" })).toBeTruthy();
  await user.click(screen.getByRole("link", { name: "Accueil" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeTruthy();
  expect(location.pathname + location.search).toBe("/");
});

test("l'ancienne adresse d'une semaine passée mène à Tout ; celle de la semaine courante, à l'accueil", async () => {
  renderApp(appDeps(routes({ "GET /api/weeks": ok(OLDER), ...withGames([game({ appid: 10 })], "2026-11-23") })), "/semaines/2026-11-23");
  await screen.findByRole("heading", { name: "Jeu 10" });
  await waitFor(() => expect(location.pathname + location.search).toBe("/semaines/2026-11-23?categorie=tout"));
  cleanup();
  renderApp(appDeps(routes()), "/semaines/2026-11-30");
  await waitFor(() => expect(location.pathname + location.search).toBe("/"));
});

test("un jeu inconnu dans l'adresse de l'accueil est retiré", async () => {
  renderApp(appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week()) })), "/?jeu=999");
  await screen.findByRole("heading", { name: "Jeu 10" });
  await waitFor(() => expect(location.search).toBe(""));
});

test("une liste n'est lue que par pages : un jeu de l'adresse absent de la page ne change pas l'adresse", async () => {
  renderApp(appDeps(routes()), "/?categorie=pour-vous&jeu=999");
  await screen.findByRole("heading", { name: "Jeu 10" });
  expect(location.search).toBe("?categorie=pour-vous&jeu=999&pays=FR&langue=fr");
  expect(document.querySelector(".sheet")).toBeNull();
});

/** Simule une fenêtre dont la largeur change pendant l'essai. */
function resizable(initial: number) {
  let pixels = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() { return pixels >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity); },
    addEventListener(_: string, listener: () => void) { listeners.add(listener); },
    removeEventListener(_: string, listener: () => void) { listeners.delete(listener); },
  }));
  return (next: number) => act(() => { pixels = next; for (const listener of [...listeners]) listener(); });
}
const follows = (first: Element, then: Element) =>
  Boolean(first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING);

test.each([[900, "avant"], [390, "après"]])("à %i px, une seule rangée de catégories, %s le titre", async (pixels, place) => {
  resizable(pixels);
  show(appDeps(routes()), "/");
  const title = await screen.findByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" });
  const tabs = screen.getAllByRole("navigation", { name: "Catégories" });
  expect(tabs).toHaveLength(1);
  expect(follows(tabs[0]!, title)).toBe(place === "avant");
  expect(tabs[0]!.closest(".tabs-bar") !== null).toBe(place === "avant");
  // La bande court sur toute la fenêtre : elle n'est pas dans la colonne centrée.
  expect(tabs[0]!.closest(".page") !== null).toBe(place === "après");
});

test("passer de large à étroit déplace les catégories sans perdre la recherche", async () => {
  const resize = resizable(900);
  const { user } = show(appDeps(routes({ [listRoute("forYou", "Jeu 1")]: ok(page([GAMES[0]!])) })));
  await screen.findByRole("heading", { name: "Jeu 10" });
  const field = screen.getByRole("searchbox", { name: "Rechercher un jeu" }) as HTMLInputElement;
  await user.type(field, "Jeu 1");
  resize(600);
  expect(screen.getAllByRole("navigation", { name: "Catégories" })).toHaveLength(1);
  expect(screen.getByRole("searchbox", { name: "Rechercher un jeu" })).toBe(field);
  resize(900);
  expect(screen.getByRole("searchbox", { name: "Rechercher un jeu" })).toBe(field);
  expect(field.value).toBe("Jeu 1");
});

test("tous les jeux sous la remise : la liste le dit, avec le filtre pour la baisser", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok({ ...week("2026-11-30", []), minDiscount: 80, hidden: 3 }) })), "/");
  expect(await screen.findByText("Aucun jeu de cette semaine n'atteint une remise de 80 %.")).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Remise" })).toBeTruthy();
  expect(screen.queryByText("Aucun jeu cette semaine.")).toBeNull();
});

test("une semaine vraiment vide n'a pas de filtre", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [])) })), "/");
  expect(await screen.findByText("Aucun jeu cette semaine.")).toBeTruthy();
  expect(screen.queryByRole("combobox", { name: "Remise" })).toBeNull();
});

test("une copie gardée avant les listes par catégorie est écartée, pas affichée de travers", async () => {
  const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline });
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), LAST);
  const old = { weekStart: "2026-11-30", ranked: true, minDiscount: 50, hidden: 0, games: GAMES, gifts: [], taste: true };
  (context.storage as unknown as Storage).setItem("soldes:semaine:2026-11-30", JSON.stringify({ data: old, savedAt: LAST }));
  show(context, "/");
  expect(await screen.findByText("Pas de connexion au réseau.")).toBeTruthy();
});
