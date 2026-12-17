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

  return (
    <AppShell user={user} title="Shift & kas" active="shift">
      {openShift ? (
        <section className="panel narrow-panel">
          <div className="panel-heading"><div><h2>Shift terbuka</h2><p>Dibuka pada {String(openShift.opened_at)} dengan kas awal Rp {Number(openShift.opening_cash).toLocaleString("id-ID")}</p></div></div>
          <form action={closeShiftAction} className="form-stack">
            <input type="hidden" name="shift_id" value={String(openShift.id)} />
            <label>Kas dihitung<input type="number" name="counted_cash" min="0" required /></label>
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
