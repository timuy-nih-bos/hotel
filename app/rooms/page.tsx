import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { updateRoomStatusAction } from "../actions";
import { createRoomTypeAction, createRoomAction, outOfOrderRoomAction, restoreRoomAction, deactivateRoomAction } from "../actions";
import { AppShell } from "../components/AppShell";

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
  const [types] = await db.query("SELECT id,name,capacity,base_rate,is_active FROM room_types ORDER BY name");

  return (
    <AppShell user={user} title="Status kamar" active="rooms">
      {user.role === "admin" && (
        <div className="two-column">
          <section className="panel">
            <div className="panel-heading"><div><h2>Tambah tipe kamar</h2></div></div>
            <form action={createRoomTypeAction} className="form-stack">
              <label>Nama tipe<input name="name" required /></label>
              <label>Kapasitas<input type="number" name="capacity" min="1" max="10" defaultValue="2" required /></label>
              <label>Deskripsi<textarea name="description" /></label>
              <button className="button button-primary" type="submit">Tambah tipe</button>
            </form>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>Tambah kamar</h2></div></div>
            <form action={createRoomAction} className="form-stack">
              <label>Nomor kamar<input name="room_number" maxLength={10} required /></label>
              <label>Tipe kamar
                <select name="room_type_id" required>
                  {(types as Array<Record<string, unknown>>).filter((type) => Number(type.is_active) === 1).map((type) => (
                    <option key={String(type.id)} value={String(type.id)}>{String(type.name)}</option>
                  ))}
                </select>
              </label>
              <label>Lantai<input type="number" name="floor" min="1" required /></label>
              <button className="button button-primary" type="submit">Tambah kamar</button>
            </form>
          </section>
        </div>
      )}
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
                        {user.role === "admin" && status !== "occupied" && (
                          <>
                            {status === "out_of_order" ? (
                              <form action={restoreRoomAction}>
                                <input type="hidden" name="room_id" value={String(room.id)} />
                                <button className="button button-small button-light" type="submit">Pulihkan ke kotor</button>
                              </form>
                            ) : (
                              <form action={outOfOrderRoomAction}>
                                <input type="hidden" name="room_id" value={String(room.id)} />
                                <input name="reason" placeholder="Alasan perbaikan" required />
                                <button className="button button-small button-danger" type="submit">Tandai perbaikan</button>
                              </form>
                            )}
                            <form action={deactivateRoomAction} data-confirm="Nonaktifkan kamar ini?">
                              <input type="hidden" name="room_id" value={String(room.id)} />
                              <button className="button button-small button-light" type="submit">Nonaktifkan</button>
                            </form>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
    </AppShell>
  );
}
