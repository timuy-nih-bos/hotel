import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { openShiftAction, closeShiftAction } from "../actions";

export default async function ShiftPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "receptionist") redirect("/dashboard");
  const [rows] = await db.query(
    "SELECT id, status, opened_at, opening_cash, closed_at, counted_cash FROM shifts WHERE user_id = ? ORDER BY id DESC LIMIT 10",
    [user.id],
  );
  const shifts = rows as Array<Record<string, unknown>>;
  const openShift = shifts.find((shift) => shift.status === "open");
  let expectedCash: number | null = null;
  let cashIn = 0;
  let cashRefund = 0;
  let edcTotal = 0;
  if (openShift) {
    const [totals] = await db.query(
      `SELECT
         COALESCE(SUM(CASE WHEN method='cash' AND payment_type IN ('deposit','payment') THEN amount ELSE 0 END),0) AS cash_in,
         COALESCE(SUM(CASE WHEN method='cash' AND payment_type='refund' THEN amount ELSE 0 END),0) AS cash_refund,
         COALESCE(SUM(CASE WHEN method='edc' THEN amount ELSE 0 END),0) AS edc_total
       FROM payments WHERE shift_id=? AND is_voided=0`,
      [openShift.id],
    );
    const total = (totals as Array<{cash_in:number;cash_refund:number;edc_total:number}>)[0];
    cashIn = Number(total?.cash_in ?? 0);
    cashRefund = Number(total?.cash_refund ?? 0);
    edcTotal = Number(total?.edc_total ?? 0);
    expectedCash = Number(openShift.opening_cash) + cashIn - cashRefund;
  }

  return (
    <AppShell user={user} title="Shift & kas" active="shift">
      {openShift ? (
        <section className="panel narrow-panel">
          <div className="panel-heading"><div><h2>Shift terbuka</h2><p>Dibuka pada {String(openShift.opened_at)} dengan kas awal Rp {Number(openShift.opening_cash).toLocaleString("id-ID")}</p></div></div>
          <div className="stat-grid shift-stats">
            <article className="stat-card"><div><span>Tunai masuk</span><strong>Rp {cashIn.toLocaleString("id-ID")}</strong></div></article>
            <article className="stat-card"><div><span>Refund tunai</span><strong>Rp {cashRefund.toLocaleString("id-ID")}</strong></div></article>
            <article className="stat-card"><div><span>Kas seharusnya</span><strong>Rp {Number(expectedCash).toLocaleString("id-ID")}</strong></div></article>
            <article className="stat-card"><div><span>Total EDC</span><strong>Rp {edcTotal.toLocaleString("id-ID")}</strong></div></article>
          </div>
          <form action={closeShiftAction} className="form-stack">
            <input type="hidden" name="shift_id" value={String(openShift.id)} />
            <label>Kas dihitung<input type="number" name="counted_cash" min="0" required /></label>
            <label>Catatan selisih (wajib bila kas fisik berbeda)<input name="difference_note" /></label>
            <button className="button button-primary" type="submit">Tutup shift</button>
          </form>
        </section>
      ) : (
        <section className="panel narrow-panel">
          <div className="panel-heading"><div><h2>Buka shift</h2><p>Catat kas awal sebelum melayani tamu</p></div></div>
          <form action={openShiftAction} className="form-stack">
            <label>Kas awal<input type="number" name="opening_cash" min="0" defaultValue="0" required /></label>
            <button className="button button-primary" type="submit">Buka shift</button>
          </form>
        </section>
      )}
    </AppShell>
  );
}
