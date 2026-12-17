import { WhatsAppButton } from "@/components/support/WhatsAppButton";
import { AuthNav } from "@/components/TopNav";
import { Footer } from "@/components/ui";
import { NumberPreview } from "@/components/NumberPreview";
import s from "./auth.module.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AuthNav />
      <main id="main" className={`container ${s.content}`}>
        <div>{children}</div>
        <aside className={s.preview} aria-label="What you get">
          <NumberPreview rows={2} heading={false} />
          <p className="c-secondary">
            Numbers in 64 countries, paid for in naira. If no code arrives within 20 minutes, you get your money back.
          </p>
        </aside>
      </main>
      <Footer />
      <WhatsAppButton />
    </>
  );
}
