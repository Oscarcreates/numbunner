import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Notice, buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Stop tips emails", robots: { index: false } };

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Body({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  if (one(q.done)) {
    return (
      <>
        <Notice tone="success">Done. We won’t send you any more tips emails.</Notice>
        <p className="c-secondary">
          You’ll still get receipts, refunds and renewal reminders. You can turn tips back on in{" "}
          <Link className="link-inline" href="/settings">settings</Link>.
        </p>
      </>
    );
  }
  const u = one(q.u);
  const t = one(q.t);
  if (one(q.error) || !u || !t) {
    return (
      <>
        <Notice tone="warning">That link didn’t work. It may be incomplete.</Notice>
        <p className="c-secondary">
          Sign in and turn off “Tips for getting started” in <Link className="link-inline" href="/settings">settings</Link>.
        </p>
      </>
    );
  }
  return (
    <>
      <p className="c-secondary">
        We’ll stop the emails that help you get started. You’ll still get receipts, refunds and renewal reminders.
      </p>
      <form method="post" action={`/api/email/unsubscribe?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`}>
        <button type="submit" className={buttonClass("primary", true)}>Stop these emails</button>
      </form>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <div className="container page">
      <section className="card stack-4" style={{ maxWidth: "30rem", marginInline: "auto", minHeight: "13rem" }} aria-labelledby="unsub-title">
        <h1 id="unsub-title" className="t-h2">Stop tips emails</h1>
        <Suspense fallback={null}>
          <Body searchParams={searchParams} />
        </Suspense>
      </section>
    </div>
  );
}
