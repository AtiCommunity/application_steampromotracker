import { useEffect, useState } from "react";
import type { GameMedia } from "../../../server/src/api.ts";
import type { Api } from "../api/client.ts";

/**
 * Les captures et trailers d'un jeu, lus à l'ouverture de sa fiche. Hors connexion ils ne sont pas demandés ;
 * en cas d'erreur ou sans média ils restent absents : la fiche garde l'image du jeu seule.
 */
export function useMedia(api: Api | undefined, appid: number, offline: boolean, visitor: boolean): GameMedia | null {
  const [loaded, setLoaded] = useState<{ appid: number; media: GameMedia } | null>(null);
  useEffect(() => {
    if (!api || offline) return;
    let current = true;
    api<GameMedia>("GET", visitor ? `/api/public/games/${appid}/media` : `/api/games/${appid}/media`)
      .then((result) => { if (current && result.ok) setLoaded({ appid, media: result.data }); })
      .catch(() => {});
    return () => { current = false; };
  }, [api, appid, offline, visitor]);
  const media = loaded?.appid === appid ? loaded.media : null;
  return media && (media.trailers.length > 0 || media.screenshots.length > 0) ? media : null;
}
