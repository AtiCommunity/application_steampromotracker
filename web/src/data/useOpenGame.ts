import { useEffect, useRef, useState } from "react";
import type { Game } from "../../../server/src/api.ts";
import type { Api } from "../api/client.ts";
import type { LiveInfo } from "./liveContext.ts";

const differs = (a: Game, b: Game) =>
  a.finalCents !== b.finalCents || a.discountPct !== b.discountPct || a.endsAt !== b.endsAt || a.endedAt !== b.endedAt;

/**
 * La fiche ouverte : à chaque collecte signalée, relit ce seul jeu et dit s'il a changé (`fresh`) ou
 * n'est plus listé (`gone`). Rien n'est remplacé sans que l'utilisateur le demande (`apply`).
 */
export function useOpenGame(game: Game, api: Api | undefined, offline: boolean, info: LiveInfo | null) {
  const [state, setState] = useState<{ appid: number; fresh: Game | null; gone: boolean }>({ appid: game.appid, fresh: null, gone: false });
  const [applied, setApplied] = useState<Game | null>(null);
  const shown = useRef(game);
  shown.current = applied ?? game;
  const signal = info?.signal ?? 0;

  // Un autre jeu, ou un jeu relu par la liste : on repart de zéro.
  useEffect(() => { setApplied(null); setState({ appid: game.appid, fresh: null, gone: false }); }, [game]);

  useEffect(() => {
    if (!api || offline || !info || signal === 0) return;
    const path = info.visitor
      ? `/api/public/game/${game.appid}?country=${info.visitor.country}&locale=${info.visitor.locale}${info.visitor.week ? `&week=${info.visitor.week}` : ""}`
      : info.weekStart ? `/api/weeks/${info.weekStart}/game/${game.appid}` : null;
    if (!path) return;
    let current = true;
    api<Game>("GET", path).then((result) => {
      if (!current) return;
      if (result.ok) setState({ appid: game.appid, fresh: differs(shown.current, result.data) ? result.data : null, gone: false });
      else if (result.status === 404) setState({ appid: game.appid, fresh: null, gone: true });
    }).catch(() => {});
    return () => { current = false; };
  }, [signal, game.appid, api, offline]);

  const mine = state.appid === game.appid;
  return {
    shown: applied ?? game,
    fresh: mine ? state.fresh : null,
    gone: mine && state.gone,
    apply: () => { if (state.fresh) { setApplied(state.fresh); setState({ appid: game.appid, fresh: null, gone: false }); } },
  };
}
