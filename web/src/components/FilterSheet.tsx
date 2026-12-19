import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Translate } from "../i18n/index.ts";

/** Glissement vers le bas, en pixels, à partir duquel la feuille se ferme quand sa hauteur est inconnue ; sinon c'est la moitié de sa hauteur. */
export const CLOSE_DRAG = 90;
/** Vitesse (px/ms) qui ferme la feuille même sur un glissement court, à partir de 60 px. */
const FLICK = 1;
/** Le doigt doit descendre d'autant avant que le geste soit pris pour un glissement de la feuille (et non un appui). */
const SLOP = 6;
/** Durée de la descente de la feuille à la fermeture, en ms. */
const LEAVE_MS = 200;

/**
 * Sur téléphone, les filtres montent du bas dans une feuille. Un glissement vers le bas la ferme, depuis la poignée
 * ou depuis le contenu quand il est tout en haut (sinon le doigt fait défiler les filtres). Échap ou le fond la referment aussi.
 * La liste se met à jour à chaque filtre ; le focus revient au bouton.
 */
export function FilterSheet({ total, t, onClose, children }: { total: number | null; t: Translate; onClose(): void; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  // Fermeture au glissement : la feuille descend jusqu'en bas (et le fond s'estompe) avant de disparaître.
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const done = useRef(onClose);
  done.current = onClose;
  const close = useRef(() => {
    setEntered(true);
    setHeld(false);
    setLeaving(true);
    timer.current = setTimeout(() => done.current(), LEAVE_MS);
  });
  const [offset, setOffset] = useState(0);
  // Le doigt est posé sur la feuille : elle suit le doigt sans transition. Relâchée, elle revient en place en douceur.
  const [held, setHeld] = useState(false);
  // Une fois l'entrée jouée, l'animation d'entrée est coupée pour qu'elle ne rejoue pas quand on retire le décalage.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    opener.current = document.activeElement;
    sheet.current?.focus();
    // Tant que la feuille est ouverte, un glissement vers le bas ne doit pas recharger la page (tirer pour actualiser).
    const root = document.documentElement;
    const before = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "contain";
    return () => {
      clearTimeout(timer.current);
      root.style.overscrollBehaviorY = before;
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, []);

  // Doigt : écouteurs natifs (non passifs) pour pouvoir retenir le défilement de la page pendant le glissement.
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const threshold = () => (el.offsetHeight > 0 ? el.offsetHeight / 2 : CLOSE_DRAG);
    let from: { y: number; at: number; fromGrip: boolean; top: boolean } | null = null;
    let dragging = false;
    const finish = (moved: number, at: number) => {
      const fast = moved > 60 && at > 0 && moved / at > FLICK;
      if (moved >= threshold() || fast) close.current();
      else { setHeld(false); setOffset(0); }
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) { from = null; return; }
      const grip = !!(e.target as Element | null)?.closest?.(".filter-sheet-grip, .filter-sheet-count");
      from = { y: e.touches[0]!.clientY, at: Date.now(), fromGrip: grip, top: (body.current?.scrollTop ?? 0) <= 0 };
      dragging = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!from) return;
      const dy = e.touches[0]!.clientY - from.y;
      // Depuis le contenu, seul un geste vers le bas, contenu tout en haut, prend la feuille ; sinon le doigt défile.
      // « Tout en haut » se juge au début du geste : un doigt qui remonte les filtres jusqu'en haut ne doit pas, en continuant, entraîner la feuille.
      if (!dragging && dy > SLOP && (from.fromGrip || from.top)) dragging = true;
      if (!dragging) return;
      if (e.cancelable) e.preventDefault();
      setEntered(true);
      setHeld(true);
      setOffset(Math.max(0, dy));
    };
    const onEnd = (e: TouchEvent) => {
      const start = from;
      from = null;
      if (!start || !dragging) return;
      dragging = false;
      const moved = Math.max(0, (e.changedTouches[0]?.clientY ?? start.y) - start.y);
      finish(moved, Date.now() - start.at);
    };
    const onCancel = () => { from = null; dragging = false; setHeld(false); setOffset(0); };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onCancel);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
    };
  }, []);

  // Souris ou stylet : la poignée seule.
  const pointer = useRef<{ y: number; at: number } | null>(null);
  const start = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    pointer.current = { y: e.clientY, at: Date.now() };
    setEntered(true);
    setHeld(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent) => { if (pointer.current) setOffset(Math.max(0, e.clientY - pointer.current.y)); };
  const end = (e: PointerEvent) => {
    const from = pointer.current;
    pointer.current = null;
    if (!from) return;
    setHeld(false);
    const moved = Math.max(0, e.clientY - from.y);
    const limit = sheet.current && sheet.current.offsetHeight > 0 ? sheet.current.offsetHeight / 2 : CLOSE_DRAG;
    if (moved >= limit || (moved > 60 && moved / Math.max(1, Date.now() - from.at) > FLICK)) close.current();
    else setOffset(0);
  };
  return (
    <>
      <div className={leaving ? "filter-backdrop filter-backdrop-leaving" : "filter-backdrop"} onClick={onClose} aria-hidden="true" />
      <div ref={sheet} className="filter-sheet" role="dialog" aria-modal="true" aria-label={t("filters.label")} tabIndex={-1}
        onAnimationEnd={() => setEntered(true)}
        style={leaving ? { transform: "translateY(100%)", transition: `transform ${LEAVE_MS}ms ease-in`, animation: "none" }
          : entered ? { transform: `translateY(${offset}px)`, transition: held ? "none" : "transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)", animation: "none" } : undefined}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
        <div className="filter-sheet-grip" data-testid="filter-sheet-grip" aria-hidden="true"
          onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><span /></div>
        {total !== null && <p className="filter-sheet-count muted" role="status">{t("filters.count", { total: total.toLocaleString() })}</p>}
        <div ref={body} className="filter-sheet-body">{children}</div>
      </div>
    </>
  );
}
