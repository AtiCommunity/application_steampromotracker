import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { Game } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

const ENDED = "2026-12-01T04:00:00.000Z";
const KEPT = "Classé parmi les jeux enregistrés cette semaine-là.";
/** Douze jeux dans les quatre catégories, et un terminé qui serait premier partout. */
const FULL: Game[] = [
  game({ appid: 99, topRated: true, topDiscount: true, isNew: true, reviewPercent: 100, discountPct: 99,
    endedAt: ENDED }),
  ...Array.from({ length: 12 }, (_, i) => game({
    appid: i + 1, topRated: true, topDiscount: true, isNew: true, reviewPercent: 99 - i, discountPct: 60 + i,
  })),
];

async function show(games: Game[] = FULL, ranked = true) {
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", games, ranked)),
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
const seq = (from: number, to: number) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => `Jeu ${from + (to > from ? i : -i)}`);

test("les quatre sections dans l'ordre, chacune avec ses jeux et sans promo terminée", async () => {
  await show();
  expect(titles()).toEqual(["Pour vous", "Mieux notés", "Grosses remises", "Nouveautés"]);
  expect(namesIn("Pour vous")).toEqual(seq(1, 6));
  expect(namesIn("Mieux notés")).toEqual(seq(1, 5));
  expect(namesIn("Grosses remises")).toEqual(seq(12, 8));
  expect(namesIn("Nouveautés")).toEqual(seq(1, 10));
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
  ["Pour vous", "?categorie=pour-vous"], ["Mieux notés", "?categorie=mieux-notes"],
  ["Grosses remises", "?categorie=remises"], ["Nouveautés", "?categorie=nouveautes"],
])("« Tout voir » de %s ouvre son onglet", async (name, search) => {
  const { user } = await show();
  await user.click(screen.getByRole("link", { name: `Tout voir : ${name}` }));
  expect(location.search).toBe(search);
  expect(screen.getByRole("searchbox", { name: "Rechercher un jeu" })).toBeTruthy();
});

test("une section vide n'est pas affichée ; sur l'accueil, ni recherche ni tri, seulement la remise", async () => {
  await show([game({ appid: 1 })]);
  expect(titles()).toEqual(["Pour vous"]);
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getAllByRole("combobox").map((c) => c.closest("label")?.textContent?.startsWith("Remise"))).toEqual([true]);
});

test("semaine toute terminée : le dire, et mener à « Pour vous »", async () => {
  const { user } = await show([game({ appid: 1, endedAt: ENDED }), game({ appid: 2, endedAt: ENDED })]);
  expect(titles()).toEqual([]);
  expect(screen.getByText("Toutes les promos de cette semaine sont terminées.")).toBeTruthy();
  await user.click(screen.getByRole("link", { name: "Voir « Pour vous »" }));
  expect(location.search).toBe("?categorie=pour-vous");
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});

test("semaine sans classement : la mention dans les deux classements", async () => {
  await show([game({ appid: 1 })], false);
  expect(titles()).toEqual(["Pour vous", "Mieux notés", "Grosses remises"]);
  expect(within(section("Mieux notés")).getByText(KEPT)).toBeTruthy();
  expect(within(section("Grosses remises")).getByText(KEPT)).toBeTruthy();
  expect(screen.getAllByText(KEPT)).toHaveLength(2);
});

test("ouvrir un jeu garde l'accueil", async () => {
  const { user } = await show();
  await user.click(within(section("Mieux notés")).getAllByRole("link", { name: /Jeu 2/ })[0]!);
  expect(location.pathname + location.search).toBe("/?jeu=2");
  expect(titles()).toContain("Mieux notés");
});
