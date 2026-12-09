import { useState } from "react";
import { ChipsSkeleton } from "./Skeleton.tsx";
import type { TagsResponse } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import type { Translate } from "../i18n/index.ts";

/** Étiquettes cumulables : un jeu doit les porter toutes. */
export const MAX_TAGS = 3;

/** Les étiquettes de la semaine : une recherche, les choisies en tête, puis la liste qui défile. Trois au plus. */
export function TagPicker({ tags, selected, disabled, loading = false, error = null, t, onChange }: {
  tags: TagsResponse["tags"];
  selected: number[];
  /** Hors connexion, ou liste figée. */
  disabled: boolean;
  loading?: boolean;
  error?: ClientError | null;
  t: Translate;
  onChange(ids: number[]): void;
}) {
  const [search, setSearch] = useState("");
  const full = selected.length >= MAX_TAGS;
  const needle = search.trim().toLocaleLowerCase();
  const shown = needle === "" ? tags : tags.filter((tag) => tag.name.toLocaleLowerCase().includes(needle));
  const chosen = selected.map((id) => tags.find((tag) => tag.id === id)).filter((tag) => tag !== undefined);
  return (
    <div className="tag-picker">
      <input type="search" aria-label={t("filters.tags.search")} placeholder={t("filters.tags.search")} value={search}
        disabled={disabled} onChange={(e) => setSearch(e.target.value)} />
      {chosen.length > 0 && (
        <ul className="tag-chosen" aria-label={t("filters.tags.chosen")}>
          {chosen.map((tag) => (
            <li key={tag.id}>
              <button type="button" className="button button-quiet" disabled={disabled} aria-label={t("filters.tags.remove", { name: tag.name })}
                onClick={() => onChange(selected.filter((id) => id !== tag.id))}>
                <span className="tag-name">{tag.name}</span> <span className="tag-count">✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
      {loading && <ChipsSkeleton t={t} />}
      {!loading && !error && tags.length === 0 && <p className="muted">{t("filters.tags.none")}</p>}
      {full && <p className="muted">{t("filters.tags.max", { max: MAX_TAGS })}</p>}
      <ul className="tag-options">
        {shown.map((tag) => {
          const on = selected.includes(tag.id);
          return (
            <li key={tag.id}>
              <button type="button" className="button button-quiet" title={tag.name} aria-pressed={on} disabled={disabled || (full && !on)}
                onClick={() => onChange(on ? selected.filter((id) => id !== tag.id) : [...selected, tag.id])}>
                <span className="tag-name">{tag.name}</span> <span className="tag-count">({tag.count})</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
