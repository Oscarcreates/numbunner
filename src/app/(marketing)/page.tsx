import Link from "next/link";
import { ButtonLink, Icon, ui } from "@/components/ui";
import { NumberPreview } from "@/components/NumberPreview";
import { getMonthlyCountries, cheapestOtpKobo } from "@/lib/catalog-data";
import { formatNaira } from "@/lib/money";
import s from "./landing.module.css";

export default async function Landing() {
  const [countries, otpFrom] = await Promise.all([getMonthlyCountries(), cheapestOtpKobo()]);
  const popular = countries.slice(0, 6);
  const total = countries.length;

  return (
    <>
      <section className={`container ${s.hero}`} aria-labelledby="hero-title">
        <div className={s.heroText}>
          <h1 id="hero-title" className="t-display">
            Get a foreign phone number in <span className="highlight">under a minute</span>
          </h1>
          <p className="t-body-l c-secondary">
            Numbers from the US, UK, Canada and {total > 3 ? `${total - 3} other` : "other"} countries, for SMS codes and calls. You pay in naira and
            can cancel at any time.
          </p>
          <form action="/buy" method="get" className={s.searchPanel} role="search">
            <label className={s.searchField}>
              <Icon name="search" />
              <span className="sr-only">Country</span>
              <input name="q" list="hero-countries" placeholder="Country, e.g. United States" autoComplete="off" />
              <datalist id="hero-countries">
                {countries.map((c) => (
                  <option key={c.country} value={c.name} />
                ))}
              </datalist>
            </label>
            <button type="submit" className={`${ui.btn} ${ui.primary}`}>
              Find numbers
            </button>
          </form>
          <p className="t-small c-secondary">
            Pay by card, bank transfer or USSD. If no code arrives within 20 minutes, the money goes back to your wallet.
          </p>
          <p className="row-2" style={{ gap: "var(--s-1)" }}>
            <span className="c-secondary">Need just one code?</span>
            <Link href="/quick-otp" className="link">
              Get a quick OTP{otpFrom ? ` from ${formatNaira(otpFrom)}` : ""}
            </Link>
          </p>
        </div>
        <NumberPreview />
      </section>

      <section id="countries" className={`container ${s.section}`} aria-labelledby="countries-title">
        <div className={s.sectionHead}>
          <h2 id="countries-title" className="t-h2">
            Popular countries
          </h2>
          {total > popular.length ? (
            <Link href="/buy" className="link">
              See all {total} countries
            </Link>
          ) : null}
        </div>
        <div id="pricing" className="card card--flush">
          {popular.length === 0 ? (
            <p className="c-secondary" style={{ padding: "var(--s-5)" }}>
              Prices are loading slowly right now. <Link className="link-inline" href="/buy">See every country</Link>.
            </p>
          ) : (
            <table className={s.table}>
              <caption className="sr-only">Monthly prices by country</caption>
              <thead>
                <tr>
                  <th scope="col">Country</th>
                  <th scope="col">Numbers in stock</th>
                  <th scope="col">SMS only, per month</th>
                  <th scope="col">SMS and calls, per month</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {popular.map((c) => (
                  <tr key={c.country}>
                    <td>
                      <span className={s.country}>
                        <span className="tile" aria-hidden="true">
                          {c.country}
                        </span>
                        {c.name}
                      </span>
                    </td>
                    <td data-label="Numbers in stock" className="c-secondary">
                      {c.stock}
                    </td>
                    <td data-label="SMS only, per month">{c.sms ? formatNaira(c.sms) : "Not available"}</td>
                    <td data-label="SMS and calls, per month">{c.smsCalls ? formatNaira(c.smsCalls) : "Not available"}</td>
                    <td>
                      <ButtonLink href={`/buy?country=${c.country}`} aria-label={`Get a ${c.name} number`}>
                        Get a number
                      </ButtonLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className={s.how} aria-labelledby="how-title">
        <div className={`container ${s.howInner}`}>
          <h2 id="how-title" className="t-h2">
            From payment to your first code in about a minute
          </h2>
          <ol className={s.steps}>
            <li className="stack-2">
              <span className={s.stepNumber} aria-hidden="true">1</span>
              <h3 className="t-h3">Pick a country</h3>
              <p className="c-secondary">
                Search {total || "our"} countries and choose SMS only, or SMS and calls. Need one code today? Use Quick OTP.
              </p>
            </li>
            <li className="stack-2">
              <span className={s.stepNumber} aria-hidden="true">2</span>
              <h3 className="t-h3">Pay in naira</h3>
              <p className="c-secondary">Use your wallet, a card, a bank transfer or USSD. You don’t need a dollar card.</p>
            </li>
            <li className="stack-2">
              <span className={s.stepNumber} aria-hidden="true">3</span>
              <h3 className="t-h3">Read your codes</h3>
              <p className="c-secondary">Your number works straight away. Codes show up in your inbox within seconds.</p>
            </li>
          </ol>
        </div>
      </section>
    </>
  );
}
