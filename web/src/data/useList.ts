/** Une catégorie de la semaine : lue page par page sur le serveur, et gardée sur l'appareil pour la lecture hors connexion. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Game, ListCategory, ListDirection, ListResponse, ListSort } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import { sameOwner } from "../device/store.ts";
import type { ViewProps } from "../views/types.ts";

export const SEARCH_DELAY_MS = 300;

export interface ListQuery {
  search: string;
  sort: ListSort;
  /** Sans effet pour l'ordre de la catégorie. */
  direction: ListDirection;
}

/** Le sens que chaque tri prend d'abord : la plus forte remise, le mieux noté, le prix et le nom les plus bas. */
export const NATURAL_DIRECTION: Record<ListSort, ListDirection> = {
  recommended: "desc", discount: "desc", price: "asc", reviews: "desc", name: "asc",
};

export const DEFAULT_LIST_QUERY: ListQuery = { search: "", sort: "recommended", direction: "desc" };
const isDefault = (query: ListQuery) => query.search === "" && query.sort === DEFAULT_LIST_QUERY.sort;

export interface ListState {
  games: Game[];
  /** Nul tant que la première page n'est pas arrivée. */
  total: number | null;
  loading: boolean;
  error: ClientError | null;
  hasMore: boolean;
  /** Date de la copie gardée sur l'appareil, quand c'est elle qui est affichée. */
  savedAt: string | null;
  more(): void;
}

const EMPTY = { games: [] as Game[], total: null as number | null, error: null as ClientError | null, loading: false, savedAt: null as string | null };

/** `weekStart` nul : aucune catégorie n'est ouverte, rien n'est demandé. */
export function useList(
  weekStart: string | null, category: ListCategory | null, query: ListQuery,
  { deps, offline, onExpired }: ViewProps, appliedDiscount: number,
): ListState {
  const [state, setState] = useState(EMPTY);
  // La recherche envoyée est celle d'une catégorie et d'une semaine : en changer repart de la recherche vide.
  const key = `${weekStart}:${category}`;
  const [settled, setSettled] = useState({ key, value: query.search });
  if (settled.key !== key) setSettled({ key, value: DEFAULT_LIST_QUERY.search });
  const search = settled.value;
  const [retry, setRetry] = useState(0);
  const turn = useRef(0);
  const games = useRef<Game[]>([]);
  games.current = state.games;

  // La recherche n'est envoyée qu'une fois la frappe terminée.
  useEffect(() => {
    if (query.search === search) return;
    const timer = setTimeout(() => setSettled({ key, value: query.search }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query.search, search, key]);

  /** La copie gardée, si elle date de la même remise appliquée. */
  const keptCopy = useCallback(() => {
    const kept = weekStart && category ? deps.store.list(weekStart, category) : null;
    return kept && kept.data.minDiscount === appliedDiscount ? kept : null;
  }, [deps, weekStart, category, appliedDiscount]);

  const fetchPage = useCallback(async (offset: number, mine: number) => {
    const unchanged = sameOwner(deps.store);
    const params = new URLSearchParams({ category: category!, search, sort: query.sort });
    if (query.sort !== "recommended") params.set("dir", query.direction);
    params.set("offset", String(offset));
    const result = await deps.api<ListResponse>("GET", `/api/weeks/${weekStart}/games?${params}`);
    // Une réponse arrivée après un changement de recherche, de tri, de remise, de catégorie ou de semaine est ignorée.
    if (mine !== turn.current || !unchanged()) return;
    if (result.ok) {
      const all = offset === 0 ? result.data.games : [...games.current, ...result.data.games];
      setState({ games: all, total: result.data.total, error: null, loading: false, savedAt: null });
      if (isDefault({ search, sort: query.sort, direction: query.direction })) {
        deps.store.saveList(weekStart!, category!, {
          minDiscount: appliedDiscount, games: all, total: result.data.total }, deps.now().toISOString());
      }
    } else if (result.error === "not_signed_in") onExpired();
    else {
      const kept = offset === 0 && (result.error === "offline" || result.error === "unreachable") ? keptCopy() : null;
      if (kept) setState({ games: kept.data.games, total: kept.data.total, error: null, loading: false, savedAt: kept.savedAt });
      else setState((previous) => ({ ...previous, error: result.error, loading: false }));
    }
  }, [deps, weekStart, category, search, query.sort, query.direction, appliedDiscount, onExpired, keptCopy]);

  // Tout changement de ce qui est demandé repart de la première page.
  useEffect(() => {
    const mine = ++turn.current;
    setState(EMPTY);
    if (weekStart === null || category === null) return;
    if (offline) {
      const kept = keptCopy();
      if (kept) setState({ ...EMPTY, games: kept.data.games, total: kept.data.total, savedAt: kept.savedAt });
      return;
    }
    setState({ ...EMPTY, loading: true });
    void fetchPage(0, mine);
    return () => { turn.current++; };
  }, [weekStart, category, search, query.sort, query.direction, appliedDiscount, offline, retry, fetchPage, keptCopy]);

  const more = useCallback(() => {
    if (state.loading || state.total === null || state.games.length >= state.total) return;
    // Sans connexion, la suite n'existe pas sur l'appareil : l'erreur le dit.
    if (offline) return setState((previous) => ({ ...previous, error: "offline" }));
    // La copie gardée n'est pas celle de la recherche en cours : la liste est relue depuis le début.
    if (state.savedAt !== null) return setRetry((n) => n + 1);
    setState((previous) => ({ ...previous, loading: true, error: null }));
    void fetchPage(games.current.length, turn.current);
  }, [state.loading, state.total, state.games.length, state.savedAt, offline, fetchPage]);

  return { ...state, hasMore: state.total !== null && state.games.length < state.total, more };
}
