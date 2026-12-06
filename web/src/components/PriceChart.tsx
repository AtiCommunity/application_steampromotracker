import { useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { Country, Locale, PricePoint } from "../../../server/src/api.ts";
import { formatDay, formatPrice, formatShortDay, formatWeek } from "../format.ts";
import type { Translate } from "../i18n/index.ts";

const W = 320;
const H = 150;
const L = 58;
const R = 12;
const T = 12;
const B = 22;

/** Les prix relevés, une semaine par point : axes, plus bas relevé, et lecture d'une semaine au survol, au toucher ou au clavier. */
export function PriceChart({ points, lowestCents, sinceWeek, currentCents, country, locale, t }: {
  points: PricePoint[]; lowestCents: number | null; sinceWeek: string | null; currentCents: number;
  country: Country; locale: Locale; t: Translate;
}) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length === 0) return null;
  const since = sinceWeek ?? points[0]!.weekStart;
  const note = <p className="muted chart-since">{t("chart.since", { date: formatDay(since, locale) })}</p>;
  // Une seule semaine : rien à tracer.
  if (points.length < 2) return <div className="chart">{note}</div>;

  const last = points.length - 1;
  const prices = points.map((p) => p.finalCents);
  const lo = Math.min(...prices);
  const regular = points[last]!.originalCents;
  const hi = Math.max(...prices);
  const flat = hi === lo;
  const x = (i: number) => L + (i * (W - L - R)) / last;
  const y = (cents: number) => (flat ? (T + H - B) / 2 : T + ((hi - cents) * (H - T - B)) / (hi - lo));
  const coords = points.map((p, i) => [x(i), y(p.finalCents)] as const);
  const ticks = flat ? [lo] : [hi, Math.round((hi + lo) / 2), lo];
  const money = (cents: number) => formatPrice(cents, country, locale);
  const summary = t("chart.summary", { first: money(prices[0]!), last: money(prices[last]!), count: points.length });
  // Le rond vert marque le plus bas relevé (le plus récent à égalité), quand les prix varient.
  const lowIndex = flat ? -1 : prices.reduce((best, p, i) => (p <= prices[best]! ? i : best), 0);

  const select = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const at = ((event.clientX - box.left) / box.width) * W;
    let nearest = 0;
    for (let i = 1; i < points.length; i += 1) if (Math.abs(x(i) - at) < Math.abs(x(nearest) - at)) nearest = i;
    setActive(nearest);
  };
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null;
    if (event.key === "ArrowLeft") next = Math.max(0, (active ?? last + 1) - 1);
    else if (event.key === "ArrowRight") next = Math.min(last, (active ?? -1) + 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    // Échap ferme l'infobulle d'abord ; sans infobulle, il reste à la fiche.
    else if (event.key === "Escape" && active !== null) { event.stopPropagation(); next = null; } else return;
    event.preventDefault();
    setActive(next);
  };

  const shown = active === null ? null : points[active]!;
  const right = active !== null && active > last * 0.4;
  const mid = Math.floor(last / 2);
  return (
    <div className="chart">
      <h3 className="chart-title">{t("chart.title")}</h3>
      {lowestCents !== null && !flat && currentCents === lowestCents && <span className="badge chart-lowest">{t("chart.lowest")}</span>}
      <div className="chart-plot" tabIndex={0} aria-label={t("chart.hint")} onKeyDown={press} onBlur={() => setActive(null)}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setActive(null); }}>
        <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} focusable="false"
          onPointerMove={(event) => { if (event.pointerType === "mouse") select(event); }} onPointerDown={select}>
          {ticks.map((cents) => (
            <g key={cents}>
              <line className="chart-grid" x1={L} x2={W - R} y1={y(cents)} y2={y(cents)} />
              <text className="chart-axis" x={L - 6} y={y(cents) + 3} textAnchor="end">{money(cents)}</text>
            </g>
          ))}
          {!flat && regular > lo && regular <= hi && <line className="chart-regular" x1={L} x2={W - R} y1={y(regular)} y2={y(regular)} />}
          <polyline className="chart-line" points={coords.map(([cx, cy]) => `${cx},${cy}`).join(" ")} />
          {coords.map(([cx, cy], i) => <circle key={points[i]!.weekStart} className="chart-dot" cx={cx} cy={cy} r={2.5} />)}
          {lowIndex >= 0 && <circle className="chart-low" cx={coords[lowIndex]![0]} cy={coords[lowIndex]![1]} r={6} />}
          {active !== null && (
            <g>
              <line className="chart-cursor" x1={x(active)} x2={x(active)} y1={T} y2={H - B} />
              <circle className="chart-active" cx={coords[active]![0]} cy={coords[active]![1]} r={5} />
            </g>
          )}
          {[0, mid, last].map((i) => (
            <text key={i} className="chart-axis" x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}>
              {formatShortDay(points[i]!.weekStart, locale)}
            </text>
          ))}
        </svg>
        <div role="status" className={`chart-tip${right ? " is-right" : ""}`}
          style={active === null ? undefined : { left: `${(x(active) / W) * 100}%` }}>
          {shown && (
            <>
              <strong>{formatWeek(shown.weekStart, locale)}</strong>
              <span>{money(shown.finalCents)}{shown.discountPct > 0 && <span className="badge">{`-${shown.discountPct} %`}</span>}</span>
              {shown.originalCents > shown.finalCents && <span className="muted">{t("chart.original", { price: money(shown.originalCents) })}</span>}
            </>
          )}
        </div>
      </div>
      <p className="muted chart-legend">{t("chart.legend")}</p>
      {note}
    </div>
  );
}
