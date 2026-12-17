import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { AppShell } from "../components/AppShell";
import { createUserAction, toggleUserAction } from "../actions";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/dashboard");
  const { error } = await searchParams;
  const [rows] = await db.query(
    "SELECT id, username, full_name, role, is_active, last_login_at FROM users ORDER BY id",
  );

  return (
    <AppShell user={user} title="Pengguna" active="users">
      {error === "invalid" && <div className="notice notice-error">Data pengguna tidak valid atau password kurang dari 8 karakter.</div>}
      <section className="panel form-panel">
        <div className="panel-heading"><div><h2>Tambah pengguna</h2><p>Buat akun untuk administrator, resepsionis, atau manajer</p></div></div>
        <form action={createUserAction} className="form-grid">
          <label>Username<input name="username" required /></label>
          <label>Nama lengkap<input name="full_name" required /></label>
          <label>Role
            <select name="role" required>
              <option value="admin">Administrator</option>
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
                      <form action={toggleUserAction}>
                        <input type="hidden" name="user_id" value={String(row.id)} />
                        <input type="hidden" name="active" value={String(row.is_active)} />
                        <button className="button button-small button-light" type="submit">
                          {Number(row.is_active) === 1 ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      </form>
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
