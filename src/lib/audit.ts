import { db } from "./db";

type AuditInput = {
  userId?: number | null;
  username?: string | null;
  role?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: number | string | null;
  description?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
};

export async function auditLog(input: AuditInput, ipAddress = "127.0.0.1") {
  await db.query(
    `INSERT INTO audit_logs
       (user_id, username, user_role, action, entity_type, entity_id, description, old_values, new_values, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.userId ?? null,
      input.username ?? null,
      input.role ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId == null ? null : String(input.entityId),
      input.description ?? null,
      input.oldValues == null ? null : JSON.stringify(input.oldValues),
      input.newValues == null ? null : JSON.stringify(input.newValues),
      ipAddress,
    ],
  );
}
