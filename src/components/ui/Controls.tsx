import type { ComponentProps, ReactNode } from "react";
import styles from "./ui.module.css";

export function Checkbox({ label, ...input }: { label: ReactNode } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className={styles.check}>
      <span className={styles.checkBox}>
        <input type="checkbox" {...input} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/checkbox-check.svg" width={11.3333} height={8.41667} alt="" />
      </span>
      <span>{label}</span>
    </label>
  );
}

/** A radio presented as a bordered option. Selected = 2px ink border. */
export function OptionCard({
  children,
  aside,
  showDot = true,
  className,
  ...input
}: {
  children: ReactNode;
  aside?: ReactNode;
  showDot?: boolean;
  className?: string;
} & Omit<ComponentProps<"input">, "type" | "children">) {
  return (
    <label className={`${styles.option} ${className ?? ""}`}>
      <input type="radio" className={showDot ? styles.radio : styles.hiddenInput} {...input} />
      <span className={styles.optionBody}>{children}</span>
      {aside}
    </label>
  );
}

export function Switch({
  label,
  description,
  ...input
}: { label: ReactNode; description?: ReactNode } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className={styles.switchRow}>
      <span className="stack-1">
        <span className="t-semibold">{label}</span>
        {description ? <span className="t-small c-secondary">{description}</span> : null}
      </span>
      <input type="checkbox" role="switch" className={styles.switch} {...input} />
    </label>
  );
}

/** Chip as a radio, for single-choice filters and amounts. */
export function ChipRadio({
  children,
  mono,
  ...input
}: { children: ReactNode; mono?: boolean } & Omit<ComponentProps<"input">, "type">) {
  return (
    <label className={`${styles.chip} ${mono ? styles.chipMono : ""}`}>
      <input type="radio" className={styles.hiddenInput} {...input} />
      {children}
    </label>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className={styles.stat}>
      <span className="t-small c-secondary">{label}</span>
      <span className={styles.statValue}>{value}</span>
      {note ? <span className="t-small c-muted">{note}</span> : null}
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  children: ReactNode;
}) {
  const cls = {
    info: styles.noticeInfo,
    success: styles.noticeSuccess,
    warning: styles.noticeWarning,
    danger: styles.noticeDanger,
  }[tone];
  return (
    <div className={`${styles.notice} ${cls}`} role={tone === "danger" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <p className="t-semibold">{title}</p>
      {children}
    </div>
  );
}
