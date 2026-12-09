import { useEffect, useState } from "react";
import type { WeeksResponse } from "../../../server/src/api.ts";
import { Link } from "../components/Link.tsx";
import { loadWeeks, type Loaded } from "../data/load.ts";
import { isFresh, ownerOf, rememberedWeeks, rememberWeeks } from "../data/memory.ts";
import { formatDate, formatWeek } from "../format.ts";
import type { ViewProps } from "./types.ts";

export function History({ deps, profile, t, onExpired }: ViewProps) {
  const owner = ownerOf(profile);
  // La liste déjà lue s'affiche tout de suite ; elle n'est relue que si elle a plus de cinq minutes.
  const [weeks, setWeeks] = useState<Loaded<WeeksResponse> | null>(() => {
    const kept = rememberedWeeks(owner);
    return kept ? { kind: "fresh", data: kept.data } : null;
  });

  useEffect(() => {
    let current = true;
    const now = deps.now().getTime();
    if (isFresh(rememberedWeeks(owner), now)) return;
    void loadWeeks(deps).then((result) => {
      if (!current) return;
      if (result.kind === "expired") onExpired();
      else {
        if (result.kind === "fresh") rememberWeeks(owner, result.data, deps.now().getTime());
        setWeeks(result);
      }
    });
    return () => { current = false; };
  }, [deps, onExpired, owner]);

  const list = weeks?.kind === "fresh" || weeks?.kind === "saved" ? weeks.data.weeks : null;
  // La valeur qu'a appliquée le serveur, pas celle que l'appareil a gardée.
  const minDiscount = (weeks?.kind === "fresh" || weeks?.kind === "saved" ? weeks.data.minDiscount : undefined) ?? profile.minDiscount;
  return (
    <div className="page">
      <h1>{t("nav.history")}</h1>
      {weeks === null && <p className="loading" role="status">{t("app.loading")}</p>}
      {weeks?.kind === "saved" && <p className="muted">{t("week.saved", { date: formatDate(weeks.savedAt, profile.locale) })}</p>}
      {weeks?.kind === "missing" && <p className="notice notice-error" role="alert">{t(`error.${weeks.error}`)}</p>}
      {list?.length === 0 && <p>{t("history.empty")}</p>}
      {minDiscount > 50 && list && list.length > 0 && <p className="muted">{t("history.filtered", { min: minDiscount })}</p>}
      <ul className="history">
        {list?.map((week) => (
          <li key={week.weekStart}>
            <Link to={{ name: "week", weekStart: week.weekStart, category: "all", game: null }}>
              <span>{formatWeek(week.weekStart, profile.locale)}{week.weekStart === list[0]!.weekStart && <> ({t("history.current")})</>}</span>
              <span className="muted">{t("history.games", { count: week.count })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
