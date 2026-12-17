import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { updateRateAction, saveWeekendRateAction, saveHighSeasonAction, deactivateHighSeasonAction } from "../actions";
import { calculateStay } from "@/lib/rates";

export default async function RatesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; from?: string; to?: string; error?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const [rows] = await db.query("SELECT id, name, capacity, base_rate, is_active FROM room_types ORDER BY name");
  const [weekendRows] = await db.query("SELECT room_type_id,rate FROM rate_rules WHERE rule_type='weekend' AND is_active=1");
  const [seasonRows] = await db.query("SELECT id,room_type_id,name,start_date,end_date,rate,is_active FROM rate_rules WHERE rule_type='high_season' ORDER BY start_date DESC");
  const params = await searchParams;
  let calculation: Array<{ date:string; rate:number; basis:string }> = [];
  if (params.type && params.from && params.to) {
    try {
      calculation = await calculateStay(Number(params.type), params.from, params.to);
    } catch {
      calculation = [];
    }
  }
  const weekendRates = Object.fromEntries((weekendRows as Array<{ room_type_id:number;rate:number }>).map((row) => [row.room_type_id, Number(row.rate)]));

  return (
    <AppShell user={user} title="Tarif kamar" active="rates">
      {params.error === "overlap" && <div className="notice notice-error">Rentang high season tumpang tindih untuk tipe kamar yang sama.</div>}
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
                    <form action={saveWeekendRateAction} className="inline-form">
                      <input type="hidden" name="room_type_id" value={String(row.id)} />
                      <input type="number" name="weekend_rate" min="0" placeholder="Tarif weekend" defaultValue={String(weekendRates[Number(row.id)] ?? "")} />
                      <button className="button button-small button-light" type="submit">Weekend</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>Aturan high season</h2><p>Rentang tidak boleh tumpang tindih</p></div></div>
        <form action={saveHighSeasonAction} className="form-grid">
          <label>Tipe kamar
            <select name="room_type_id" required>
              {(rows as Array<Record<string, unknown>>).map((type) => (
                <option key={String(type.id)} value={String(type.id)}>{String(type.name)}</option>
              ))}
            </select>
          </label>
          <label>Nama<input name="name" required /></label>
          <label>Tanggal mulai<input type="date" name="start_date" required /></label>
          <label>Tanggal selesai<input type="date" name="end_date" required /></label>
          <label>Tarif<input type="number" name="rate" min="1" required /></label>
          <button className="button button-primary" type="submit">Tambah aturan</button>
        </form>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Nama</th><th>Tipe</th><th>Mulai</th><th>Selesai</th><th>Tarif</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {(seasonRows as Array<Record<string, unknown>>).map((season) => (
                <tr key={String(season.id)}>
                  <td>{String(season.name)}</td>
                  <td>{(rows as Array<Record<string, unknown>>).find((type) => Number(type.id) === Number(season.room_type_id))?.name as string}</td>
                  <td>{String(season.start_date)}</td>
                  <td>{String(season.end_date)}</td>
                  <td>Rp {Number(season.rate).toLocaleString("id-ID")}</td>
                  <td>{Number(season.is_active) ? "Aktif" : "Nonaktif"}</td>
                  <td>{Number(season.is_active) === 1 && <form action={deactivateHighSeasonAction}><input type="hidden" name="rule_id" value={String(season.id)} /><button className="button button-small button-light">Nonaktifkan</button></form>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>Kalkulator uji tarif</h2></div></div>
        <form method="get" className="form-grid">
          <label>Tipe kamar
            <select name="type" defaultValue={params.type}>
              {(rows as Array<Record<string, unknown>>).map((type) => (
                <option key={String(type.id)} value={String(type.id)}>{String(type.name)}</option>
              ))}
            </select>
          </label>
          <label>Dari<input type="date" name="from" defaultValue={params.from} /></label>
          <label>Sampai<input type="date" name="to" defaultValue={params.to} /></label>
          <button className="button button-primary" type="submit">Hitung</button>
        </form>
        {calculation.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Tanggal</th><th>Tarif</th><th>Dasar</th></tr></thead>
              <tbody>{calculation.map((night) => <tr key={night.date}><td>{night.date}</td><td>Rp {night.rate.toLocaleString("id-ID")}</td><td>{night.basis}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
