import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { changePasswordAction } from "../actions";

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  const { error } = await searchParams;

  return (
    <main className="login-main">
      <section className="login-card">
        {error === "invalid" && (
          <div className="notice notice-error">
            Kata sandi minimal 8 karakter, mengandung huruf dan angka, serta kedua kolom harus sama.
          </div>
        )}
        <h1>Ganti kata sandi</h1>
        <p>Untuk melanjutkan, buat kata sandi baru yang memenuhi aturan keamanan.</p>
        <form action={changePasswordAction} className="form-stack">
          <label>
            Kata sandi baru
            <input type="password" name="password" minLength={8} required />
          </label>
          <label>
            Ulangi kata sandi
            <input type="password" name="confirmation" minLength={8} required />
          </label>
          <button className="button button-primary button-wide" type="submit">
            Simpan kata sandi
          </button>
        </form>
      </section>
    </main>
  );
}
