/** Les étiquettes les plus présentes d'une semaine : lues à la première demande, pas gardées hors connexion. */
import { useEffect, useState } from "react";
import type { TagsResponse } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import type { ViewProps } from "../views/types.ts";

export interface WeekTags {
  tags: TagsResponse["tags"];
  loading: boolean;
  error: ClientError | null;
}

/** `wanted` : la liste a été demandée ; `appliedDiscount` : les nombres dépendent de la remise du compte. */
export function useWeekTags(weekStart: string | null, appliedDiscount: number, wanted: boolean,
  { deps, offline, onExpired }: Pick<ViewProps, "deps" | "offline" | "onExpired">,
  /** Un visiteur lit les étiquettes de son pays sur la route publique. */
  visitor?: { country: string; locale: string }): WeekTags {
  const [state, setState] = useState<{ key: string; tags: TagsResponse["tags"]; error: ClientError | null } | null>(null);
  const key = `${weekStart}:${appliedDiscount}:${visitor?.country ?? ""}:${visitor?.locale ?? ""}`;
  useEffect(() => {
    if (!wanted || weekStart === null || offline) return;
    let current = true;
    void deps.api<TagsResponse>("GET", visitor
      ? `/api/public/tags?${new URLSearchParams({ country: visitor.country, locale: visitor.locale, week: weekStart })}`
      : `/api/weeks/${weekStart}/tags`).then((result) => {
      if (!current) return;
      if (result.ok) setState({ key, tags: result.data.tags, error: null });
      else if (result.error === "not_signed_in") onExpired();
      else setState({ key, tags: [], error: result.error });
    });
    return () => { current = false; };
  }, [deps, weekStart, key, wanted, offline, onExpired, visitor?.country, visitor?.locale]);
  const answered = state?.key === key ? state : null;
  return { tags: answered?.tags ?? [], loading: wanted && !offline && weekStart !== null && answered === null, error: answered?.error ?? null };
}
