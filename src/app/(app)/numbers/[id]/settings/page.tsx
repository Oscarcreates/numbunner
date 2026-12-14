import { Suspense } from "react";
import { NumberHeader } from "@/components/numbers/NumberHeader";
import { HeadSkeleton, PageSkeleton } from "@/components/PageSkeleton";
import { NumberSettingsForm } from "./NumberSettingsForm";
import { loadNumber, Crumbs } from "../shared";
import { formatLongDay } from "@/lib/format";
import s from "@/components/numbers/numbers.module.css";

export default function NumberSettings({ params }: PageProps<"/numbers/[id]/settings">) {
  return (
    <div className="container page">
      <Suspense fallback={<><HeadSkeleton /><PageSkeleton side={false} /></>}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: Pick<PageProps<"/numbers/[id]/settings">, "params">) {
  const { number, counts } = await loadNumber(params);
  return (
    <div className="stack-5">
      <div className="stack-2">
        <Crumbs phone={number.phone_e164} />
        <h1 className="t-h1">Number settings</h1>
        <p className="c-secondary">Renewal for this number. Call settings are on the Calls tab.</p>
      </div>
      <section className="card card--flush">
        <NumberHeader number={number} tab="settings" counts={counts} />
        <div className={s.panelBody}>
          <NumberSettingsForm numberId={number.id} autoRenew={number.auto_renew} renewsOn={formatLongDay(number.renews_at)} />
        </div>
      </section>
    </div>
  );
}
