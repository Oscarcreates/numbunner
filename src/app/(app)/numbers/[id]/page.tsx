import { Suspense } from "react";
import { Notice } from "@/components/ui";
import { NumberHeader } from "@/components/numbers/NumberHeader";
import { MessageList } from "@/components/numbers/MessageList";
import { HeadSkeleton, PageSkeleton } from "@/components/PageSkeleton";
import { messagesFor } from "@/lib/queries";
import { formatPhone } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { isAdmin } from "@/lib/auth";
import { canSendFrom, usAllowed } from "@/lib/sms";
import { TrackOnce } from "@/components/analytics/TrackOnce";
import { loadNumber, Crumbs } from "./shared";
import s from "@/components/numbers/numbers.module.css";

export default function NumberMessages({ params, searchParams }: PageProps<"/numbers/[id]">) {
  return (
    <div className="container page">
      <Suspense fallback={<><HeadSkeleton /><PageSkeleton side={false} /></>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ params, searchParams }: Pick<PageProps<"/numbers/[id]">, "params" | "searchParams">) {
  const [{ number, counts }, sp] = await Promise.all([loadNumber(params), searchParams]);
  const sendable = canSendFrom(number.country) && number.status === "active";
  const [messages, settings, admin] = await Promise.all([messagesFor(number.id), sendable ? getSettings() : null, sendable ? isAdmin(number.user_id) : false]);
  return (
    <div className="stack-5">
      <div className="stack-2">
        <Crumbs phone={number.phone_e164} />
        <h1 className="t-h1">Messages</h1>
        <p className="c-secondary">
          {sendable
            ? `Texts to and from ${formatPhone(number.phone_e164)}. New ones appear here by themselves.`
            : `Every SMS sent to ${formatPhone(number.phone_e164)}. New ones appear here by themselves.`}
        </p>
      </div>
      {sp.new ? <Notice tone="success">Your number is live. Use it to sign up for an app and the code will show up here.</Notice> : null}
      {sp.new && typeof sp.paid === "string" && /^\d+$/.test(sp.paid) ? (
        <TrackOnce
          event="Purchase"
          dedupeKey={`number_${number.id}`}
          params={{ value: Number(sp.paid) / 100, currency: "NGN", content_name: `${number.country} number`, content_category: "number_rental", content_type: "product", content_ids: [`number_${number.country}_${number.plan}`] }}
        />
      ) : null}
      <section className="card card--flush">
        <NumberHeader number={number} tab="messages" counts={counts} />
        <div className={s.panelBody}>
          <MessageList numberId={number.id} initial={messages} send={settings ? { priceKobo: settings.sms_out_kobo_per_part, us: usAllowed(settings.sms_us_destinations, admin) } : undefined} />
        </div>
      </section>
    </div>
  );
}
