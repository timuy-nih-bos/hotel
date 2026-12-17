import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { updateProfileAction } from "../actions";

export default async function ProfilePage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  const [rows] = await db.query("SELECT name, address, phone, invoice_footer, checkin_time, checkout_time, weekend_days, cancel_refund_percent, noshow_refund_percent FROM hotel_profile WHERE id = 1");
  const profile = (rows as Array<Record<string, unknown>>)[0] ?? {};

  return (
    <AppShell user={user} title="Profil hotel" active="profile">
      <section className="panel form-panel narrow-panel">
        <div className="panel-heading"><div><h2>Data hotel</h2><p>Kelola identitas dan informasi pada aplikasi</p></div></div>
        <form action={updateProfileAction} className="form-stack" encType="multipart/form-data">
          <label>Nama hotel<input name="name" defaultValue={String(profile.name ?? "")} required /></label>
          <label>Alamat<textarea name="address" defaultValue={String(profile.address ?? "")} required /></label>
          <label>Telepon<input name="phone" defaultValue={String(profile.phone ?? "")} /></label>
          <label>Keterangan invoice<textarea name="invoice_footer" defaultValue={String(profile.invoice_footer ?? "")} /></label>
          <fieldset>
            <legend>Hari weekend</legend>
            <div className="weekday-options">
              {[
                ["1", "Senin"], ["2", "Selasa"], ["3", "Rabu"], ["4", "Kamis"],
                ["5", "Jumat"], ["6", "Sabtu"], ["7", "Minggu"],
              ].map(([value, label]) => (
                <label className="check-option" key={value}>
                  <input type="checkbox" name="weekend_days" value={value} defaultChecked={String(profile.weekend_days ?? "5,6").split(",").includes(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label>Persen refund pembatalan (0-100)<input type="number" name="cancel_refund_percent" min="0" max="100" defaultValue={String(profile.cancel_refund_percent ?? 80)} required /></label>
          <label>Persen refund no-show (0-100)<input type="number" name="noshow_refund_percent" min="0" max="100" defaultValue={String(profile.noshow_refund_percent ?? 0)} required /></label>
          <label>Logo PNG/JPG (maks. 1 MB)<input type="file" name="logo" accept="image/png,image/jpeg" /></label>
          <button className="button button-primary" type="submit">Simpan profil</button>
        </form>
      </section>
    </AppShell>
  );
}
