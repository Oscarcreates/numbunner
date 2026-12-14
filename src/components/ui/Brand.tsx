import Link from "next/link";
import styles from "./ui.module.css";

export function Brand({ href = "/", inverse = false }: { href?: string; inverse?: boolean }) {
  return (
    <Link href={href} className={styles.brand} aria-label="Numbunner home">
      <span className={styles.mark} aria-hidden="true">
        N
      </span>
      <span className={styles.wordmark} style={inverse ? { color: "var(--text-inverse)" } : undefined}>
        Numbunner
      </span>
    </Link>
  );
}
