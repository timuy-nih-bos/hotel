import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ from?:string; to?:string; action?:string; keyword?:string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const params = await searchParams;
  const conditions: string[] = [];
  const values: unknown[] = [];
  if (params.from) { conditions.push("DATE(created_at)>=?"); values.push(params.from); }
  if (params.to) { conditions.push("DATE(created_at)<=?"); values.push(params.to); }
  if (params.action) { conditions.push("action=?"); values.push(params.action); }
  if (params.keyword) { conditions.push("(description LIKE ? OR username LIKE ? OR entity_id LIKE ?)"); values.push(`%${params.keyword}%`,`%${params.keyword}%`,`%${params.keyword}%`); }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const [rows] = await db.query(
    `SELECT created_at, username, user_role, action, entity_type, entity_id, description, old_values, new_values
     FROM audit_logs ${where} ORDER BY id DESC LIMIT 100`,
    values,
  );

  return (
    <AppShell user={user} title="Audit log" active="audit">
      <section className="panel">
        <div className="panel-heading"><div><h2>Riwayat aktivitas</h2><p>100 aktivitas terakhir sistem</p></div></div>
        <form method="get" className="form-grid">
          <label>Dari<input type="date" name="from" defaultValue={params.from} /></label>
          <label>Sampai<input type="date" name="to" defaultValue={params.to} /></label>
          <label>Kode aksi<input name="action" defaultValue={params.action} placeholder="Contoh: LOGIN_SUCCESS" /></label>
          <label>Kata kunci<input name="keyword" defaultValue={params.keyword} /></label>
          <button className="button button-primary" type="submit">Filter</button>
        </form>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Waktu</th><th>Pengguna</th><th>Role</th><th>Aksi</th><th>Entitas</th><th>Keterangan</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string, unknown>>).map((row, index) => (
                <tr key={index}>
                  <td className="mono">{String(row.created_at)}</td>
                  <td>{String(row.username ?? "-")}</td>
                  <td>{String(row.user_role ?? "-")}</td>
                  <td><strong>{String(row.action)}</strong></td>
                  <td>{String(row.entity_type ?? "-")} {String(row.entity_id ?? "")}</td>
                  <td>{String(row.description ?? "-")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
