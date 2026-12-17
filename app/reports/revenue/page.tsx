import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../../components/AppShell";

export default async function RevenueReport({
  searchParams,
}: { searchParams: Promise<{ from?:string; to?:string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const params = await searchParams;
  const today = new Date().toLocaleDateString("en-CA");
  const from = params.from ?? today.slice(0,8)+"01";
  const to = params.to && params.to <= today ? params.to : today;

  const [rows] = await db.query(
    `SELECT DATE(i.issued_at) AS date,
       SUM(i.room_total) AS room_revenue,
       SUM(CASE WHEN c.category='laundry' THEN c.amount ELSE 0 END) AS laundry,
       SUM(CASE WHEN c.category='minibar' THEN c.amount ELSE 0 END) AS minibar,
       SUM(CASE WHEN c.category='fine' THEN c.amount ELSE 0 END) AS fine,
       SUM(CASE WHEN c.category='other' THEN c.amount ELSE 0 END) AS other
     FROM invoices i
     LEFT JOIN charges c ON c.reservation_id=i.reservation_id AND c.is_voided=0
     WHERE DATE(i.issued_at)>=? AND DATE(i.issued_at)<=?
     GROUP BY DATE(i.issued_at)
     ORDER BY date`,
    [from,to],
  );

  return (
    <AppShell user={user} title="Laporan pendapatan" active="revenue">
      <section className="panel">
        <form method="get" className="form-grid">
          <label>Dari<input type="date" name="from" defaultValue={from} max={today} /></label>
          <label>Sampai<input type="date" name="to" defaultValue={to} max={today} /></label>
          <button className="button button-primary" type="submit">Tampilkan</button>
        </form>
        <div className="table-wrap" style={{marginTop:"18px"}}>
          <table>
            <thead><tr><th>Tanggal</th><th>Kamar</th><th>Laundry</th><th>Minibar</th><th>Denda</th><th>Lainnya</th><th>Total</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string,unknown>>).map((row,index)=>{
                const room=Number(row.room_revenue||0), laundry=Number(row.laundry||0), minibar=Number(row.minibar||0), fine=Number(row.fine||0), other=Number(row.other||0);
                return <tr key={index}><td>{String(row.date)}</td><td>Rp {room.toLocaleString("id-ID")}</td><td>Rp {laundry.toLocaleString("id-ID")}</td><td>Rp {minibar.toLocaleString("id-ID")}</td><td>Rp {fine.toLocaleString("id-ID")}</td><td>Rp {other.toLocaleString("id-ID")}</td><td><strong>Rp {(room+laundry+minibar+fine+other).toLocaleString("id-ID")}</strong></td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
