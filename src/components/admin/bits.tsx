import Link from "next/link";
import type { ReactNode } from "react";
import { Notice } from "@/components/ui";
import { RANGES, qs, type RangeKey } from "@/lib/admin-data";
import s from "./admin.module.css";

export function PageHead({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className={s.head}>
      <div className="stack-1">
        <h1 className="t-h1">{title}</h1>
        {lead ? <p className="c-secondary">{lead}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Date range presets as links, so every chart and table below uses the same slice. */
export function RangeFilter({ path, current, keep = {} }: { path: string; current: RangeKey; keep?: Record<string, string> }) {
  return (
    <nav aria-label="Date range" className={s.filters}>
      {RANGES.map((r) => (
        <Link key={r.key} href={`${path}${qs({ ...keep, range: r.key })}`} className={s.chip} aria-current={r.key === current ? "true" : undefined}>
          {r.label}
        </Link>
      ))}
    </nav>
  );
}

/** Generic filter chips (status, kind…). value "" means "all". */
export function ChipLinks({
  label,
  path,
  param,
  current,
  options,
  keep = {},
}: {
  label: string;
  path: string;
  param: string;
  current: string;
  options: { value: string; label: string }[];
  keep?: Record<string, string>;
}) {
  return (
    <nav aria-label={label} className={s.filters}>
      {options.map((o) => (
        <Link key={o.value || "all"} href={`${path}${qs({ ...keep, [param]: o.value })}`} className={s.chip} aria-current={o.value === current ? "true" : undefined}>
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({ path, page, total, perPage, keep = {} }: { path: string; page: number; total: number; perPage: number; keep?: Record<string, string> }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (total === 0) return null;
  const first = (page - 1) * perPage + 1;
  const last = Math.min(total, page * perPage);
  return (
    <nav aria-label="Pages" className={s.pager}>
      <p className="t-small c-secondary">
        Showing {first.toLocaleString("en-NG")}–{last.toLocaleString("en-NG")} of {total.toLocaleString("en-NG")}
      </p>
      <div className={s.filters}>
        {page > 1 ? (
          <Link className={s.chip} href={`${path}${qs({ ...keep, page: page - 1 })}`}>
            Previous page
          </Link>
        ) : null}
        {page < pages ? (
          <Link className={s.chip} href={`${path}${qs({ ...keep, page: page + 1 })}`}>
            Next page
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

export function Kpi({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className={`card ${s.kpi}`}>
      <span className="t-small c-secondary">{label}</span>
      <span className={s.kpiValue}>{value}</span>
      {note ? <span className="t-small c-muted">{note}</span> : null}
    </div>
  );
}

export function SetupNeeded() {
  return (
    <Notice tone="warning">
      The admin reports need the latest database update. In the Supabase SQL Editor, run{" "}
      <code className="t-mono">supabase/migrations/20261216000000_admin.sql</code>, then reload this page.
    </Notice>
  );
}

export { s as adminStyles };
