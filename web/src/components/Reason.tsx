import type { Game } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/** « Parce que vous avez joué à X » : pourquoi « Pour vous » propose ce jeu ; rien sans raison. */
export function Reason({ game, t }: { game: Game; t: Translate }) {
  const { reason } = game;
  if (!reason) return null;
  return <p className="reason" title={t(`reason.${reason.kind}`, { name: reason.name })}>{t(`reason.${reason.kind}`, { name: reason.name })}</p>;
}
