"use client";

import Link from "next/link";
import { useActionState, useMemo, useState, type ReactNode } from "react";
import { buyOtpAction, type ActionState } from "@/app/(app)/actions";
import { AppLogo, CountryFlag, Icon, Notice, OptionCard, SearchBox, SubmitButton } from "@/components/ui";
import { SERVICES, countryName, serviceName } from "@/lib/catalog";
import { formatNaira } from "@/lib/money";
import { nairaValue, trackPixel } from "@/lib/meta-pixel";
import type { PriceRow } from "@/lib/types";
import s from "./buy.module.css";

const COUNTRY_ORDER = ["US", "GB", "CA", "DE", "NL", "FR", "ID"];

export function QuickOtpForm({
  prices,
  balanceKobo,
  windowMinutes,
  initialService,
  aside,
}: {
  prices: PriceRow[];
  balanceKobo: number;
  windowMinutes: number;
  initialService?: string;
  aside?: ReactNode;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(buyOtpAction, {});
  const apps = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of prices) m.set(p.service, Math.min(m.get(p.service) ?? Infinity, p.price_kobo));
    const order = Object.keys(SERVICES);
    return [...m.entries()]
      .map(([slug, from]) => ({ slug, from }))
      .sort((a, b) => (order.indexOf(a.slug) + 1 || 99) - (order.indexOf(b.slug) + 1 || 99));
  }, [prices]);

  const [query, setQuery] = useState("");
  const [service, setService] = useState(initialService && apps.some((a) => a.slug === initialService) ? initialService : apps[0]?.slug ?? "");
  const countries = prices
    .filter((p) => p.service === service)
    .sort((a, b) => (COUNTRY_ORDER.indexOf(a.country) + 1 || 99) - (COUNTRY_ORDER.indexOf(b.country) + 1 || 99));
  const [country, setCountry] = useState(countries[0]?.country ?? "");
  const selected = countries.find((c) => c.country === country) ?? countries[0];
  const affordable = selected ? balanceKobo >= selected.price_kobo : false;
  const [pay, setPay] = useState<"wallet" | "card">(affordable ? "wallet" : "card");
  const effectivePay = pay === "wallet" && !affordable ? "card" : pay;

  const shownApps = apps.filter((a) => serviceName(a.slug).toLowerCase().includes(query.trim().toLowerCase()));

  if (!apps.length) {
    return <Notice tone="warning">Quick OTP is paused while we update prices. Please try again in a few minutes.</Notice>;
  }

  return (
    <form
      action={action}
      className="split"
      onSubmit={() =>
        trackPixel("InitiateCheckout", { value: selected ? nairaValue(selected.price_kobo) : 0, currency: "NGN", content_name: "Quick OTP", content_category: "quick_otp", num_items: 1 })
      }
    >
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name="country" value={selected?.country ?? ""} />
      <div className="stack-5">
        <fieldset className={`card ${s.section}`} style={{ margin: 0 }}>
          <legend className="sr-only">Which app is the code for?</legend>
          <div className={s.sectionHead}>
            <h2 className="t-h3" aria-hidden="true">1. Which app is the code for?</h2>
            <p className="t-small c-secondary">More than 600 apps supported</p>
          </div>
          <SearchBox label="Search apps" placeholder="Search apps, e.g. Telegram" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className={s.grid3}>
            {shownApps.map((a) => (
              <OptionCard
                key={a.slug}
                name="app"
                value={a.slug}
                checked={service === a.slug}
                showDot={false}
                onChange={() => {
                  setService(a.slug);
                  const first = prices.filter((p) => p.service === a.slug).sort((x, y) => (COUNTRY_ORDER.indexOf(x.country) + 1 || 99) - (COUNTRY_ORDER.indexOf(y.country) + 1 || 99))[0];
                  setCountry(first?.country ?? "");
                }}
              >
                <span className={s.optionMain}>
                  <AppLogo slug={a.slug} />
                  <span className={s.optionText}>
                    <span className="t-semibold">{serviceName(a.slug)}</span>
                    <span className="t-small c-secondary">from {formatNaira(a.from)}</span>
                  </span>
                </span>
              </OptionCard>
            ))}
          </div>
          {shownApps.length === 0 ? (
            <p className="c-secondary">
              No match. Choose <button type="button" className="link-inline" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => { setQuery(""); setService("other"); }}>Any other app</button> and we’ll find a number that works.
            </p>
          ) : null}
        </fieldset>

        <fieldset className={`card ${s.section}`} style={{ margin: 0 }}>
          <legend className="sr-only">Country</legend>
          <div className={s.sectionHead}>
            <h2 className="t-h3" aria-hidden="true">2. Country</h2>
            <p className="t-small c-secondary">Prices for {serviceName(service)}. Countries with more numbers ready usually deliver faster.</p>
          </div>
          <div className={s.options}>
            {countries.map((c) => (
              <OptionCard
                key={c.country}
                name="country_choice"
                value={c.country}
                checked={selected?.country === c.country}
                disabled={c.stock === 0}
                onChange={() => setCountry(c.country)}
                aside={<span className={s.price}>{formatNaira(c.price_kobo)}</span>}
              >
                <span className={s.optionMain}>
                  <CountryFlag code={c.country} />
                  <span className={s.optionText}>
                    <span className="t-semibold">{countryName(c.country)}</span>
                    <span className="t-small c-secondary">{c.stock > 0 ? `${c.stock} numbers ready` : "None ready right now"}</span>
                  </span>
                </span>
              </OptionCard>
            ))}
          </div>
        </fieldset>
      </div>

      <div className={`stack-5 ${s.summary}`}>
        <section className="card card--raised stack-4" aria-labelledby="otp-summary">
          <h2 id="otp-summary" className="t-h3">Your quick OTP</h2>
          <dl className="kv">
            <div><dt>App</dt><dd>{serviceName(service)}</dd></div>
            <div><dt>Country</dt><dd>{selected ? countryName(selected.country) : "Choose one"}</dd></div>
            <div><dt>Number is yours for</dt><dd>{windowMinutes} minutes</dd></div>
          </dl>
          <hr className="total-rule" />
          <div className={s.total}>
            <span className="t-h3">Price</span>
            <span className={s.totalValue}>{selected ? formatNaira(selected.price_kobo) : "—"}</span>
          </div>
          <fieldset className="stack-3" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="t-small t-semibold" style={{ marginBottom: "var(--s-3)" }}>Pay with</legend>
            <OptionCard name="pay" value="wallet" checked={effectivePay === "wallet"} disabled={!affordable} onChange={() => setPay("wallet")}>
              <span className={s.optionText}>
                <span className="t-semibold">Wallet balance</span>
                <span className="t-small c-secondary">
                  {formatNaira(balanceKobo)} available{!affordable ? ". Not enough for this." : ""}
                </span>
              </span>
            </OptionCard>
            <OptionCard name="pay" value="card" checked={effectivePay === "card"} onChange={() => setPay("card")}>
              <span className={s.optionText}>
                <span className="t-semibold">Debit card</span>
                <span className="t-small c-secondary">Visa, Mastercard or Verve. Paystack’s card fee is shown before you pay.</span>
              </span>
            </OptionCard>
          </fieldset>
          {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
          <SubmitButton full pending={pending} disabled={!selected || selected.stock === 0}>
            {selected ? `Get a number for ${formatNaira(selected.price_kobo)}` : "Choose a country"}
          </SubmitButton>
          <p className={s.assure}>
            <Icon name="check" />
            No code within {windowMinutes} minutes? You’re refunded automatically.
          </p>
          {!affordable ? (
            <p className="t-small c-secondary">
              Or <Link className="link-inline" href="/wallet#top-up">top up your wallet</Link> and pay from your balance.
            </p>
          ) : null}
        </section>
        {aside}
      </div>
    </form>
  );
}
