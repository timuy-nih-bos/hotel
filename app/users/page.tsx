import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { createUserAction, toggleUserAction, editUserAction, resetPasswordAction } from "../actions";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  const { error, reset } = await searchParams;
  const [rows] = await db.query(
    "SELECT id, username, full_name, role, is_active, last_login_at FROM users ORDER BY id",
  );

  return (
    <AppShell user={user} title="Pengguna" active="users">
      {error === "invalid" && <div className="notice notice-error">Data pengguna tidak valid atau password kurang dari 8 karakter.</div>}
      {error === "open_shift" && <div className="notice notice-error">Pengguna yang memiliki shift terbuka tidak dapat diubah atau dinonaktifkan.</div>}
      {reset && <div className="notice notice-success">Password sementara: <strong className="mono">{decodeURIComponent(reset)}</strong>. Tampilkan sekali kepada pengguna.</div>}
      <section className="panel form-panel">
        <div className="panel-heading"><div><h2>Tambah pengguna</h2><p>Buat akun untuk administrator, resepsionis, atau manajer</p></div></div>
        <form action={createUserAction} className="form-grid">
          <label>Username<input name="username" required /></label>
          <label>Nama lengkap<input name="full_name" required /></label>
          <label>Role
            <select name="role" required>
              <option value="receptionist">Resepsionis</option>
              <option value="manager">Manajer</option>
            </select>
          </label>
          <label>Password awal<input type="password" name="password" minLength={8} required /></label>
          <div className="span-2"><button className="button button-primary" type="submit">Tambah pengguna</button></div>
        </form>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Daftar pengguna</h2><p>Kelola status akses akun</p></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Username</th><th>Nama</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {(rows as Array<Record<string, unknown>>).map((row) => (
                <tr key={String(row.id)}>
                  <td className="mono">{String(row.username)}</td>
                  <td><strong>{String(row.full_name)}</strong></td>
                  <td>{String(row.role)}</td>
                  <td>{Number(row.is_active) === 1 ? "Aktif" : "Nonaktif"}</td>
                  <td>
                    {Number(row.id) !== user.id && (
                      <>
                      <form action={editUserAction} className="user-edit-form">
                        <input type="hidden" name="user_id" value={String(row.id)} />
                        <input name="full_name" defaultValue={String(row.full_name)} required />
                        <select name="role" defaultValue={String(row.role)}>
                          <option value="receptionist">Resepsionis</option>
                          <option value="manager">Manajer</option>
                        </select>
                        <button className="button button-small button-light" type="submit">Simpan</button>
                      </form>
                      <form action={resetPasswordAction}>
                        <input type="hidden" name="user_id" value={String(row.id)} />
                        <button className="button button-small button-light" type="submit">Reset password</button>
                      </form>
                      <form action={toggleUserAction}>
                        <input type="hidden" name="user_id" value={String(row.id)} />
                        <input type="hidden" name="active" value={String(row.is_active)} />
                        <button className="button button-small button-light" type="submit">
                          {Number(row.is_active) === 1 ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      </form>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
