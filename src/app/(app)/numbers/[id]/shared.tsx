import Link from "next/link";
import { notFound } from "next/navigation";
import { myNumber, countFor } from "@/lib/queries";
import { formatPhone } from "@/lib/format";

export async function loadNumber(params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const number = await myNumber(id);
  if (!number) notFound();
  const [messages, calls] = await Promise.all([countFor("messages", id), countFor("calls", id)]);
  return { number, counts: { messages, calls } };
}

export function Crumbs({ phone }: { phone: string }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      <Link href="/dashboard">Dashboard</Link> / {formatPhone(phone)}
    </nav>
  );
}
