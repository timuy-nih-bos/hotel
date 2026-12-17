import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";

export type SessionUser = {
  id: number;
  username: string;
  fullName: string;
  role: "admin" | "receptionist" | "manager";
  mustChangePassword: boolean;
};

const cookieName = "simhotel_session";
const secret = process.env.SESSION_SECRET ?? "simhotel-local-development-secret";

function sign(value: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export async function createSession(user: SessionUser) {
  const payload = Buffer.from(JSON.stringify(user)).toString("base64url");
  const signed = `${payload}.${sign(payload)}`;
  const cookieStore = await cookies();
  cookieStore.set(cookieName, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(cookieName);
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const value = cookieStore.get(cookieName)?.value;
  if (!value) return null;

  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = sign(payload);
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const user = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as SessionUser;
    const [rows] = await db.query(
      "SELECT id, username, full_name, role, is_active, must_change_password FROM users WHERE id = ? LIMIT 1",
      [user.id],
    );
    const fresh = (rows as Array<Record<string, unknown>>)[0];
    if (!fresh || Number(fresh.is_active) !== 1) return null;
    return {
      id: Number(fresh.id),
      username: String(fresh.username),
      fullName: String(fresh.full_name),
      role: fresh.role as SessionUser["role"],
      mustChangePassword: Number(fresh.must_change_password) === 1,
    };
  } catch {
    return null;
  }
}
