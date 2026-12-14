"use client";

import { useState } from "react";
import { Badge, Empty, ui } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import { formatDay } from "@/lib/format";
import type { WalletTx } from "@/lib/types";
import s from "./wallet.module.css";

type Filter = "all" | "in" | "out";

export function Transactions({ items }: { items: WalletTx[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = items.filter((t) => (filter === "all" ? true : filter === "in" ? t.amount_kobo > 0 : t.amount_kobo < 0));
  return (
    <section className="stack-5" aria-labelledby="tx-title">
      <div className={s.txHead}>
        <h2 id="tx-title" className="t-h2">Transactions</h2>
        <div className={s.chips} role="group" aria-label="Show">
          {(
            [
              ["all", "All"],
              ["in", "Money in"],
              ["out", "Money out"],
            ] as [Filter, string][]
          ).map(([key, label]) => (
            <button key={key} type="button" className={ui.chip} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="card card--flush">
        {shown.length === 0 ? (
          <div style={{ padding: "var(--s-5)" }}>
            <Empty title={items.length ? "Nothing here for this filter" : "No transactions yet"}>
              <p className="c-secondary">{items.length ? "Choose All to see everything." : "Top-ups, purchases and refunds will be listed here."}</p>
            </Empty>
          </div>
        ) : (
          <table className={s.table}>
            <caption className="sr-only">Wallet transactions</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Description</th>
                <th scope="col">Method</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.id}>
                  <td className="c-secondary" style={{ whiteSpace: "nowrap" }}>{formatDay(t.created_at)}</td>
                  <td>{t.description}</td>
                  <td className="t-small c-secondary">{t.method ?? "Wallet"}</td>
                  <td>
                    <span className={`${t.amount_kobo > 0 ? s.amountIn : s.amountOut} ${t.status === "failed" ? s.amountFailed : ""}`}>
                      {formatNaira(t.amount_kobo, { sign: true })}
                    </span>
                  </td>
                  <td>
                    {t.status === "done" ? <Badge tone="success">Done</Badge> : t.status === "failed" ? <Badge tone="danger">Failed</Badge> : <Badge tone="info">Pending</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
