import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";

export default async function InventoryPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const [rows] = await db.query(
    "SELECT id, name, kind, unit, central_stock, min_stock, is_active FROM inventory_items ORDER BY name",
  );

  return (
    <AppShell user={user} title="Persediaan" active="inventory">
      <section className="panel">
        <div className="panel-heading"><div><h2>Stok pusat</h2><p>Persediaan minibar dan amenities</p></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Item</th><th>Jenis</th><th>Satuan</th><th>Stok</th><th>Minimum</th><th>Status</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string, unknown>>).map((row) => (
                <tr key={String(row.id)} className={Number(row.central_stock) < Number(row.min_stock) ? "stock-low" : ""}>
                  <td><strong>{String(row.name)}</strong></td>
                  <td>{String(row.kind)}</td>
                  <td>{String(row.unit)}</td>
                  <td>{String(row.central_stock)}</td>
                  <td>{String(row.min_stock)}</td>
                  <td>{Number(row.is_active) === 1 ? "Aktif" : "Nonaktif"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
