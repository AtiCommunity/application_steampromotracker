import { useEffect, useRef } from "react";
import type { Game, Locale } from "../../../server/src/api.ts";
import type { Api } from "../api/client.ts";
import type { Translate } from "../i18n/index.ts";
import { GameDetails } from "./GameDetails.tsx";

export function GameSheet({ game, locale, t, modal, onClose, api, offline }: {
  game: Game; locale: Locale; t: Translate; modal: boolean; onClose(): void; api: Api; offline: boolean;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const appid = useRef(game.appid);
  appid.current = game.appid;

  // Le lien d'où l'on vient, relevé avant que la fiche ne prenne le focus : un même jeu peut en avoir deux.
  const opener = useRef<HTMLElement | null>(null);
  const focused = document.activeElement;
  if (focused instanceof HTMLAnchorElement && focused.dataset["appid"] === String(game.appid)) opener.current = focused;

  // En quittant la fiche, le focus revient à ce lien, sinon au premier lien du jeu affiché en dernier.
  // Déclaré en premier : à la fermeture, il passe après la levée d'`inert` ci-dessous.
  useEffect(() => () => {
    queueMicrotask(() => {
      const from = opener.current;
      const same = from?.isConnected && from.dataset["appid"] === String(appid.current);
      (same ? from : document.querySelector<HTMLElement>(`a.tile[data-appid="${appid.current}"]`))?.focus();
    });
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
      <GameDetails game={game} locale={locale} t={t} headingId="sheet-title" api={api} offline={offline} />
    </Box>
  );
}
