import Link from "next/link";
import styles from "./ui.module.css";

/** The full Numbunner logo (mark + wordmark). `inverse` is the white-text version for dark backgrounds. */
export function Brand({ href = "/", inverse = false }: { href?: string; inverse?: boolean }) {
  return (
    <Link href={href} className={styles.brand}>
      {/* Plain img: a small static PNG. width/height fix the aspect ratio, so there’s no layout shift. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={inverse ? "/brand/logo-inverse.png" : "/brand/logo.png"}
        alt="Numbunner home"
        width={1237}
        height={155}
        className={styles.logo}
        fetchPriority={inverse ? "low" : "high"}
      />
    </Link>
  );
}
