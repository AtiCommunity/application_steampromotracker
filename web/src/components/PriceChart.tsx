import type { Country, Locale, PricePoint } from "../../../server/src/api.ts";
import { formatDay, formatPrice } from "../format.ts";
import type { Translate } from "../i18n/index.ts";

const W = 300;
const H = 110;
const PAD = 8;

/** La courbe des prix relevés, une semaine par point : lecture seule, sans bibliothèque. */
export function PriceChart({ points, lowestCents, sinceWeek, currentCents, country, locale, t }: {
  points: PricePoint[]; lowestCents: number | null; sinceWeek: string | null; currentCents: number;
  country: Country; locale: Locale; t: Translate;
}) {
  if (points.length === 0) return null;
  const since = sinceWeek ?? points[0]!.weekStart;
  const note = <p className="muted chart-since">{t("chart.since", { date: formatDay(since, locale) })}</p>;
  // Une seule semaine : rien à tracer.
  if (points.length < 2) return <div className="chart">{note}</div>;

  const prices = points.map((p) => p.finalCents);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (points.length - 1);
  const y = (cents: number) => (max === min ? H / 2 : PAD + ((max - cents) * (H - 2 * PAD)) / (max - min));
  const coords = points.map((p, i) => [x(i), y(p.finalCents)] as const);
  const summary = t("chart.summary", {
    first: formatPrice(prices[0]!, country, locale), last: formatPrice(prices[prices.length - 1]!, country, locale),
    count: points.length,
  });
  return (
    <div className="chart">
      <h3 className="chart-title">{t("chart.title")}</h3>
      {lowestCents !== null && max > min && currentCents === lowestCents && <span className="badge chart-lowest">{t("chart.lowest")}</span>}
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} focusable="false">
        <polyline className="chart-line" points={coords.map(([cx, cy]) => `${cx},${cy}`).join(" ")} />
        {coords.map(([cx, cy], i) => <circle key={points[i]!.weekStart} className="chart-dot" cx={cx} cy={cy} r={3} />)}
      </svg>
      {note}
    </div>
  );
}
