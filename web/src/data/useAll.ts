/** « Tout » : le catalogue de la semaine, lu page par page sur le serveur. Jamais gardé sur l'appareil. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AllResponse, AllSort, Game } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import type { ViewProps } from "../views/types.ts";

export const SEARCH_DELAY_MS = 300;

export interface AllQuery {
  search: string;
  sort: AllSort;
}

export const DEFAULT_ALL_QUERY: AllQuery = { search: "", sort: "discount" };

export interface AllState {
  games: Game[];
  /** Nul tant que la première page n'est pas arrivée. */
  total: number | null;
  loading: boolean;
  error: ClientError | null;
  hasMore: boolean;
  more(): void;
}

/** `weekStart` nul : « Tout » n'est pas ouvert, rien n'est demandé. */
export function useAll(
  weekStart: string | null, query: AllQuery, { deps, offline, onExpired }: ViewProps, appliedDiscount: number,
): AllState {
  const [state, setState] = useState<{ games: Game[]; total: number | null; error: ClientError | null; loading: boolean }>(
    { games: [], total: null, error: null, loading: false });
  const [search, setSearch] = useState(query.search);
  const turn = useRef(0);
  const games = useRef<Game[]>([]);
  games.current = state.games;

  // La recherche n'est envoyée qu'une fois la frappe terminée.
  useEffect(() => {
    if (query.search === search) return;
    const timer = setTimeout(() => setSearch(query.search), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query.search, search]);

  const fetchPage = useCallback(async (offset: number, mine: number) => {
    const params = new URLSearchParams({ search, sort: query.sort, offset: String(offset) });
    const result = await deps.api<AllResponse>("GET", `/api/weeks/${weekStart}/all?${params}`);
    // Une réponse arrivée après un changement de recherche, de tri, de remise ou de semaine est ignorée.
    if (mine !== turn.current) return;
    if (result.ok) {
      setState({ games: offset === 0 ? result.data.games : [...games.current, ...result.data.games],
        total: result.data.total, error: null, loading: false });
    } else if (result.error === "not_signed_in") onExpired();
    else setState((previous) => ({ ...previous, error: result.error, loading: false }));
  }, [deps, weekStart, search, query.sort, onExpired]);

  // Tout changement de ce qui est demandé repart de la première page.
  useEffect(() => {
    const mine = ++turn.current;
    setState({ games: [], total: null, error: null, loading: false });
    if (weekStart === null || offline) return;
    setState((previous) => ({ ...previous, loading: true }));
    void fetchPage(0, mine);
    return () => { turn.current++; };
  }, [weekStart, search, query.sort, appliedDiscount, offline, fetchPage]);

  const more = useCallback(() => {
    if (state.loading || state.total === null || state.games.length >= state.total) return;
    setState((previous) => ({ ...previous, loading: true, error: null }));
    void fetchPage(games.current.length, turn.current);
  }, [state.loading, state.total, state.games.length, fetchPage]);

  return { ...state, hasMore: state.total !== null && state.games.length < state.total, more };
}
