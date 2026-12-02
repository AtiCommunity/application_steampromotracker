import type { Game } from "../../../server/src/api.ts";
import { useMark } from "../data/marks.tsx";
import type { Translate } from "../i18n/index.ts";

/** « Suivre » (un cœur, pressé quand le jeu est suivi) et « Masquer » ; le jeu les décrit par son nom. */
export function MarkButtons({ game, t, describedBy, labelled }: {
  game: Game; t: Translate; describedBy: string;
  /** Le texte est écrit à côté de l'icône (fiche) ; sinon l'icône seule (ligne). */
  labelled: boolean;
}) {
  const mark = useMark(game.appid);
  if (!mark) return null;
  const followed = mark.followed(game);
  const disabled = mark.offline || mark.busy;
  // Hors connexion, le titre dit pourquoi les boutons sont éteints.
  const title = mark.offline ? t("error.offline") : undefined;
  return (
    <div className={labelled ? "marks marks-labelled" : "marks"}>
      <button type="button" className="button button-quiet mark-follow" aria-pressed={followed} aria-describedby={describedBy}
        disabled={disabled} title={title} onClick={() => void (followed ? mark.unmark() : mark.mark("follow"))}>
        <span aria-hidden="true">{followed ? "♥" : "♡"}</span>
        <span className={labelled ? undefined : "sr-only"}>{t("mark.follow")}</span>
      </button>
      <button type="button" className="button button-quiet mark-hide" aria-describedby={describedBy}
        disabled={disabled} title={title} onClick={() => void mark.mark("hide")}>
        <span aria-hidden="true">✕</span>
        <span className={labelled ? undefined : "sr-only"}>{t("mark.hide")}</span>
      </button>
    </div>
  );
}
