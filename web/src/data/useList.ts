/** Une catégorie de la semaine : lue page par page sur le serveur, et gardée sur l'appareil pour la lecture hors connexion. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Game, ListCategory, ListDirection, ListResponse, ListSort } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import { sameOwner, withPage } from "../device/store.ts";
import type { ViewProps } from "../views/types.ts";

export const SEARCH_DELAY_MS = 300;
/** Jeux par page : celui du serveur. */
export const PAGE_SIZE = 50;

export interface ListQuery {
  search: string;
  /** Première lettre du nom : « A » à « Z », « 0-9 » ou « # » ; vide pour tous les jeux. */
  letter: string;
  /** Identifiants d'étiquettes (3 au plus) : un jeu doit les porter toutes. */
  tags: number[];
  /** Prix maximum en centimes ; nul pour aucun. */
  maxPrice: number | null;
  sort: ListSort;
  /** Sans effet pour l'ordre de la catégorie. */
  direction: ListDirection;
}

/** Le sens que chaque tri prend d'abord : la plus forte remise, le mieux noté, le prix et le nom les plus bas. */
export const NATURAL_DIRECTION: Record<ListSort, ListDirection> = {
  recommended: "desc", discount: "desc", price: "asc", reviews: "desc", remaining: "asc", added: "desc", name: "asc",
};

export const DEFAULT_LIST_QUERY: ListQuery = { search: "", letter: "", tags: [], maxPrice: null, sort: "recommended", direction: "desc" };
/** Seule la liste sans recherche, sans lettre, sans étiquette, sans prix maximum et dans l'ordre de la catégorie est gardée sur l'appareil. */
/** Le tri de départ d'une liste : « Tout » part de la remise (un tri fixe) ; une rubrique garde son propre ordre. */
export const defaultSort = (category: ListCategory | null): ListSort => (category === "all" ? "discount" : DEFAULT_LIST_QUERY.sort);
/** La liste de départ d'une catégorie. */
export const startQuery = (category: ListCategory | null): ListQuery =>
  ({ ...DEFAULT_LIST_QUERY, sort: defaultSort(category), direction: NATURAL_DIRECTION[defaultSort(category)] });
const isDefault = (query: ListQuery, category: ListCategory | null) =>
  query.search === "" && query.letter === "" && query.tags.length === 0 && query.maxPrice === null && query.sort === defaultSort(category);

export interface ListState {
  /** Les jeux de la page affichée. */
  games: Game[];
  /** Nul tant que la première page n'est pas arrivée. */
  total: number | null;
  page: number;
  pages: number;
  loading: boolean;
  error: ClientError | null;
  /** Date de la copie gardée sur l'appareil, quand c'est elle qui est affichée. */
  savedAt: string | null;
  goTo(page: number): void;
  /** Relit la page affichée en silence (après un suivi ajouté ou retiré) : l'écran ne se vide pas. */
  refetch(): void;
}

const EMPTY = { games: [] as Game[], total: null as number | null, page: 1, error: null as ClientError | null,
  loading: false, savedAt: null as string | null };

/** Le pays et la langue d'un visiteur : la liste est alors lue sur la route publique, sans copie sur l'appareil. */
export interface VisitorSource { country: string; locale: string }

/** `weekStart` nul : aucune catégorie n'est ouverte, rien n'est demandé. */
export function useList(
  weekStart: string | null, category: ListCategory | null, query: ListQuery,
  { deps, offline, onExpired }: Pick<ViewProps, "deps" | "offline" | "onExpired">, appliedDiscount: number,
  visitor?: VisitorSource,
): ListState {
  const [state, setState] = useState(EMPTY);
  // La recherche envoyée est celle d'une catégorie et d'une semaine : en changer repart de la recherche vide.
  const visitorKey = visitor ? `${visitor.country}:${visitor.locale}` : "";
  const key = `${weekStart}:${category}:${visitorKey}`;
  const [settled, setSettled] = useState({ key, value: query.search });
  if (settled.key !== key) setSettled({ key, value: DEFAULT_LIST_QUERY.search });
  const search = settled.value;
  const tagsKey = query.tags.join(",");
  const [retry, setRetry] = useState(0);
  const turn = useRef(0);

  // La recherche n'est envoyée qu'une fois la frappe terminée.
  useEffect(() => {
    if (query.search === search) return;
    const timer = setTimeout(() => setSettled({ key, value: query.search }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query.search, search, key]);

  /** La copie gardée, si elle date de la même remise appliquée. */
  const keptCopy = useCallback(() => {
    if (visitor) return null;
    const kept = weekStart && category ? deps.store.list(weekStart, category) : null;
    return kept && kept.data.minDiscount === appliedDiscount ? kept : null;
  }, [deps, weekStart, category, appliedDiscount, visitor]);

  const fetchPage = useCallback(async (page: number, mine: number) => {
    const unchanged = sameOwner(deps.store);
    const params = new URLSearchParams({ category: category!, search });
    if (query.letter !== "") params.set("letter", query.letter);
    params.set("sort", query.sort);
    if (query.sort !== "recommended") params.set("dir", query.direction);
    if (query.tags.length > 0) params.set("tags", query.tags.join(","));
    if (query.maxPrice !== null) params.set("maxPrice", String(query.maxPrice));
    params.set("offset", String((page - 1) * PAGE_SIZE));
    if (visitor) { params.set("country", visitor.country); params.set("locale", visitor.locale); if (weekStart) params.set("week", weekStart); }
    const result = await deps.api<ListResponse>("GET",
      visitor ? `/api/public/games?${params}` : `/api/weeks/${weekStart}/games?${params}`);
    // Une réponse arrivée après un changement de recherche, de tri, de remise, de catégorie ou de semaine est ignorée.
    if (mine !== turn.current || !unchanged()) return;
    if (result.ok) {
      setState({ games: result.data.games, total: result.data.total, page, error: null, loading: false, savedAt: null });
      if (!visitor && isDefault({ ...query, search }, category)) {
        const now = deps.now().toISOString();
        const kept = withPage(keptCopy()?.data ?? null, appliedDiscount, result.data.total, { page, games: result.data.games });
        deps.store.saveList(weekStart!, category!, kept, now);
      }
    } else if (result.error === "not_signed_in") onExpired();
    else {
      const first = result.error === "offline" || result.error === "unreachable";
      const copy = page === 1 && first ? keptCopy() : null;
      const shown = copy?.data.pages.find((p) => p.page === 1);
      if (copy && shown) setState({ games: shown.games, total: copy.data.total, page: 1, error: null, loading: false, savedAt: copy.savedAt });
      else setState((previous) => ({ ...previous, error: result.error, loading: false }));
    }
  }, [deps, weekStart, category, search, query, appliedDiscount, onExpired, keptCopy, visitor]);

  // Tout changement de ce qui est demandé repart de la première page.
  useEffect(() => {
    const mine = ++turn.current;
    setState(EMPTY);
    if (weekStart === null || category === null) return;
    if (offline) {
      const copy = keptCopy();
      const first = copy?.data.pages.find((p) => p.page === 1);
      if (copy && first) setState({ ...EMPTY, games: first.games, total: copy.data.total, savedAt: copy.savedAt });
      return;
    }
    setState({ ...EMPTY, loading: true });
    void fetchPage(1, mine);
    return () => { turn.current++; };
    // `query` change de forme à chaque rendu : ses seuls champs envoyés sont listés.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart, category, search, query.letter, tagsKey, query.maxPrice, query.sort, query.direction, appliedDiscount, offline, retry, visitorKey]);

  const pages = state.total === null ? 0 : Math.ceil(state.total / PAGE_SIZE);
  const goTo = useCallback((page: number) => {
    if (state.loading || state.total === null || page === state.page || page < 1 || page > pages) return;
    if (offline) {
      // Sans connexion, seules les pages déjà lues existent sur l'appareil.
      const copy = keptCopy();
      const kept = copy?.data.pages.find((p) => p.page === page);
      if (copy && kept) setState({ ...EMPTY, games: kept.games, total: copy.data.total, page, savedAt: copy.savedAt });
      else setState((previous) => ({ ...previous, error: "offline" }));
      return;
    }
    // La copie gardée n'est pas celle de la recherche en cours : la liste est relue depuis le début.
    if (state.savedAt !== null) return setRetry((n) => n + 1);
    setState((previous) => ({ ...previous, loading: true, error: null }));
    void fetchPage(page, turn.current);
  }, [state.loading, state.total, state.page, state.savedAt, pages, offline, keptCopy, fetchPage]);

  const refetch = useCallback(() => {
    if (offline || state.loading || weekStart === null || category === null) return;
    void fetchPage(state.page, ++turn.current);
  }, [offline, state.loading, state.page, weekStart, category, fetchPage]);
  return { ...state, pages, goTo, refetch };
}
