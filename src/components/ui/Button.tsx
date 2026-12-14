import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import styles from "./ui.module.css";

export type ButtonVariant = "primary" | "secondary" | "ghost";

type Common = {
  variant?: ButtonVariant;
  full?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  children: ReactNode;
  className?: string;
};

export function buttonClass(variant: ButtonVariant = "secondary", full = false, extra = "") {
  return [styles.btn, styles[variant], full ? styles.full : "", extra].filter(Boolean).join(" ");
}

/** Label + "Working…" share a grid cell, so the button never changes width. */
function Label({ loading, loadingLabel = "Working…", children }: Pick<Common, "loading" | "loadingLabel" | "children">) {
  return (
    <span className={styles.labelStack}>
      <span className={loading ? styles.hidden : undefined} aria-hidden={loading || undefined}>
        {children}
      </span>
      <span className={loading ? undefined : styles.hidden} aria-hidden={!loading || undefined}>
        {loadingLabel}
      </span>
    </span>
  );
}

export function Button({
  variant = "secondary",
  full,
  loading,
  loadingLabel,
  children,
  className,
  disabled,
  type = "button",
  ...rest
}: Common & Omit<ComponentProps<"button">, "children">) {
  return (
    <button
      type={type}
      className={buttonClass(variant, full, className)}
      disabled={disabled || loading}
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      {...rest}
    >
      <Label loading={loading} loadingLabel={loadingLabel}>
        {children}
      </Label>
    </button>
  );
}

export function ButtonLink({
  variant = "secondary",
  full,
  children,
  className,
  ...rest
}: Omit<Common, "loading" | "loadingLabel"> & Omit<ComponentProps<typeof Link>, "children" | "className">) {
  return (
    <Link className={buttonClass(variant, full, className)} {...rest}>
      {children}
    </Link>
  );
}
