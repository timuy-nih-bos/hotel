import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { updateRateAction } from "../actions";

export default async function RatesPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const [rows] = await db.query("SELECT id, name, capacity, base_rate, is_active FROM room_types ORDER BY name");

  return (
    <AppShell user={user} title="Tarif kamar" active="rates">
      <section className="panel">
        <div className="panel-heading"><div><h2>Tarif dasar</h2><p>Atur tarif kamar per tipe</p></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Tipe</th><th>Kapasitas</th><th>Tarif dasar</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string, unknown>>).map((row) => (
                <tr key={String(row.id)}>
                  <td><strong>{String(row.name)}</strong></td>
                  <td>{String(row.capacity)} orang</td>
                  <td>Rp {Number(row.base_rate).toLocaleString("id-ID")}</td>
                  <td>{Number(row.is_active) === 1 ? "Aktif" : "Nonaktif"}</td>
                  <td>
                    <form action={updateRateAction} className="inline-form">
                      <input type="hidden" name="room_type_id" value={String(row.id)} />
                      <input type="number" name="base_rate" min="0" defaultValue={String(row.base_rate)} required />
                      <button className="button button-small button-primary" type="submit">Simpan</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
