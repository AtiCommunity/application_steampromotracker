import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseRoute, routeUrl, useRoute, type Route } from "../src/router.ts";

beforeEach(() => history.replaceState(null, "", "/"));
afterEach(cleanup);

const ROUTES: Route[] = [
  { name: "week", weekStart: null, game: null }, { name: "week", weekStart: "2026-11-30", game: null },
  { name: "week", weekStart: null, game: 620 }, { name: "week", weekStart: "2026-11-30", game: 620 },
  { name: "history" }, { name: "settings" },
];

test.each(ROUTES)("aller-retour de l'adresse de %j", (route) => {
  const url = new URL(routeUrl(route), "https://x.test");
  expect(parseRoute(url.pathname, url.search)).toEqual(route);
});

test("adresses connues", () => {
  expect(ROUTES.map(routeUrl)).toEqual(
    ["/", "/semaines/2026-11-30", "/?jeu=620", "/semaines/2026-11-30?jeu=620", "/historique", "/parametres"]);
});

test.each([["/semaines/abc", ""], ["/x", ""], ["/", "?jeu=abc"], ["/", "?jeu=-1"], ["/", "?jeu=0"]])(
  "adresse inconnue %s%s : la semaine courante", (path, search) => {
    expect(parseRoute(path, search)).toEqual({ name: "week", weekStart: null, game: null });
  });

test("une fiche ouverte depuis l'application se ferme par un retour en arrière", () => {
  const { result } = renderHook(() => useRoute());
  act(() => result.current.go({ name: "week", weekStart: null, game: 620 }));
  expect(location.search).toBe("?jeu=620");
  act(() => result.current.go({ name: "week", weekStart: null, game: 400 }));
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
  expect(result.current.route).toEqual({ name: "week", weekStart: "2026-11-30", game: null });
});
