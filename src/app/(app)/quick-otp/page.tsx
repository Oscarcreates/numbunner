import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppLogo, Badge, type Tone } from "@/components/ui";
import { QuickOtpForm, type OtpAppOption } from "@/components/buy/QuickOtpForm";
import { PageSkeleton } from "@/components/PageSkeleton";
import { getOtpApps, getOtpCountries, type OtpApp } from "@/lib/catalog-data";
import { requireUser } from "@/lib/auth";
import { myBalance, myOtpOrders } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { SERVICES, countryName, serviceName } from "@/lib/catalog";
import { relativeTime } from "@/lib/format";
import type { OtpOrder } from "@/lib/types";
import s from "@/components/buy/buy.module.css";

export const metadata: Metadata = { title: "Quick OTP" };

export default function QuickOtp({ searchParams }: PageProps<"/quick-otp">) {
  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <nav aria-label="Breadcrumb" className="crumbs">
            <Link href="/dashboard">Dashboard</Link> / Quick OTP
          </nav>
          <h1 className="t-h1">
            Get <span className="highlight">one code</span>, without a monthly plan
          </h1>
          <p className="c-secondary">
            Pick the app and a country. The number is yours for 20 minutes, and if no code arrives in that time, the money goes back to
            your wallet.
          </p>
        </div>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const STATUS: Record<OtpOrder["status"], { label: string; tone: Tone }> = {
  waiting: { label: "Waiting", tone: "info" },
  received: { label: "Received", tone: "success" },
  refunded: { label: "Refunded", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

// Shown first, in this order; the rest follow by how many numbers are in stock.
const POPULAR = Object.keys(SERVICES).filter((k) => k !== "other");

function appOptions(apps: OtpApp[]): OtpAppOption[] {
  const rank = (slug: string) => {
    if (slug === "other") return 1e9;
    const i = POPULAR.indexOf(slug);
    return i === -1 ? 1e6 : i;
  };
  return apps
    .filter((a) => a.from_kobo > 0)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a.slug) - rank(y.a.slug) || x.i - y.i)
    .map(({ a }) => {
      const name = serviceName(a.slug);
      // A provider’s own label (“Google / Gmail / YouTube”) is used when we have no better name, and always for search.
      const tidy = name === a.slug.charAt(0).toUpperCase() + a.slug.slice(1) && a.label ? a.label : name;
      return { slug: a.slug, name: tidy, also: (a.label ?? "").toLowerCase(), from: a.from_kobo, countries: a.countries };
    });
}

async function Content({ searchParams }: Pick<PageProps<"/quick-otp">, "searchParams">) {
  await requireUser("/quick-otp");
  const [all, balance, recent, settings, sp] = await Promise.all([getOtpApps(), myBalance(), myOtpOrders(3), getSettings(), searchParams]);
  const apps = appOptions(all);
  const wanted = typeof sp.app === "string" ? sp.app : "";
  const initialService = apps.some((a) => a.slug === wanted) ? wanted : (apps[0]?.slug ?? "");
  const initialCountries = initialService ? await getOtpCountries(initialService) : [];
  const aside = recent.length ? (
    <section className="card stack-4" aria-labelledby="recent-otps">
      <h2 id="recent-otps" className="t-h3">Recent quick OTPs</h2>
      <ul className={s.recent}>
        {recent.map((o) => (
          <li key={o.id}>
            <Link href={`/quick-otp/${o.id}`} className="row-3" style={{ textDecoration: "none", minHeight: "2.75rem", flexWrap: "nowrap", minWidth: 0 }}>
              <AppLogo slug={o.service} />
              <span className="stack-1" style={{ gap: 0, minWidth: 0 }}>
                <span className="t-semibold">
                  {serviceName(o.service)}, {countryName(o.country)}
                </span>
                <span className="t-small c-secondary">
                  {o.code ? `Code ${o.code}, ` : o.status === "waiting" ? "Waiting for a code, " : "No code arrived, "}
                  {relativeTime(o.created_at).toLowerCase()}
                </span>
              </span>
            </Link>
            <Badge tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Badge>
          </li>
        ))}
      </ul>
    </section>
  ) : null;
  return (
    <QuickOtpForm
      apps={apps}
      initialService={initialService}
      initialCountries={initialCountries}
      balanceKobo={balance}
      windowMinutes={settings.otp_window_minutes}
      aside={aside}
    />
  );
}
