"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./ui.module.css";

export type NavItem = { href: string; label: string };

function isCurrent(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/dashboard") return pathname === "/dashboard" || pathname.startsWith("/numbers");
  return pathname === href || pathname.startsWith(href + "/");
}

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className={styles.navLinks}>
      {items.map((i) => (
        <li key={i.href}>
          <Link
            href={i.href}
            className={styles.navLink}
            aria-current={isCurrent(pathname, i.href) ? "page" : undefined}
          >
            {i.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Below 1024px the links collapse into a native disclosure menu. */
export function MobileMenu({ items, signOut = false }: { items: NavItem[]; signOut?: boolean }) {
  const pathname = usePathname();
  return (
    <details className={styles.menu}>
      <summary aria-label="Menu">Menu</summary>
      <div className={styles.menuPanel}>
        {items.map((i) => (
          <Link key={i.href} href={i.href} aria-current={isCurrent(pathname, i.href) ? "page" : undefined}>
            {i.label}
          </Link>
        ))}
        {signOut ? (
          <form action="/auth/sign-out" method="post">
            <button type="submit">Sign out</button>
          </form>
        ) : null}
      </div>
    </details>
  );
}

/** Static fallback while the pathname resolves. */
export function NavLinksStatic({ items }: { items: NavItem[] }) {
  return (
    <ul className={styles.navLinks}>
      {items.map((i) => (
        <li key={i.href}>
          <Link href={i.href} className={styles.navLink}>
            {i.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
