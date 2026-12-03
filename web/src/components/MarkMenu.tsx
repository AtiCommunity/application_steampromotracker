import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Game } from "../../../server/src/api.ts";
import { useMark } from "../data/marks.tsx";
import type { Translate } from "../i18n/index.ts";

/**
 * Le bouton « ⋯ » d'un jeu : un menu avec « Suivre » (ou « Ne plus suivre ») et « Masquer ».
 * Un ♥ à côté du bouton montre qu'un jeu est suivi sans ouvrir le menu. Le jeu décrit le bouton par son nom.
 */
export function MarkMenu({ game, t, describedBy }: { game: Game; t: Translate; describedBy: string }) {
  const mark = useMark(game.appid);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // Un appui ailleurs, ou le focus qui quitte le menu, le ferme.
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); };
  }, [open]);

  // À l'ouverture, le focus va sur la première entrée.
  useEffect(() => {
    if (open) root.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open]);

  if (!mark) return null;
  const followed = mark.followed(game);
  const disabled = mark.offline || mark.busy;

  const close = (refocus: boolean) => { setOpen(false); if (refocus) trigger.current?.focus(); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key === "Tab") { setOpen(false); return; }
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const home = event.key === "Home" ? 0 : event.key === "End" ? -1 : null;
    if (!step && home === null) return;
    event.preventDefault();
    const items = [...root.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = home !== null ? (home === 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
    items[next]!.focus();
  };

  return (
    <div className="marks" ref={root} onKeyDown={onKeyDown}>
      {followed && <span className="mark-heart" role="img" aria-label={t("mark.followed")} title={t("mark.followed")}>♥</span>}
      <button type="button" ref={trigger} className="button button-quiet mark-trigger" aria-haspopup="menu"
        aria-expanded={open} aria-controls={open ? menuId : undefined} aria-describedby={describedBy}
        disabled={mark.offline} title={mark.offline ? t("error.offline") : undefined}
        onClick={() => setOpen((was) => !was)}>
        <span aria-hidden="true">⋯</span>
        <span className="sr-only">{t("mark.menu")}</span>
      </button>
      {open && (
        <div className="mark-menu" id={menuId} role="menu" aria-label={t("mark.menu")}>
          <button type="button" role="menuitem" className="mark-item mark-follow" disabled={disabled}
            onClick={() => { close(true); void (followed ? mark.unmark() : mark.mark("follow")); }}>
            <span aria-hidden="true">{followed ? "♥" : "♡"}</span>
            <span>{followed ? t("mark.unfollow") : t("mark.follow")}</span>
          </button>
          <button type="button" role="menuitem" className="mark-item mark-hide" disabled={disabled}
            onClick={() => { close(false); void mark.mark("hide"); }}>
            <span aria-hidden="true">✕</span>
            <span>{t("mark.hide")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
