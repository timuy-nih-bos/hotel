import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { inventoryMovementAction } from "../actions";

export default async function InventoryPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const [rows] = await db.query(
    "SELECT id, name, kind, unit, central_stock, min_stock, is_active FROM inventory_items ORDER BY name",
  );
  const [rooms] = await db.query("SELECT id,room_number,floor FROM rooms WHERE is_active=1 ORDER BY floor,room_number");
  const [roomStock] = await db.query(
    `SELECT r.room_number,r.floor,i.name,rms.qty,i.min_stock
     FROM room_minibar_stock rms JOIN rooms r ON r.id=rms.room_id JOIN inventory_items i ON i.id=rms.item_id
     WHERE r.is_active=1 ORDER BY r.floor,r.room_number,i.name`,
  );
  const [movements] = await db.query(
    `SELECT sm.created_at,i.name,sm.movement_type,sm.central_delta,sm.room_delta,sm.note,r.room_number
     FROM stock_movements sm JOIN inventory_items i ON i.id=sm.item_id
     LEFT JOIN rooms r ON r.id=sm.room_id
     ORDER BY sm.id DESC LIMIT 100`,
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

      <section className="panel">
        <div className="panel-heading"><div><h2>Operasi stok</h2><p>Restock, transfer, dan penyesuaian</p></div></div>
        <form action={inventoryMovementAction} className="form-grid">
          <label>Operasi
            <select name="kind">
              <option value="restock">Restock pusat</option>
              <option value="transfer">Transfer ke kamar</option>
              <option value="adjust_center">Penyesuaian pusat (delta bertanda)</option>
              <option value="adjust_room">Penyesuaian kamar (delta bertanda)</option>
            </select>
          </label>
          <label>Item
            <select name="item_id">
              {(rows as Array<Record<string, unknown>>).map((item) => <option key={String(item.id)} value={String(item.id)}>{String(item.name)}</option>)}
            </select>
          </label>
          <label>Jumlah / delta<input type="number" name="qty" required /></label>
          <label>Kamar
            <select name="room_id" defaultValue="">
              <option value="">Tidak ada</option>
              {(rooms as Array<Record<string, unknown>>).map((room) => <option key={String(room.id)} value={String(room.id)}>{String(room.room_number)} - lantai {String(room.floor)}</option>)}
            </select>
          </label>
          <label className="span-2">Catatan / alasan<textarea name="note" /></label>
          <button className="button button-primary" type="submit">Proses stok</button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>Stok minibar per kamar</h2></div></div>
        <div className="table-wrap">
          <table><thead><tr><th>Lantai</th><th>Kamar</th><th>Item</th><th>Stok</th></tr></thead><tbody>
            {(roomStock as Array<Record<string, unknown>>).map((row,index) => (
              <tr key={index} className={Number(row.qty)<0?"stock-negative":""}><td>{String(row.floor)}</td><td>{String(row.room_number)}</td><td>{String(row.name)}</td><td>{String(row.qty)}</td></tr>
            ))}
          </tbody></table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>Riwayat stok</h2></div></div>
        <div className="table-wrap">
          <table><thead><tr><th>Waktu</th><th>Item</th><th>Kamar</th><th>Jenis</th><th>Pusat</th><th>Kamar</th><th>Catatan</th></tr></thead><tbody>
            {(movements as Array<Record<string, unknown>>).map((row,index) => (
              <tr key={index}><td>{String(row.created_at)}</td><td>{String(row.name)}</td><td>{row.room_number?String(row.room_number):"-"}</td><td>{String(row.movement_type)}</td><td>{String(row.central_delta)}</td><td>{String(row.room_delta)}</td><td>{String(row.note??"-")}</td></tr>
            ))}
          </tbody></table>
        </div>
      </section>
    </AppShell>
  );
}
