import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, ButtonLink, Empty, Icon, Button, type Tone } from "@/components/ui";
import { NumberHeader } from "@/components/numbers/NumberHeader";
import { HeadSkeleton, PageSkeleton } from "@/components/PageSkeleton";
import { VoicemailPlayer } from "@/components/calls/VoicemailPlayer";
import { CallSettingsForm } from "@/components/calls/CallSettingsForm";
import { MakeCall } from "@/components/calls/MakeCall";
import { deleteVoicemailAction } from "@/app/(app)/actions";
import { callsFor } from "@/lib/queries";
import { admin } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { formatNaira } from "@/lib/money";
import { formatDuration, formatPhone, formatTime, formatDay, relativeTime } from "@/lib/format";
import type { CallRow } from "@/lib/types";
import { countryName } from "@/lib/catalog";
import { loadNumber, Crumbs } from "../shared";
import s from "@/components/calls/calls.module.css";

/** “your Canadian number”, “your US number”. */
const COUNTRY_ADJECTIVE: Record<string, string> = { US: "US", GB: "UK", CA: "Canadian", NL: "Dutch", FR: "French", DE: "German", ID: "Indonesian", NG: "Nigerian" };

const RESULT: Record<CallRow["result"], { label: string; tone: Tone }> = {
  answered: { label: "Answered", tone: "success" },
  missed: { label: "Missed", tone: "warning" },
  voicemail: { label: "Voicemail", tone: "neutral" },
  outgoing: { label: "Outgoing", tone: "neutral" },
  ringing: { label: "Ringing", tone: "info" },
};

function when(iso: string) {
  const rel = relativeTime(iso);
  const day = rel === "Yesterday" ? "Yesterday" : rel.endsWith("ago") || rel === "Just now" ? "Today" : formatDay(iso);
  return `${day}, ${formatTime(iso)}`;
}

export default function CallsPage({ params, searchParams }: PageProps<"/numbers/[id]/calls">) {
  return (
    <div className="container page">
      <Suspense fallback={<><HeadSkeleton /><PageSkeleton /></>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ params, searchParams }: Pick<PageProps<"/numbers/[id]/calls">, "params" | "searchParams">) {
  const [{ number, counts }, sp] = await Promise.all([loadNumber(params), searchParams]);
  if (number.plan !== "sms_calls") redirect(`/numbers/${number.id}`);
  const [calls, settings] = await Promise.all([callsFor(number.id), getSettings()]);
  const vmId = typeof sp.vm === "string" ? sp.vm : null;
  const voicemail = calls.find((c) => c.id === vmId && c.recording_path) ?? null;
  let audioUrl: string | null = null;
  if (voicemail?.recording_path) {
    const { data } = await admin().storage.from("recordings").createSignedUrl(voicemail.recording_path, 600);
    audioUrl = data?.signedUrl ?? null;
  }
  const countryLabel = COUNTRY_ADJECTIVE[number.country] ?? countryName(number.country);
  const pretty = formatPhone(number.phone_e164);

  return (
    <div className="stack-5">
      <div className="stack-2">
        <Crumbs phone={number.phone_e164} />
        <h1 className="t-h1">Make call</h1>
        <p className="c-secondary">Dial anyone from your {countryLabel} number. Calls to it ring here in the browser, or forward to your Nigerian phone.</p>
      </div>

      <div className="split">
        <div className="stack-5">
          <section className="card card--flush">
            <NumberHeader number={number} tab="calls" counts={counts} renew={false} />
          </section>

          <section className="card card--flush" aria-label="Call log">
            {calls.length === 0 ? (
              <div style={{ padding: "var(--s-5)" }}>
                <Empty title="No calls yet">
                  <p className="c-secondary">Calls to {pretty} will be listed here, with voicemails you can play back.</p>
                </Empty>
              </div>
            ) : (
              <table className={s.log}>
                <caption className="sr-only">Calls to and from {pretty}</caption>
                <thead>
                  <tr>
                    <th scope="col">Caller</th>
                    <th scope="col">When</th>
                    <th scope="col">Result</th>
                    <th scope="col">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {calls.map((c) => {
                    const other = c.direction === "inbound" ? c.from : c.to;
                    const r = RESULT[c.result];
                    return (
                      <tr key={c.id}>
                        <td>
                          <span className={s.caller}>
                            <span className={`${s.dir} ${c.result === "missed" ? s.dirMissed : ""}`} aria-hidden="true">
                              <Icon name={c.direction === "inbound" ? "in-arrow" : "out-arrow"} />
                            </span>
                            <span className="stack-1" style={{ gap: 0 }}>
                              <span className="t-mono">{formatPhone(other)}</span>
                              <span className="t-small c-secondary">{c.direction === "inbound" ? "Incoming" : "Outgoing"}</span>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="stack-1" style={{ gap: 0 }}>
                            <span>{when(c.started_at)}</span>
                            <span className="t-small c-secondary">
                              {c.result === "missed" ? "Not answered" : c.result === "voicemail" ? `${formatDuration(c.duration_s)} message` : formatDuration(c.duration_s)}
                            </span>
                          </span>
                        </td>
                        <td>
                          <Badge tone={r.tone}>{r.label}</Badge>
                        </td>
                        <td>
                          {c.result === "voicemail" && c.recording_path ? (
                            <ButtonLink href={`/numbers/${number.id}/calls?vm=${c.id}#voicemail`} scroll={false}>
                              Play voicemail
                            </ButtonLink>
                          ) : (
                            <ButtonLink href={`/numbers/${number.id}/calls?to=${encodeURIComponent(other)}#make-call`} scroll={false}>
                              {c.direction === "outbound" ? "Call again" : "Call back"}
                            </ButtonLink>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          {voicemail ? (
            <section id="voicemail" className="card stack-4" aria-labelledby="vm-title">
              <div className="stack-1">
                <h2 id="vm-title" className="t-h3">
                  Voicemail from <span className="t-mono">{formatPhone(voicemail.from)}</span>
                </h2>
                <p className="t-small c-secondary">
                  {when(voicemail.started_at)}, {voicemail.duration_s} seconds
                </p>
              </div>
              {audioUrl ? <VoicemailPlayer src={audioUrl} durationS={voicemail.duration_s} /> : <p className="c-secondary">The recording couldn’t be loaded. Reload the page to try again.</p>}
              <div className="stack-1">
                <p className="t-small t-semibold">Transcript</p>
                <p className="c-secondary">{voicemail.transcript ? `“${voicemail.transcript}”` : "The transcript is still being written. It usually takes under a minute."}</p>
              </div>
              <div className="row-3">
                <ButtonLink href={`/numbers/${number.id}/calls?to=${encodeURIComponent(voicemail.from)}#make-call`}>Call back</ButtonLink>
                <form action={deleteVoicemailAction}>
                  <input type="hidden" name="call_id" value={voicemail.id} />
                  <Button type="submit" variant="ghost">
                    Delete voicemail
                  </Button>
                </form>
              </div>
            </section>
          ) : null}
        </div>

        <div className={`stack-5 ${s.dialColumn}`}>
          <section id="make-call" className="card stack-4" aria-labelledby="make-call-title">
            <div className="stack-1">
              <h2 id="make-call-title" className="t-h3">
                Keypad
              </h2>
              <p className="t-small c-secondary">The person you call sees {pretty}.</p>
            </div>
            <MakeCall
              key={typeof sp.to === "string" ? sp.to : ""}
              numberId={number.id}
              numberCountry={number.country}
              countryLabel={countryLabel}
              initialTo={typeof sp.to === "string" ? sp.to : ""}
              priceNote={`Calls cost ${formatNaira(settings.call_out_kobo_per_min)} a minute, charged from your wallet when the call ends.`}
            />
            <p className="t-small c-secondary" style={{ textAlign: "center" }}>
              Need credit? <Link className="link-inline" href="/wallet">Top up your wallet</Link>.
            </p>
          </section>
          <section className="card stack-4" aria-labelledby="call-settings">
            <div className="stack-1">
              <h2 id="call-settings" className="t-h3">
                Call settings
              </h2>
              <p className="t-small c-secondary">For {pretty}</p>
            </div>
            <CallSettingsForm
              numberId={number.id}
              browserAnswer={number.browser_answer}
              forwardTo={number.forward_to}
              voicemail={number.voicemail}
              forwardPriceNote={`Forwarded calls cost ${formatNaira(settings.call_forward_kobo_per_min)} a minute from your wallet. Calls answered in the browser are free.`}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
