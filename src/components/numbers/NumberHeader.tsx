import { Tabs, CopyText } from "@/components/ui";
import { countryName } from "@/lib/catalog";
import { formatLongDay, formatPhone } from "@/lib/format";
import type { NumberRow } from "@/lib/types";
import { canSendFrom } from "@/lib/sms";
import { RenewButton } from "./RenewButton";
import { planLabel } from "./NumberList";
import s from "./numbers.module.css";

export function NumberHeader({
  number,
  tab,
  counts,
  renew = true,
}: {
  number: NumberRow;
  tab: "messages" | "calls" | "settings";
  counts: { messages: number; calls: number };
  renew?: boolean;
}) {
  const base = `/numbers/${number.id}`;
  return (
    <>
      <div className={s.panelHead}>
        <div className={s.panelHeadText}>
          <h2 className="t-mono-l">{formatPhone(number.phone_e164)}</h2>
          <p className="t-small c-secondary">
            {countryName(number.country)}. {planLabel(number.plan)}.{" "}
            {number.status === "grace" ? "Renewal failed: top up to keep it." : `Renews on ${formatLongDay(number.renews_at)}.`}
          </p>
        </div>
        <CopyText value={number.phone_e164}>Copy number</CopyText>
        {renew ? <RenewButton numberId={number.id} /> : null}
      </div>
      <div className={s.panelTabs}>
        <Tabs
          label="Number sections"
          items={[
            ...(number.plan === "sms_calls" ? [{ href: `${base}/calls`, label: "Make call", current: tab === "calls" }] : []),
            { href: base, label: canSendFrom(number.country) && number.status === "active" ? "Send SMS" : `Messages (${counts.messages})`, current: tab === "messages" },
            { href: `${base}/settings`, label: "Settings", current: tab === "settings" },
          ]}
        />
      </div>
    </>
  );
}
