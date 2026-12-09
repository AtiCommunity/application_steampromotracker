import { useEffect, useState } from "react";
import type { Country, Locale, PublicWeeksResponse } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import { Link } from "../components/Link.tsx";
import { formatWeek } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import type { AppDeps } from "../App.tsx";

/** L'historique d'un visiteur : les semaines que le serveur a relevées au pays choisi, sans rien de personnel. */
export function VisitorHistory({ deps, t, country, locale }: { deps: AppDeps; t: Translate; country: Country; locale: Locale }) {
  const [state, setState] = useState<{ key: string; weeks: PublicWeeksResponse["weeks"] | null; error: ClientError | null } | null>(null);
  const key = `${country}:${locale}`;
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    void deps.api<PublicWeeksResponse>("GET", `/api/public/weeks?country=${country}&locale=${locale}`).then((result) => {
      if (current) setState({ key, weeks: result.ok ? result.data.weeks : null, error: result.ok ? null : result.error });
    });
    return () => { current = false; };
  }, [deps, country, locale, key, round]);
  const answered = state?.key === key ? state : null;
  return (
    <div className="page">
      <h1>{t("nav.history")}</h1>
      {answered === null && <p className="loading" role="status">{t("app.loading")}</p>}
      {answered?.error && (
        <div role="alert">
          <p className="notice notice-error">{t(`error.${answered.error}`)}</p>
          <button type="button" className="button" onClick={() => { setState(null); setRound((n) => n + 1); }}>{t("action.retry")}</button>
        </div>
      )}
      {answered?.weeks?.length === 0 && <p>{t("visitor.empty")}</p>}
      <ul className="history">
        {answered?.weeks?.map((week) => (
          <li key={week.weekStart}>
            <Link to={{ name: "week", weekStart: week.weekStart, category: "all", game: null }}>
              <span>{formatWeek(week.weekStart, locale)}{week.weekStart === answered.weeks![0]!.weekStart && <> ({t("history.current")})</>}</span>
              <span className="muted">{t("history.games", { count: week.count })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
