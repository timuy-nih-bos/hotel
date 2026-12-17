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

export async function createUserAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const username = String(formData.get("username") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const role = String(formData.get("role") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!username || !fullName || !["admin", "receptionist", "manager"].includes(role) || password.length < 8) {
    redirect("/users?error=invalid");
  }
  await db.query(
    "INSERT INTO users (username, full_name, role, password_hash, must_change_password) VALUES (?, ?, ?, ?, 1)",
    [username, fullName, role, bcrypt.hashSync(password, 10)],
  );
  revalidatePath("/users");
  redirect("/users");
}

export async function toggleUserAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const userId = Number(formData.get("user_id"));
  const active = Number(formData.get("active")) === 1 ? 0 : 1;
  if (!Number.isInteger(userId) || userId === user.id) redirect("/users");
  await db.query("UPDATE users SET is_active = ? WHERE id = ?", [active, userId]);
  revalidatePath("/users");
  redirect("/users");
}

export async function updateProfileAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  await db.query(
    "UPDATE hotel_profile SET name = ?, address = ?, phone = ?, invoice_footer = ? WHERE id = 1",
    [
      String(formData.get("name") ?? "").trim(),
      String(formData.get("address") ?? "").trim(),
      String(formData.get("phone") ?? "").trim(),
      String(formData.get("invoice_footer") ?? "").trim(),
    ],
  );
  revalidatePath("/profile");
  redirect("/profile");
}

export async function openShiftAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const openingCash = Number(formData.get("opening_cash"));
  if (!Number.isFinite(openingCash) || openingCash < 0) redirect("/shift");
  await db.query(
    "INSERT INTO shifts (user_id, status, opened_at, opening_cash) SELECT ?, 'open', NOW(), ? WHERE NOT EXISTS (SELECT 1 FROM shifts WHERE user_id = ? AND status = 'open')",
    [user.id, openingCash, user.id],
  );
  revalidatePath("/shift");
  redirect("/shift");
}

export async function closeShiftAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const shiftId = Number(formData.get("shift_id"));
  const countedCash = Number(formData.get("counted_cash"));
  if (!Number.isInteger(shiftId) || !Number.isFinite(countedCash) || countedCash < 0) redirect("/shift");
  await db.query(
    "UPDATE shifts SET status = 'closed', closed_at = NOW(), counted_cash = ? WHERE id = ? AND user_id = ? AND status = 'open'",
    [countedCash, shiftId, user.id],
  );
  revalidatePath("/shift");
  redirect("/shift");
}

export async function updateRateAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "manager") redirect("/dashboard");
  const roomTypeId = Number(formData.get("room_type_id"));
  const baseRate = Number(formData.get("base_rate"));
  if (!Number.isInteger(roomTypeId) || !Number.isFinite(baseRate) || baseRate < 0) redirect("/rates");
  await db.query("UPDATE room_types SET base_rate = ? WHERE id = ?", [baseRate, roomTypeId]);
  revalidatePath("/rates");
  redirect("/rates");
}
