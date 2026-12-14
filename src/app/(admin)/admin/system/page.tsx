import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { formatDay, formatTime, relativeTime } from "@/lib/format";
import { Kpi, PageHead, adminStyles as s } from "@/components/admin/bits";
import { Badge, Empty, Notice, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata: Metadata = { title: "System" };

const when = (iso: string) => `${formatDay(iso)}, ${formatTime(iso)}`;
const LOW_USD: Record<string, number> = { textverified: 20, "5sim": 20, telnyx: 50 };

/** What each feature needs. Shows only whether a key is set, never its value. */
const CHECKS: { feature: string; keys: string[]; optional?: boolean }[] = [
  { feature: "Database and sign-in", keys: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] },
  { feature: "Emails", keys: ["RESEND_API_KEY"] },
  { feature: "Payments", keys: ["PAYSTACK_SECRET_KEY", "NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY"] },
  { feature: "Quick OTP, US", keys: ["TEXTVERIFIED_API_KEY", "TEXTVERIFIED_API_USERNAME"] },
  { feature: "Quick OTP, other countries", keys: ["FIVESIM_API_KEY"] },
  { feature: "Monthly numbers, SMS and calls", keys: ["TELNYX_API_KEY", "TELNYX_MESSAGING_PROFILE_ID", "TELNYX_CALL_CONTROL_APP_ID", "TELNYX_PUBLIC_KEY"] },
  { feature: "Calls in the browser", keys: ["TELNYX_CREDENTIAL_CONNECTION_ID"], optional: true },
  { feature: "Background jobs", keys: ["CRON_SECRET"] },
  { feature: "Admin alert emails", keys: ["ADMIN_ALERT_EMAIL"], optional: true },
];

type Cron = { jobname: string; status: string; start_time: string; message: string | null };
type Http = { created: string; status_code: number | null; timed_out: boolean | null; error: string | null };

export default function SystemPage() {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireAdmin();
  const db = admin();
  const [{ data: balRow }, cronRes, httpRes, { data: errors }] = await Promise.all([
    db.from("settings").select("value").eq("key", "provider_balances").maybeSingle<{ value: string }>(),
    db.rpc("admin_cron_runs"),
    db.rpc("admin_cron_http"),
    db.from("provider_logs").select("id, provider, action, ref, status, created_at").gte("status", 400).order("created_at", { ascending: false }).limit(30),
  ]);
  const balances = balRow ? (JSON.parse(balRow.value) as Record<string, number | null> & { at?: string }) : null;
  const runs = (cronRes.data ?? []) as Cron[];
  const http = (httpRes.data ?? []) as Http[];
  const appUrl = process.env.APP_URL ?? "";
  const unauthorized = http.filter((h) => h.status_code === 401).length;
  const providers = ["textverified", "5sim", "telnyx"] as const;

  return (
    <>
      <PageHead title="System" lead="Provider balances, setup, scheduled jobs and recent errors." />

      <section aria-labelledby="balances" className="stack-4">
        <h2 id="balances" className="t-h3">Provider balances</h2>
        <div className={s.kpis}>
          {providers.map((p) => {
            const v = balances?.[p];
            const low = typeof v === "number" && v < LOW_USD[p];
            return (
              <Kpi
                key={p}
                label={p === "textverified" ? "TextVerified" : p === "5sim" ? "5sim" : "Telnyx"}
                value={typeof v === "number" ? `$${v.toFixed(2)}` : "Not available"}
                note={
                  <span className="row-2">
                    {low ? <Badge tone="warning">Low</Badge> : null}
                    <span>{typeof v === "number" ? `Alert below $${LOW_USD[p]}` : "Key missing or provider didn’t answer"}</span>
                  </span>
                }
              />
            );
          })}
        </div>
        <p className="t-small c-muted">
          {balances?.at ? `Checked ${relativeTime(balances.at).toLowerCase()}. Checks run every 5 minutes.` : "Not checked yet. Checks run every 5 minutes once the jobs are set up."}
        </p>
      </section>

      <section aria-labelledby="setup" className="stack-4">
        <h2 id="setup" className="t-h3">Setup</h2>
        <p className="t-small c-secondary">
          Site address: <span className="t-mono">{appUrl || "not set"}</span>. Keys live in your hosting settings (Vercel) or{" "}
          <span className="t-mono">.env.local</span>.
        </p>
        <div className={`card card--flush ${ui.tableWrap}`}>
          <table className={ui.table}>
            <thead>
              <tr><th scope="col">Feature</th><th scope="col">Status</th><th scope="col">Missing</th></tr>
            </thead>
            <tbody>
              {CHECKS.map((c) => {
                const missing = c.keys.filter((k) => !process.env[k]);
                return (
                  <tr key={c.feature}>
                    <td>{c.feature}</td>
                    <td>
                      {missing.length === 0 ? (
                        <Badge tone="success">Ready</Badge>
                      ) : c.optional ? (
                        <Badge tone="neutral">Off</Badge>
                      ) : (
                        <Badge tone="danger">Not set up</Badge>
                      )}
                    </td>
                    <td className="t-small t-mono">{missing.join(", ") || "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="jobs" className="stack-4">
        <h2 id="jobs" className="t-h3">Scheduled jobs</h2>
        {unauthorized ? (
          <Notice tone="danger">
            {unauthorized} recent job call{unauthorized === 1 ? " was" : "s were"} refused (401). The <span className="t-mono">cron_secret</span> in the
            Supabase vault must match <span className="t-mono">CRON_SECRET</span> exactly.
          </Notice>
        ) : null}
        <div className={s.twoCol}>
          <div className="stack-3">
            <h3 className="t-semibold">Last runs</h3>
            {runs.length ? (
              <div className={`card card--flush ${ui.tableWrap}`}>
                <table className={ui.table}>
                  <thead>
                    <tr><th scope="col">Job</th><th scope="col">When</th><th scope="col">Result</th></tr>
                  </thead>
                  <tbody>
                    {runs.slice(0, 15).map((r, i) => (
                      <tr key={i}>
                        <td className="t-small">{r.jobname.replace(/^numbunner-/, "")}</td>
                        <td className={`t-small ${s.nowrap}`}>{when(r.start_time)}</td>
                        <td>
                          <Badge tone={r.status === "succeeded" ? "success" : "danger"}>{r.status === "succeeded" ? "Sent" : r.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No job runs found">Run supabase/cron.sql to schedule them.</Empty>
            )}
          </div>
          <div className="stack-3">
            <h3 className="t-semibold">Replies from the site</h3>
            {http.length ? (
              <div className={`card card--flush ${ui.tableWrap}`}>
                <table className={ui.table}>
                  <thead>
                    <tr><th scope="col">When</th><th scope="col">Reply</th></tr>
                  </thead>
                  <tbody>
                    {http.slice(0, 15).map((h, i) => (
                      <tr key={i}>
                        <td className={`t-small ${s.nowrap}`}>{when(h.created)}</td>
                        <td>
                          {h.status_code === 200 ? (
                            <Badge tone="success">OK</Badge>
                          ) : (
                            <span className="stack-1">
                              <Badge tone="danger">{h.timed_out ? "Timed out" : h.status_code ? `Error ${h.status_code}` : "No reply"}</Badge>
                              {h.error ? <span className="t-small c-muted">{h.error}</span> : null}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No replies yet">They appear once the site is live at its address.</Empty>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="errors" className="stack-4">
        <h2 id="errors" className="t-h3">Recent provider errors</h2>
        {errors?.length ? (
          <div className={`card card--flush ${ui.tableWrap}`}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Provider</th>
                  <th scope="col">Action</th>
                  <th scope="col">Reference</th>
                  <th scope="col" className={s.num}>Status</th>
                </tr>
              </thead>
              <tbody>
                {errors.map((e) => (
                  <tr key={e.id as number}>
                    <td className={`t-small ${s.nowrap}`}>{when(e.created_at as string)}</td>
                    <td>{e.provider as string}</td>
                    <td className="t-small">{e.action as string}</td>
                    <td className="t-small t-mono">{(e.ref as string) ?? "–"}</td>
                    <td className={s.num}>{e.status as number}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No errors logged" />
        )}
        <p className="t-small c-muted">Full request and response logs (secrets removed) are in the provider_logs table in Supabase.</p>
      </section>
    </>
  );
}
