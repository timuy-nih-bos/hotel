import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import Link from "next/link";

export default async function ReservationsPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "receptionist") redirect("/dashboard");
  const [rows] = await db.query(
    `SELECT r.id, r.reservation_no, r.status, r.arrival_date, r.departure_date,
            g.full_name, g.phone
     FROM reservations r JOIN guests g ON g.id = r.guest_id
     ORDER BY r.created_at DESC LIMIT 100`,
  );

  return (
    <AppShell user={user} title="Reservasi & tamu" active="reservations">
      <section className="panel">
        <div className="panel-heading"><div><h2>Daftar reservasi</h2><p>Reservasi terbaru dan status menginap</p></div><Link className="button button-primary" href="/reservations/new">Reservasi baru</Link></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>No. reservasi</th><th>Tamu</th><th>Kontak</th><th>Kedatangan</th><th>Keberangkatan</th><th>Status</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string, unknown>>).map((row) => (
                <tr key={String(row.id)}>
                  <td className="mono">{String(row.reservation_no)}</td>
                  <td><strong>{String(row.full_name)}</strong></td>
                  <td>{String(row.phone)}</td>
                  <td>{String(row.arrival_date)}</td>
                  <td>{String(row.departure_date)}</td>
                  <td><span className="status-label">{String(row.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
