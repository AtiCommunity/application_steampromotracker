import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseRoute, routeUrl, setSharing, useRoute, type Route } from "../src/router.ts";

beforeEach(() => history.replaceState(null, "", "/"));
afterEach(cleanup);

const ROUTES: Route[] = [
  { name: "week", weekStart: null, category: null, game: null }, { name: "week", weekStart: "2026-11-30", category: null, game: null },
  { name: "week", weekStart: null, category: null, game: 620 }, { name: "week", weekStart: "2026-11-30", category: null, game: 620 },
  { name: "history" }, { name: "settings" },
  ...(["forYou", "topRated", "discounts", "news", "gifts", "all"] as const).flatMap((category): Route[] => [
    { name: "week", weekStart: null, category, game: null },
    { name: "week", weekStart: "2026-11-30", category, game: 620 },
  ]),
];

test.each(ROUTES)("aller-retour de l'adresse de %j", (route) => {
  const url = new URL(routeUrl(route), "https://x.test");
  expect(parseRoute(url.pathname, url.search)).toEqual(route);
});

test("adresses connues", () => {
  expect(ROUTES.slice(0, 6).map(routeUrl)).toEqual(
    ["/", "/semaines/2026-11-30", "/?jeu=620", "/semaines/2026-11-30?jeu=620", "/historique", "/parametres"]);
});

test("une catégorie a son adresse, avec ou sans fiche", () => {
  expect(ROUTES.slice(6).filter((_, i) => i % 2 === 0).map(routeUrl))
    .toEqual(["/?categorie=pour-vous", "/?categorie=mieux-notes", "/?categorie=remises", "/?categorie=nouveautes",
      "/?categorie=a-offrir", "/?categorie=tout"]);
  expect(routeUrl({ name: "week", weekStart: "2026-11-30", category: "discounts", game: 620 }))
    .toBe("/semaines/2026-11-30?categorie=remises&jeu=620");
});

test.each([["/semaines/abc", ""], ["/", "?categorie=inconnue"], ["/", "?categorie=toString"], ["/x", ""], ["/", "?jeu=abc"], ["/", "?jeu=-1"], ["/", "?jeu=0"]])(
  "adresse inconnue %s%s : la semaine courante", (path, search) => {
    expect(parseRoute(path, search)).toEqual({ name: "week", weekStart: null, category: null, game: null });
  });

test("une fiche ouverte depuis l'application se ferme par un retour en arrière", () => {
  const { result } = renderHook(() => useRoute());
  act(() => result.current.go({ name: "week", weekStart: null, category: null, game: 620 }));
  expect(location.search).toBe("?jeu=620");
  act(() => result.current.go({ name: "week", weekStart: null, category: null, game: 400 }));
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  act(() => result.current.closeGame());
  expect(back).toHaveBeenCalledTimes(1);
});

test("une fiche ouverte par son adresse se ferme sans quitter l'application", () => {
  history.replaceState(null, "", "/semaines/2026-11-30?jeu=620");
  const { result } = renderHook(() => useRoute());
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  act(() => result.current.closeGame());
  expect(back).not.toHaveBeenCalled();
  expect(location.pathname + location.search).toBe("/semaines/2026-11-30");
  expect(result.current.route).toEqual({ name: "week", weekStart: "2026-11-30", category: null, game: null });
});

test("fermer une fiche garde l'onglet", () => {
  history.replaceState(null, "", "/?categorie=remises&jeu=620");
  const { result } = renderHook(() => useRoute());
  act(() => result.current.closeGame());
  expect(location.search).toBe("?categorie=remises");
});

test("une fiche ouverte porte le pays et la langue du partageur ; l'accueil n'en porte pas", () => {
  setSharing({ country: "US", locale: "en" });
  const game: Route = { name: "week", weekStart: null, category: null, game: 620 };
  expect(routeUrl(game)).toBe("/?jeu=620&pays=US&langue=en");
  expect(routeUrl({ ...game, game: null })).toBe("/");
  const url = new URL(routeUrl(game), "https://x.test");
  expect(parseRoute(url.pathname, url.search)).toEqual(game);
  setSharing(null);
  expect(routeUrl(game)).toBe("/?jeu=620");
});
