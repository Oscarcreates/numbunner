"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { buyNumberAction, type ActionState } from "@/app/(app)/actions";
import { Button, CountryFlag, Icon, Notice, OptionCard, SearchBox, SubmitButton, ui } from "@/components/ui";
import { formatNaira } from "@/lib/money";
import { nairaValue, trackPixel } from "@/lib/meta-pixel";
import { formatPhone } from "@/lib/format";
import type { CountryRow } from "@/lib/catalog-data";
import s from "./buy.module.css";

type Plan = "sms" | "sms_calls";
type Months = 1 | 3 | 12;

function total(price: number, months: Months, d3: number, d12: number) {
  const subtotal = price * months;
  const pct = months === 3 ? d3 : months === 12 ? d12 : 0;
  const discount = Math.floor((subtotal * pct) / 100 / 100) * 100;
  return { subtotal, discount, total: subtotal - discount, pct };
}

export function BuyForm({
  countries,
  balanceKobo,
  initialCountry,
  otpFromKobo,
  discounts,
}: {
  countries: CountryRow[];
  balanceKobo: number;
  initialCountry?: string;
  otpFromKobo: number | null;
  discounts: { d3: number; d12: number };
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(buyNumberAction, {});
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState(initialCountry ?? countries[0]?.country ?? "");
  const c = countries.find((x) => x.country === country);
  const [plan, setPlan] = useState<Plan>(c?.smsCalls ? "sms_calls" : "sms");
  const effectivePlan: Plan = plan === "sms_calls" && !c?.smsCalls ? "sms" : plan === "sms" && !c?.sms ? "sms_calls" : plan;
  const [months, setMonths] = useState<Months>(3);
  const [numbers, setNumbers] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!country) return;
    let cancelled = false;
    fetch(`/api/numbers/available?country=${country}&plan=${effectivePlan}`)
      .then(async (r) => {
        const body = (await r.json()) as { numbers?: string[]; error?: string };
        if (cancelled) return;
        if (!r.ok) throw new Error(body.error ?? "We couldn’t load numbers just now.");
        setNumbers(body.numbers ?? []);
        setPhone(body.numbers?.[0] ?? "");
        setLoadError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setNumbers([]);
          setLoadError(e.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [country, effectivePlan, reload]);

  const price = (effectivePlan === "sms" ? c?.sms : c?.smsCalls) ?? 0;
  const t = total(price, months, discounts.d3, discounts.d12);
  const affordable = balanceKobo >= t.total;
  const [pay, setPay] = useState<"wallet" | "card" | "bank_transfer">("wallet");
  const effectivePay = pay === "wallet" && !affordable ? "card" : pay;
  const shown = countries.filter((x) => x.name.toLowerCase().includes(query.trim().toLowerCase()));

  const choose = (code: string) => {
    setCountry(code);
    setNumbers(null);
    setPhone("");
  };

  return (
    <form
      action={action}
      className="split"
      onSubmit={() =>
        trackPixel("InitiateCheckout", { value: nairaValue(t.total), currency: "NGN", content_name: `${country} number, ${months} month${months > 1 ? "s" : ""}`, content_category: "number_rental", num_items: 1 })
      }
    >
      <input type="hidden" name="country" value={country} />
      <input type="hidden" name="plan" value={effectivePlan} />
      <input type="hidden" name="phone" value={phone} />
      <div className="stack-5">
        <fieldset className={`card ${s.section}`} style={{ margin: 0 }}>
          <legend className="sr-only">Country</legend>
          <div className={s.sectionHead}>
            <h2 className="t-h3" aria-hidden="true">1. Country</h2>
            <p className="t-small c-secondary">{countries.length} countries available</p>
          </div>
          <SearchBox label="Search countries" placeholder="Search countries" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className={s.options}>
            {shown.map((x) => (
              <OptionCard
                key={x.country}
                className={s.countryOption}
                name="country_choice"
                value={x.country}
                checked={country === x.country}
                onChange={() => choose(x.country)}
                aside={<span className={`t-small c-secondary ${s.fromPrice}`}>from <span className={s.price}>{formatNaira(Math.min(x.sms ?? Infinity, x.smsCalls ?? Infinity))}</span> a month</span>}
              >
                <span className={s.optionMain}>
                  <CountryFlag code={x.country} />
                  <span className={s.optionText}>
                    <span className="t-semibold">{x.name}</span>
                    <span className="t-small c-secondary">{x.stock} numbers in stock</span>
                  </span>
                </span>
              </OptionCard>
            ))}
            {shown.length === 0 ? <p className="c-secondary">No country matches “{query}”. Check the spelling, or clear the search.</p> : null}
          </div>
        </fieldset>

        <fieldset className={`card ${s.section}`} style={{ margin: 0 }}>
          <legend className="sr-only">Number type</legend>
          <h2 className="t-h3" aria-hidden="true">2. Number type</h2>
          <div className={s.grid3}>
            <OptionCard name="plan_choice" value="sms" checked={effectivePlan === "sms"} disabled={!c?.sms} onChange={() => setPlan("sms")} className={s.planCard}>
              <span className="stack-2">
                <span className="t-semibold">SMS only</span>
                <span className="t-small c-secondary">Receive verification codes</span>
                <span className={s.planPrice}>{c?.sms ? `${formatNaira(c.sms)} a month` : "Not available"}</span>
              </span>
            </OptionCard>
            <OptionCard name="plan_choice" value="sms_calls" checked={effectivePlan === "sms_calls"} disabled={!c?.smsCalls} onChange={() => setPlan("sms_calls")} className={s.planCard}>
              <span className="stack-2">
                <span className="t-semibold">SMS and calls</span>
                <span className="t-small c-secondary">Codes plus incoming calls</span>
                <span className={s.planPrice}>{c?.smsCalls ? `${formatNaira(c.smsCalls)} a month` : "Not available"}</span>
              </span>
            </OptionCard>
            <Link href="/quick-otp" className={`${ui.option} ${s.planCard}`} style={{ textDecoration: "none" }}>
              <span className={s.fakeRadio} aria-hidden="true" />
              <span className="stack-2">
                <span className="t-semibold">Quick OTP</span>
                <span className="t-small c-secondary">One code, no monthly plan</span>
                <span className={s.planPrice}>{otpFromKobo ? `from ${formatNaira(otpFromKobo)}` : "See prices"}</span>
              </span>
            </Link>
          </div>
        </fieldset>

        <fieldset className={`card ${s.section}`} style={{ margin: 0 }} aria-busy={numbers === null}>
          <legend className="sr-only">Pick a number</legend>
          <div className={s.sectionHead}>
            <h2 className="t-h3" aria-hidden="true">3. Pick a number</h2>
            <p className="t-small c-secondary">Numbers come from live stock. We confirm yours as soon as you pay.</p>
          </div>
          {numbers === null ? (
            <div className={s.numberGrid} aria-label="Loading numbers">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className="skeleton" style={{ width: "12rem", height: "3rem" }} />
              ))}
            </div>
          ) : loadError ? (
            <div className="stack-3">
              <Notice tone="danger">{loadError}</Notice>
              <Button onClick={() => { setNumbers(null); setReload((x) => x + 1); }}>Load numbers again</Button>
            </div>
          ) : numbers.length === 0 ? (
            <p className="c-secondary">No numbers are free for this plan right now. Try the other plan or another country.</p>
          ) : (
            <div className={s.numberGrid}>
              {numbers.map((n) => (
                <OptionCard key={n} name="number_choice" value={n} checked={phone === n} showDot={false} onChange={() => setPhone(n)}>
                  <span className="t-mono">{formatPhone(n)}</span>
                </OptionCard>
              ))}
            </div>
          )}
        </fieldset>
      </div>

      <div className={s.summary}>
        <section className="card card--raised stack-4" aria-labelledby="order-summary">
          <h2 id="order-summary" className="t-h3">Order summary</h2>
          <dl className="kv">
            <div><dt>Country</dt><dd>{c?.name ?? "Choose one"}</dd></div>
            <div><dt>Plan</dt><dd>{effectivePlan === "sms" ? "SMS only" : "SMS and calls"}</dd></div>
            <div><dt>Number</dt><dd className="t-mono" style={{ fontWeight: 400 }}>{phone ? formatPhone(phone) : "Pick one"}</dd></div>
          </dl>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack-2">
            <legend className="t-small t-semibold" style={{ marginBottom: "var(--s-2)" }}>Length</legend>
            <div className={s.segmented}>
              {([1, 3, 12] as Months[]).map((m) => (
                <label key={m} className={s.segment}>
                  <input type="radio" name="months" value={m} checked={months === m} onChange={() => setMonths(m)} className={ui.hiddenInput} />
                  {m} month{m > 1 ? "s" : ""}
                </label>
              ))}
            </div>
          </fieldset>
          <hr className="total-rule" />
          <dl className="kv">
            <div><dt>Subtotal ({months} × {formatNaira(price)})</dt><dd className="t-mono" style={{ fontWeight: 400 }}>{formatNaira(t.subtotal)}</dd></div>
            {t.discount ? <div><dt>Discount for {months} months</dt><dd className="t-mono" style={{ fontWeight: 400 }}>{formatNaira(-t.discount)}</dd></div> : null}
          </dl>
          <hr className="total-rule" />
          <div className={s.total}>
            <span className="t-h3">Total</span>
            <span className={s.totalValue}>{formatNaira(t.total)}</span>
          </div>
          <fieldset className="stack-3" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="t-small t-semibold" style={{ marginBottom: "var(--s-3)" }}>Pay with</legend>
            <OptionCard name="pay" value="wallet" checked={effectivePay === "wallet"} disabled={!affordable} onChange={() => setPay("wallet")}>
              <span className={s.optionText}>
                <span className="t-semibold">Wallet balance</span>
                <span className="t-small c-secondary">{formatNaira(balanceKobo)} available{!affordable ? ". Not enough for this." : ""}</span>
              </span>
            </OptionCard>
            <OptionCard name="pay" value="card" checked={effectivePay === "card"} onChange={() => setPay("card")}>
              <span className={s.optionText}>
                <span className="t-semibold">Debit card</span>
                <span className="t-small c-secondary">Visa, Mastercard or Verve</span>
              </span>
            </OptionCard>
            <OptionCard name="pay" value="bank_transfer" checked={effectivePay === "bank_transfer"} onChange={() => setPay("bank_transfer")}>
              <span className={s.optionText}>
                <span className="t-semibold">Bank transfer</span>
                <span className="t-small c-secondary">We give you a one-time account number</span>
              </span>
            </OptionCard>
          </fieldset>
          {effectivePay !== "wallet" ? (
            <p className="t-small c-secondary">Paystack adds its fee (1.5% + ₦100, at most ₦2,000). You’ll see the exact amount before you pay.</p>
          ) : null}
          {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
          <SubmitButton full pending={pending} disabled={!phone || !price}>
            Pay {formatNaira(t.total)}
          </SubmitButton>
          <p className={s.assure}>
            <Icon name="lock" />
            Payments are encrypted. If we can’t set up your number, the money goes back to your wallet straight away.
          </p>
        </section>
      </div>
    </form>
  );
}
