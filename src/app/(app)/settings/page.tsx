import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge, Button, ButtonLink } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";
import { ProfileForm, SignOutOthers, PrefSwitch, ApiKeyPanel, DeleteAccount } from "@/components/settings/SettingsForms";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatLongDay, formatMonthYear, initials, relativeTime } from "@/lib/format";
import s from "@/components/settings/settings.module.css";

export const metadata: Metadata = { title: "Profile and settings" };

const SECTIONS = [
  ["personal", "Personal details"],
  ["security", "Security"],
  ["notifications", "Notifications"],
  ["api", "API access"],
] as const;

export default function SettingsPage() {
  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <h1 className="t-h1">Profile and settings</h1>
          <p className="c-secondary">Your details, sign-in security and what we send you.</p>
        </div>
      </div>
      <div className={s.layout}>
        <nav aria-label="Settings sections">
          <ul className={s.menu}>
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <Suspense fallback={<PageSkeleton side={false} />}>
          <Content />
        </Suspense>
      </div>
    </div>
  );
}

async function Content() {
  const user = await requireUser("/settings");
  const supabase = await createClient();
  const [{ data: prefs }, { data: key }] = await Promise.all([
    supabase.from("notification_prefs").select("*").maybeSingle<{ copy_codes: boolean; renewal_reminders: boolean; low_balance: boolean; tips?: boolean }>(),
    supabase.from("api_keys").select("last4, created_at, last_used_at").is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const p = user.profile;

  return (
    <div className="stack-5">
      <section id="personal" className="card stack-5" aria-labelledby="personal-title">
        <h2 id="personal-title" className="t-h3">Personal details</h2>
        <div className={s.row}>
          <div className="row-3" style={{ flexWrap: "nowrap" }}>
            <span className={s.avatar} aria-hidden="true">{initials(p.full_name) || "?"}</span>
            <span className="stack-1" style={{ gap: 0 }}>
              <span className="t-semibold">{p.full_name || "Add your name"}</span>
              <span className="t-small c-secondary">Member since {formatMonthYear(p.created_at)}</span>
            </span>
          </div>
        </div>
        <ProfileForm fullName={p.full_name} email={user.email} phone={p.phone ?? ""} country={p.country} />
      </section>

      <section id="security" className="card stack-5" aria-labelledby="security-title">
        <h2 id="security-title" className="t-h3">Security</h2>
        <div className={s.row}>
          <div className={s.rowText}>
            <p className="t-semibold">Password</p>
            <p className="t-small c-secondary">Choose a new one at any time. You’ll stay signed in here.</p>
          </div>
          <ButtonLink href="/reset-password">Change password</ButtonLink>
        </div>
        <div className={s.row}>
          <div className={s.rowText}>
            <p className="t-semibold">Two-step verification</p>
            <p className="t-small c-secondary">
              A code to your phone when you sign in on a new device. We’re still building this; we’ll email you when you can turn it on.
            </p>
          </div>
          <Badge tone="neutral">Not available yet</Badge>
        </div>
        <div className={s.row}>
          <div className={s.rowText}>
            <p className="t-semibold">Signed-in devices</p>
            <p className="t-small c-secondary">Signs out every browser and phone except this one.</p>
          </div>
          <div className="row-3">
            <SignOutOthers />
            <form action="/auth/sign-out" method="post">
              <Button type="submit" variant="ghost">Sign out</Button>
            </form>
          </div>
        </div>
      </section>

      <section id="notifications" className="card stack-4" aria-labelledby="notifications-title">
        <h2 id="notifications-title" className="t-h3">Notifications</h2>
        <PrefSwitch name="copy_codes" label="Copy of every code" description="Email me each SMS code as it arrives" checked={prefs?.copy_codes ?? false} />
        <PrefSwitch name="renewal_reminders" label="Renewal reminders" description="Three days before a number renews" checked={prefs?.renewal_reminders ?? true} />
        <PrefSwitch name="low_balance" label="Low balance" description="When your wallet can’t cover the next renewal" checked={prefs?.low_balance ?? true} />
        <PrefSwitch name="tips" label="Tips for getting started" description="A few emails in your first days, until you buy something" checked={prefs?.tips ?? true} />
      </section>

      <section id="api" className="card stack-4" aria-labelledby="api-title">
        <div className="stack-1">
          <h2 id="api-title" className="t-h3">API access</h2>
          <p className="t-small c-secondary">Use Numbunner numbers from your own app or script.</p>
        </div>
        <ApiKeyPanel
          last4={key?.last4 ?? null}
          created={key?.created_at ? formatLongDay(key.created_at) : null}
          lastUsed={key?.last_used_at ? relativeTime(key.last_used_at).toLowerCase() : null}
        />
      </section>

      <section id="delete" className="card stack-4" aria-labelledby="delete-title">
        <h2 id="delete-title" className="t-h3">Delete account</h2>
        <p className="c-secondary">Your numbers stop working straight away. Any wallet balance is refunded to your bank within 5 working days.</p>
        <DeleteAccount />
      </section>
    </div>
  );
}
