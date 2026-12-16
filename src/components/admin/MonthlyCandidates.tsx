import { cacheLife } from "next/cache";
import { firstMonthUsd, monthlyCandidates, type MonthlyCandidate, type Offer } from "@/lib/providers/telnyx";
import { costKoboFromUsd, priceWithMarkup } from "@/lib/pricing";
import { formatNaira } from "@/lib/money";
import { NO_MONTHLY_SMS } from "@/lib/catalog";
import { Badge, Notice, SubmitButton, ui } from "@/components/ui";
import { CountryFlag } from "@/components/ui";
import { addPlanAction } from "@/app/(admin)/admin/actions";
import { adminStyles as s } from "@/components/admin/bits";
import type { MonthlyPlan } from "@/lib/types";

/** Telnyx coverage and costs change slowly; asking every few hours is plenty. */
async function cachedCandidates(): Promise<MonthlyCandidate[] | null> {
  "use cache";
  cacheLife("hours");
  try {
    return await monthlyCandidates();
  } catch {
    return null;
  }
}

function Cost({ offer, fx, markup }: { offer: Offer | null | undefined; fx: number; markup: number }) {
  if (offer === undefined) return <span className="c-muted">Couldn’t check. Reload later.</span>;
  if (offer === null) return <span className="c-muted">None for sale now</span>;
  const cost = costKoboFromUsd(firstMonthUsd(offer), fx);
  return (
    <span className="stack-1">
      <span>${offer.monthlyUsd.toFixed(2)} a month</span>
      {offer.upfrontUsd > offer.monthlyUsd ? <span className="t-small c-muted">${offer.upfrontUsd.toFixed(2)} the first month</span> : null}
      {cost !== null && !offer.docs.length ? <span className="t-small c-muted">You’d charge {formatNaira(priceWithMarkup(cost, markup))}</span> : null}
    </span>
  );
}

function AddButton({ c, plan, offer, back }: { c: MonthlyCandidate; plan: "sms" | "sms_calls"; offer: Offer; back: string }) {
  return (
    <form action={addPlanAction}>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="country" value={c.country} />
      <input type="hidden" name="country_name" value={c.name} />
      <input type="hidden" name="plan" value={plan} />
      <input type="hidden" name="cost" value={firstMonthUsd(offer)} />
      <input type="hidden" name="stock" value="10" />
      <input type="hidden" name="active" value="0" />
      <SubmitButton variant="ghost">{plan === "sms" ? "Add SMS only" : "Add SMS and calls"}</SubmitButton>
    </form>
  );
}

/** Telnyx won’t switch these numbers on until the buyer’s ID or address papers are approved. */
function Docs({ docs }: { docs: string[] }) {
  return (
    <span className="stack-1">
      <span className="t-small">Telnyx needs documents for each number, so it can’t be sold instantly</span>
      <span className="t-small c-muted">{docs.slice(0, 3).join("; ")}{docs.length > 3 ? `; and ${docs.length - 3} more` : ""}</span>
    </span>
  );
}

export async function MonthlyCandidates({ plans, fx, markup, back }: { plans: MonthlyPlan[]; fx: number; markup: number; back: string }) {
  const list = await cachedCandidates();
  if (!list) return <Notice tone="warning">Telnyx didn’t answer, so the list of countries can’t be shown. Reload the page to try again.</Notice>;
  const has = (country: string, plan: string) => plans.some((p) => p.country === country && p.plan === plan);
  const rows = list.filter((c) => !NO_MONTHLY_SMS[c.country]);
  return (
    <div className={`card card--flush ${ui.tableWrap}`}>
      <table className={ui.table}>
        <thead>
          <tr>
            <th scope="col">Country</th>
            <th scope="col">SMS only</th>
            <th scope="col">SMS and calls</th>
            <th scope="col">Add</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const sms = has(c.country, "sms");
            const calls = has(c.country, "sms_calls");
            const none = c.sms === null && c.smsCalls === null;
            const docs = [...new Set([...(c.sms?.docs ?? []), ...(c.smsCalls?.docs ?? [])])];
            const ready = (o: Offer | null | undefined): o is Offer => !!o && !o.docs.length;
            return (
              <tr key={c.country}>
                <td>
                  <span className="row-3" style={{ flexWrap: "nowrap" }}>
                    <CountryFlag code={c.country} />
                    <span className="stack-1">
                      <span>{c.name}</span>
                      {sms || calls ? <Badge tone={docs.length ? "warning" : "neutral"}>{docs.length ? "In your plans, but needs documents" : "Already in your plans"}</Badge> : null}
                    </span>
                  </span>
                </td>
                <td><Cost offer={c.sms} fx={fx} markup={markup} /></td>
                <td><Cost offer={c.smsCalls} fx={fx} markup={markup} /></td>
                <td>
                  {none ? (
                    <span className="t-small c-muted">Telnyx may need ID documents first</span>
                  ) : !ready(c.sms) && !ready(c.smsCalls) && docs.length ? (
                    <Docs docs={docs} />
                  ) : (
                    <span className={s.inline}>
                      {ready(c.sms) && !sms ? <AddButton c={c} plan="sms" offer={c.sms} back={back} /> : null}
                      {ready(c.smsCalls) && !calls ? <AddButton c={c} plan="sms_calls" offer={c.smsCalls} back={back} /> : null}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
