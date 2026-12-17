import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logoutAction } from "../actions";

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

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark">S</span>
          <span>SIMHOTEL<small>OPERASIONAL HOTEL</small></span>
        </Link>
        <div className="nav-caption">MENU UTAMA</div>
        <nav>
          <Link className="active" href="/dashboard">Dashboard</Link>
          <Link href="/rooms">Status kamar</Link>
        </nav>
        <div className="sidebar-bottom">
          <span className="user-avatar">{user.fullName[0]}</span>
          <span className="user-summary">{user.fullName}<small>{user.role}</small></span>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div><span className="eyebrow">HOTEL NUSANTARA / SISTEM OPERASIONAL</span><h1>Dashboard</h1></div>
          <form action={logoutAction}><button className="button button-light" type="submit">Keluar</button></form>
        </header>
        <div className="content">
          <div className="welcome-row">
            <div><span className="eyebrow">Ringkasan operasional</span><h2>Halo, {user.fullName}</h2></div>
          </div>
          <div className="stat-grid">
            <article className="stat-card"><span className="stat-icon green">A</span><div><span>Kamar tersedia</span><strong>{counts.available}</strong></div></article>
            <article className="stat-card"><span className="stat-icon blue">O</span><div><span>Sedang terisi</span><strong>{counts.occupied}</strong></div></article>
            <article className="stat-card"><span className="stat-icon orange">D</span><div><span>Perlu dibersihkan</span><strong>{counts.dirty}</strong></div></article>
            <article className="stat-card"><span className="stat-icon purple">!</span><div><span>Di luar layanan</span><strong>{counts.out_of_order}</strong></div></article>
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div><h2>Ringkasan kamar</h2><p>Situasi kamar berdasarkan status saat ini</p></div>
              <Link className="text-link" href="/rooms">Buka papan kamar →</Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
