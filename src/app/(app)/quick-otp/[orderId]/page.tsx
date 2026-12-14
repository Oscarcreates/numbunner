import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OtpOrderView } from "@/components/otp/OtpOrderView";
import { HeadSkeleton, PageSkeleton } from "@/components/PageSkeleton";
import { requireUser } from "@/lib/auth";
import { myOtpOrder } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { planPrice } from "@/lib/numbers-service";
import { syncOtp } from "@/lib/otp-service";
import { countryName, serviceName } from "@/lib/catalog";

export const metadata: Metadata = { title: "Quick OTP" };

export default function OrderPage({ params }: PageProps<"/quick-otp/[orderId]">) {
  return (
    <div className="container page">
      <Suspense fallback={<><HeadSkeleton /><PageSkeleton /></>}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: Pick<PageProps<"/quick-otp/[orderId]">, "params">) {
  const { orderId } = await params;
  await requireUser(`/quick-otp/${orderId}`);
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) notFound();
  let order = await myOtpOrder(orderId); // RLS: only the owner can read it
  if (!order) notFound();
  if (order.status === "waiting") order = await syncOtp(order);

  const [settings, plan] = await Promise.all([getSettings(), planPrice(order.country, "sms")]);
  const app = serviceName(order.service);
  const country = countryName(order.country);
  const heading =
    order.status === "waiting" ? `Waiting for your ${app} code` : order.status === "received" ? `Your ${app} code has arrived` : `No ${app} code arrived`;
  const lead =
    order.status === "waiting"
      ? `Enter this number in ${app} and ask for an SMS code. It will show up here by itself.`
      : order.status === "received"
        ? `Enter it in ${app} now. Codes usually expire after 10 minutes.`
        : "We’ve refunded the full price to your wallet.";

  return (
    <>
      <div className="page-head">
        <div className="page-head__text">
          <nav aria-label="Breadcrumb" className="crumbs">
            <Link href="/quick-otp">Quick OTP</Link> / {app}, {country}
          </nav>
          <h1 className="t-h1" aria-live="polite">{heading}</h1>
          <p className="c-secondary">{lead}</p>
        </div>
      </div>
      <OtpOrderView key={`${order.status}-${order.swaps}-${order.phone_e164}`} initial={order} app={app} country={country} windowMinutes={settings.otp_window_minutes} monthlyFromKobo={plan?.price_kobo ?? null} />
    </>
  );
}
