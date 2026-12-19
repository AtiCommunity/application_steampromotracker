import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Game, WeekResponse } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, page, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

/** Les premiers jeux de chaque catégorie, tels que le serveur les donne à l'accueil. */
const seq = (from: number, to: number) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => `Jeu ${from + (to > from ? i : -i)}`);
const ids = (from: number, to: number): Game[] =>
  seq(from, to).map((name) => game({ appid: Number(name.slice(4)) }));
const LEADS = { forYou: ids(1, 6), topRated: ids(1, 5), discounts: ids(12, 8), news: ids(1, 10), ending: ids(50, 53), gifts: ids(20, 24), wishlist: ids(30, 32), followed: ids(40, 41) };

async function show(leads: Partial<WeekResponse["leads"]> = LEADS, over: Partial<WeekResponse> = {}) {
  const full = { forYou: [], topRated: [], discounts: [], news: [], ending: [], gifts: [], wishlist: [], followed: [], ...leads };
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [], { leads: full, total: 12, ...over })),
    // « Tout voir » ouvre Tout avec le tri fixe le plus proche, ou la liste du compte.
    ...Object.fromEntries(Object.keys(full).map((category) => [
      category === "topRated" ? "GET /api/weeks/2026-11-30/games?category=all&search=&sort=reviews&dir=desc&offset=0"
        : category === "discounts" ? "GET /api/weeks/2026-11-30/games?category=all&search=&sort=discount&dir=desc&offset=0"
        : category === "news" ? "GET /api/weeks/2026-11-30/games?category=all&search=&sort=added&dir=desc&offset=0"
        : category === "ending" ? "GET /api/weeks/2026-11-30/games?category=all&search=&sort=remaining&dir=asc&offset=0"
        : `GET /api/weeks/2026-11-30/games?category=${category}&search=&${category === "all" ? "sort=discount&dir=desc" : "sort=recommended"}&offset=0`, ok(page(full[category as keyof typeof full]))])),
  });
  const view = renderApp(context);
  await screen.findByRole("navigation", { name: "Catégories" });
  await waitFor(() => expect(screen.queryByText("Chargement…")).toBeNull());
  return view;
}
const titles = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const section = (name: string) => screen.getByRole("region", { name });
const namesIn = (name: string) =>
  within(section(name)).queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
test("les sept rubriques dans l'ordre, chacune avec les jeux que le serveur donne", async () => {
  await show();
  expect(titles()).toEqual(["Pour vous", "Dernières nouveautés", "Mieux notés", "Grosses remises", "Derniers moments pour acheter", "À offrir", "Ma liste de souhaits Steam en promo", "Suivis"]);
  expect(namesIn("À offrir")).toEqual(seq(20, 24));
  expect(namesIn("Ma liste de souhaits Steam en promo")).toEqual(seq(30, 32));
  expect(namesIn("Suivis")).toEqual(seq(40, 41));
  expect(namesIn("Pour vous")).toEqual(seq(1, 6));
  expect(namesIn("Mieux notés")).toEqual(seq(1, 5));
  expect(namesIn("Grosses remises")).toEqual(seq(12, 8));
  expect(namesIn("Dernières nouveautés")).toEqual(seq(1, 10));
  expect(namesIn("Derniers moments pour acheter")).toEqual(seq(50, 53));
});

test("« Pour vous » : le premier en grand, les cinq suivants en lignes ; « Mieux notés » est numéroté", async () => {
  await show();
  const forYou = section("Pour vous");
  expect(forYou.querySelectorAll("li.feature")).toHaveLength(1);
  expect(forYou.querySelector("li.feature h3")!.textContent).toBe("Jeu 1");
  expect(forYou.querySelectorAll("a.tile-row")).toHaveLength(5);
  const rated = section("Mieux notés");
  expect([...rated.querySelectorAll(".row-position")].map((e) => e.textContent)).toEqual(["1", "2", "3", "4", "5"]);
  expect(rated.querySelectorAll(".row-count")).toHaveLength(5);
});

test.each([
  ["Pour vous", "?categorie=pour-vous"], ["Mieux notés", "?categorie=tout&tri=reviews&sens=desc"],
  ["Grosses remises", "?categorie=tout&tri=discount&sens=desc"], ["Dernières nouveautés", "?categorie=tout&tri=added&sens=desc"],
  ["À offrir", "?categorie=tout&afficher=a-offrir"], ["Ma liste de souhaits Steam en promo", "?categorie=tout&afficher=mes-envies"], ["Suivis", "?categorie=tout&afficher=suivis"],
])("« Tout voir » de %s ouvre Tout réglé comme la rubrique", async (name, search) => {
  const { user } = await show();
  await user.click(screen.getByRole("link", { name: `Tout voir : ${name}` }));
  expect(location.search).toBe(search);
  expect(screen.getByRole("searchbox", { name: "Rechercher un jeu" })).toBeTruthy();
});

test("une rubrique de la semaine vide n'est pas affichée ; sur l'accueil, ni recherche ni tri, seulement la remise", async () => {
  await show({ forYou: [game({ appid: 1 })] });
  expect(titles()).toEqual(["Pour vous", "À offrir", "Suivis"]);
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getAllByRole("combobox").filter((c) => !c.closest("header.topbar")).map((c) => c.closest("label")?.textContent?.startsWith("Remise"))).toEqual([true]);
});

test("une rubrique du compte sans jeu reste, réduite à son explication", async () => {
  await show({ forYou: [game({ appid: 1 })] }, { wishlistState: "private" });
  expect(within(section("À offrir")).getByText("Aucun de vos jeux n'est en promo cette semaine.")).toBeTruthy();
  expect(within(section("Suivis")).getByText("Vous ne suivez aucun jeu en promo cette semaine.")).toBeTruthy();
  // Liste de souhaits sans jeu en promo : cachée, « À offrir » prend toute la largeur.
  expect(screen.queryByRole("heading", { name: "Ma liste de souhaits Steam en promo" })).toBeNull();
  expect(section("À offrir").className).toContain("home-section-wide");
  expect(within(section("Suivis")).queryAllByRole("heading", { level: 3 })).toEqual([]);
});

test("semaine sans aucune promo en cours : le dire, et mener à « Pour vous »", async () => {
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [], { total: 2 })),
    "GET /api/weeks/2026-11-30/games?category=forYou&search=&sort=recommended&offset=0": ok(page([game({ appid: 1 }), game({ appid: 2 })])),
  });
  const { user } = renderApp(context);
  expect(await screen.findByText("Toutes les promos de cette semaine sont terminées.")).toBeTruthy();
  expect(titles()).toEqual([]);
  await user.click(screen.getByRole("link", { name: "Voir « Pour vous »" }));
  expect(location.search).toBe("?categorie=pour-vous");
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
});

test("aucun jeu cette semaine : pas d'accueil, le message de la semaine", async () => {
  await show({}, { total: 0 });
  expect(screen.getByText("Aucun jeu cette semaine.")).toBeTruthy();
  expect(titles()).toEqual([]);
});

test("la remise masque tout : le message de remise, le filtre reste", async () => {
  await show({}, { total: 0, hidden: 5 });
  expect(screen.getByText("Aucun jeu de cette semaine n'atteint une remise de 50 %.")).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Remise" })).toBeTruthy();
});

test("ouvrir un jeu garde l'accueil", async () => {
  const { user } = await show();
  await user.click(within(section("Mieux notés")).getAllByRole("link", { name: /Jeu 2/ })[0]!);
  expect(location.pathname + location.search).toBe("/?jeu=2&pays=FR&langue=fr");
  expect(titles()).toContain("Mieux notés");
});

test("les jeux de l'accueil montrent leurs étiquettes : cinq au plus, huit pour le grand jeu", async () => {
  const tags = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
  const tagged = (from: number, to: number) => ids(from, to).map((g) => ({ ...g, tags }));
  await show({ forYou: tagged(1, 3), topRated: tagged(4, 5), news: tagged(6, 7) });
  const lists = screen.getAllByRole("list", { name: "Étiquettes" });
  expect(lists).toHaveLength(7);
  const counts = lists.map((list) => within(list).getAllByRole("listitem").length);
  expect(counts[0]).toBe(8); // le grand jeu de « Pour vous », qui a la place
  expect(counts.slice(1)).toEqual([5, 5, 5, 5, 5, 5]);
});

test("les nouveautés : vingt jeux dans une rangée qui défile, avec des flèches pour le grand écran", async () => {
  await show({ news: ids(1, 20) });
  expect(namesIn("Dernières nouveautés")).toEqual(seq(1, 20));
  const news = within(section("Dernières nouveautés"));
  expect(news.getByRole("button", { name: "Nouveautés précédentes" })).toBeTruthy();
  expect(news.getByRole("button", { name: "Nouveautés suivantes" })).toBeTruthy();
});

test("les nouveautés qui défilent seules ont un bouton Pause, qui arrête puis reprend le défilement", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
  try {
    const { user } = await show({ news: ids(1, 20) });
    const news = within(section("Dernières nouveautés"));
    const cards = () => section("Dernières nouveautés").querySelector(".home-cards")!;
    await waitFor(() => expect(cards().classList.contains("is-drifting")).toBe(true));
    const pause = news.getByRole("button", { name: "Mettre en pause le défilement automatique" });
    await user.click(pause);
    expect(cards().classList.contains("is-drifting")).toBe(false);
    const resume = news.getByRole("button", { name: "Reprendre le défilement automatique" });
    await user.click(resume);
    await waitFor(() => expect(cards().classList.contains("is-drifting")).toBe(true));
    expect(news.getByRole("button", { name: "Mettre en pause le défilement automatique" })).toBeTruthy();
  } finally { vi.unstubAllGlobals(); }
});

test("sans défilement automatique (pas d'observateur), pas de bouton Pause", async () => {
  await show({ news: ids(1, 20) });
  expect(within(section("Dernières nouveautés")).queryByRole("button", { name: /défilement automatique/ })).toBeNull();
});
