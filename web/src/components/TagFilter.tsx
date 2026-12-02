import { useState } from "react";
import type { TagsResponse } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import type { Translate } from "../i18n/index.ts";

/** Étiquettes cumulables : un jeu doit les porter toutes. */
export const MAX_TAGS = 3;

/** Le bouton « Étiquettes (n) » ouvre la liste des étiquettes de la semaine, à cocher trois au plus. */
export function TagFilter({ tags, selected, disabled, loading = false, error = null, t, onOpen, onChange }: {
  tags: TagsResponse["tags"];
  selected: number[];
  /** Hors connexion, ou liste figée. */
  disabled: boolean;
  loading?: boolean;
  error?: ClientError | null;
  t: Translate;
  /** Première ouverture : la liste des étiquettes se lit à ce moment. */
  onOpen?(): void;
  onChange(ids: number[]): void;
}) {
  const [open, setOpen] = useState(false);
  const full = selected.length >= MAX_TAGS;
  const toggle = () => {
    if (!open) onOpen?.();
    setOpen(!open);
  };
  return (
    <div className="tag-filter">
      <button type="button" className="button button-quiet" disabled={disabled}
        aria-expanded={open && !disabled} aria-controls="tag-panel" onClick={toggle}>
        {t("filters.tags", { count: selected.length })}
      </button>
      {open && !disabled && (
        <div id="tag-panel" className="tag-panel" role="group" aria-label={t("filters.tags.label")}>
          {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
          {loading && <p className="loading" role="status">{t("app.loading")}</p>}
          {!loading && !error && tags.length === 0 && <p className="muted">{t("filters.tags.none")}</p>}
          {full && <p className="muted">{t("filters.tags.max", { max: MAX_TAGS })}</p>}
          <ul className="tag-options">
            {tags.map((tag) => {
              const on = selected.includes(tag.id);
              return (
                <li key={tag.id}>
                  <button type="button" className="button button-quiet" aria-pressed={on} disabled={full && !on}
                    onClick={() => onChange(on ? selected.filter((id) => id !== tag.id) : [...selected, tag.id])}>
                    {tag.name} ({tag.count})
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
