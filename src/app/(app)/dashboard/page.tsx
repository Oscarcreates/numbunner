import type { Metadata } from "next";
import { Suspense } from "react";
import { ButtonLink, Stat, Empty } from "@/components/ui";
import { NumberList } from "@/components/numbers/NumberList";
import { NumberHeader } from "@/components/numbers/NumberHeader";
import { MessageList } from "@/components/numbers/MessageList";
import { HeadSkeleton, PageSkeleton } from "@/components/PageSkeleton";
import { isAdmin, requireUser } from "@/lib/auth";
import { myNumbers, myBalance, messagesFor, countFor, codesLast30Days } from "@/lib/queries";
import { planPrice } from "@/lib/numbers-service";
import { formatNaira } from "@/lib/money";
import { firstName, formatDay, greeting, formatPhone, msUntil } from "@/lib/format";
import { countryName } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { canSendFrom, usAllowed } from "@/lib/sms";
import s from "@/components/numbers/numbers.module.css";

export const metadata: Metadata = { title: "Dashboard" };

export default function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  return (
    <div className="container page">
      <Suspense fallback={<><HeadSkeleton /><PageSkeleton /></>}>
        <DashboardContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

async function DashboardContent({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const [user, numbers, balance, params] = await Promise.all([requireUser("/dashboard"), myNumbers(), myBalance(), searchParams]);
  const wanted = typeof params.number === "string" ? params.number : undefined;
  const selected = numbers.find((n) => n.id === wanted) ?? numbers[0];

  const head = (
    <div className="page-head">
      <div className="page-head__text">
        <h1 className="t-h1">
          {greeting()}, {firstName(user.profile.full_name)}
        </h1>
        <p className="c-secondary">Your numbers, renewals and the codes they’ve received.</p>
      </div>
      <div className="row-3">
        <ButtonLink href="/quick-otp">Get a quick OTP</ButtonLink>
        <ButtonLink href="/buy" variant="primary">
          Buy a number
        </ButtonLink>
      </div>
    </div>
  );

  if (!selected) {
    return (
      <>
        {head}
        <div className="card stack-4">
          <Empty title="You don’t have a number yet">
            <p className="c-secondary">
              Rent a number by the month to receive codes and calls, or get a single code with Quick OTP. Your wallet has{" "}
              {formatNaira(balance)}.
            </p>
            <div className="row-3">
              <ButtonLink href="/buy">Choose a number</ButtonLink>
              <ButtonLink href="/wallet" variant="ghost">
                Top up your wallet
              </ButtonLink>
            </div>
          </Empty>
        </div>
      </>
    );
  }

  const soonest = [...numbers].sort((a, b) => a.renews_at.localeCompare(b.renews_at))[0];
  const weekAhead = numbers.filter((n) => msUntil(n.renews_at) < 7 * 86400_000).length;
  const prices = await Promise.all(numbers.map((n) => planPrice(n.country, n.plan)));
  const monthly = prices.reduce((sum, p) => sum + (p?.price_kobo ?? 0), 0);
  const renewalsCovered = monthly ? Math.floor(balance / Math.max(...prices.map((p) => p?.price_kobo ?? 0))) : 0;

  const sendable = canSendFrom(selected.country) && selected.status === "active";
  const [messages, msgCount, callCount, codes, settings, admin] = await Promise.all([
    messagesFor(selected.id, 20),
    countFor("messages", selected.id),
    countFor("calls", selected.id),
    codesLast30Days(numbers.map((n) => n.id)),
    sendable ? getSettings() : null,
    sendable ? isAdmin(user.id) : false,
  ]);

  return (
    <>
      {head}
      <section className="card" aria-label="Summary" style={{ padding: "var(--s-5) var(--s-6)", marginBottom: "var(--s-6)" }}>
        <div style={{ display: "grid", gap: "var(--s-5) var(--s-6)", gridTemplateColumns: "repeat(auto-fit, minmax(12rem, 1fr))" }}>
          <Stat
            label="Active numbers"
            value={numbers.length}
            note={weekAhead ? `${WORDS[weekAhead] ?? weekAhead} renew${weekAhead === 1 ? "s" : ""} this week`.replace(/^./, (c) => c.toUpperCase()) : "None renew this week"}
          />
          <Stat
            label="Wallet"
            value={formatNaira(balance)}
            note={renewalsCovered ? `Enough for ${WORDS[renewalsCovered] ?? renewalsCovered} renewal${renewalsCovered === 1 ? "" : "s"}` : "Top up before your next renewal"}
          />
          <Stat label="Codes received" value={codes} note="In the last 30 days" />
          <Stat
            label="Next renewal"
            value={formatDay(soonest.renews_at)}
            note={`${countryName(soonest.country).replace("United States", "US").replace("United Kingdom", "UK")} number ending ${soonest.phone_e164.slice(-4)}`}
          />
        </div>
      </section>

      <div className="split split--left">
        <NumberList numbers={numbers} selectedId={selected.id} />
        <section className="card card--flush" aria-label={`Messages for ${formatPhone(selected.phone_e164)}`}>
          <NumberHeader number={selected} tab="messages" counts={{ messages: msgCount, calls: callCount }} />
          <div className={s.panelBody}>
            <MessageList key={selected.id} numberId={selected.id} initial={messages} send={settings ? { priceKobo: settings.sms_out_kobo_per_part, us: usAllowed(settings.sms_us_destinations, admin) } : undefined} />
          </div>
        </section>
      </div>
    </>
  );
}
