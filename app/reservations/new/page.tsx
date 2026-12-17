import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../../components/AppShell";
import { createReservationAction } from "../../actions";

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
  const [roomRows] = await db.query(
    "SELECT r.id,r.room_number,r.room_type_id,rt.name AS type_name FROM rooms r JOIN room_types rt ON rt.id=r.room_type_id WHERE r.is_active=1 AND r.status='available' ORDER BY r.room_number",
  );
  const [shiftRows] = await db.query(
    "SELECT id FROM shifts WHERE user_id=? AND status='open' LIMIT 1",
    [user.id],
  );

  return (
    <AppShell user={user} title="Reservasi baru" active="reservations">
      {error && <div className="notice notice-error">{decodeURIComponent(error)}</div>}
      <section className="panel">
        <form action={createReservationAction} className="form-stack" data-reservation-form>
          <div className="form-grid">
            <label>Nama tamu<input name="full_name" required /></label>
            <label>Nomor telepon<input name="phone" required /></label>
            <label className="span-2">Alamat<textarea name="address" required /></label>
            <label>Sumber
              <select name="source" data-source>
                <option value="walk_in">Walk-in</option>
                <option value="phone">Telepon</option>
              </select>
            </label>
            <label>Jumlah tamu<input type="number" name="guest_count" min="1" defaultValue="1" required /></label>
            <label data-arrival-wrap>Tanggal datang<input type="date" name="arrival_date" /></label>
            <label>Tanggal pergi<input type="date" name="departure_date" required /></label>
          </div>

          <div data-walkin-room>
            <label>Kamar tersedia
              <select name="room_id" data-room-id>
                <option value="">Pilih kamar</option>
                {(roomRows as Array<Record<string, unknown>>).map((room) => (
                  <option key={String(room.id)} value={String(room.id)}>
                    Kamar {String(room.room_number)} - {String(room.type_name)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <fieldset data-phone-lines>
            <legend>Tipe kamar × jumlah (telepon/multi-kamar)</legend>
            {(typeRows as Array<Record<string, unknown>>).map((type) => {
              const available = (roomRows as Array<Record<string, unknown>>).filter((room) => Number(room.room_type_id) === Number(type.id)).length;
              return (
                <div className="form-grid" key={String(type.id)}>
                  <label>
                    Tipe kamar
                    <input name="room_type_id" value={String(type.id)} readOnly />
                  </label>
                  <label>
                    Jumlah — tersedia saat ini: {available}
                    <input type="number" name="quantity" min="0" max="10" defaultValue="0" />
                  </label>
                </div>
              );
            })}
          </fieldset>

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
      <script dangerouslySetInnerHTML={{ __html: `
        document.addEventListener('DOMContentLoaded', function(){var form=document.querySelector('[data-reservation-form]');if(!form)return;var source=form.querySelector('[data-source]');var arrival=form.querySelector('[data-arrival-wrap]');var walk=form.querySelector('[data-walkin-room]');var phone=form.querySelector('[data-phone-lines]');function sync(){var w=source.value==='walk_in';arrival.hidden=w;walk.hidden=!w;phone.hidden=w;form.querySelector('[name=arrival_date]').required=!w;form.querySelector('[name=room_id]').required=w;}source.addEventListener('change',sync);sync();}` }} />
    </AppShell>
  );
}
