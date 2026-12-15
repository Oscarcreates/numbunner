"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buyOtpAction, type ActionState } from "@/app/(app)/actions";
import { AppLogo, Button, CountryFlag, Icon, Notice, OptionCard, SearchBox, SubmitButton } from "@/components/ui";
import { countryName } from "@/lib/catalog";
import { formatNaira } from "@/lib/money";
import { nairaValue, trackPixel } from "@/lib/meta-pixel";
import s from "./buy.module.css";

/** One app on sale, already in display order (popular apps first). */
export type OtpAppOption = { slug: string; name: string; also: string; from: number; countries: number };
export type OtpCountryOption = { country: string; price_kobo: number; stock: number };

const APPS_SHOWN = 12;
const APPS_PER_PAGE = 24;
const COUNTRIES_SHOWN = 10;

type Sort = "price" | "stock";

function sortCountries(list: OtpCountryOption[], sort: Sort) {
  return [...list].sort((a, b) => {
    if (a.stock > 0 !== b.stock > 0) return a.stock > 0 ? -1 : 1;
    return sort === "price" ? a.price_kobo - b.price_kobo || b.stock - a.stock : b.stock - a.stock || a.price_kobo - b.price_kobo;
  });
}

const plainButton = { background: "none", border: 0, padding: 0, cursor: "pointer" } as const;

export function QuickOtpForm({
  apps,
  initialService,
  initialCountries,
  balanceKobo,
  windowMinutes,
  aside,
}: {
  apps: OtpAppOption[];
  initialService: string;
  initialCountries: OtpCountryOption[];
  balanceKobo: number;
  windowMinutes: number;
  aside?: ReactNode;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(buyOtpAction, {});

  // Apps
  const [query, setQuery] = useState("");
  const [appLimit, setAppLimit] = useState(APPS_SHOWN);
  const [service, setService] = useState(initialService);
  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return apps;
    const compact = q.replace(/\s+/g, "");
    return apps.filter((a) => a.name.toLowerCase().includes(q) || a.slug.includes(compact) || a.also.includes(q));
  }, [apps, q]);
  const shownApps = matches.slice(0, appLimit);
  // The chosen app stays on screen even when it’s past the first page.
  const chosenApp = apps.find((a) => a.slug === service);
  if (chosenApp && !q && !shownApps.includes(chosenApp)) shownApps.unshift(chosenApp);
  const hasOther = apps.some((a) => a.slug === "other");

  // Countries for the chosen app, fetched from our own API and kept for the visit.
  const cache = useRef(new Map<string, OtpCountryOption[]>([[initialService, initialCountries]]));
  const [countries, setCountries] = useState(initialCountries);
  const [loadedFor, setLoadedFor] = useState(initialService);
  const [loadError, setLoadError] = useState(false);
  const [sort, setSort] = useState<Sort>("price");
  const [countryQuery, setCountryQuery] = useState("");
  const [showAllCountries, setShowAllCountries] = useState(false);
  const [country, setCountry] = useState("");

  useEffect(() => {
    if (service === loadedFor) return;
    const cached = cache.current.get(service);
    if (cached) {
      setCountries(cached);
      setLoadedFor(service);
      return;
    }
    const ctrl = new AbortController();
    setLoadError(false);
    fetch(`/api/otp/countries?service=${encodeURIComponent(service)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { countries: OtpCountryOption[] }) => {
        cache.current.set(service, d.countries);
        setCountries(d.countries);
        setLoadedFor(service);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setLoadError(true);
      });
    return () => ctrl.abort();
  }, [service, loadedFor]);

  const loading = service !== loadedFor && !loadError;
  const sorted = useMemo(() => sortCountries(countries, sort), [countries, sort]);
  const inStock = countries.filter((c) => c.stock > 0).length;
  const cq = countryQuery.trim().toLowerCase();
  const countryMatches = cq ? sorted.filter((c) => countryName(c.country).toLowerCase().includes(cq) || c.country.toLowerCase() === cq) : sorted;
  const shownCountries = showAllCountries || cq ? [...countryMatches] : countryMatches.slice(0, COUNTRIES_SHOWN);
  const selected = loading || loadError ? undefined : (sorted.find((c) => c.country === country && c.stock > 0) ?? sorted.find((c) => c.stock > 0));
  if (selected && !cq && !shownCountries.includes(selected)) shownCountries.unshift(selected);

  const affordable = selected ? balanceKobo >= selected.price_kobo : false;
  const [pay, setPay] = useState<"wallet" | "card">(balanceKobo > 0 ? "wallet" : "card");
  const effectivePay = pay === "wallet" && !affordable ? "card" : pay;
  const appName = chosenApp?.name ?? "this app";

  if (!apps.length) {
    return <Notice tone="warning">Quick OTP is paused while we update prices. Please try again in a few minutes.</Notice>;
  }

  function chooseApp(slug: string) {
    setService(slug);
    setCountry("");
    setCountryQuery("");
    setShowAllCountries(false);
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
            <p className="t-small c-secondary">{apps.length.toLocaleString("en-NG")} apps in stock right now</p>
          </div>
          <SearchBox
            label="Search apps"
            placeholder="Search apps, e.g. Discord"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAppLimit(e.target.value.trim() ? APPS_PER_PAGE : APPS_SHOWN);
            }}
          />
          <div className={s.grid3}>
            {shownApps.map((a) => (
              <OptionCard key={a.slug} name="app" value={a.slug} checked={service === a.slug} showDot={false} onChange={() => chooseApp(a.slug)}>
                <span className={s.optionMain}>
                  <AppLogo slug={a.slug} />
                  <span className={s.optionText}>
                    <span className={`t-semibold ${s.clip}`}>{a.name}</span>
                    <span className="t-small c-secondary">from {formatNaira(a.from)}</span>
                  </span>
                </span>
              </OptionCard>
            ))}
          </div>
          {matches.length > shownApps.length ? (
            <div>
              <Button onClick={() => setAppLimit((n) => n + APPS_PER_PAGE)}>
                {q ? "Show more matches" : "Show more apps"} ({(matches.length - shownApps.length).toLocaleString("en-NG")} left)
              </Button>
            </div>
          ) : null}
          {q && matches.length === 0 ? (
            <p className="c-secondary">
              No app matches “{query.trim()}”.
              {hasOther ? (
                <>
                  {" "}Choose{" "}
                  <button
                    type="button"
                    className="link-inline"
                    style={plainButton}
                    onClick={() => {
                      setQuery("");
                      setAppLimit(APPS_SHOWN);
                      chooseApp("other");
                    }}
                  >
                    Any other app
                  </button>{" "}
                  and we’ll find a number that works.
                </>
              ) : null}
            </p>
          ) : null}
        </fieldset>

        <fieldset className={`card ${s.section}`} style={{ margin: 0 }} aria-busy={loading || undefined}>
          <legend className="sr-only">Country</legend>
          <div className={s.sectionHead}>
            <h2 className="t-h3" aria-hidden="true">2. Country</h2>
            <p className="t-small c-secondary" aria-live="polite">
              {loading
                ? `Loading prices for ${appName}…`
                : `${appName} is available in ${inStock} ${inStock === 1 ? "country" : "countries"}. Countries with more numbers ready usually deliver faster.`}
            </p>
          </div>
          {loadError ? (
            <Notice tone="danger">
              We couldn’t load the countries for {appName}.{" "}
              <button
                type="button"
                className="link-inline"
                style={plainButton}
                onClick={() => {
                  setLoadError(false);
                  setLoadedFor("");
                }}
              >
                Try again
              </button>
            </Notice>
          ) : null}
          {countries.length > 6 ? (
            <div className={s.countryTools}>
              <SearchBox label="Search countries" placeholder="Search countries" value={countryQuery} onChange={(e) => setCountryQuery(e.target.value)} />
              <div className={s.segmented2} role="radiogroup" aria-label="Sort countries">
                <label className={s.segment}>
                  <input type="radio" className="sr-only" name="sort" checked={sort === "price"} onChange={() => setSort("price")} />
                  Lowest price
                </label>
                <label className={s.segment}>
                  <input type="radio" className="sr-only" name="sort" checked={sort === "stock"} onChange={() => setSort("stock")} />
                  Most numbers
                </label>
              </div>
            </div>
          ) : null}
          <div className={s.options} style={loading ? { opacity: 0.5, pointerEvents: "none" } : undefined}>
            {shownCountries.map((c) => (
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
                    <span className="t-small c-secondary">
                      {c.stock > 0 ? `${c.stock.toLocaleString("en-NG")} ${c.stock === 1 ? "number" : "numbers"} ready` : "None ready right now"}
                    </span>
                  </span>
                </span>
              </OptionCard>
            ))}
          </div>
          {cq && countryMatches.length === 0 ? <p className="c-secondary">{appName} isn’t sold in a country matching “{countryQuery.trim()}”.</p> : null}
          {!cq && !showAllCountries && countryMatches.length > shownCountries.length ? (
            <div>
              <Button onClick={() => setShowAllCountries(true)}>Show all {countryMatches.length} countries</Button>
            </div>
          ) : null}
        </fieldset>
      </div>

      <div className={`stack-5 ${s.summary}`}>
        <section className="card card--raised stack-4" aria-labelledby="otp-summary">
          <h2 id="otp-summary" className="t-h3">Your quick OTP</h2>
          <dl className="kv">
            <div><dt>App</dt><dd>{appName}</dd></div>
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
                  {formatNaira(balanceKobo)} available{selected && !affordable ? ". Not enough for this." : ""}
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
          <SubmitButton full pending={pending} disabled={!selected}>
            {selected ? `Get a number for ${formatNaira(selected.price_kobo)}` : loading ? "Loading prices…" : "Choose a country"}
          </SubmitButton>
          <p className={s.assure}>
            <Icon name="check" />
            No code within {windowMinutes} minutes? You’re refunded automatically.
          </p>
          {selected && !affordable ? (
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
