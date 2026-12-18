import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../../components/AppShell";
import {
  cancelReservationAction,
  checkInReservationAction,
  editReservationAction,
  checkoutReservationAction,
  addPaymentAction,
  addChargeAction,
  voidChargeAction,
  voidPaymentAction,
  moveReservationRoomAction,
  extendReservationAction,
} from "../../actions";

function rupiah(value: number) {
  return `Rp ${Number(value).toLocaleString("id-ID")}`;
}

export default async function ReservationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "receptionist") redirect("/dashboard");
  const { id } = await params;
  const { error, success } = await searchParams;
  const reservationId = Number(id);
  if (!Number.isInteger(reservationId)) notFound();

  const [identityColumns] = await db.query(
    "SHOW COLUMNS FROM guests LIKE 'identity_number'",
  );
  const hasIdentityNumber = (identityColumns as Array<unknown>).length > 0;
  const [reservationRows] = await db.query(
    `SELECT r.*, g.full_name,g.phone,g.address${hasIdentityNumber ? ",g.identity_number" : ""},
            u.full_name AS created_name
     FROM reservations r JOIN guests g ON g.id=r.guest_id
     LEFT JOIN users u ON u.id=r.created_by WHERE r.id=?`,
    [reservationId],
  );
  const reservation = (reservationRows as Array<Record<string, unknown>>)[0];
  if (!reservation) notFound();

  const [roomRows] = await db.query(
    `SELECT rr.id,rr.room_id,rr.room_type_id,rt.name AS type_name,r.room_number
     FROM reservation_rooms rr JOIN room_types rt ON rt.id=rr.room_type_id
     LEFT JOIN rooms r ON r.id=rr.room_id WHERE rr.reservation_id=? ORDER BY rr.id`,
    [reservationId],
  );
  const [roomTypeRows] = await db.query(
    "SELECT id,name FROM room_types WHERE is_active=1 ORDER BY name",
  );
  const [nightRows] = await db.query(
    `SELECT sn.night_date,sn.rate,sn.rate_basis,r.room_number
     FROM stay_nights sn JOIN rooms r ON r.id=sn.room_id
     JOIN reservation_rooms rr ON rr.id=sn.reservation_room_id
     WHERE rr.reservation_id=? ORDER BY sn.night_date,r.room_number`,
    [reservationId],
  );
  const [chargeRows] = await db.query(
    "SELECT id,description,qty,unit_price,amount,is_voided FROM charges WHERE reservation_id=? ORDER BY id",
    [reservationId],
  );
  const [paymentRows] = await db.query(
    "SELECT id,payment_no,payment_type,method,amount,is_voided,note,edc_approval_code FROM payments WHERE reservation_id=? ORDER BY id",
    [reservationId],
  );
  const [serviceRows] = await db.query(
    "SELECT id,name,category,price,is_open_price FROM services WHERE is_active=1 ORDER BY name",
  );
  const [openShiftRows] = await db.query(
    "SELECT id FROM shifts WHERE user_id=? AND status='open' LIMIT 1",
    [user.id],
  );
  const [availableRooms] = await db.query(
    "SELECT r.id,r.room_number,r.floor,rt.name AS type_name FROM rooms r JOIN room_types rt ON rt.id=r.room_type_id WHERE r.is_active=1 AND r.status='available' ORDER BY r.floor,r.room_number",
  );

  const roomTotal = (nightRows as Array<{ rate: number }>).reduce((sum, row) => sum + Number(row.rate), 0);
  const chargeTotal = (chargeRows as Array<{ amount: number; is_voided: number }>).reduce(
    (sum, row) => row.is_voided ? sum : sum + Number(row.amount), 0,
  );
  const paymentTotal = (paymentRows as Array<{ amount: number; is_voided: number; payment_type: string }>).reduce(
    (sum, row) => {
      if (row.is_voided) return sum;
      if (row.payment_type === "refund") return sum - Number(row.amount);
      return sum + Number(row.amount);
    },
    0,
  );
  const balance = roomTotal + chargeTotal - paymentTotal;

  return (
    <AppShell user={user} title={`Folio ${String(reservation.reservation_no)}`} active="reservations">
      {error && <div className="notice notice-error">{decodeURIComponent(error)}</div>}
      {success === "edit" && <div className="notice notice-success">Reservasi berhasil diperbarui.</div>}
      <section className="panel">
        <div className="panel-heading">
          <div><h2>{String(reservation.full_name)}</h2><p>{String(reservation.phone)} · {String(reservation.address)}</p></div>
          <div className="page-actions">
            <span className={`status-label status-${String(reservation.status)}`}>{String(reservation.status)}</span>
            {reservation.status === "checked_out" && (
              <span className="status-label status-checked_out">Checkout Selesai</span>
            )}
            {reservation.status === "checked_out" && (
              <a className="button button-light" href={`/api/print/invoice/${reservationId}`} target="_blank" rel="noreferrer">Lihat invoice PNG</a>
            )}
          </div>
        </div>
        <div className="detail-grid">
          <div><span>Kedatangan</span><strong>{String(reservation.arrival_date)}</strong></div>
          <div><span>Keberangkatan</span><strong>{String(reservation.departure_date)}</strong></div>
          <div><span>Jumlah tamu</span><strong>{String(reservation.guest_count)} orang</strong></div>
          <div><span>Sumber</span><strong>{reservation.source === "walk_in" ? "Walk-in" : "Telepon"}</strong></div>
        </div>
      </section>

      <div className="two-column">
        <section className="panel">
          <div className="panel-heading"><div><h2>Kamar reservasi</h2></div></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Tipe</th><th>Kamar</th></tr></thead>
              <tbody>
                {(roomRows as Array<Record<string, unknown>>).map((room) => (
                  <tr key={String(room.id)}>
                    <td>{String(room.type_name)}</td>
                    <td>{room.room_number ? String(room.room_number) : "Belum dipilih"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><h2>Saldo folio</h2></div></div>
          <div className="totals-list">
            <div><span>Kamar</span><strong>{rupiah(roomTotal)}</strong></div>
            <div><span>Extra charge</span><strong>{rupiah(chargeTotal)}</strong></div>
            <div><span>Deposit/pembayaran/refund</span><strong>{rupiah(paymentTotal)}</strong></div>
            <div className="total-emphasis"><span>Saldo</span><strong>{rupiah(balance)}</strong></div>
          </div>
        </section>
      </div>

      {reservation.status === "booked" && (
        <section className="panel">
          <div className="panel-heading"><div><h2>Aksi reservasi</h2></div></div>
          <form action={checkInReservationAction} className="form-stack">
            <input type="hidden" name="reservation_id" value={reservationId} />
            {(roomRows as Array<Record<string, unknown>>).map((room) => (
              <label key={String(room.id)}>Kamar untuk {String(room.type_name)}
                <input name={`room_${String(room.id)}`} placeholder="Masukkan nomor kamar" required />
              </label>
            ))}
            <button className="button button-primary" type="submit">Check-in</button>
          </form>
          <form action={cancelReservationAction} className="form-stack" data-confirm="Batalkan reservasi ini?">
            <input type="hidden" name="reservation_id" value={reservationId} />
            <label>Alasan pembatalan<input name="reason" required /></label>
            <label>Metode refund
              <select name="method"><option value="cash">Tunai</option><option value="edc">EDC</option></select>
            </label>
            <button className="button button-danger" type="submit">Batalkan reservasi</button>
          </form>
        </section>
      )}

      {reservation.status === "checked_in" && (
        <>
          <section className="panel">
            <div className="panel-heading">
              <div><h2>Edit Reservasi</h2><p>Data dapat diperbarui selama tamu masih menginap</p></div>
            </div>
            <form action={editReservationAction} className="form-stack" data-confirm="Simpan perubahan reservasi ini?">
              <input type="hidden" name="reservation_id" value={reservationId} />
              <div className="form-grid">
                <label>Nama pelanggan<input name="full_name" defaultValue={String(reservation.full_name)} required /></label>
                <label>Nomor identitas<input name="identity_number" defaultValue={String(reservation.identity_number ?? "")} /></label>
                <label>Nomor telepon<input name="phone" defaultValue={String(reservation.phone)} required /></label>
                <label>Alamat<textarea name="address" defaultValue={String(reservation.address)} required /></label>
                <label>Jumlah tamu<input type="number" name="guest_count" min="1" defaultValue={String(reservation.guest_count)} required /></label>
                <label>Tanggal check-in<input type="date" name="arrival_date" defaultValue={String(reservation.arrival_date)} required /></label>
                <label>Tanggal check-out<input type="date" name="departure_date" defaultValue={String(reservation.departure_date)} required /></label>
                <label>Tipe kamar
                      <select
                        name="room_type_id"
                        defaultValue={String((roomRows as Array<{ room_type_id: number }>)[0]?.room_type_id ?? "")}
                        required
                      >
                    {(roomTypeRows as Array<{ id: number; name: string }>).map((type) => (
                          <option key={type.id} value={type.id}>{type.name}</option>
                    ))}
                  </select>
                </label>
                <label>Jumlah kamar
                  <input type="number" name="room_quantity" min="1" max="10" defaultValue={String((roomRows as Array<unknown>).length)} required />
                </label>
                <label className="span-2">Catatan<textarea name="notes" defaultValue={String(reservation.notes ?? "")} /></label>
              </div>
              <button className="button button-primary" type="submit">Simpan perubahan</button>
            </form>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>Pindah kamar</h2><p>Malam lampau tidak berubah</p></div></div>
            {(roomRows as Array<Record<string, unknown>>).map((room) => (
              <form action={moveReservationRoomAction} className="form-grid" key={`move${String(room.id)}`} data-confirm="Pindah kamar reservasi ini?">
                <input type="hidden" name="reservation_id" value={reservationId} />
                <input type="hidden" name="reservation_room_id" value={String(room.id)} />
                <label>Kamar asal<input value={room.room_number ? String(room.room_number) : "Belum dipilih"} readOnly /></label>
                <label>Kamar tujuan
                  <select name="room_number" required>
                    <option value="">Pilih kamar tersedia</option>
                    {(availableRooms as Array<Record<string, unknown>>).map((available) => (
                      <option key={String(available.id)} value={String(available.room_number)}>
                        {String(available.room_number)} - {String(available.type_name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="span-2">Alasan<input name="reason" required /></label>
                <button className="button button-light" type="submit">Pindahkan kamar</button>
              </form>
            ))}
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h2>Perpanjang menginap</h2></div></div>
            <form action={extendReservationAction} className="form-grid" data-confirm="Perpanjang tanggal keberangkatan?">
              <input type="hidden" name="reservation_id" value={reservationId} />
              <label>Tanggal keberangkatan lama<input value={String(reservation.departure_date)} readOnly /></label>
              <label>Tanggal keberangkatan baru<input type="date" name="departure_date" min={String(reservation.departure_date)} required /></label>
              <button className="button button-primary" type="submit">Perpanjang</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h2>Extra charge</h2></div></div>
            <form action={addChargeAction} className="form-grid">
              <input type="hidden" name="reservation_id" value={reservationId} />
              <label>Layanan
                <select name="service_id">
                  {(serviceRows as Array<Record<string, unknown>>).map((service) => (
                    <option key={String(service.id)} value={String(service.id)}>
                      {String(service.name)} - {rupiah(Number(service.price))}
                    </option>
                  ))}
                </select>
              </label>
              <label>Jumlah<input type="number" name="qty" min="1" defaultValue="1" /></label>
              <label>Nominal khusus (hanya denda)<input type="number" name="open_price" min="1" /></label>
              <label>Keterangan<input name="description" /></label>
              <button className="button button-primary" type="submit">Tambah charge</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h2>Pembayaran</h2></div></div>
            {(openShiftRows as Array<unknown>).length === 0 && <div className="notice notice-error">Butuh shift terbuka.</div>}
            <form action={addPaymentAction} className="form-grid">
              <input type="hidden" name="reservation_id" value={reservationId} />
              <label>Jenis
                <select name="payment_type"><option value="deposit">Deposit</option><option value="payment">Pembayaran</option></select>
              </label>
              <label>Metode
                <select name="method"><option value="cash">Tunai</option><option value="edc">EDC</option></select>
              </label>
              <label>Nominal<input type="number" name="amount" min="1" required /></label>
              <label>Approval EDC<input name="edc_approval_code" /></label>
              <button className="button button-primary" type="submit">Tambah pembayaran</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h2>Check-out</h2></div></div>
            <form action={checkoutReservationAction} className="form-stack" data-confirm="Selesaikan check-out reservasi ini?">
              <input type="hidden" name="reservation_id" value={reservationId} />
              <button className="button button-primary" type="submit" disabled={balance !== 0}>Selesaikan check-out</button>
              {balance !== 0 && <small className="muted">Saldo harus Rp 0 sebelum check-out.</small>}
            </form>
          </section>
        </>
      )}

      <section className="panel">
        <div className="panel-heading"><div><h2>Riwayat transaksi</h2></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Jenis</th><th>Deskripsi</th><th>Jumlah</th><th>Aksi</th></tr></thead>
            <tbody>
              {(chargeRows as Array<Record<string, unknown>>).map((row) => (
                <tr key={`c${String(row.id)}`} className={row.is_voided ? "row-voided" : ""}>
                  <td>Charge</td><td>{String(row.description)}</td><td>{rupiah(Number(row.amount))}</td>
                  <td>{row.is_voided ? "Di-void" : reservation.status === "checked_in" && (
                    <form action={voidChargeAction}><input type="hidden" name="charge_id" value={String(row.id)} /><input name="reason" placeholder="Alasan min. 5 karakter" required /><button className="button button-small button-danger">Void</button></form>
                  )}</td>
                </tr>
              ))}
              {(paymentRows as Array<Record<string, unknown>>).map((row) => (
                <tr key={`p${String(row.id)}`} className={row.is_voided ? "row-voided" : ""}>
                  <td>{String(row.payment_type)}</td><td>{String(row.payment_no)} · {String(row.method)}</td><td>{rupiah(Number(row.amount))}</td>
                  <td><a className="text-link" href={`/api/print/receipt/${String(row.id)}`} target="_blank" rel="noreferrer">Struk PNG</a>{row.is_voided ? " · Di-void" : reservation.status === "checked_in" ? (
                    <form action={voidPaymentAction}><input type="hidden" name="payment_id" value={String(row.id)} /><input name="reason" placeholder="Alasan min. 5 karakter" required /><button className="button button-small button-danger">Void</button></form>
                  ) : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
