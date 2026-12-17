import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { getSettings, type Settings } from "@/lib/settings";
import { formatNaira } from "@/lib/money";
import { costKoboFromUsd, marginOfPrice, priceWithMarkup } from "@/lib/pricing";
import { serviceName, countryName, SERVICES, COUNTRIES } from "@/lib/catalog";
import { PER_PAGE, pageParam, qs, str } from "@/lib/admin-data";
import type { MonthlyPlan, PriceRow } from "@/lib/types";
import { PageHead, Pager, adminStyles as s } from "@/components/admin/bits";
import { MonthlyCandidates } from "@/components/admin/MonthlyCandidates";
import { Badge, Empty, Field, Notice, SearchBox, SubmitButton, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { textverifiedServices } from "@/lib/providers/textverified";
import { addPlanAction, addPriceAction, repriceNowAction, saveMarginsAction, savePlanAction, savePriceAction, syncFiveSimAction, syncTextVerifiedAction } from "../actions";

export const metadata: Metadata = { title: "Pricing and profit" };

const BACK = "/admin/pricing";
const naira = (kobo: number) => (kobo / 100).toFixed(kobo % 100 ? 2 : 0);

export default function PricingPage(props: PageProps<"/admin/pricing">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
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

async function Content({ searchParams }: { searchParams: PageProps<"/admin/pricing">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  // Search by app code or name fragment, or a two-letter country code. Only safe characters reach the query.
  const q = str(sp.q).trim().slice(0, 40);
  const term = q.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const page = pageParam(sp.page);
  const db = admin();
  let priceQuery = db.from("price_list").select("*", { count: "exact" });
  if (term) {
    priceQuery = /^[a-z]{2}$/.test(term) ? priceQuery.or(`country.eq.${term.toUpperCase()},service.ilike.%${term}%`) : priceQuery.ilike("service", `%${term}%`);
  }
  const [settings, { data: priceData, error: priceErr, count }, { data: planData }, { count: onSale }] = await Promise.all([
    getSettings(),
    priceQuery
      .order("stock", { ascending: false })
      .order("service")
      .order("country")
      .range((page - 1) * PER_PAGE, page * PER_PAGE - 1),
    db.from("monthly_plans").select("*").order("sort").order("country").order("plan"),
    db.from("price_list").select("id", { count: "exact", head: true }).eq("active", true).gt("stock", 0),
  ]);
  const prices = (priceData ?? []) as PriceRow[];
  const total = count ?? prices.length;
  const keep: Record<string, string> = q ? { q } : {};
  const back = `${BACK}${qs({ q, page: page > 1 ? page : undefined })}`;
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
            <legend className="t-h3" style={{ marginBottom: "var(--s-2)" }}>Texts from Canadian numbers, per text part</legend>
            <p className="t-small c-secondary">
              A text of up to 160 characters is one part (70 with emoji). Enter what Telnyx charges you a part, including carrier fees.
              When a cost is set, the price is your cost plus the calls margin. Leave the cost empty to set the price yourself.
            </p>
            <div className={s.formGrid}>
              <Field id="soc" name="sms_out_cost" label="Your cost (₦)" inputMode="decimal" defaultValue={st.sms_out_cost_kobo_per_part ? naira(st.sms_out_cost_kobo_per_part) : ""} placeholder="Not set" />
              <Field
                id="sop"
                name="sms_out_price"
                label="Price (₦)"
                inputMode="decimal"
                defaultValue={naira(st.sms_out_kobo_per_part)}
                hint={st.sms_out_cost_kobo_per_part ? "Set by your margin" : undefined}
                readOnly={st.sms_out_cost_kobo_per_part > 0}
              />
              <div className="stack-2">
                <label htmlFor="sms-us" className="t-small t-semibold">Texts to US numbers</label>
                <select id="sms-us" name="sms_us_destinations" className={s.inputWide} defaultValue={String(st.sms_us_destinations)} aria-describedby="sms-us-hint">
                  <option value="0">Off: Canada only</option>
                  <option value="1">Admins only (delivery test)</option>
                  <option value="2">Everyone</option>
                </select>
                <p id="sms-us-hint" className="t-small c-secondary">
                  US networks may filter texts from Canadian numbers. Test with admins first, and check each test text shows Delivered.
                </p>
              </div>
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
            <p className="c-secondary t-small">
              {(onSale ?? 0).toLocaleString("en-NG")} app and country pairs on sale with stock. New apps and countries from 5sim are added
              every 10 minutes; US apps from TextVerified are priced a batch at a time every 5 minutes. Prices follow your Quick OTP margin.
            </p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-3)" }}>
          <form action={syncFiveSimAction}>
            <input type="hidden" name="back" value={back} />
            <SubmitButton variant="secondary">Sync 5sim now</SubmitButton>
          </form>
          <form action={syncTextVerifiedAction}>
            <input type="hidden" name="back" value={back} />
            <SubmitButton variant="secondary">Refresh US costs</SubmitButton>
          </form>
          <form action={repriceNowAction}>
            <input type="hidden" name="back" value={BACK} />
            <SubmitButton variant="secondary">Update all prices now</SubmitButton>
          </form>
          </div>
        </div>
        <form method="get" action={BACK} role="search" className={s.inline} style={{ maxWidth: "32rem" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <SearchBox label="Search Quick OTP prices" name="q" defaultValue={q} placeholder="App or country code, e.g. telegram or GB" />
          </div>
          <SubmitButton variant="secondary">Search</SubmitButton>
        </form>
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
                          <input type="hidden" name="back" value={back} />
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
        ) : q ? (
          <Empty title={`Nothing matches “${q}”`}>Try an app code such as whatsapp, or a two-letter country code.</Empty>
        ) : (
          <Empty title="No Quick OTP prices yet">Press Sync 5sim now, or add one below.</Empty>
        )}
        <Pager path={BACK} page={page} total={total} perPage={PER_PAGE} keep={keep} />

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
          <summary className="t-semibold" style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>Add a country for monthly numbers by hand</summary>
          <form action={addPlanAction} className="stack-4" style={{ marginTop: "var(--s-4)" }}>
            <input type="hidden" name="back" value={BACK} />
            <div className={s.formGrid}>
              <Field id="nl-country" name="country" label="Country code" placeholder="e.g. GB" hint="Two letters" maxLength={2} required />
              <Field id="nl-name" name="country_name" label="Country name" placeholder="e.g. Canada" hint="Optional for common countries" />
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

      {/* ───────────── Monthly candidates ───────────── */}
      <section aria-labelledby="candidates" className={`stack-4 ${s.section}`}>
        <div className="stack-1">
          <h2 id="candidates" className="t-h2">More countries for monthly numbers</h2>
          <p className="c-secondary t-small">
            Every country where Telnyx sells numbers that can receive SMS, with what Telnyx charges you today. Adding one puts it in
            your plans but not on sale, so you can check it first. Countries where Telnyx asks for ID or address documents for each
            number can’t be added: their numbers wouldn’t work the moment a customer pays.
          </p>
        </div>
        <Suspense fallback={<p className="c-secondary">Asking Telnyx which countries it covers…</p>}>
          <MonthlyCandidates plans={plans} fx={st.fx_ngn_per_usd} markup={st.monthly_markup_percent} back={back} />
        </Suspense>
      </section>
    </>
  );
}