/** Les adresses de l'application, et la navigation avec l'historique du navigateur. */
import { useCallback, useSyncExternalStore } from "react";
import { CATEGORIES, type Category } from "./data/categories.ts";

export type Route =
  /** `category` null : l'accueil de la semaine. */
  | { name: "week"; weekStart: string | null; category: Category | null; game: number | null }
  | { name: "history" }
  | { name: "settings" };

const SLUGS: Record<Category, string> = {
  forYou: "pour-vous", topRated: "mieux-notes", discounts: "remises", news: "nouveautes",
  gifts: "a-offrir", all: "tout", followed: "suivis", wishlist: "mes-envies",
};

export function parseRoute(path: string, search: string): Route {
  if (path === "/historique") return { name: "history" };
  if (path === "/parametres") return { name: "settings" };
  const weekStart = /^\/semaines\/(\d{4}-\d\d-\d\d)$/.exec(path)?.[1] ?? null;
  const known = path === "/" || weekStart !== null;
  const query = new URLSearchParams(known ? search : "");
  const slug = query.get("categorie");
  const category = CATEGORIES.find((c) => SLUGS[c] === slug) ?? null;
  const game = Number(query.get("jeu"));
  return { name: "week", weekStart, category, game: Number.isSafeInteger(game) && game > 0 ? game : null };
}

export function routeUrl(route: Route): string {
  if (route.name === "history") return "/historique";
  if (route.name === "settings") return "/parametres";
  const path = route.weekStart ? `/semaines/${route.weekStart}` : "/";
  const query = new URLSearchParams();
  if (route.category) query.set("categorie", SLUGS[route.category]);
  if (route.game) query.set("jeu", String(route.game));
  return query.size > 0 ? `${path}?${query}` : path;
}

const CHANGED = "soldes:adresse";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(CHANGED, listener);
  };
}

const address = () => location.pathname + location.search;
const current = () => parseRoute(location.pathname, location.search);
const gameOf = (route: Route) => (route.name === "week" ? route.game : null);

export function go(route: Route, { replace = false }: { replace?: boolean } = {}): void {
  const before = gameOf(current());
  const opening = gameOf(route) !== null && before === null && !replace;
  // La marque « sheet » dit qu'un retour en arrière ferme la fiche sans quitter l'application.
  if (opening) history.pushState({ sheet: true }, "", routeUrl(route));
  // D'une fiche à l'autre, l'entrée est remplacée : un seul retour suffit à fermer.
  else if (replace || (before !== null && gameOf(route) !== null)) history.replaceState(history.state, "", routeUrl(route));
  else history.pushState(null, "", routeUrl(route));
  window.dispatchEvent(new Event(CHANGED));
}

export function closeGame(): void {
  const route = current();
  if (route.name !== "week" || route.game === null) return;
  if ((history.state as { sheet?: boolean } | null)?.sheet) history.back();
  else {
    history.replaceState(null, "", routeUrl({ ...route, game: null }));
    window.dispatchEvent(new Event(CHANGED));
  }
}

export function useRoute(): { route: Route; go: typeof go; closeGame: typeof closeGame } {
  const url = useSyncExternalStore(subscribe, address);
  const parsed = useCallback(() => {
    const target = new URL(url, location.origin);
    return parseRoute(target.pathname, target.search);
  }, [url]);
  return { route: parsed(), go, closeGame };
}
