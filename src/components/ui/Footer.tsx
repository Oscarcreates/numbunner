import Link from "next/link";
import { Brand } from "./Brand";
import styles from "./ui.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles.footerTop}>
          <div className={styles.footerAbout}>
            <Brand inverse />
            <p>Foreign phone numbers for SMS codes and calls, paid in naira.</p>
          </div>
          <nav aria-label="Footer" className={styles.footerLinks}>
            <ul>
              <li><Link href="/quick-otp">Quick OTP</Link></li>
              <li><Link href="/#countries">Countries</Link></li>
              <li><Link href="/#pricing">Pricing</Link></li>
            </ul>
            <ul>
              <li><Link href="/settings#api">For developers</Link></li>
              <li><Link href="/help">Help centre</Link></li>
              <li><Link href="/help#refunds">Refund policy</Link></li>
            </ul>
          </nav>
        </div>
        <p className="t-small">© 2026 Numbunner. Registered in Nigeria.</p>
      </div>
    </footer>
  );
}
