import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BuyForm } from "@/components/buy/BuyForm";
import { PageSkeleton } from "@/components/PageSkeleton";
import { requireUser } from "@/lib/auth";
import { getMonthlyCountries, cheapestOtpKobo } from "@/lib/catalog-data";
import { myBalance } from "@/lib/queries";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Buy a number" };

export default function BuyPage({ searchParams }: PageProps<"/buy">) {
  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <nav aria-label="Breadcrumb" className="crumbs">
            <Link href="/dashboard">Dashboard</Link> / Buy a number
          </nav>
          <h1 className="t-h1">Choose your number</h1>
          <p className="c-secondary">Pick a country and plan. Your number goes live as soon as payment clears.</p>
        </div>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/buy">, "searchParams">) {
  await requireUser("/buy");
  const [countries, balance, otpFrom, settings, sp] = await Promise.all([getMonthlyCountries(), myBalance(), cheapestOtpKobo(), getSettings(), searchParams]);
  const byCode = typeof sp.country === "string" ? sp.country.toUpperCase() : undefined;
  const byName = typeof sp.q === "string" ? countries.find((c) => c.name.toLowerCase() === sp.q?.toString().trim().toLowerCase())?.country : undefined;
  const initial = countries.find((c) => c.country === (byCode ?? byName))?.country;
  if (!countries.length) {
    return <p className="c-secondary">Numbers are unavailable for a moment while we update stock. Please try again shortly.</p>;
  }
  return (
    <BuyForm
      countries={countries}
      balanceKobo={balance}
      initialCountry={initial}
      otpFromKobo={otpFrom}
      discounts={{ d3: settings.discount_3m_percent, d12: settings.discount_12m_percent }}
    />
  );
}
