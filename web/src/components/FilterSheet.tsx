import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Translate } from "../i18n/index.ts";

/** Glissement vers le bas, en pixels, à partir duquel la feuille se ferme. */
export const CLOSE_DRAG = 90;

/** Sur téléphone, les filtres montent du bas dans une feuille : un glissement vers le bas sur la poignée, Échap ou « Voir N jeux » la referment et le focus revient au bouton. */
export function FilterSheet({ total, t, onClose, children }: { total: number | null; t: Translate; onClose(): void; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    sheet.current?.focus();
    return () => (opener.current as HTMLElement | null)?.focus?.();
  }, []);
  // Glissement de la poignée : la feuille suit le doigt vers le bas, et se ferme au-delà du seuil ou si le geste est vif.
  const drag = useRef<{ y: number; at: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const start = (e: PointerEvent) => { drag.current = { y: e.clientY, at: e.timeStamp }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e: PointerEvent) => { if (drag.current) setOffset(Math.max(0, e.clientY - drag.current.y)); };
  const end = (e: PointerEvent) => {
    const from = drag.current;
    drag.current = null;
    if (!from) return;
    const moved = Math.max(0, e.clientY - from.y);
    const fast = moved > 30 && moved / Math.max(1, e.timeStamp - from.at) > 0.5;
    if (moved >= CLOSE_DRAG || fast) onClose();
    else setOffset(0);
  };
  return (
    <>
      <div className="filter-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={sheet} className="filter-sheet" role="dialog" aria-modal="true" aria-label={t("filters.label")} tabIndex={-1}
        style={offset > 0 ? { transform: `translateY(${offset}px)`, transition: "none", animation: "none" } : undefined}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
        <div className="filter-sheet-grip" data-testid="filter-sheet-grip" aria-hidden="true"
          onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><span /></div>
        <div className="filter-sheet-body">{children}</div>
        <div className="filter-sheet-foot">
          <button type="button" className="button" onClick={onClose}>
            {total === null ? t("filters.applyNone") : t("filters.apply", { total: total.toLocaleString() })}
          </button>
        </div>
      </div>
    </>
  );
}
