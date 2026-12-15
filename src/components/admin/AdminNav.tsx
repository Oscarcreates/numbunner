"use client";

import { usePathname } from "next/navigation";
import { Tabs } from "@/components/ui/Tabs";

export const ADMIN_SECTIONS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/sales", label: "Sales" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/numbers", label: "Numbers" },
  { href: "/admin/orders", label: "Quick OTP" },
  { href: "/admin/payments", label: "Top-ups" },
  { href: "/admin/pricing", label: "Pricing and profit" },
  { href: "/admin/referrals", label: "Referrals" },
  { href: "/admin/system", label: "System" },
];

function current(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNav() {
  const pathname = usePathname();
  return <Tabs label="Admin sections" items={ADMIN_SECTIONS.map((s) => ({ ...s, current: current(pathname, s.href) }))} />;
}

export function AdminNavStatic() {
  return <Tabs label="Admin sections" items={ADMIN_SECTIONS.map((s) => ({ ...s, current: false }))} />;
}
