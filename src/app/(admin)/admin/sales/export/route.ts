import { NextResponse } from "next/server";
import { getUser, isAdmin } from "@/lib/auth";
import { admin } from "@/lib/supabase/admin";
import { parseRange, resolveRange } from "@/lib/admin-data";
import { SALE_KIND_LABEL, type SaleKind } from "@/lib/sales";

/** CSV of sales for the chosen range and product, for accounting. Naira with two decimals. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || !(await isAdmin(user.id))) return new NextResponse("Not found", { status: 404 });
  const url = new URL(req.url);
  const range = await resolveRange(parseRange(url.searchParams.get("range")));
  const kind = url.searchParams.get("kind") ?? "";

  let q = admin()
    .from("sales")
    .select("created_at, kind, description, reference, user_id, revenue_kobo, cost_kobo, refunded_at")
    .gte("created_at", range.from.toISOString())
    .lt("created_at", range.to.toISOString())
    .order("created_at", { ascending: true })
    .limit(20000);
  if (kind in SALE_KIND_LABEL) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) return new NextResponse(`Couldn’t export: ${error.message}`, { status: 500 });

  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    // Quote everything; neutralise spreadsheet formulas.
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const naira = (k: unknown) => (k === null || k === undefined ? "" : (Number(k) / 100).toFixed(2));
  const lines = [
    ["Date", "Product", "Description", "Reference", "Customer ID", "Price (NGN)", "Cost (NGN)", "Profit (NGN)", "Refunded"].map(cell).join(","),
    ...(data ?? []).map((r) =>
      [
        r.created_at,
        SALE_KIND_LABEL[r.kind as SaleKind] ?? r.kind,
        r.description,
        r.reference,
        r.user_id,
        naira(r.revenue_kobo),
        naira(r.cost_kobo),
        r.cost_kobo === null ? "" : naira(Number(r.revenue_kobo) - Number(r.cost_kobo)),
        r.refunded_at ? "Yes" : "No",
      ]
        .map(cell)
        .join(","),
    ),
  ];
  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="numbunner-sales-${range.key}${kind ? `-${kind}` : ""}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
