import { WhatsAppButton } from "@/components/support/WhatsAppButton";
import { PublicNav } from "@/components/TopNav";
import { Footer } from "@/components/ui";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PublicNav />
      <main id="main">{children}</main>
      <Footer />
      <WhatsAppButton />
    </>
  );
}
