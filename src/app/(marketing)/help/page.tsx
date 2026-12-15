import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Help centre" };

export default function Help() {
  return (
    <div className="container page">
      <div className="page-head__text" style={{ marginBottom: "var(--s-6)" }}>
        <h1 className="t-h1">Help centre</h1>
        <p className="c-secondary">Answers to the questions people ask us most.</p>
      </div>
      <div className="stack-5" style={{ maxWidth: "45rem" }}>
        <section className="card stack-3" id="refunds">
          <h2 className="t-h3">Refund policy</h2>
          <p className="c-secondary">
            Quick OTP: if no code arrives within 20 minutes, we refund the full price to your wallet automatically, even if you’ve
            closed the page. If a code arrives but doesn’t work, report it within 20 minutes and we’ll check the message log.
          </p>
          <p className="c-secondary">
            Monthly numbers: you can turn off auto-renew at any time. We don’t refund months that have started. If you delete your
            account, any wallet balance goes back to your bank within 5 working days.
          </p>
        </section>
        <section className="card stack-3" id="fees">
          <h2 className="t-h3">Fees</h2>
          <p className="c-secondary">
            Card, USSD and checkout bank transfers have Paystack’s fee of 1.5% plus ₦100 (no ₦100 under ₦2,500, never more than
            ₦2,000). Transfers to your wallet account number cost 1%, up to ₦300. We show the fee before you pay and add nothing else.
          </p>
        </section>
        <section className="card stack-3" id="api">
          <h2 className="t-h3">API guide</h2>
          <p className="c-secondary">
            Create a key in Settings. Send it as <code className="t-mono">Authorization: Bearer nm_live_…</code>. We store only a
            hash of it, so copy it when it’s shown. Purchases come from your wallet balance. Amounts are in kobo (₦1 = 100 kobo).
            You can make 60 requests a minute.
          </p>
          <ul className="stack-3" role="list">
              <li className="stack-1"><code className="t-mono">GET /api/v1/balance</code><span className="c-secondary">Your wallet balance.</span></li>
              <li className="stack-1"><code className="t-mono">GET /api/v1/prices</code><span className="c-secondary">Every Quick OTP app with its lowest price. Add <code className="t-mono">?service=telegram</code> for one app’s price in each country, or <code className="t-mono">?country=GB</code> for every app in one country.</span></li>
              <li className="stack-1"><code className="t-mono">POST /api/v1/otp</code><span className="c-secondary">Buy a number. Body: {"{"}&quot;service&quot;: &quot;whatsapp&quot;, &quot;country&quot;: &quot;GB&quot;{"}"}.</span></li>
              <li className="stack-1"><code className="t-mono">GET /api/v1/otp/:id</code><span className="c-secondary">Check an order. Poll every 5 seconds until status is received or refunded.</span></li>
              <li className="stack-1"><code className="t-mono">POST /api/v1/otp/:id/cancel</code><span className="c-secondary">Cancel a waiting order and get your money back.</span></li>
            </ul>
        </section>
        <section className="card stack-3" id="terms">
          <h2 className="t-h3">Terms of use</h2>
          <p className="c-secondary">
            Use Numbunner numbers only for accounts that belong to you. Don’t use them for fraud, spam, harassment or to get around a
            service’s ban. We close accounts that do, and we work with the law when asked. Quick OTP numbers are shared after your
            order ends, so don’t use them for accounts you’ll need to recover later. Use a monthly number for that.
          </p>
        </section>
        <section className="card stack-3" id="privacy">
          <h2 className="t-h3">Privacy policy</h2>
          <p className="c-secondary">
            We keep your name, email, phone number, payments, and the messages and calls on your numbers so the service works and
            so we can settle disputes. Card details stay with Paystack. Voicemails are private to your account. When you delete your
            account, we delete your numbers, messages and recordings, and keep payment records only as long as the law requires.
          </p>
        </section>
        <section className="card stack-3">
          <h2 className="t-h3">Still stuck?</h2>
          <p className="c-secondary">
            Email <a className="link-inline" href="mailto:support@numbunner.online">support@numbunner.online</a> with your order details.
            We reply within one working day. <Link className="link-inline" href="/dashboard">Go to your dashboard</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
