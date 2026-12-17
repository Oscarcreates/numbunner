import { WhatsAppButton } from "@/components/support/WhatsAppButton";
import Link from "next/link";
import { AppNav } from "@/components/TopNav";
import { Footer, ui } from "@/components/ui";
import { getUser, isAdmin } from "@/lib/auth";
import { shortName } from "@/lib/format";
import { PhoneProvider, IncomingCall } from "@/components/calls/PhoneProvider";

async function UserName() {
  const user = await getUser();
  const showAdmin = user ? await isAdmin(user.id) : false;
  return (
    <>
      {showAdmin ? (
        <Link href="/admin" className={`${ui.navPlain} ${ui.hideSmall}`}>
          Admin
        </Link>
      ) : null}
      <Link href="/settings" className={`${ui.navPlain} ${ui.hideSmall}`}>
        {shortName(user?.profile.full_name || user?.email)}
      </Link>
    </>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PhoneProvider>
        <AppNav user={<UserName />} />
        <main id="main">
          <div className="container">
            <IncomingCall />
          </div>
          {children}
        </main>
      </PhoneProvider>
      <Footer />
      <WhatsAppButton />
    </>
  );
}
