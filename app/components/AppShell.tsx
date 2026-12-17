import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "../actions";
import type { SessionUser } from "@/lib/auth";

type AppShellProps = {
  user: SessionUser;
  title: string;
  active: string;
  children: React.ReactNode;
};

const menuByRole: Record<SessionUser["role"], Array<{ href: string; key: string; label: string }>> = {
  admin: [
    { href: "/dashboard", key: "dashboard", label: "Dashboard" },
    { href: "/users", key: "users", label: "Pengguna" },
    { href: "/rooms", key: "rooms", label: "Kamar & tipe kamar" },
    { href: "/profile", key: "profile", label: "Profil hotel" },
  ],
  receptionist: [
    { href: "/dashboard", key: "dashboard", label: "Dashboard" },
    { href: "/rooms", key: "rooms", label: "Status kamar" },
    { href: "/reservations", key: "reservations", label: "Reservasi & tamu" },
    { href: "/shift", key: "shift", label: "Shift & kas" },
  ],
  manager: [
    { href: "/dashboard", key: "dashboard", label: "Dashboard" },
    { href: "/rooms", key: "rooms", label: "Status kamar" },
    { href: "/rates", key: "rates", label: "Tarif kamar" },
    { href: "/inventory", key: "inventory", label: "Persediaan" },
    { href: "/audit", key: "audit", label: "Audit log" },
    { href: "/reports/occupancy", key: "occupancy", label: "Laporan okupansi" },
    { href: "/reports/revenue", key: "revenue", label: "Laporan pendapatan" },
    { href: "/reports/cash", key: "cash", label: "Kas per kasir" },
  ],
};

export function AppShell({ user, title, active, children }: AppShellProps) {
  if (user.mustChangePassword) redirect("/change-password");
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark">S</span>
          <span>SIMHOTEL<small>OPERASIONAL HOTEL</small></span>
        </Link>
        <div className="nav-caption">MENU UTAMA</div>
        <nav>
          {menuByRole[user.role].map((item) => (
            <Link
              className={active === item.key ? "active" : ""}
              href={item.href}
              key={item.key}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="user-avatar">{user.fullName[0]}</span>
          <span className="user-summary">
            {user.fullName}
            <small>{user.role === "receptionist" ? "Resepsionis" : user.role === "manager" ? "Manajer" : "Administrator"}</small>
          </span>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <span className="eyebrow">HOTEL NUSANTARA / SISTEM OPERASIONAL</span>
            <h1>{title}</h1>
          </div>
          <form action={logoutAction}>
            <button className="button button-light" type="submit">Keluar</button>
          </form>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
