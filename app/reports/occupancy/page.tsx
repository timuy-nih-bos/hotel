import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../../components/AppShell";

export default async function OccupancyReport({
  searchParams,
}: { searchParams: Promise<{ from?:string; to?:string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const params = await searchParams;
  const today = new Date().toLocaleDateString("en-CA");
  const from = params.from ?? today.slice(0,8)+"01";
  const to = params.to && params.to <= today ? params.to : today;

  const [roomCountRows] = await db.query("SELECT COUNT(*) AS total FROM rooms WHERE is_active=1");
  const totalRooms = Number((roomCountRows as Array<{total:number}>)[0]?.total ?? 0);
  const [nightRows] = await db.query(
    `SELECT sn.night_date,COUNT(*) AS sold,COALESCE(SUM(sn.rate),0) AS revenue
     FROM stay_nights sn JOIN reservation_rooms rr ON rr.id=sn.reservation_room_id
     JOIN reservations r ON r.id=rr.reservation_id
     WHERE sn.night_date>=? AND sn.night_date<=?
       AND r.status IN ('checked_in','checked_out')
     GROUP BY sn.night_date ORDER BY sn.night_date`,
    [from,to],
  );
  const data = (nightRows as Array<{night_date:string;sold:number;revenue:number}>).map((row) => {
    const sold = Number(row.sold);
    const revenue = Number(row.revenue);
    return {
      date:String(row.night_date),
      sold,
      occupancy:totalRooms ? sold/totalRooms*100 : 0,
      adr:sold ? revenue/sold : 0,
      revenue,
    };
  });
  const averageOccupancy = data.length ? data.reduce((sum,row)=>sum+row.occupancy,0)/data.length : 0;

  return (
    <AppShell user={user} title="Laporan okupansi" active="occupancy">
      <section className="panel">
        <form method="get" className="form-grid">
          <label>Dari<input type="date" name="from" defaultValue={from} max={today} /></label>
          <label>Sampai<input type="date" name="to" defaultValue={to} max={today} /></label>
          <button className="button button-primary" type="submit">Tampilkan</button>
        </form>
        <div className="panel-heading" style={{marginTop:"20px"}}>
          <div><h2>Ringkasan</h2><p>{data.length} hari · rata-rata okupansi {averageOccupancy.toFixed(2)}%</p></div>
          <strong>{totalRooms} kamar aktif</strong>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Tanggal</th><th>Kamar terjual</th><th>Okupansi</th><th>ADR</th><th>Pendapatan kamar</th></tr></thead>
            <tbody>
              {data.map((row)=><tr key={row.date}><td>{row.date}</td><td>{row.sold}</td><td>{row.occupancy.toFixed(2)}%</td><td>Rp {row.adr.toLocaleString("id-ID")}</td><td>Rp {row.revenue.toLocaleString("id-ID")}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
