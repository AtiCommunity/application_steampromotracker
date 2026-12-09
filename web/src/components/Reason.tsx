import type { Game } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/**
 * Pourquoi « Pour vous » propose ce jeu ; rien sans raison. Sur le jeu phare : « Parce que vous avez joué à X » ;
 * dans la fiche (`full`) : la phrase entière, sur plusieurs lignes au besoin. Les petites cartes ne l'affichent pas
 * (trop étroites : le nom du jeu y était coupé).
 */
export function Reason({ game, t, full = false }: { game: Game; t: Translate; full?: boolean }) {
  const { reason } = game;
  if (!reason) return null;
  const text = t(full ? `sheet.reason.${reason.kind}` : `reason.${reason.kind}`, { name: reason.name });
  return <p className={full ? "reason reason-full" : "reason"} title={full ? undefined : text}>{text}</p>;
}
