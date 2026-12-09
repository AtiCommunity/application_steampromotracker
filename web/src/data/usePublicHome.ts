/** L'aperçu de l'accueil d'un visiteur : lu au serveur pour son pays et sa langue. */
import { useCallback, useEffect, useState } from "react";
import type { Country, Locale, PublicHomeResponse } from "../../../server/src/api.ts";
import type { Api, ClientError } from "../api/client.ts";

export type PublicHome =
  | { kind: "loading" }
  | { kind: "ready"; data: PublicHomeResponse }
  | { kind: "error"; error: ClientError };

export function usePublicHome(api: Api, country: Country, locale: Locale, week: string | null = null): { home: PublicHome; retry(): void; reload(): void } {
  const [home, setHome] = useState<PublicHome>({ kind: "loading" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    // Le pays précédent reste à l'écran le temps de la réponse : pas de page blanche à chaque changement.
    void api<PublicHomeResponse>("GET", `/api/public/home?country=${country}&locale=${locale}${week ? `&week=${week}` : ""}`).then((result) => {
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
