import type { ReactNode } from "react";
import styles from "./ui.module.css";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

/** Status only. One fact per badge. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{children}</span>;
}
