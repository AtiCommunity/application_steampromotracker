import { useEffect, useRef, type ReactNode } from "react";
import type { Translate } from "../i18n/index.ts";

/** Sur téléphone, les filtres montent du bas dans une feuille : Échap ou « Voir N jeux » la referment et le focus revient au bouton. */
export function FilterSheet({ total, t, onClose, children }: { total: number | null; t: Translate; onClose(): void; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    sheet.current?.focus();
    return () => (opener.current as HTMLElement | null)?.focus?.();
  }, []);
  return (
    <>
      <div className="filter-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={sheet} className="filter-sheet" role="dialog" aria-modal="true" aria-label={t("filters.label")} tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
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
