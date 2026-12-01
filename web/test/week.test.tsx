import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { expired, fakeApi, offline, ok, type Answer } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const LAST = "2026-12-01T04:00:00.000Z";
const routes = (over: Record<string, Answer> = {}): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()), "GET /api/weeks/2026-11-30": ok(week()), ...over,
});
const TAB = "/?categorie=pour-vous";
/** La liste détaillée, où se trouvent la recherche et les filtres. */
const show = (context: ReturnType<typeof appDeps>, url = TAB) => renderApp(context, url);
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);

test("la semaine la plus récente, avec pour chaque jeu son nom, sa remise et ses deux prix", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [
    game({ appid: 10, isNew: true }), game({ appid: 20, endedAt: LAST, reviewPercent: null }),
  ])) })));
  expect(await screen.findByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeTruthy();
  await screen.findByRole("heading", { name: "Jeu 10" });
  const [first, second] = screen.getAllByRole("listitem");
  expect(first!.textContent).toContain("-75 %");
  expect(first!.querySelector("s")?.textContent?.replace(/\s/g, " ")).toBe("19,99 €");
  expect(first!.textContent).toContain("4,99€");
  expect(first!.textContent).toContain("92 % d'avis positifs");
  expect(within(first!).getByText("Nouveau")).toBeTruthy();
  expect(second!.textContent).toContain("Terminée");
  expect(second!.textContent).toContain("Aucun avis");
  expect(within(first!).getByRole("link").getAttribute("href")).toBe("/?categorie=pour-vous&jeu=10");
});

test("image absente ou en erreur : le nom la remplace", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [
    game({ appid: 10 }), game({ appid: 20, imageUrl: null }),
  ])) })));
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

test("filtres sans résultat : message et remise à zéro", async () => {
  const { user } = show(appDeps(routes()));
  await screen.findByRole("heading", { name: "Jeu 10" });
  await user.type(screen.getByRole("searchbox", { name: "Rechercher un jeu" }), "zzz");
  expect(screen.getByText("Aucun jeu ne correspond.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Effacer les filtres" }));
  expect(names()).toEqual(["Jeu 10", "Jeu 20"]);
  await user.click(screen.getByRole("checkbox", { name: "Nouveaux seulement" }));
  expect(names()).toEqual([]);
});

test("semaine sans jeu : message", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [])) })));
  expect(await screen.findByText("Aucun jeu cette semaine.")).toBeTruthy();
});

test("deux devises dans la semaine : pas de tri par prix", async () => {
  const mixed = week("2026-11-23", [game({ appid: 1 }), game({ appid: 2, country: "US" })]);
  const context = appDeps(routes({
    "GET /api/weeks": ok(weeks({ weeks: [{ weekStart: "2026-11-30", count: 2 }, { weekStart: "2026-11-23", count: 2 }] })),
    "GET /api/weeks/2026-11-23": ok(mixed),
  }));
  const { user } = show(context);
  await screen.findByRole("heading", { name: "Jeu 10" });
  const sort = () => screen.getByRole("combobox", { name: "Trier" }) as HTMLSelectElement;
  await user.selectOptions(sort(), "price");
  act(() => { history.pushState(null, "", "/semaines/2026-11-23?categorie=pour-vous"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await screen.findByRole("heading", { name: "Jeu 2" });
  expect([...sort().options].map((o) => o.value)).toEqual(["recommended", "discount", "reviews"]);
  expect(sort().value).toBe("recommended");
});

test("hors connexion : la liste de l'appareil, avec sa date", async () => {
  const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline });
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), LAST);
  context.deps.store.saveWeek(week(), LAST);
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

test("cinq onglets, l'ouvert annoncé ; changer d'onglet change l'adresse sans redemander la semaine", async () => {
  const context = appDeps(routes());
  const { user } = renderApp(context);
  await screen.findByRole("heading", { name: "Jeu 10" });
  expect(tabs().getAllByRole("link").map((l) => l.textContent))
    .toEqual(["Accueil", "Pour vous", "Mieux notés", "Remises", "Nouveautés"]);
  expect(tab("Accueil").getAttribute("aria-current")).toBe("page");
  await user.click(tab("Remises"));
  expect(location.pathname + location.search).toBe("/?categorie=remises");
  expect(tab("Remises").getAttribute("aria-current")).toBe("page");
  expect(tab("Accueil").hasAttribute("aria-current")).toBe(false);
  expect(context.api.names().filter((n) => n === "GET /api/weeks/2026-11-30")).toHaveLength(1);
  await back();
  await waitFor(() => expect(tab("Accueil").getAttribute("aria-current")).toBe("page"));
});

test("sur une semaine passée, les onglets et les jeux gardent la semaine", async () => {
  renderApp(appDeps(routes({ "GET /api/weeks": ok(OLDER),
    "GET /api/weeks/2026-11-23": ok(week("2026-11-23", [game({ appid: 10, topDiscount: true })])) })),
    "/semaines/2026-11-23?categorie=remises");
  await screen.findByRole("heading", { name: "Jeu 10" });
  expect(tab("Accueil").getAttribute("href")).toBe("/semaines/2026-11-23");
  expect(tab("Nouveautés").getAttribute("href")).toBe("/semaines/2026-11-23?categorie=nouveautes");
  expect(document.querySelector("a[data-appid='10']")!.getAttribute("href"))
    .toBe("/semaines/2026-11-23?categorie=remises&jeu=10");
});

test("un jeu inconnu dans l'adresse est retiré sans quitter l'onglet", async () => {
  renderApp(appDeps(routes()), "/?categorie=pour-vous&jeu=999");
  await screen.findByRole("heading", { name: "Jeu 10" });
  await waitFor(() => expect(location.search).toBe("?categorie=pour-vous"));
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
  const { user } = show(appDeps(routes()));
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

test("tous les jeux sous la remise minimale : la semaine le dit et mène aux paramètres", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok({ ...week("2026-11-30", []), minDiscount: 80, hidden: 3 }) })), "/");
  expect(await screen.findByText("Aucun jeu de cette semaine n'atteint votre remise minimale de 80 %.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Modifier la remise minimale" }).getAttribute("href")).toBe("/parametres");
  expect(screen.queryByText("Aucun jeu cette semaine.")).toBeNull();
});

test("une semaine vraiment vide, ou une copie ancienne sans ces champs, garde son message", async () => {
  show(appDeps(routes({ "GET /api/weeks/2026-11-30": ok({ weekStart: "2026-11-30", ranked: true, games: [] }) })), "/");
  expect(await screen.findByText("Aucun jeu cette semaine.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Modifier la remise minimale" })).toBeNull();
});
