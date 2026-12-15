import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ButtonLink, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { settleReference } from "@/lib/payments";
import { formatNaira } from "@/lib/money";

export const metadata: Metadata = { title: "Payment" };

export default function PayReturn({ searchParams }: PageProps<"/pay/return">) {
  return (
    <div className="container page" style={{ maxWidth: "48rem" }}>
      <Suspense
        fallback={
          <div className="card card--panel stack-4" aria-busy="true">
            <h1 className="t-h1">Checking your payment…</h1>
            <p className="c-secondary">This takes a few seconds. Please don’t close the page.</p>
          </div>
        }
      >
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/pay/return">, "searchParams">) {
  const user = await requireUser("/wallet");
  const sp = await searchParams;
  const reference = typeof sp.reference === "string" ? sp.reference : typeof sp.trxref === "string" ? sp.trxref : "";
  if (!/^nm_[a-z]+_[0-9a-f]{32}$/.test(reference)) redirect("/wallet");

  let settled;
  try {
    settled = await settleReference(reference); // asks Paystack directly; never trusts the redirect
  } catch {
    return (
      <Shell title="We’re still confirming your payment">
        <p className="c-secondary">Paystack hasn’t confirmed it yet. If money left your account, it will reach your wallet within a few minutes. We’ll email a receipt.</p>
        <ButtonLink href="/wallet" variant="primary">Go to your wallet</ButtonLink>
      </Shell>
    );
  }
  const { payment, charge } = settled;
  if (!payment || payment.user_id !== user.id) redirect("/wallet");

  if (payment.status === "failed" || charge.status === "failed" || charge.status === "abandoned") {
    return (
      <Shell title="Your payment didn’t go through">
        <p className="c-secondary">No money was taken. You can try again with another card or pay by bank transfer.</p>
        <ButtonLink href={payment.purpose === "topup" ? "/wallet#top-up" : payment.purpose === "otp" ? "/quick-otp" : "/buy"} variant="primary">
          Try again
        </ButtonLink>
      </Shell>
    );
  }

  const result = (payment.payload as { result?: { ok: boolean; numberId?: string; orderId?: string; error?: string } }).result;
  if (payment.purpose === "number" && result?.ok && result.numberId) redirect(`/numbers/${result.numberId}?new=1&paid=${payment.amount_kobo}`);
  if (payment.purpose === "otp" && result?.ok && result.orderId) redirect(`/quick-otp/${result.orderId}`);

  if (payment.purpose !== "topup" && result && !result.ok) {
    return (
      <Shell title="Paid, but we couldn’t finish your order">
        <Notice tone="warning">{formatNaira(payment.amount_kobo)} is in your wallet. {result.error}</Notice>
        <ButtonLink href={payment.purpose === "otp" ? "/quick-otp" : "/buy"} variant="primary">
          Choose again and pay from your wallet
        </ButtonLink>
      </Shell>
    );
  }

  if (payment.status === "pending") {
    return (
      <Shell title="We’re still confirming your payment">
        <p className="c-secondary">Bank transfers can take a couple of minutes. Your wallet updates by itself, and we’ll email a receipt.</p>
        <ButtonLink href="/wallet" variant="primary">Go to your wallet</ButtonLink>
      </Shell>
    );
  }

  return (
    <Shell title={`${formatNaira(payment.amount_kobo)} added to your wallet`}>
      <p className="c-secondary">We’ve emailed you a receipt.</p>
      <div className="row-3">
        <ButtonLink href="/quick-otp" variant="primary">Get a quick OTP</ButtonLink>
        <ButtonLink href="/buy">Buy a number</ButtonLink>
      </div>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card card--panel stack-4 reveal">
      <h1 className="t-h1">{title}</h1>
      {children}
    </div>
  );
}
