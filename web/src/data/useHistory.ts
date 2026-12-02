import { useEffect, useState } from "react";
import type { PriceHistory } from "../../../server/src/api.ts";
import type { Api } from "../api/client.ts";

/**
 * L'historique de prix d'un jeu, lu à l'ouverture de sa fiche. Hors connexion il n'est pas demandé ;
 * en cas d'erreur il reste absent : la fiche se lit sans la courbe.
 */
export function useHistory(api: Api | undefined, appid: number, offline: boolean): PriceHistory | null {
  const [loaded, setLoaded] = useState<{ appid: number; history: PriceHistory } | null>(null);
  useEffect(() => {
    if (!api || offline) return;
    let current = true;
    api<PriceHistory>("GET", `/api/games/${appid}/history`)
      .then((result) => { if (current && result.ok) setLoaded({ appid, history: result.data }); })
      .catch(() => {});
    return () => { current = false; };
  }, [api, appid, offline]);
  return loaded?.appid === appid ? loaded.history : null;
}
