import { useEffect, useState } from "react";
import type { Translate } from "../i18n/index.ts";

const DELAY_MS = 300;
const fromCents = (cents: number | null) => (cents === null ? "" : String(cents / 100));

/** Le prix maximum, saisi en unité monétaire entière et envoyé en centimes ; champ vide : pas de filtre. */
export function PriceFilter({ value, currency, disabled, t, onChange, bare = false }: {
  value: number | null; currency: string; disabled: boolean; t: Translate; onChange(cents: number | null): void;
  /** Sans libellé visible : le titre de la section le porte. */
  bare?: boolean;
}) {
  const [draft, setDraft] = useState(fromCents(value));
  // Une valeur remise à zéro d'en haut (autre onglet, autre semaine) vide aussi le champ.
  useEffect(() => setDraft(fromCents(value)), [value]);
  // Le prix n'est envoyé qu'une fois la frappe terminée ; zéro, négatif ou décimal ne sont pas envoyés.
  useEffect(() => {
    const cents = draft.trim() === "" ? null : /^\d{1,7}$/.test(draft.trim()) && Number(draft) >= 1 ? Number(draft) * 100 : undefined;
    if (cents === undefined || cents === value) return;
    const timer = setTimeout(() => onChange(cents), DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, value, onChange]);
  const label = t("filters.maxPrice", { currency });
  return (
    <label className="toolbar-sort">
      <span className={bare ? "sr-only" : undefined}>{label}</span>
      <input type="number" inputMode="numeric" min={1} step={1} aria-label={label} value={draft} disabled={disabled}
        onChange={(e) => setDraft(e.target.value)} />
    </label>
  );
}
