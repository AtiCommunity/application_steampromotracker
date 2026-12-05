import type { Translate } from "../i18n/index.ts";

export const STEPS = [1, 10, 25, 50, 60, 70, 75, 80, 90, 100];

/** Le filtre de remise, enregistré sur le compte : la valeur à l'écran est celle qu'a appliquée le serveur. */
export interface Discount {
  value: number;
  /** Un enregistrement est en cours : le choix est affiché, les suivants sont ignorés. */
  busy: boolean;
  /** Hors connexion. */
  disabled: boolean;
  onChange(value: number): void;
}

export function DiscountFilter({ discount, t, compact = false }: { discount: Discount; t: Translate; compact?: boolean }) {
  // Une valeur d'avant les paliers (65, par exemple) reste proposée.
  const options = [...new Set([...STEPS, discount.value])].sort((a, b) => a - b);
  return (
    <label className={compact ? "toolbar-sort discount-compact" : "toolbar-sort"}>
      <span className={compact ? "sr-only" : undefined}>{t("filters.discount")}</span>
      {/* Pas « disabled » pendant l'attente : le clavier garderait sa place. */}
      <select value={discount.value} disabled={discount.disabled} aria-disabled={discount.busy}
        onChange={(e) => { if (!discount.busy) discount.onChange(Number(e.target.value)); }}>
        {options.map((min) => <option key={min} value={min}>{t("filters.discountFrom", { min })}</option>)}
      </select>
    </label>
  );
}
