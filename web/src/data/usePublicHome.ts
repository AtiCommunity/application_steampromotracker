/** L'aperçu de l'accueil d'un visiteur : lu au serveur pour son pays et sa langue. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Country, Locale, PublicHomeResponse } from "../../../server/src/api.ts";
import type { Api, ClientError } from "../api/client.ts";
import { publicHomeKey, takeArrivalHome } from "./memory.ts";

/** L'adresse de l'accueil d'un visiteur ; l'arrivée du site la lit aussi, avant même de savoir s'il l'est. */
export const publicHomePath = (country: Country, locale: Locale, week: string | null = null): string =>
  `/api/public/home?country=${country}&locale=${locale}${week ? `&week=${week}` : ""}`;

export type PublicHome =
  | { kind: "loading" }
  | { kind: "ready"; data: PublicHomeResponse }
  | { kind: "error"; error: ClientError };

export function usePublicHome(api: Api, country: Country, locale: Locale, week: string | null = null): { home: PublicHome; retry(): void; reload(): void } {
  // Lu à l'arrivée du site : le premier écran n'attend pas un second appel.
  const arrived = useRef<PublicHomeResponse | null | undefined>(undefined);
  if (arrived.current === undefined) arrived.current = week === null ? takeArrivalHome(publicHomeKey(country, locale)) : null;
  const [home, setHome] = useState<PublicHome>(() => arrived.current ? { kind: "ready", data: arrived.current } : { kind: "loading" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (arrived.current) { arrived.current = null; return; }
    let current = true;
    // Le pays précédent reste à l'écran le temps de la réponse : pas de page blanche à chaque changement.
    void api<PublicHomeResponse>("GET", publicHomePath(country, locale, week)).then((result) => {
      if (!current) return;
      setHome(result.ok ? { kind: "ready", data: result.data } : { kind: "error", error: result.error });
    });
    return () => { current = false; };
  }, [api, country, locale, week, round]);
  const retry = useCallback(() => { setHome({ kind: "loading" }); setRound((n) => n + 1); }, []);
  /** Relit en silence : l'ancien contenu reste à l'écran jusqu'à la réponse. */
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { home, retry, reload };
}
