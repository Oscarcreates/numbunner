"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { Button, type ButtonVariant } from "./Button";
import styles from "./ui.module.css";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function useCopy() {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return {
    state,
    run: async (text: string) => {
      setState((await copy(text)) ? "done" : "failed");
      setTimeout(() => setState("idle"), 2000);
    },
  };
}

/** The mono "482913 ⧉" button used next to every received code. */
export function CopyCode({ code, label }: { code: string; label?: string }) {
  const { state, run } = useCopy();
  return (
    <button type="button" className={styles.copy} onClick={() => run(code)} aria-label={label ?? `Copy code ${code}`}>
      <span className="t-mono">{state === "done" ? "Copied" : code}</span>
      <Icon name="copy" />
      <span className="sr-only" aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Couldn’t copy. Select the code and copy it by hand." : ""}
      </span>
    </button>
  );
}

/** Text button that copies a value, e.g. "Copy number". */
export function CopyText({
  value,
  children,
  variant = "secondary",
  full,
}: {
  value: string;
  children: string;
  variant?: ButtonVariant;
  full?: boolean;
}) {
  const { state, run } = useCopy();
  return (
    <>
      <Button variant={variant} full={full} onClick={() => run(value)}>
        {state === "done" ? "Copied" : children}
      </Button>
      <span className="sr-only" aria-live="polite">
        {state === "done" ? "Copied" : ""}
      </span>
    </>
  );
}

/** 44×44 icon button, e.g. next to the wallet account number. */
export function CopyIcon({ value, label }: { value: string; label: string }) {
  const { state, run } = useCopy();
  return (
    <button type="button" className={styles.iconOnly} onClick={() => run(value)} aria-label={label}>
      <Icon name="copy" scale={1.25} />
      <span className="sr-only" aria-live="polite">
        {state === "done" ? "Copied" : ""}
      </span>
    </button>
  );
}
