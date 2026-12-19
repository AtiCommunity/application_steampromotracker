/** Les adresses de l'application, et la navigation avec l'historique du navigateur. */
import { useCallback, useSyncExternalStore } from "react";
import type { Country, ListDirection, ListSort, Locale } from "../../server/src/api.ts";
import { CATEGORIES, SHOWS, SORT_SLUGS, type Category, type Show } from "./data/categories.ts";

export type Route =
  /** `category` null : l'accueil de la semaine. */
  | { name: "week"; weekStart: string | null; category: Category | null; game: number | null;
      /** Dans « Tout » : le sous-ensemble affiché (Nouveautés, À offrir…) ; nul pour tous les jeux. */
      show?: Show | null; sort?: ListSort | null; dir?: ListDirection | null }
  | { name: "history" }
  | { name: "settings" };

const SLUGS: Record<Category, string> = {
  forYou: "pour-vous", topRated: "mieux-notes", discounts: "remises", news: "nouveautes", ending: "derniers-moments",
  gifts: "a-offrir", owned: "possedes", all: "tout", followed: "suivis", wishlist: "mes-envies",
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
  const show = category === "all" ? SHOWS.find((c) => SLUGS[c] === query.get("afficher")) ?? null : null;
  const sort = category === "all" ? SORT_SLUGS.find((s) => s === query.get("tri")) ?? null : null;
  const dir = sort && (query.get("sens") === "asc" || query.get("sens") === "desc") ? query.get("sens") as ListDirection : null;
  return { name: "week", weekStart, category, game: Number.isSafeInteger(game) && game > 0 ? game : null,
    ...(show && { show }), ...(sort && { sort }), ...(dir && { dir }) };
}

/** Les réglages de l'utilisateur connecté : une fiche ouverte les porte dans son adresse, pour que le lien partagé s'affiche comme chez lui. */
let sharing: { country: Country; locale: Locale } | null = null;
export function setSharing(value: { country: Country; locale: Locale } | null): void {
  sharing = value;
}

export function routeUrl(route: Route): string {
  if (route.name === "history") return "/historique";
  if (route.name === "settings") return "/parametres";
  const path = route.weekStart ? `/semaines/${route.weekStart}` : "/";
  const query = new URLSearchParams();
  if (route.category) query.set("categorie", SLUGS[route.category]);
  if (route.category === "all") {
    if (route.show) query.set("afficher", SLUGS[route.show]);
    if (route.sort) query.set("tri", route.sort);
    if (route.sort && route.dir) query.set("sens", route.dir);
  }
  if (route.game) {
    query.set("jeu", String(route.game));
    if (sharing) { query.set("pays", sharing.country); query.set("langue", sharing.locale); }
  }
  return query.size > 0 ? `${path}?${query}` : path;
}

const CHANGED = "soldes:adresse";

/** Un retour en arrière (bouton, geste ou fermeture) : le navigateur a fini de restaurer, le réglage normal revient. */
function afterPop(): void {
  window.setTimeout(() => { if (gameOf(current()) === null) restoreScroll(true); }, 500);
}

function subscribe(listener: () => void) {
  window.addEventListener("popstate", afterPop);
  window.addEventListener("popstate", listener);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener("popstate", afterPop);
    window.removeEventListener("popstate", listener);
    window.removeEventListener(CHANGED, listener);
  };
}

const address = () => location.pathname + location.search;
const current = () => parseRoute(location.pathname, location.search);
const gameOf = (route: Route) => (route.name === "week" ? route.game : null);

/**
 * Ouvrir une fiche ajoute une entrée d'historique ; la refermer revient en arrière, et le navigateur
 * remettrait alors la page à la position de l'ouverture, même si l'on a défilé depuis. Tant que la
 * fiche est ouverte, il ne restaure donc rien ; le réglage normal revient une fois la fermeture passée.
 */
function restoreScroll(restore: boolean): void {
  if ("scrollRestoration" in history) history.scrollRestoration = restore ? "auto" : "manual";
}

export function go(route: Route, { replace = false }: { replace?: boolean } = {}): void {
  const before = gameOf(current());
  const opening = gameOf(route) !== null && before === null && !replace;
  // La marque « sheet » dit qu'un retour en arrière ferme la fiche sans quitter l'application.
  if (opening) { restoreScroll(false); history.pushState({ sheet: true }, "", routeUrl(route)); }
  // D'une fiche à l'autre, l'entrée est remplacée : un seul retour suffit à fermer.
  else if (replace || (before !== null && gameOf(route) !== null)) history.replaceState(history.state, "", routeUrl(route));
  else { restoreScroll(true); history.pushState(null, "", routeUrl(route)); }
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
