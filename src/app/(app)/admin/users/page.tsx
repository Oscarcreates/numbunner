import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import { formatDay, relativeTime } from "@/lib/format";
import { AdminSetupError, PER_PAGE, getUsers, pageParam, str } from "@/lib/admin-data";
import { PageHead, Pager, SetupNeeded, adminStyles as s } from "@/components/admin/bits";
import { Badge, Button, Empty, ui } from "@/components/ui";
import { PageSkeleton } from "@/components/PageSkeleton";

export const metadata: Metadata = { title: "Users" };

export default function UsersPage(props: PageProps<"/admin/users">) {
  return (
    <Suspense fallback={<PageSkeleton side={false} />}>
      <Content searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const search = str(sp.q).slice(0, 80);
  const page = pageParam(sp.page);

  let result;
  try {
    result = await getUsers(search, page);
  } catch (e) {
    if (e instanceof AdminSetupError) return <><PageHead title="Users" /><SetupNeeded /></>;
    throw e;
  }
  const { users, total } = result;

  return (
    <>
      <PageHead title="Users" lead="Everyone who has signed up, newest first. Open someone to see their numbers, orders and wallet." />
      <form action="/admin/users" method="get" role="search" className={s.inline}>
        <label htmlFor="q" className="sr-only">Search by name, email or phone</label>
        <input id="q" name="q" type="search" className={s.inputSearch} defaultValue={search} placeholder="Name, email or phone" />
        <Button type="submit" variant="secondary">Search</Button>
        {search ? <Link className="link" href="/admin/users">Clear search</Link> : null}
      </form>
      {users.length ? (
        <div className={`card card--flush ${ui.tableWrap}`}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Joined</th>
                <th scope="col">Last signed in</th>
                <th scope="col" className={s.num}>Balance</th>
                <th scope="col" className={s.num}>Numbers</th>
                <th scope="col" className={s.num}>Spent</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="stack-1">
                      <span className="row-2">
                        <Link className="link-inline" href={`/admin/users/${u.id}`}>{u.full_name || "No name"}</Link>
                        {u.is_admin ? <Badge tone="info">Admin</Badge> : null}
                      </span>
                      <span className="t-small c-secondary">{u.email}</span>
                      {u.phone ? <span className="t-small c-muted">{u.phone}</span> : null}
                    </span>
                  </td>
                  <td className={s.nowrap}>{formatDay(u.created_at)}</td>
                  <td className={s.nowrap}>{u.last_sign_in_at ? relativeTime(u.last_sign_in_at) : "Never"}</td>
                  <td className={s.num}>{formatNaira(u.balance_kobo)}</td>
                  <td className={s.num}>{u.active_numbers}</td>
                  <td className={s.num}>{formatNaira(u.spent_kobo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={search ? "Nobody matches that search" : "No signups yet"} />
      )}
      <Pager path="/admin/users" page={page} total={total} perPage={PER_PAGE} keep={{ q: search }} />
    </>
  );
}
