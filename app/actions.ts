"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { clearSession, createSession, getSession } from "@/lib/auth";

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const [rows] = await db.query(
    "SELECT id, username, full_name, role, password_hash, is_active, locked_until FROM users WHERE username = ? LIMIT 1",
    [username],
  );
  const user = (rows as Array<Record<string, unknown>>)[0];

  if (!user || Number(user.is_active) !== 1) {
    redirect("/login?error=invalid");
  }
  if (user.locked_until && new Date(String(user.locked_until)).getTime() > Date.now()) {
    redirect("/login?error=locked");
  }
  if (!bcrypt.compareSync(password, String(user.password_hash))) {
    await db.query(
      "UPDATE users SET failed_login_count = failed_login_count + 1 WHERE id = ?",
      [user.id],
    );
    redirect("/login?error=invalid");
  }

  await db.query(
    "UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = NOW() WHERE id = ?",
    [user.id],
  );
  await createSession({
    id: Number(user.id),
    username: String(user.username),
    fullName: String(user.full_name),
    role: user.role as "admin" | "receptionist" | "manager",
  });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}

export async function updateRoomStatusAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") {
    redirect("/login");
  }

  const roomId = Number(formData.get("room_id"));
  const target = String(formData.get("status"));
  if (!Number.isInteger(roomId) || !["available", "dirty"].includes(target)) {
    redirect("/rooms");
  }

  await db.query("UPDATE rooms SET status = ? WHERE id = ? AND is_active = 1", [
    target,
    roomId,
  ]);
  revalidatePath("/rooms");
  redirect("/rooms");
}
