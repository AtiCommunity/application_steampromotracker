import { useState } from "react";

/** Visuel d'un jeu ; absent ou illisible (hors connexion), le nom le remplace. */
export function GameArt({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (src === null || failed === src) return <div className="art art-missing" aria-hidden="true">{name}</div>;
  return <img className="art" src={src} alt="" width={460} height={215} loading="lazy" onError={() => setFailed(src)} />;
}
