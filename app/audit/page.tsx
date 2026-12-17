import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";

export default async function AuditPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const [rows] = await db.query(
    "SELECT created_at, username, user_role, action, entity_type, entity_id, description FROM audit_logs ORDER BY id DESC LIMIT 100",
  );

  return (
    <AppShell user={user} title="Audit log" active="audit">
      <section className="panel">
        <div className="panel-heading"><div><h2>Riwayat aktivitas</h2><p>100 aktivitas terakhir sistem</p></div></div>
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
