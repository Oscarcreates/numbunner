import Link from "next/link";
import { Badge, ButtonLink } from "@/components/ui";
import { countryName } from "@/lib/catalog";
import { formatPhone } from "@/lib/format";
import type { NumberRow } from "@/lib/types";
import s from "./numbers.module.css";

export function numberBadge(n: NumberRow) {
  const days = Math.ceil((new Date(n.renews_at).getTime() - Date.now()) / 86400_000);
  if (n.status === "grace") return <Badge tone="danger">Renewal failed</Badge>;
  if (days <= 3 && !n.auto_renew) return <Badge tone="warning">Expires in {Math.max(days, 0)} day{days === 1 ? "" : "s"}</Badge>;
  if (days <= 3) return <Badge tone="warning">Renews in {Math.max(days, 0)} day{days === 1 ? "" : "s"}</Badge>;
  return <Badge tone="success">Active</Badge>;
}

export const planLabel = (plan: NumberRow["plan"]) => (plan === "sms" ? "SMS only" : "SMS and calls");

export function NumberList({ numbers, selectedId }: { numbers: NumberRow[]; selectedId: string }) {
  return (
    <section className="card stack-3" aria-labelledby="your-numbers">
      <div className="stack-1">
        <h2 id="your-numbers" className="t-h3">
          Your numbers
        </h2>
        <p className="t-small c-secondary">{numbers.length} active</p>
      </div>
      <ul className={s.list}>
        {numbers.map((n) => (
          <li key={n.id}>
            <Link href={`/dashboard?number=${n.id}`} className={s.item} aria-current={n.id === selectedId ? "true" : undefined} scroll={false}>
              <span className="tile" aria-hidden="true">
                {n.country}
              </span>
              <span className={s.itemBody}>
                <span className="t-mono">{formatPhone(n.phone_e164)}</span>
                <span className="t-small c-secondary">
                  {countryName(n.country)}, {planLabel(n.plan).toLowerCase().replace(/^s/, "S")}
                </span>
                {numberBadge(n)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ButtonLink href="/buy" variant="ghost" full>
        Add another number
      </ButtonLink>
    </section>
  );
}
