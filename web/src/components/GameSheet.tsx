import { useEffect, useRef } from "react";
import type { Game, Locale } from "../../../server/src/api.ts";
import { formatDate } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { PriceBlock } from "./PriceBlock.tsx";

export function GameSheet({ game, locale, t, modal, onClose }: {
  game: Game; locale: Locale; t: Translate; modal: boolean; onClose(): void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const appid = useRef(game.appid);
  appid.current = game.appid;

  // En quittant la fiche, le focus revient à la tuile du jeu affiché en dernier.
  // Déclaré en premier : à la fermeture, il passe après la levée d'`inert` ci-dessous.
  const wasModal = useRef(modal);
  wasModal.current = modal;
  useEffect(() => () => {
    queueMicrotask(() => document.querySelector<HTMLElement>(`a.tile[data-appid="${appid.current}"]`)?.focus());
  }, []);

  // Plein écran : le focus entre dans la fiche et la navigation derrière devient inactive.
  useEffect(() => {
    if (!modal) return;
    const nav = document.querySelector("nav");
    nav?.setAttribute("inert", "");
    closeButton.current?.focus();
    return () => nav?.removeAttribute("inert");
  }, [modal]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onClose]);

  const Box = modal ? "div" : "aside";
  return (
    <Box className="sheet" aria-labelledby="sheet-title" {...(modal ? { role: "dialog", "aria-modal": true } : {})}>
      <button ref={closeButton} type="button" className="button button-quiet sheet-close" onClick={onClose}>
        {t("action.close")}
      </button>
      <GameArt key={game.appid} src={game.imageUrl} name={game.name} />
      <div className="sheet-body">
        <h2 id="sheet-title">{game.name}</h2>
        <p className="tile-meta">
          <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
          {game.isNew && !game.endedAt && <span className="badge">{t("game.new")}</span>}
          {game.endedAt && <span className="badge badge-ended">{t("game.ended")}</span>}
        </p>
        <PriceBlock game={game} locale={locale} t={t} />
        {game.endedAt
          ? <p>{t("sheet.endedOn", { date: formatDate(game.endedAt, locale) })}</p>
          : game.endsAt && <p>{t("sheet.endsAt", { date: formatDate(game.endsAt, locale) })}</p>}
        <p className="muted">{t("sheet.collectedAt", { date: formatDate(game.collectedAt, locale) })}</p>
        <a className="button sheet-store" href={game.storeUrl} target="_blank" rel="noopener noreferrer">{t("sheet.store")}</a>
      </div>
    </Box>
  );
}
