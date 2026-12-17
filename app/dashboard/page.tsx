import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";

export default async function DashboardPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  const [rooms] = await db.query(
    "SELECT status, COUNT(*) AS total FROM rooms WHERE is_active = 1 GROUP BY status",
  );
  const counts: Record<string, number> = {
    available: 0,
    occupied: 0,
    dirty: 0,
    out_of_order: 0,
  };
  for (const row of rooms as Array<{ status: string; total: number }>) {
    counts[row.status] = Number(row.total);
  }
  const today = new Date().toLocaleDateString("en-CA");
  const [arrivalRows] = await db.query("SELECT COUNT(*) AS total FROM reservations WHERE arrival_date=? AND status='booked'", [today]);
  const [stayRows] = await db.query("SELECT COUNT(*) AS total FROM reservations WHERE status='checked_in'", []);
  const [departureRows] = await db.query("SELECT COUNT(*) AS total FROM reservations WHERE departure_date=? AND status='checked_in'", [today]);
  const [lowStockRows] = await db.query("SELECT COUNT(*) AS total FROM inventory_items WHERE central_stock<=min_stock AND is_active=1");
  const arrivals = Number((arrivalRows as Array<{total:number}>)[0]?.total ?? 0);
  const stays = Number((stayRows as Array<{total:number}>)[0]?.total ?? 0);
  const departures = Number((departureRows as Array<{total:number}>)[0]?.total ?? 0);
  const lowStock = Number((lowStockRows as Array<{total:number}>)[0]?.total ?? 0);

  return (
    <AppShell user={user} title="Dashboard" active="dashboard">
          <div className="welcome-row">
            <div><span className="eyebrow">Ringkasan operasional</span><h2>Halo, {user.fullName}</h2></div>
          </div>
          <div className="stat-grid">
            <article className="stat-card"><span className="stat-icon green">A</span><div><span>Kamar tersedia</span><strong>{counts.available}</strong></div></article>
            <article className="stat-card"><span className="stat-icon blue">O</span><div><span>Sedang terisi</span><strong>{counts.occupied}</strong></div></article>
            <article className="stat-card"><span className="stat-icon orange">D</span><div><span>Perlu dibersihkan</span><strong>{counts.dirty}</strong></div></article>
            <article className="stat-card"><span className="stat-icon purple">!</span><div><span>Di luar layanan</span><strong>{counts.out_of_order}</strong></div></article>
          </div>
          {(user.role === "receptionist" || user.role === "manager") && (
            <div className="stat-grid shift-stats">
              <article className="stat-card"><div><span>Kedatangan hari ini</span><strong>{arrivals}</strong></div></article>
              <article className="stat-card"><div><span>Tamu menginap</span><strong>{stays}</strong></div></article>
              <article className="stat-card"><div><span>Keberangkatan hari ini</span><strong>{departures}</strong></div></article>
              {user.role === "manager" && <article className="stat-card"><div><span>Stok menipis</span><strong>{lowStock}</strong></div></article>}
            </div>
          )}
          <section className="panel">
            <div className="panel-heading">
              <div><h2>Ringkasan kamar</h2><p>Situasi kamar berdasarkan status saat ini</p></div>
              <Link className="text-link" href="/rooms">Buka papan kamar →</Link>
            </div>
          </section>
    </AppShell>
  );
}
