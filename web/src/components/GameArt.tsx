import { useState } from "react";

/** Visuel d'un jeu (`wide` : cadre 16/9 de la galerie, pour que l'image ne saute pas quand la galerie arrive) ; absent ou illisible (hors connexion), le nom le remplace. */
export function GameArt({ src, name, wide = false }: { src: string | null; name: string; wide?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (src === null || failed === src) return <div className={wide ? "art art-wide art-missing" : "art art-missing"} aria-hidden="true">{name}</div>;
  return <img className={wide ? "art art-wide" : "art"} src={src} alt="" width={460} height={215} loading="lazy" onError={() => setFailed(src)} />;
}
