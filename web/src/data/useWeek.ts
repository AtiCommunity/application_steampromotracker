/** La semaine affichée : chargement, actualisation et attente de la première collecte. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Profile, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";
import type { ViewProps } from "../views/types.ts";
import { loadWeek, loadWeeks, type Loaded } from "./load.ts";
import { isFresh, ownerOf, rememberedWeek, rememberedWeeks, rememberWeek, rememberWeeks } from "./memory.ts";

const POLL_MS = 5000;
const POLL_LIMIT = 36; // trois minutes
const STALE_MS = 300_000;

export interface WeekState {
  weeks: Loaded<WeeksResponse> | null;
  /** Le lundi affiché, ou null s'il n'y a encore aucune liste. */
  weekStart: string | null;
  week: Loaded<WeekResponse> | null;
}

/** Ce que la mémoire du site a déjà : la liste des semaines et la semaine demandée (ou la plus récente). */
function remembered(owner: string, requested: string | null): WeekState {
  const weeks = rememberedWeeks(owner);
  const weekStart = requested ?? weeks?.data.weeks[0]?.weekStart ?? null;
  const week = weekStart ? rememberedWeek(owner, weekStart) : null;
  return {
    weeks: weeks ? { kind: "fresh", data: weeks.data } : null,
    weekStart,
    week: week ? { kind: "fresh", data: week.data } : null,
  };
}

export function useWeek(requested: string | null, { deps, profile, onExpired, onProfile }: ViewProps) {
  const owner = ownerOf(profile);
  const [state, setState] = useState<WeekState>(() => remembered(owner, requested));
  const latest = useRef(0);
  const loadedAt = useRef(0);
  const polls = useRef(0);
  const [round, setRound] = useState(0);

  /** `force` : relire le serveur même si la mémoire est récente (actualisation, signal du serveur). */
  const load = useCallback(async (force = true) => {
    // Une réponse arrivée après un changement de semaine est ignorée.
    const turn = ++latest.current;
    const now = deps.now().getTime();
    const memoryWeeks = rememberedWeeks(owner);
    const memoryDay = requested ?? memoryWeeks?.data.weeks[0]?.weekStart ?? null;
    const memoryWeek = memoryDay ? rememberedWeek(owner, memoryDay) : null;
    // Tout est déjà là et récent : rien à demander (ni d'écran de chargement). Une première collecte en cours se relit
    // au rythme du sondage, pas à chaque affichage : la lecture de l'arrivée, vieille de moins de 5 s, suffit.
    const waiting = memoryWeeks?.data.lastSuccessAt === null && memoryWeeks.data.lastFailure === null;
    const settled = !waiting || (memoryWeeks !== null && now - memoryWeeks.at < POLL_MS);
    if (!force && settled && isFresh(memoryWeeks, now) && (memoryDay === null || isFresh(memoryWeek, now))) {
      // Rien relu : l'âge de la lecture de l'arrivée compte pour le retour sur l'onglet.
      loadedAt.current = memoryWeeks?.at ?? now;
      return;
    }
    const weeks = await loadWeeks(deps);
    if (turn !== latest.current) return;
    if (weeks.kind === "expired") return onExpired();
    const weekStart = requested
      ?? (weeks.kind === "fresh" || weeks.kind === "saved" ? weeks.data.weeks[0]?.weekStart ?? null : null);
    const week = weekStart ? await loadWeek(deps, weekStart) : null;
    if (turn !== latest.current) return;
    if (week?.kind === "expired") return onExpired();
    loadedAt.current = deps.now().getTime();
    if (weeks.kind === "fresh") rememberWeeks(owner, weeks.data, loadedAt.current);
    if (week?.kind === "fresh") rememberWeek(owner, week.data, loadedAt.current);
    setState({ weeks, weekStart, week });
    setRound((n) => n + 1);
  }, [deps, onExpired, owner, requested]);

  useEffect(() => {
    // Une semaine déjà lue s'affiche tout de suite ; sinon l'écran attend la sienne.
    // L'accueil (`requested` nul) est toujours la semaine courante : revenir d'une semaine passée ne la garde pas.
    setState((previous) => {
      if (requested === null) {
        const latest = (previous.weeks?.kind === "fresh" || previous.weeks?.kind === "saved" ? previous.weeks.data.weeks[0]?.weekStart : null) ?? null;
        return previous.weekStart === latest ? previous : remembered(owner, null);
      }
      if (previous.weekStart === requested) return previous;
      const known = rememberedWeek(owner, requested);
      return { weeks: previous.weeks, weekStart: requested, week: known ? { kind: "fresh", data: known.data } : null };
    });
    void load(false);
    return () => { latest.current++; };
  }, [load, owner, requested]);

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
    const [me] = await Promise.all([deps.api<Profile>("GET", "/api/me"), load()]);
    if (me.ok) onProfile(me.data);
  }, [deps, load, onProfile]);

  /** Relit seulement la semaine affichée, sans toucher à ce qui est à l'écran tant que la réponse n'est pas là. */
  const reloadWeek = useCallback(async () => {
    const turn = ++latest.current;
    const weekStart = state.weekStart;
    if (!weekStart) return;
    const week = await loadWeek(deps, weekStart);
    if (turn !== latest.current) return;
    if (week.kind === "expired") return onExpired();
    if (week.kind === "fresh") rememberWeek(owner, week.data, deps.now().getTime());
    if (week.kind === "fresh") setState((previous) => (previous.weekStart === weekStart ? { ...previous, week } : previous));
  }, [deps, onExpired, owner, state.weekStart]);

  return { ...state, refresh, reload: load, reloadWeek };
}
