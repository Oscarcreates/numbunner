import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { getSettings, type Settings } from "@/lib/settings";
import { formatNaira } from "@/lib/money";
import { costKoboFromUsd, marginOfPrice, priceWithMarkup } from "@/lib/pricing";
import { serviceName, countryName, SERVICES, COUNTRIES } from "@/lib/catalog";
import type { MonthlyPlan, PriceRow } from "@/lib/types";
import { PageHead, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, Field, Notice, SubmitButton, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { textverifiedServices } from "@/lib/providers/textverified";
import { addPlanAction, addPriceAction, repriceNowAction, saveMarginsAction, savePlanAction, savePriceAction, syncTextVerifiedAction } from "../actions";

export const metadata: Metadata = { title: "Pricing and profit" };

const BACK = "/admin/pricing";
const naira = (kobo: number) => (kobo / 100).toFixed(kobo % 100 ? 2 : 0);

export default function PricingPage() {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content />
    </Suspense>
  );
}

/** Suggestions for the app code field. Silent when TextVerified isn’t set up yet. */
async function TextVerifiedCodes() {
  const list = await textverifiedServices().catch(() => []);
  if (!list.length) return null;
  return (
    <datalist id="tv-services">
      {list.map((x) => (
        <option key={x.serviceName} value={x.serviceName}>
          {x.description ?? x.serviceName}
        </option>
      ))}
    </datalist>
  );
}

function Profit({ price, cost }: { price: number; cost: number | null }) {
  if (cost === null) return <span className="c-muted">Add a cost</span>;
  const p = price - cost;
  return (
    <span className="stack-1">
      <span className={p < 0 ? "c-danger" : undefined}>{formatNaira(p, { sign: p < 0 })}</span>
      <span className="t-small c-muted">{price > 0 ? `${Math.round((p / price) * 100)}% of price` : ""}</span>
    </span>
  );
}

function Example({ s: st, markup, label }: { s: Settings; markup: number; label: string }) {
  const cost = costKoboFromUsd(1, st.fx_ngn_per_usd)!;
  const price = priceWithMarkup(cost, markup);
  return (
    <span>
      {label}: a $1.00 cost is {formatNaira(cost)} at today’s rate, so you charge {formatNaira(price)} and keep {formatNaira(price - cost)}.
    </span>
  );
}

async function Content() {
  await requireAdmin();
  const db = admin();
  const [settings, { data: priceData, error: priceErr }, { data: planData }] = await Promise.all([
    getSettings(),
    db.from("price_list").select("*").order("service").order("country"),
    db.from("monthly_plans").select("*").order("sort").order("country").order("plan"),
  ]);
  const prices = (priceData ?? []) as PriceRow[];
  const plans = (planData ?? []) as MonthlyPlan[];
  const needsMigration = Boolean(priceErr) || (prices[0] && prices[0].auto_price === undefined);
  const st = settings;

  return (
    <>
      <PageHead title="Pricing and profit" lead="Set the profit you add on top of what each provider charges you. Prices that follow a margin update automatically." />
      {needsMigration ? (
        <Notice tone="warning">
          Run <code className="t-mono">supabase/migrations/20261216000000_admin.sql</code> in the Supabase SQL Editor to turn on margins.
        </Notice>
      ) : null}

      {/* ───────────── Margins ───────────── */}
      <section aria-labelledby="margins" className="card stack-5">
        <div className="stack-2">
          <h2 id="margins" className="t-h2">Your profit margins</h2>
          <p className="c-secondary">
            The percentage is added on top of your cost. 35% on cost means 26% of the price is profit. Prices round up to the next naira.
          </p>
        </div>
        <form action={saveMarginsAction} className="stack-5">
          <input type="hidden" name="back" value={BACK} />
          <div className={s.formGrid}>
            <Field
              id="m-otp"
              name="markup_percent"
              label="Quick OTP profit (% on cost)"
              inputMode="numeric"
              defaultValue={st.markup_percent}
              hint={`${marginOfPrice(st.markup_percent)}% of each price`}
              required
            />
            <Field
              id="m-monthly"
              name="monthly_markup_percent"
              label="Monthly numbers profit (% on cost)"
              inputMode="numeric"
              defaultValue={st.monthly_markup_percent}
              hint={`${marginOfPrice(st.monthly_markup_percent)}% of each price`}
              required
            />
            <Field
              id="m-calls"
              name="call_markup_percent"
              label="Calls profit (% on cost)"
              inputMode="numeric"
              defaultValue={st.call_markup_percent}
              hint={`${marginOfPrice(st.call_markup_percent)}% of each price`}
              required
            />
            <Field
              id="fx"
              name="fx_ngn_per_usd"
              label="Naira per US dollar"
              inputMode="numeric"
              defaultValue={st.fx_ngn_per_usd}
              hint="Providers charge you in dollars. Use the rate you actually pay."
              required
            />
          </div>
          <ul className="stack-1 t-small c-secondary" role="list">
            <li><Example s={st} markup={st.markup_percent} label="Quick OTP" /></li>
            <li><Example s={st} markup={st.monthly_markup_percent} label="Monthly numbers" /></li>
          </ul>

          <fieldset className="stack-4" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="t-h3" style={{ marginBottom: "var(--s-2)" }}>Calls, per minute</legend>
            <p className="t-small c-secondary">
              Enter what Telnyx charges you a minute. When a cost is set, the price is your cost plus the calls margin. Leave the cost
              empty to set the price yourself.
            </p>
            <div className={s.formGrid}>
              <Field id="cfc" name="call_forward_cost" label="Forwarding: your cost (₦)" inputMode="decimal" defaultValue={st.call_forward_cost_kobo_per_min ? naira(st.call_forward_cost_kobo_per_min) : ""} placeholder="Not set" />
              <Field
                id="cfp"
                name="call_forward_price"
                label="Forwarding: price (₦)"
                inputMode="decimal"
                defaultValue={naira(st.call_forward_kobo_per_min)}
                hint={st.call_forward_cost_kobo_per_min ? "Set by your margin" : undefined}
                readOnly={st.call_forward_cost_kobo_per_min > 0}
              />
              <Field id="coc" name="call_out_cost" label="Outgoing: your cost (₦)" inputMode="decimal" defaultValue={st.call_out_cost_kobo_per_min ? naira(st.call_out_cost_kobo_per_min) : ""} placeholder="Not set" />
              <Field
                id="cop"
                name="call_out_price"
                label="Outgoing: price (₦)"
                inputMode="decimal"
                defaultValue={naira(st.call_out_kobo_per_min)}
                hint={st.call_out_cost_kobo_per_min ? "Set by your margin" : undefined}
                readOnly={st.call_out_cost_kobo_per_min > 0}
              />
            </div>
          </fieldset>

          <fieldset className="stack-4" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="t-h3" style={{ marginBottom: "var(--s-2)" }}>Discounts and Quick OTP window</legend>
            <div className={s.formGrid}>
              <Field id="d3" name="discount_3m_percent" label="3-month discount (%)" inputMode="numeric" defaultValue={st.discount_3m_percent} required />
              <Field id="d12" name="discount_12m_percent" label="12-month discount (%)" inputMode="numeric" defaultValue={st.discount_12m_percent} required />
              <Field id="win" name="otp_window_minutes" label="Wait for a code (minutes)" inputMode="numeric" defaultValue={st.otp_window_minutes} hint="Refund after this" required />
            </div>
          </fieldset>
          <div><SubmitButton variant="primary">Save and update prices</SubmitButton></div>
        </form>
      </section>

      {/* ───────────── Quick OTP ───────────── */}
      <section aria-labelledby="otp-prices" className={`stack-4 ${s.section}`}>
        <div className={s.head}>
          <div className="stack-1">
            <h2 id="otp-prices" className="t-h2">Quick OTP prices</h2>
            <p className="c-secondary t-small">5sim costs refresh every 5 minutes. US (TextVerified) costs and stock refresh every hour.</p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-3)" }}>
          <form action={syncTextVerifiedAction}>
            <input type="hidden" name="back" value={BACK} />
            <SubmitButton variant="secondary">Refresh US costs</SubmitButton>
          </form>
          <form action={repriceNowAction}>
            <input type="hidden" name="back" value={BACK} />
            <SubmitButton variant="secondary">Update all prices now</SubmitButton>
          </form>
          </div>
        </div>
        {prices.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">App and country</th>
                  <th scope="col">Your cost ($)</th>
                  <th scope="col">Price (₦)</th>
                  <th scope="col">Profit</th>
                  <th scope="col" className={s.num}>Stock</th>
                  <th scope="col">Settings</th>
                </tr>
              </thead>
              <tbody>
                {prices.map((p) => {
                  const f = `price-${p.id}`;
                  const cost = costKoboFromUsd(p.cost_usd, st.fx_ngn_per_usd);
                  return (
                    <tr key={p.id}>
                      <td>
                        <span className="stack-1">
                          <span>{serviceName(p.service)}, {countryName(p.country)}</span>
                          <span className="row-2">
                            <span className="t-small c-muted">{p.provider === "5sim" ? "5sim" : "TextVerified"}</span>
                            {p.active ? null : <Badge tone="neutral">Not on sale</Badge>}
                          </span>
                        </span>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={`${f}-cost`}>Cost in dollars</label>
                        <input id={`${f}-cost`} form={f} name="cost" className={s.input} inputMode="decimal" defaultValue={Number(p.cost_usd)} required />
                        <span className="t-small c-muted" style={{ display: "block" }}>{cost !== null ? formatNaira(cost) : ""}</span>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={`${f}-price`}>Price in naira</label>
                        <input id={`${f}-price`} form={f} name="price" className={s.input} inputMode="decimal" defaultValue={naira(Number(p.price_kobo))} />
                        <span className="t-small c-muted" style={{ display: "block" }}>{p.auto_price ? "Follows margin" : "Custom price"}</span>
                      </td>
                      <td><Profit price={Number(p.price_kobo)} cost={cost} /></td>
                      <td className={s.num}>{p.stock.toLocaleString("en-NG")}</td>
                      <td>
                        <form id={f} action={savePriceAction} className={s.inline}>
                          <input type="hidden" name="back" value={BACK} />
                          <input type="hidden" name="id" value={p.id} />
                          <label className={s.check}><input type="checkbox" name="auto" defaultChecked={p.auto_price} /> Follow margin</label>
                          <label className={s.check}><input type="checkbox" name="active" defaultChecked={p.active} /> On sale</label>
                          <SubmitButton variant="ghost">Save</SubmitButton>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No Quick OTP prices yet">Add one below.</Empty>
        )}

        <details className="card stack-4">
          <summary className="t-semibold" style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>Add a Quick OTP app or country</summary>
          <form action={addPriceAction} className="stack-4" style={{ marginTop: "var(--s-4)" }}>
            <input type="hidden" name="back" value={BACK} />
            <div className={s.formGrid}>
              <div className="stack-2">
                <label htmlFor="np-provider" className="t-small t-semibold">Provider</label>
                <select id="np-provider" name="provider" className={s.inputWide} defaultValue="5sim">
                  <option value="5sim">5sim (any country)</option>
                  <option value="textverified">TextVerified (US only)</option>
                </select>
              </div>
              <div className="stack-2">
                <label htmlFor="np-service" className="t-small t-semibold">App</label>
                <select id="np-service" name="service" className={s.inputWide} defaultValue="whatsapp">
                  {Object.entries(SERVICES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
                </select>
              </div>
              <div className="stack-2">
                <label htmlFor="np-country" className="t-small t-semibold">Country</label>
                <select id="np-country" name="country" className={s.inputWide} defaultValue="GB">
                  {Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <Field id="np-ps" name="provider_service" label="Provider’s app code" placeholder="e.g. whatsapp" hint="As the provider names it. TextVerified codes are suggested as you type." list="tv-services" autoComplete="off" required />
              <Field id="np-pc" name="provider_country" label="Provider’s country code" placeholder="e.g. england" hint="5sim only, e.g. england or usa. Leave empty for TextVerified." />
              <Field id="np-cost" name="cost" label="Your cost ($)" inputMode="decimal" placeholder="0.25" hint="Leave empty for TextVerified: we ask it for today’s price." />
            </div>
            <Suspense fallback={null}>
              <TextVerifiedCodes />
            </Suspense>
            <div><SubmitButton variant="secondary">Add price</SubmitButton></div>
          </form>
        </details>
      </section>

      {/* ───────────── Monthly ───────────── */}
      <section aria-labelledby="plans" className={`stack-4 ${s.section}`}>
        <div className="stack-1">
          <h2 id="plans" className="t-h2">Monthly number prices</h2>
          <p className="c-secondary t-small">
            Your cost is what Telnyx charges a month for a number in that country (Telnyx shows it when you search numbers). Add it so prices
            can follow your margin and profit can be counted.
          </p>
        </div>
        {plans.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Country and plan</th>
                  <th scope="col">Your cost a month ($)</th>
                  <th scope="col">Price a month (₦)</th>
                  <th scope="col">Profit</th>
                  <th scope="col">Stock</th>
                  <th scope="col">Settings</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => {
                  const f = `plan-${p.country}-${p.plan}`;
                  const cost = p.cost_usd ? costKoboFromUsd(p.cost_usd, st.fx_ngn_per_usd) : null;
                  return (
                    <tr key={f}>
                      <td>
                        <span className="stack-1">
                          <span>{p.country_name}</span>
                          <span className="row-2">
                            <span className="t-small c-muted">{p.plan === "sms" ? "SMS only" : "SMS and calls"}</span>
                            {p.active ? null : <Badge tone="neutral">Not on sale</Badge>}
                          </span>
                        </span>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={`${f}-cost`}>Cost a month in dollars</label>
                        <input id={`${f}-cost`} form={f} name="cost" className={s.input} inputMode="decimal" defaultValue={p.cost_usd ?? ""} placeholder="Not set" />
                        <span className="t-small c-muted" style={{ display: "block" }}>{cost !== null ? formatNaira(cost) : ""}</span>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={`${f}-price`}>Price a month in naira</label>
                        <input id={`${f}-price`} form={f} name="price" className={s.input} inputMode="decimal" defaultValue={naira(Number(p.price_kobo))} />
                        <span className="t-small c-muted" style={{ display: "block" }}>{p.auto_price && cost !== null ? "Follows margin" : "Custom price"}</span>
                      </td>
                      <td><Profit price={Number(p.price_kobo)} cost={cost} /></td>
                      <td>
                        <label className="sr-only" htmlFor={`${f}-stock`}>Stock</label>
                        <input id={`${f}-stock`} form={f} name="stock" className={s.input} inputMode="numeric" defaultValue={p.stock} style={{ width: "5.5rem" }} />
                      </td>
                      <td>
                        <form id={f} action={savePlanAction} className={s.inline}>
                          <input type="hidden" name="back" value={BACK} />
                          <input type="hidden" name="country" value={p.country} />
                          <input type="hidden" name="plan" value={p.plan} />
                          <label className={s.check}><input type="checkbox" name="auto" defaultChecked={p.auto_price && cost !== null} /> Follow margin</label>
                          <label className={s.check}><input type="checkbox" name="active" defaultChecked={p.active} /> On sale</label>
                          <SubmitButton variant="ghost">Save</SubmitButton>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No monthly plans yet">Add one below.</Empty>
        )}

        <details className="card stack-4">
          <summary className="t-semibold" style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>Add a country for monthly numbers</summary>
          <form action={addPlanAction} className="stack-4" style={{ marginTop: "var(--s-4)" }}>
            <input type="hidden" name="back" value={BACK} />
            <div className={s.formGrid}>
              <Field id="nl-country" name="country" label="Country code" placeholder="e.g. GB" hint="Two letters" maxLength={2} required />
              <Field id="nl-name" name="country_name" label="Country name" placeholder="e.g. United Kingdom" hint="Optional for common countries" />
              <div className="stack-2">
                <label htmlFor="nl-plan" className="t-small t-semibold">Plan</label>
                <select id="nl-plan" name="plan" className={s.inputWide} defaultValue="sms">
                  <option value="sms">SMS only</option>
                  <option value="sms_calls">SMS and calls</option>
                </select>
              </div>
              <Field id="nl-cost" name="cost" label="Your cost a month ($)" inputMode="decimal" placeholder="1.00" required />
              <Field id="nl-stock" name="stock" label="Numbers in stock" inputMode="numeric" defaultValue="10" required />
            </div>
            <div><SubmitButton variant="secondary">Add plan</SubmitButton></div>
          </form>
        </details>
      </section>
    </>
  );
}
