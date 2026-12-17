import { loginAction } from "../actions";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSession();
  if (user) redirect(user.mustChangePassword ? "/change-password" : "/dashboard");
  const { error } = await searchParams;

  return (
    <main className="login-main">
      <section className="login-card">
        {error && (
          <div className="notice notice-error">
            {error === "locked"
              ? "Akun sementara dikunci. Coba lagi beberapa menit kemudian."
              : "Username atau password salah."}
          </div>
        )}
        <div className="brand-mark brand-mark-large">S</div>
        <span className="eyebrow">HOTEL NUSANTARA</span>
        <h1>Selamat datang</h1>
        <p>Masuk ke sistem operasional hotel.</p>
        <form action={loginAction} className="form-stack">
          <label>
            Username
            <input name="username" autoComplete="username" required autoFocus />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button className="button button-primary button-wide" type="submit">
            Masuk ke SIMHOTEL
          </button>
        </form>
        <p className="muted small">
          Aplikasi operasional lokal - Tidak memerlukan koneksi internet
        </p>
      </section>
    </main>
  );
}
