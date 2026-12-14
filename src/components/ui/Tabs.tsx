import Link from "next/link";
import styles from "./ui.module.css";

export function Tabs({ items, label }: { items: { href: string; label: string; current: boolean }[]; label: string }) {
  return (
    <nav aria-label={label}>
      <ul className={styles.tabs}>
        {items.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className={styles.tab} aria-current={t.current ? "page" : undefined}>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
