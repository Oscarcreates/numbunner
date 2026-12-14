import { AdminTopNav } from "@/components/TopNav";
import { Footer } from "@/components/ui";

/** Admin has its own top bar: no customer links (Dashboard, Quick OTP, Buy a number, Wallet). */
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AdminTopNav />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
