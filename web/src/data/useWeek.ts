/** La semaine affichée : chargement, actualisation et attente de la première collecte. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Profile, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";
import type { ViewProps } from "../views/types.ts";
import { loadWeek, loadWeeks, type Loaded } from "./load.ts";

const POLL_MS = 5000;
const POLL_LIMIT = 36; // trois minutes
const STALE_MS = 300_000;

export interface WeekState {
  weeks: Loaded<WeeksResponse> | null;
  /** Le lundi affiché, ou null s'il n'y a encore aucune liste. */
  weekStart: string | null;
  week: Loaded<WeekResponse> | null;
}

export function useWeek(requested: string | null, { deps, onExpired, onProfile }: ViewProps) {
  const [state, setState] = useState<WeekState>({ weeks: null, weekStart: requested, week: null });
  const latest = useRef(0);
  const loadedAt = useRef(0);
  const polls = useRef(0);
  const [round, setRound] = useState(0);

  const load = useCallback(async () => {
    // Une réponse arrivée après un changement de semaine est ignorée.
    const turn = ++latest.current;
    const weeks = await loadWeeks(deps);
    if (turn !== latest.current) return;
    if (weeks.kind === "expired") return onExpired();
    const weekStart = requested
      ?? (weeks.kind === "fresh" || weeks.kind === "saved" ? weeks.data.weeks[0]?.weekStart ?? null : null);
    const week = weekStart ? await loadWeek(deps, weekStart) : null;
    if (turn !== latest.current) return;
    if (week?.kind === "expired") return onExpired();
    loadedAt.current = deps.now().getTime();
    setState({ weeks, weekStart, week });
    setRound((n) => n + 1);
  }, [deps, onExpired, requested]);

  useEffect(() => {
    setState((previous) => (previous.weekStart === requested || requested === null
      ? previous : { weeks: previous.weeks, weekStart: requested, week: null }));
    void load();
    return () => { latest.current++; };
  }, [load, requested]);

  const pending = state.weeks?.kind === "fresh" && state.weeks.data.lastSuccessAt === null
    && state.weeks.data.lastFailure === null;
  useEffect(() => {
    if (!pending || polls.current >= POLL_LIMIT) return;
    const timer = setTimeout(() => {
      polls.current++;
      void load();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [pending, round, load]);

  useEffect(() => {
    const comeBack = () => {
      if (document.visibilityState === "visible" && deps.now().getTime() - loadedAt.current > STALE_MS) void load();
    };
    document.addEventListener("visibilitychange", comeBack);
    return () => document.removeEventListener("visibilitychange", comeBack);
  }, [deps, load]);

  const refresh = useCallback(async () => {
    const [profile] = await Promise.all([deps.api<Profile>("GET", "/api/me"), load()]);
    if (profile.ok) onProfile(profile.data);
  }, [deps, load, onProfile]);

  /** Relit seulement la semaine affichée, sans toucher à ce qui est à l'écran tant que la réponse n'est pas là. */
  const reloadWeek = useCallback(async () => {
    const turn = ++latest.current;
    const weekStart = state.weekStart;
    if (!weekStart) return;
    const week = await loadWeek(deps, weekStart);
    if (turn !== latest.current) return;
    if (week.kind === "expired") return onExpired();
    if (week.kind === "fresh") setState((previous) => (previous.weekStart === weekStart ? { ...previous, week } : previous));
  }, [deps, onExpired, state.weekStart]);

  return { ...state, refresh, reload: load, reloadWeek };
}
