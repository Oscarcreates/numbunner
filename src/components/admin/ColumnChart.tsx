"use client";

import { useEffect, useRef, useState } from "react";
import ui from "@/components/ui/ui.module.css";
import s from "./admin.module.css";

export type ChartSeries = { key: string; label: string; color: string };
export type ChartPoint = {
  label: string;
  /** One value per series, stacked bottom → top. */
  values: number[];
  /** Extra rows for the tooltip and table (e.g. total revenue). */
  extra?: { label: string; value: number }[];
};

type Props = {
  title: string;
  series: ChartSeries[];
  points: ChartPoint[];
  format: "naira" | "count";
};

const HEIGHT = 256;
const PAD = { top: 12, right: 8, bottom: 28, left: 56 };

/** kobo → "₦12,500" / count → "1,284". */
function full(v: number, format: Props["format"]) {
  if (format === "count") return Math.round(v).toLocaleString("en-NG");
  const naira = v / 100;
  const sign = naira < 0 ? "−" : "";
  return `${sign}₦${Math.abs(naira).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

/** Axis ticks: in full under 10,000, compact above (10K, 1.2M). */
function compact(v: number, format: Props["format"]) {
  const n = format === "naira" ? v / 100 : v;
  const prefix = format === "naira" ? "₦" : "";
  if (Math.abs(n) < 10000) return `${prefix}${n.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
  if (Math.abs(n) < 1_000_000) return `${prefix}${+(n / 1000).toFixed(1)}K`;
  return `${prefix}${+(n / 1_000_000).toFixed(1)}M`;
}

/** Round max up to a clean step: 1, 2 or 5 × 10ⁿ, four intervals. */
function niceTicks(max: number) {
  if (max <= 0) return [0, 1, 2, 3, 4];
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((x) => x >= rough)!;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

/** Column with a 4px rounded top and a square base. */
function column(x: number, y: number, w: number, h: number, roundTop: boolean) {
  if (h <= 0) return "";
  const r = roundTop ? Math.min(4, w / 2, h) : 0;
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export function ColumnChart({ title, series, points, format }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [measured, setWidth] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = (w: number) => setWidth(Math.max(280, Math.round(w)));
    // First measure on the next frame (and whenever the container resizes).
    const frame = requestAnimationFrame(() => measure(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  // Draw at the real pixel width (no stretching). Until measured, hold the same height.
  const width = measured ?? 720;
  const totals = points.map((p) => p.values.reduce((a, b) => a + Math.max(0, b), 0));
  const ticks = niceTicks(Math.max(0, ...totals));
  const top = ticks[ticks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / Math.max(1, points.length);
  const barW = Math.max(2, Math.min(24, band * 0.6));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plotW / 72))));
  const single = series.length === 1;

  const tip = active !== null ? points[active] : null;
  const tipX = active !== null ? PAD.left + band * active + band / 2 : 0;

  return (
    <figure className={`stack-3 ${s.chart}`} style={{ margin: 0 }}>
      <figcaption className="sr-only">{title}</figcaption>
      {single ? null : (
        <ul className={s.legend} aria-label="Legend">
          {series.map((se) => (
            <li key={se.key}>
              <span className={s.swatch} style={{ background: se.color }} aria-hidden="true" />
              {se.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={wrap} style={{ position: "relative" }}>
        {measured === null ? <div style={{ height: HEIGHT }} aria-hidden="true" /> : (
        <svg className={s.svg} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} strokeWidth="1" />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {compact(t, format)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const cx = PAD.left + band * i + band / 2;
            let acc = 0;
            const lastVisible = p.values.reduce((last, v, k) => (v > 0 ? k : last), -1);
            return (
              <g key={i}>
                {p.values.map((v, k) => {
                  if (v <= 0) return null;
                  const y0 = y(acc);
                  acc += v;
                  const y1 = y(acc);
                  // 2px surface gap between stacked segments.
                  const gap = k > 0 && p.values.slice(0, k).some((x) => x > 0) ? 2 : 0;
                  return <path key={k} d={column(cx - barW / 2, y1, barW, y0 - y1 - gap, k === lastVisible)} fill={series[k].color} />;
                })}
                {i % labelEvery === 0 ? (
                  <text x={cx} y={HEIGHT - 8} textAnchor="middle">
                    {p.label}
                  </text>
                ) : null}
                <rect
                  className={s.hit}
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  tabIndex={0}
                  role="img"
                  aria-label={`${p.label}: ${[
                    ...series.map((se, k) => `${se.label} ${full(p.values[k], format)}`),
                    ...(p.extra ?? []).map((e) => `${e.label} ${full(e.value, format)}`),
                  ].join(", ")}`}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive((a) => (a === i ? null : a))}
                />
              </g>
            );
          })}
        </svg>
        )}
        {tip ? (
          <div className={s.tooltip} style={{ left: Math.min(Math.max(tipX, 90), width - 90), top: 0 }} role="presentation">
            <p className="t-semibold" style={{ marginBottom: "var(--s-1)" }}>{tip.label}</p>
            {(tip.extra ?? []).map((e) => (
              <div key={e.label} className={s.tipRow}>
                <span>{e.label}</span>
                <span className={s.tipValue}>{full(e.value, format)}</span>
              </div>
            ))}
            {series
              .map((se, k) => ({ se, v: tip.values[k] }))
              .reverse()
              .map(({ se, v }) => (
                <div key={se.key} className={s.tipRow}>
                  <span className={s.tipKey} style={{ background: se.color }} aria-hidden="true" />
                  <span className="c-secondary">{se.label}</span>
                  <span className={s.tipValue}>{full(v, format)}</span>
                </div>
              ))}
          </div>
        ) : null}
      </div>
      <details className={s.tableToggle}>
        <summary>Show as a table</summary>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Period</th>
                {(points[0]?.extra ?? []).map((e) => (
                  <th key={e.label} scope="col" className={s.num}>{e.label}</th>
                ))}
                {series.map((se) => (
                  <th key={se.key} scope="col" className={s.num}>{se.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={i}>
                  <th scope="row" style={{ fontWeight: 400 }}>{p.label}</th>
                  {(p.extra ?? []).map((e) => (
                    <td key={e.label} className={s.num}>{full(e.value, format)}</td>
                  ))}
                  {p.values.map((v, k) => (
                    <td key={k} className={s.num}>{full(v, format)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
