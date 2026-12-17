import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../../components/AppShell";

export default async function CashReport({
  searchParams,
}: { searchParams: Promise<{ from?:string; to?:string; cashier?:string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "manager") redirect("/dashboard");
  const params = await searchParams;
  const today = new Date().toLocaleDateString("en-CA");
  const from = params.from ?? today.slice(0,8)+"01";
  const to = params.to && params.to <= today ? params.to : today;
  const [cashiers] = await db.query("SELECT id,full_name FROM users WHERE role='receptionist' AND is_active=1 ORDER BY full_name");
  const conditions=["DATE(s.opened_at)>=?","DATE(s.opened_at)<=?"];
  const values:unknown[]=[from,to];
  if (params.cashier) { conditions.push("s.user_id=?"); values.push(Number(params.cashier)); }
  const [rows] = await db.query(
    `SELECT s.id,s.opened_at,s.closed_at,s.opening_cash,s.expected_cash,s.counted_cash,s.cash_difference,u.full_name
     FROM shifts s JOIN users u ON u.id=s.user_id
     WHERE ${conditions.join(" AND ")} ORDER BY s.opened_at DESC`,
    values,
  );
  return (
    <AppShell user={user} title="Kas per kasir" active="cash">
      <section className="panel">
        <form method="get" className="form-grid">
          <label>Dari<input type="date" name="from" defaultValue={from} max={today} /></label>
          <label>Sampai<input type="date" name="to" defaultValue={to} max={today} /></label>
          <label>Kasir
            <select name="cashier" defaultValue={params.cashier}>
              <option value="">Semua kasir</option>
              {(cashiers as Array<Record<string,unknown>>).map((cashier)=><option key={String(cashier.id)} value={String(cashier.id)}>{String(cashier.full_name)}</option>)}
            </select>
          </label>
          <button className="button button-primary" type="submit">Tampilkan</button>
        </form>
        <div className="table-wrap" style={{marginTop:"18px"}}>
          <table>
            <thead><tr><th>Kasir</th><th>Buka</th><th>Tutup</th><th>Kas awal</th><th>Kas seharusnya</th><th>Kas fisik</th><th>Selisih</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string,unknown>>).map((row,index)=>{
                const difference=row.cash_difference==null?null:Number(row.cash_difference);
                return <tr key={index}><td>{String(row.full_name)}</td><td>{String(row.opened_at)}</td><td>{row.closed_at?String(row.closed_at):"Masih terbuka"}</td><td>Rp {Number(row.opening_cash||0).toLocaleString("id-ID")}</td><td>{row.expected_cash==null?"-":`Rp ${Number(row.expected_cash).toLocaleString("id-ID")}`}</td><td>{row.counted_cash==null?"-":`Rp ${Number(row.counted_cash).toLocaleString("id-ID")}`}</td><td>{difference===null?"-":<strong style={{color:difference===0?"#167c79":"#b84847"}}>Rp {difference.toLocaleString("id-ID")}</strong>}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
