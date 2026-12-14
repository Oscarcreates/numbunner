import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminNav, AdminNavStatic } from "@/components/admin/AdminNav";
import { Flash } from "@/components/admin/Flash";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false } };

/** Every admin page checks requireAdmin() itself, inside its own Suspense boundary. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="container page stack-6">
      <Suspense fallback={<AdminNavStatic />}>
        <AdminNav />
      </Suspense>
      <Suspense fallback={null}>
        <Flash />
      </Suspense>
      {children}
    </div>
  );
}
