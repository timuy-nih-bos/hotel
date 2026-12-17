import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logoutAction, updateRoomStatusAction } from "../actions";

const statusLabel: Record<string, string> = {
  available: "Tersedia",
  occupied: "Terisi",
  dirty: "Kotor",
  out_of_order: "Perbaikan",
};

export default async function RoomsPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  const [rooms] = await db.query(
    `SELECT r.id, r.room_number, r.floor, r.status, rt.name AS type_name,
            g.full_name AS guest_name, res.departure_date
     FROM rooms r
     JOIN room_types rt ON rt.id = r.room_type_id
     LEFT JOIN reservation_rooms rr ON rr.room_id = r.id
     LEFT JOIN reservations res ON res.id = rr.reservation_id AND res.status = 'checked_in'
     LEFT JOIN guests g ON g.id = res.guest_id
     WHERE r.is_active = 1
     ORDER BY r.floor, r.room_number`,
  );
  type RoomRow = {
    id: number;
    room_number: string;
    floor: number;
    status: string;
    type_name: string;
    guest_name?: string | null;
  };
  const roomRows = rooms as RoomRow[];
  const floors = [...new Set(roomRows.map((room) => Number(room.floor)))].sort();

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">S</span><span>SIMHOTEL<small>OPERASIONAL HOTEL</small></span></Link>
        <div className="nav-caption">MENU UTAMA</div>
        <nav><Link href="/dashboard">Dashboard</Link><Link className="active" href="/rooms">Status kamar</Link></nav>
        <div className="sidebar-bottom"><span className="user-avatar">{user.fullName[0]}</span><span className="user-summary">{user.fullName}<small>{user.role}</small></span></div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div><span className="eyebrow">HOTEL NUSANTARA / SISTEM OPERASIONAL</span><h1>Status kamar</h1></div>
          <form action={logoutAction}><button className="button button-light" type="submit">Keluar</button></form>
        </header>
        <div className="content">
          {floors.map((floor) => {
            const floorRooms = roomRows.filter((room) => Number(room.floor) === floor);
            return (
              <section className="panel floor-panel" key={floor}>
                <div className="panel-heading"><div><h2>Lantai {floor}</h2><p>{floorRooms.length} kamar</p></div></div>
                <div className="room-grid">
                  {floorRooms.map((room) => {
                    const status = String(room.status);
                    const canChange = user.role === "receptionist" && ["available", "dirty"].includes(status);
                    return (
                      <article className={`room-card room-${status}`} key={String(room.id)}>
                        <div className="room-top"><strong>{String(room.room_number)}</strong><span className="status-pill">{statusLabel[status]}</span></div>
                        <span>{String(room.type_name)}</span>
                        {room.guest_name && <small>{String(room.guest_name)}</small>}
                        {canChange && (
                          <form action={updateRoomStatusAction}>
                            <input type="hidden" name="room_id" value={String(room.id)} />
                            <input type="hidden" name="status" value={status === "dirty" ? "available" : "dirty"} />
                            <button className="button button-small button-light" type="submit">
                              {status === "dirty" ? "Tandai siap" : "Tandai kotor"}
                            </button>
                          </form>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
