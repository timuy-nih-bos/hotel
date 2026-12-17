import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { updateProfileAction } from "../actions";

export default async function ProfilePage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  const [rows] = await db.query("SELECT name, address, phone, invoice_footer FROM hotel_profile WHERE id = 1");
  const profile = (rows as Array<Record<string, unknown>>)[0] ?? {};

  return (
    <AppShell user={user} title="Profil hotel" active="profile">
      <section className="panel form-panel narrow-panel">
        <div className="panel-heading"><div><h2>Data hotel</h2><p>Kelola identitas dan informasi pada aplikasi</p></div></div>
        <form action={updateProfileAction} className="form-stack">
          <label>Nama hotel<input name="name" defaultValue={String(profile.name ?? "")} required /></label>
          <label>Alamat<textarea name="address" defaultValue={String(profile.address ?? "")} required /></label>
          <label>Telepon<input name="phone" defaultValue={String(profile.phone ?? "")} /></label>
          <label>Keterangan invoice<textarea name="invoice_footer" defaultValue={String(profile.invoice_footer ?? "")} /></label>
          <button className="button button-primary" type="submit">Simpan profil</button>
        </form>
      </section>
    </AppShell>
  );
}
