import type { ComponentProps, ReactNode } from "react";
import { Icon } from "./Icon";
import styles from "./ui.module.css";

type FieldProps = {
  id: string;
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  mono?: boolean;
} & Omit<ComponentProps<"input">, "id">;

/** Text input with a label that is always visible, plus hint and error under the field. */
export function Field({ id, label, error, hint, mono, className, ...input }: FieldProps) {
  const describedBy = [error ? `${id}-error` : "", hint ? `${id}-hint` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`${styles.field} ${className ?? ""}`}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        className={`${styles.control} ${mono ? styles.mono : ""}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className={styles.error}>
          <Icon name="alert" />
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function SearchBox({ label, ...input }: { label: string } & ComponentProps<"input">) {
  return (
    <div className={styles.search}>
      <Icon name="search" />
      <input type="search" aria-label={label} {...input} />
    </div>
  );
}
