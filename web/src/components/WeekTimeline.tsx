import type { Locale } from "../../../server/src/api.ts";
import { formatMonth, formatWeek } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import { Link } from "./Link.tsx";

/** Les semaines relevées, de la plus récente à la plus ancienne, groupées par mois : une barre dit le nombre de jeux. */
export function WeekTimeline({ weeks, locale, t }: { weeks: { weekStart: string; count: number }[]; locale: Locale; t: Translate }) {
  const most = Math.max(1, ...weeks.map((week) => week.count));
  const groups: { month: string; weeks: typeof weeks }[] = [];
  for (const week of weeks) {
    const month = formatMonth(week.weekStart, locale);
    const last = groups[groups.length - 1];
    if (last?.month === month) last.weeks.push(week);
    else groups.push({ month, weeks: [week] });
  }
  return (
    <div className="timeline">
      {groups.map((group) => (
        <section key={group.month} aria-label={group.month}>
          <h2 className="timeline-month">{group.month}</h2>
          <ul className="history">
            {group.weeks.map((week) => {
              const current = week.weekStart === weeks[0]!.weekStart;
              return (
                <li key={week.weekStart} className={current ? "is-current" : undefined}>
                  <Link to={{ name: "week", weekStart: week.weekStart, category: "all", game: null }}>
                    <span>{formatWeek(week.weekStart, locale)}{current && <> <span className="history-now">({t("history.current")})</span></>}</span>
                    <span className="muted">{t("history.games", { count: week.count })}</span>
                    <span className="history-bar" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.round((week.count / most) * 100))}%` }} /></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function TimelineSkeleton({ t }: { t: Translate }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{t("app.loading")}</span>
      <div className="timeline" aria-hidden="true">
        {[3, 4].map((rows) => (
          <section key={rows}>
            <span className="skel skel-title" />
            <ul className="history">{Array.from({ length: rows }, (_, i) => <li key={i} className="skel skel-history" />)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}
