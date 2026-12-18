import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../../components/AppShell";
import { createReservationAction } from "../../actions";
import ReservationRoomSelection from "./ReservationRoomSelection";

export default async function NewReservationPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "receptionist") redirect("/dashboard");
  const { error } = await searchParams;
  const [typeRows] = await db.query(
    "SELECT id,name,base_rate FROM room_types WHERE is_active=1 ORDER BY name",
  );
  const [shiftRows] = await db.query(
    "SELECT id FROM shifts WHERE user_id=? AND status='open' LIMIT 1",
    [user.id],
  );
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");

  return (
    <AppShell user={user} title="Reservasi baru" active="reservations">
      {error && <div className="notice notice-error">{decodeURIComponent(error)}</div>}
      <section className="panel">
        <form action={createReservationAction} className="form-stack" data-reservation-form>
          <div className="form-grid">
            <label>Nama tamu<input name="full_name" required /></label>
            <label>Nomor telepon<input name="phone" required /></label>
            <label className="span-2">Alamat<textarea name="address" required /></label>
          </div>
          <ReservationRoomSelection
            types={(typeRows as Array<{ id: number; name: string }>).map((type) => ({
              id: Number(type.id),
              name: String(type.name),
            }))}
            today={today}
          />

          <label>Catatan<textarea name="notes" /></label>
          <fieldset>
            <legend>Deposit (opsional)</legend>
            {(shiftRows as Array<unknown>).length === 0 && (
              <div className="notice notice-error">Buka shift sebelum menerima deposit.</div>
            )}
            <div className="form-grid">
              <label>Nominal deposit<input type="number" name="deposit" min="0" defaultValue="0" /></label>
              <label>Metode
                <select name="deposit_method">
                  <option value="cash">Tunai</option>
                  <option value="edc">EDC</option>
                </select>
              </label>
              <label>Uang diterima (tunai)<input type="number" name="deposit_cash_tendered" min="0" /></label>
              <label>Nomor approval EDC<input name="deposit_approval" /></label>
              <label>4 digit kartu EDC<input name="deposit_card_last4" maxLength={4} pattern="[0-9]{0,4}" /></label>
            </div>
          </fieldset>
          <button className="button button-primary" type="submit">Simpan reservasi</button>
        </form>
      </section>
    </AppShell>
  );
}
