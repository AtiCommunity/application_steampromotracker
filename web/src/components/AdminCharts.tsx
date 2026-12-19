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

export interface Line { key: string; label: string; color: string; values: number[] }

/**
 * Courbes interactives : un repère suit le doigt, la souris ou les flèches du clavier et lit le jour,
 * et chaque série se masque ou s'affiche d'un clic sur sa légende.
 */
export function LineChart({ days, lines, empty, label }: {
  days: Array<{ key: string; label: string }>; lines: Line[]; empty: string; label: string;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const shown = lines.filter((l) => !hidden.includes(l.key));
  if (days.length < 2 || lines.every((l) => l.values.every((v) => v === 0))) return <p className="muted">{empty}</p>;
  const width = 600;
  const height = 160;
  const max = Math.max(1, ...shown.flatMap((l) => l.values));
  const x = (i: number) => (i / (days.length - 1)) * width;
  const y = (v: number) => height - 6 - (v / max) * (height - 14);
  const move = (event: { clientX: number; currentTarget: Element }) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(days.length - 1, Math.round(((event.clientX - box.left) / box.width) * (days.length - 1)))));
  };
  const readout = at === null ? "" : `${days[at]!.label} · ${shown.map((l) => `${l.label} ${l.values[at]}`).join(" · ")}`;
  return (
    <div className="admin-chart admin-lines">
      <p className="admin-legend">
        {lines.map((l) => (
          <button key={l.key} type="button" className="link-button admin-toggle" aria-pressed={!hidden.includes(l.key)}
            onClick={() => setHidden((h) => (h.includes(l.key) ? h.filter((k) => k !== l.key) : [...h, l.key]))}>
            <span className="admin-dot" style={{ background: l.color }} />{l.label}
          </button>
        ))}
      </p>
      <svg viewBox={`0 0 ${width} ${height + 4}`} role="img" aria-label={label} preserveAspectRatio="none" tabIndex={0}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setAt((cur) => Math.max(0, Math.min(days.length - 1, (cur ?? days.length - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
        }}>
        <line x1="0" x2={width} y1={height} y2={height} className="admin-axis" />
        {shown.map((l) => (
          <polyline key={l.key} fill="none" stroke={l.color} strokeWidth="2" vectorEffect="non-scaling-stroke" className="admin-line"
            points={l.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        ))}
        {at !== null && (
          <g>
            <line x1={x(at)} x2={x(at)} y1="0" y2={height} className="admin-cursor" vectorEffect="non-scaling-stroke" />
            {shown.map((l) => <circle key={l.key} cx={x(at)} cy={y(l.values[at]!)} r="4" fill={l.color} vectorEffect="non-scaling-stroke" />)}
          </g>
        )}
      </svg>
      <p className="admin-readout" aria-live="polite">{readout}</p>
    </div>
  );
}
