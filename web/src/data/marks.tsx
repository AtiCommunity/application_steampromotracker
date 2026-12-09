/** Suivre ou masquer un jeu : l'écran change tout de suite, le serveur confirme ensuite (sinon l'écran revient en arrière). */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Game, MarkKind, MarksResponse } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import type { ViewProps } from "../views/types.ts";

/** Combien de temps la ligne « Jeu masqué. Annuler » reste affichée. */
export const UNDO_MS = 8000;

/** L'état d'un jeu depuis le début de la visite : absent, c'est celui que le serveur a donné. */
type Override = MarkKind | null;

export interface MarksApi {
  /** Le jeu est-il suivi ? Tient compte des changements de cette visite. */
  followed(game: Game): boolean;
  /** Le suivi de ce jeu a changé pendant cette visite (la liste du serveur ne le sait pas encore). */
  changed(appid: number): boolean;
  /** Les jeux masqués pendant cette visite : leurs lignes ne sont plus montrées. */
  hidden: ReadonlySet<number>;
  busy(appid: number): boolean;
  offline: boolean;
  mark(appid: number, kind: MarkKind): Promise<void>;
  unmark(appid: number): Promise<void>;
  /** Le dernier jeu masqué, tant que l'annulation est offerte. */
  undo: { appid: number } | null;
  undoHide(): Promise<void>;
  error: ClientError | null;
  /** Un autre appareil a changé des marques : relit celles du compte et met à jour ♥ et masqués sur place. */
  applyRemote(known: readonly number[]): Promise<void>;
}

const MarksContext = createContext<MarksApi | null>(null);
export const MarksProvider = MarksContext.Provider;

/** Les marques de la page : à créer une fois (la semaine), `find` retrouve un jeu connu par son numéro. */
export function useMarksController(
  { deps, offline, onExpired }: Pick<ViewProps, "deps" | "offline" | "onExpired">,
  find: (appid: number) => Game | undefined,
  onHidden: (appid: number) => void,
  /** Un suivi vient d'être ajouté ou retiré (le serveur l'a confirmé) : les rubriques qui l'affichent sont à relire. */
  onFollowChanged: () => void = () => {},
): MarksApi {
  const [overrides, setOverrides] = useState<Record<number, Override>>({});
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const [undo, setUndo] = useState<{ appid: number; previous: Override } | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  // Les valeurs lues par des fonctions asynchrones : le rendu courant, pas celui du départ.
  const latest = useRef({ overrides, pending });
  latest.current = { overrides, pending };

  const current = useCallback((appid: number): Override => {
    const known = latest.current.overrides[appid];
    return known !== undefined ? known : find(appid)?.followed ? "follow" : null;
  }, [find]);

  const set = (appid: number, value: Override) => setOverrides((all) => ({ ...all, [appid]: value }));

  /** Change la marque d'un jeu : écran d'abord, serveur ensuite, retour en arrière si le serveur refuse. */
  const change = useCallback(async (appid: number, next: Override): Promise<boolean> => {
    if (offline || latest.current.pending.has(appid)) return false;
    const previous = current(appid);
    setError(null);
    set(appid, next);
    setPending((all) => new Set(all).add(appid));
    const result = next === null
      ? await deps.api("DELETE", `/api/games/${appid}/mark`)
      : await deps.api("PUT", `/api/games/${appid}/mark`, { mark: next });
    setPending((all) => { const rest = new Set(all); rest.delete(appid); return rest; });
    if (result.ok) {
      if (previous === "follow" || next === "follow") onFollowChanged();
      return true;
    }
    set(appid, previous);
    if (result.error === "not_signed_in") onExpired();
    else setError(result.error);
    return false;
  }, [deps, offline, current, onExpired, onFollowChanged]);

  const mark = useCallback(async (appid: number, kind: MarkKind) => {
    if (offline) return;
    const previous = current(appid);
    if (kind === "hide") onHidden(appid);
    if (await change(appid, kind) && kind === "hide") setUndo({ appid, previous });
  }, [change, current, offline, onHidden]);

  const unmark = useCallback(async (appid: number) => { await change(appid, null); }, [change]);

  const undoHide = useCallback(async () => {
    if (!undo) return;
    setUndo(null);
    await change(undo.appid, undo.previous);
  }, [undo, change]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const applyRemote = useCallback(async (known: readonly number[]) => {
    const result = await deps.api<MarksResponse>("GET", "/api/marks");
    if (!result.ok) {
      if (result.error === "not_signed_in") onExpired();
      return;
    }
    const kinds = new Map<number, Override>();
    for (const item of result.data.follow) kinds.set(item.appid, "follow");
    for (const item of result.data.hide) kinds.set(item.appid, "hide");
    // Les jeux à l'écran absents des marques ne sont plus suivis ni masqués : ils redeviennent comme le serveur les donne.
    const next: Record<number, Override> = {};
    for (const appid of new Set([...known, ...kinds.keys()])) next[appid] = kinds.get(appid) ?? null;
    // Un changement local encore en route reste tel qu'il est : la réponse du serveur n'a pas encore son effet.
    setOverrides((previous) => {
      for (const appid of latest.current.pending) next[appid] = previous[appid] ?? null;
      return next;
    });
  }, [deps, onExpired]);

  const hidden = new Set(Object.entries(overrides).filter(([, v]) => v === "hide").map(([id]) => Number(id)));
  return {
    followed: (game) => (overrides[game.appid] !== undefined ? overrides[game.appid] === "follow" : game.followed),
    changed: (appid) => overrides[appid] === "follow" || overrides[appid] === null,
    hidden, busy: (appid) => pending.has(appid), offline, mark, unmark, undo: undo && { appid: undo.appid }, undoHide, error, applyRemote,
  };
}

/** Les actions d'un jeu ; sans page qui les fournisse (hors des listes), il n'y en a pas. */
export function useMark(appid: number) {
  const marks = useContext(MarksContext);
  if (!marks) return null;
  return {
    mark: (kind: MarkKind) => marks.mark(appid, kind),
    unmark: () => marks.unmark(appid),
    busy: marks.busy(appid),
    offline: marks.offline,
    followed: marks.followed,
  };
}
