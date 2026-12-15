import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Brand } from "./ui/Brand";
import { ButtonLink } from "./ui/Button";
import { NavLinks, NavLinksStatic, MobileMenu, type NavItem } from "./ui/NavLinks";
import styles from "./ui/ui.module.css";

export const PUBLIC_LINKS: NavItem[] = [
  { href: "/quick-otp", label: "Quick OTP" },
  { href: "/#countries", label: "Countries" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/settings#api", label: "For developers" },
];

export const APP_LINKS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/quick-otp", label: "Quick OTP" },
  { href: "/buy", label: "Buy a number" },
  { href: "/wallet", label: "Wallet" },
  { href: "/referrals", label: "Refer and earn" },
];

function Shell({ links, actions, home = "/", signOut = false }: { links?: NavItem[]; actions: ReactNode; home?: string; signOut?: boolean }) {
  return (
    <header className={styles.nav}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className={styles.navInner}>
        <Brand href={home} />
        {links ? (
          <nav aria-label="Main">
            <Suspense fallback={<NavLinksStatic items={links} />}>
              <NavLinks items={links} />
            </Suspense>
          </nav>
        ) : null}
        <div className={styles.navActions}>
          {actions}
          {links ? (
            <Suspense fallback={null}>
              <MobileMenu items={links} signOut={signOut} />
            </Suspense>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export function PublicNav() {
  return (
    <Shell
      links={PUBLIC_LINKS}
      actions={
        <>
          <Link href="/sign-in" className={styles.navPlain}>
            Sign in
          </Link>
          <ButtonLink href="/sign-up" variant="secondary" className={styles.hideSmall}>
            Get a number
          </ButtonLink>
        </>
      }
    />
  );
}

export function AuthNav() {
  return (
    <Shell
      actions={
        <Link href="/" className={styles.navPlain}>
          Back to home
        </Link>
      }
    />
  );
}

/** App nav. The user's name streams in behind its own boundary. */
export function AppNav({ user }: { user: ReactNode }) {
  return (
    <Shell
      home="/dashboard"
      links={APP_LINKS}
      signOut
      actions={
        <>
          <Suspense fallback={<span className={`${styles.navPlain} ${styles.hideSmall}`} style={{ minWidth: "5rem" }} />}>
            {user}
          </Suspense>
          <ButtonLink href="/wallet#top-up" variant="secondary" className={styles.hideSmall}>
            Top up
          </ButtonLink>
          <SignOutButton className={styles.hideSmall} />
        </>
      }
    />
  );
}

/** Admin top bar: logo, a way back to the customer app, and sign out. No customer links. */
export function AdminTopNav() {
  return (
    <Shell
      home="/admin"
      actions={
        <>
          <Link href="/dashboard" className={`${styles.navPlain} ${styles.hideSmall}`}>
            Back to the app
          </Link>
          <SignOutButton />
        </>
      }
    />
  );
}

/** Plain POST form: works before JavaScript loads, and can't be triggered by a link prefetch. */
export function SignOutButton({ className = "" }: { className?: string }) {
  return (
    <form action="/auth/sign-out" method="post" className={className}>
      <button type="submit" className={styles.navPlain}>
        Sign out
      </button>
    </form>
  );
}
