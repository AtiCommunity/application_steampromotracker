import { useEffect, useState } from "react";

export const PALETTE = ["var(--accent)", "var(--vert-franc)", "var(--ambre)", "var(--alerte)", "var(--texte-doux)"];

export interface Bar { key: string; label: string; values: number[]; detail: string }

/** Histogramme empilé : une barre par jour, lisible au survol, au toucher et au clavier ; un clic la choisit. */
export function BarChart({ bars, colors, onPick, pickLabel, empty }: {
  bars: Bar[]; colors: string[]; onPick?: (key: string) => void; pickLabel?: string; empty: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.values.reduce((a, v) => a + v, 0)));
  if (bars.every((b) => b.values.every((v) => v === 0))) return <p className="muted">{empty}</p>;
  const width = 600;
  const height = 160;
  const step = width / bars.length;
  const chosen = bars.find((b) => b.key === active);
  return (
    <div className="admin-chart">
      <svg viewBox={`0 0 ${width} ${height + 4}`} role="group" aria-label={chosen?.detail} preserveAspectRatio="none">
        <line x1="0" x2={width} y1={height} y2={height} className="admin-axis" />
        {bars.map((bar, index) => {
          let y = height;
          return (
            <g key={bar.key} className={bar.key === active ? "admin-bar active" : "admin-bar"} tabIndex={0} role="button"
               aria-label={bar.detail} onPointerEnter={() => setActive(bar.key)} onFocus={() => setActive(bar.key)}
               onClick={() => { setActive(bar.key); onPick?.(bar.key); }}
               onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick?.(bar.key); } }}>
              <rect x={index * step} y="0" width={step} height={height} fill="transparent" />
              {bar.values.map((value, i) => {
                const h = (value / max) * (height - 8);
                y -= h;
                return h > 0 ? <rect key={i} x={index * step + step * 0.12} y={y} width={step * 0.76} height={h} fill={colors[i]} /> : null;
              })}
            </g>
          );
        })}
      </svg>
      <p className="admin-readout" aria-live="polite">
        {chosen ? chosen.detail : ""}
        {chosen && onPick && pickLabel && <> · <button type="button" className="link-button" onClick={() => onPick(chosen.key)}>{pickLabel}</button></>}
      </p>
    </div>
  );
}

export interface Slice { key: string; label: string; value: number }

/** Anneau et légende : chaque part est un bouton quand `onPick` est donné. */
export function Donut({ slices, onPick }: { slices: Slice[]; onPick?: (key: string) => void }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  const radius = 15.9155;
  let offset = 25;
  return (
    <div className="admin-donut">
      <svg viewBox="0 0 42 42" aria-hidden="true">
        <circle cx="21" cy="21" r={radius} fill="none" stroke="var(--surface-haute)" strokeWidth="6" />
        {total > 0 && slices.map((s, i) => {
          const part = (s.value / total) * 100;
          const circle = <circle key={s.key} cx="21" cy="21" r={radius} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="6"
            strokeDasharray={`${part} ${100 - part}`} strokeDashoffset={offset} />;
          offset -= part;
          return circle;
        })}
      </svg>
      <ul>
        {slices.map((s, i) => (
          <li key={s.key}>
            <span className="admin-dot" style={{ background: PALETTE[i % PALETTE.length] }} />
            {onPick ? <button type="button" className="link-button" onClick={() => onPick(s.key)}>{s.label}</button> : s.label}
            {" "}<strong>{total > 0 ? Math.round((s.value / total) * 100) : 0} %</strong> <span className="muted">({s.value})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barres horizontales : une ligne par valeur. */
export function HBars({ rows, onPick }: { rows: Slice[]; onPick?: (key: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="admin-hbars">
      {rows.map((r) => (
        <li key={r.key}>
          <span>{onPick ? <button type="button" className="link-button" onClick={() => onPick(r.key)}>{r.label}</button> : r.label}</span>
          <strong>{r.value}</strong>
          <span className="admin-hbar" style={{ width: `${(r.value / max) * 100}%` }} />
        </li>
      ))}
    </ul>
  );
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Chiffre qui monte jusqu'à sa valeur (sans animation si la personne l'a demandé). */
export function CountUp({ value, duration = 700 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  useEffect(() => {
    if (reduced() || typeof requestAnimationFrame !== "function") { setShown(value); return; }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setShown(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return <>{shown}</>;
}

/** Mini-courbe de tendance, décorative : les chiffres exacts sont dans le graphique du jour. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const max = Math.max(...values);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${22 - (v / max) * 20}`);
  return (
    <svg className="admin-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,24 ${points.join(" ")} 100,24`} className="admin-spark-fill" />
      <polyline points={points.join(" ")} className="admin-spark-line" pathLength={1} />
    </svg>
  );
}
