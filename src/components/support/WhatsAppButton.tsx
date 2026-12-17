import { APP_LOGOS } from "@/lib/app-logos";
import { whatsappLink } from "@/lib/support";
import s from "./support.module.css";

/** Floating “Chat on WhatsApp” link, bottom right. Icon only on small screens. */
export function WhatsAppButton() {
  const logo = APP_LOGOS.whatsapp;
  return (
    <a
      className={s.button}
      href={whatsappLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp with support (opens a new tab)"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" fill={logo.hex} aria-hidden="true" focusable="false">
        <path d={logo.path} />
      </svg>
      <span className={s.label} aria-hidden="true">
        Chat on WhatsApp
      </span>
    </a>
  );
}
