"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { clearSession, createSession, getSession } from "@/lib/auth";
import { auditLog } from "@/lib/audit";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { calculateStay } from "@/lib/rates";

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const [rows] = await db.query(
    "SELECT id, username, full_name, role, password_hash, is_active, locked_until FROM users WHERE username = ? LIMIT 1",
    [username],
  );
  const user = (rows as Array<Record<string, unknown>>)[0];

  if (!user || Number(user.is_active) !== 1) {
    await auditLog({ action: "LOGIN_FAILED", entityType: "user", description: "Percobaan login gagal." });
    redirect("/login?error=invalid");
  }
  if (user.locked_until && new Date(String(user.locked_until)).getTime() > Date.now()) {
    await auditLog({ action: "LOGIN_FAILED", userId: Number(user.id), username: String(user.username), role: String(user.role), entityType: "user", entityId: Number(user.id), description: "Akun terkunci." });
    redirect("/login?error=locked");
  }
  if (!bcrypt.compareSync(password, String(user.password_hash))) {
    const failedCount = Number(user.failed_login_count) + 1;
    const shouldLock = failedCount >= 5;
    const lockedUntil = shouldLock
      ? new Date(Date.now() + 5 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ")
      : null;
    await db.query(
      "UPDATE users SET failed_login_count = ?, locked_until = ? WHERE id = ?",
      [shouldLock ? 5 : failedCount, lockedUntil, user.id],
    );
    await auditLog({ action: "LOGIN_FAILED", userId: Number(user.id), username: String(user.username), role: String(user.role), entityType: "user", entityId: Number(user.id), description: shouldLock ? "Akun dikunci selama 5 menit." : "Kata sandi salah." });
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
    mustChangePassword: Number(user.must_change_password) === 1,
  });
  await auditLog({ action: "LOGIN_SUCCESS", userId: Number(user.id), username: String(user.username), role: String(user.role), entityType: "user", entityId: Number(user.id), description: "Login berhasil." });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function logoutAction() {
  const user = await getSession();
  if (user?.role === "receptionist") {
    const [openRows] = await db.query(
      "SELECT id FROM shifts WHERE user_id = ? AND status = 'open' LIMIT 1",
      [user.id],
    );
    if ((openRows as Array<unknown>).length > 0) {
      redirect("/shift?error=open_shift");
    }
  }
  if (user) {
    await auditLog({ action: "LOGOUT", userId: user.id, username: user.username, role: user.role, entityType: "user", entityId: user.id, description: "Logout berhasil." });
  }
  await clearSession();
  redirect("/login");
}

export async function changePasswordAction(formData: FormData) {
  const user = await getSession();
  if (!user) redirect("/login");
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");
  if (
    password.length < 8 ||
    !/[A-Za-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    password !== confirmation
  ) {
    redirect("/change-password?error=invalid");
  }
  await db.query(
    "UPDATE users SET password_hash = ?, must_change_password = 0, failed_login_count = 0, locked_until = NULL WHERE id = ?",
    [bcrypt.hashSync(password, 10), user.id],
  );
  await auditLog({ action: "PASSWORD_CHANGE", userId: user.id, username: user.username, role: user.role, entityType: "user", entityId: user.id, description: "Kata sandi berhasil diganti." });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function createRoomTypeAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const capacity = Number(formData.get("capacity"));
  if (!name || !Number.isInteger(capacity) || capacity < 1 || capacity > 10) redirect("/rooms?error=invalid");
  try {
    await db.query("INSERT INTO room_types (name,description,capacity,base_rate,is_active) VALUES (?,?,?,0,1)", [name,description,capacity]);
  } catch {
    redirect("/rooms?error=duplicate");
  }
  await auditLog({ action:"ROOM_TYPE_CREATE", userId:user.id, username:user.username, role:user.role, entityType:"room_type", description:"Tipe kamar dibuat.", newValues:{ name,description,capacity } });
  revalidatePath("/rooms");
  redirect("/rooms");
}

export async function createRoomAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const roomNumber = String(formData.get("room_number") ?? "").trim();
  const roomTypeId = Number(formData.get("room_type_id"));
  const floor = Number(formData.get("floor"));
  if (!/^[A-Za-z0-9]{1,10}$/.test(roomNumber) || !Number.isInteger(roomTypeId) || !Number.isInteger(floor) || floor < 1) redirect("/rooms?error=invalid");
  const [existing] = await db.query("SELECT id,is_active FROM rooms WHERE room_number=? LIMIT 1", [roomNumber]);
  const oldRoom = (existing as Array<{id:number;is_active:number}>)[0];
  if (oldRoom) redirect(oldRoom.is_active ? "/rooms?error=duplicate" : "/rooms?error=reactivate");
  await db.query("INSERT INTO rooms (room_number,room_type_id,floor,status,is_active) VALUES (?, ?, ?, 'available', 1)", [roomNumber,roomTypeId,floor]);
  await auditLog({ action:"ROOM_CREATE", userId:user.id, username:user.username, role:user.role, entityType:"room", description:"Kamar dibuat.", newValues:{ roomNumber,roomTypeId,floor } });
  revalidatePath("/rooms");
  redirect("/rooms");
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

export async function outOfOrderRoomAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const roomId = Number(formData.get("room_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isInteger(roomId) || reason.length < 1) redirect("/rooms?error=invalid");
  const [rows] = await db.query("SELECT status FROM rooms WHERE id=? AND is_active=1", [roomId]);
  const status = (rows as Array<{status:string}>)[0]?.status;
  if (!status || status === "occupied") redirect("/rooms?error=occupied");
  await db.query("UPDATE rooms SET status='out_of_order',out_of_order_reason=? WHERE id=?", [reason,roomId]);
  await auditLog({ action:"ROOM_OUT_OF_ORDER", userId:user.id, username:user.username, role:user.role, entityType:"room", entityId:roomId, description:"Kamar ditandai perbaikan.", newValues:{ reason } });
  revalidatePath("/rooms");
  redirect("/rooms");
}

export async function restoreRoomAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const roomId = Number(formData.get("room_id"));
  if (!Number.isInteger(roomId)) redirect("/rooms");
  await db.query("UPDATE rooms SET status='dirty',out_of_order_reason=NULL WHERE id=? AND status='out_of_order'", [roomId]);
  await auditLog({ action:"ROOM_RESTORE", userId:user.id, username:user.username, role:user.role, entityType:"room", entityId:roomId, description:"Kamar dipulihkan ke status kotor." });
  revalidatePath("/rooms");
  redirect("/rooms");
}

export async function deactivateRoomAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const roomId = Number(formData.get("room_id"));
  if (!Number.isInteger(roomId)) redirect("/rooms");
  const [rows] = await db.query("SELECT status FROM rooms WHERE id=? AND is_active=1", [roomId]);
  if ((rows as Array<{status:string}>)[0]?.status === "occupied") redirect("/rooms?error=occupied");
  await db.query("UPDATE rooms SET is_active=0 WHERE id=?", [roomId]);
  await auditLog({ action:"ROOM_DEACTIVATE", userId:user.id, username:user.username, role:user.role, entityType:"room", entityId:roomId, description:"Kamar dinonaktifkan." });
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
  if (!/^[a-z0-9._]{3,30}$/.test(username) ||
      !fullName ||
      !["receptionist", "manager"].includes(role) ||
      password.length < 8 ||
      !/[A-Za-z]/.test(password) ||
      !/[0-9]/.test(password)) {
    redirect("/users?error=invalid");
  }
  const [existing] = await db.query("SELECT id FROM users WHERE username = ? LIMIT 1", [username]);
  if ((existing as Array<unknown>).length > 0) redirect("/users?error=invalid");
  await db.query(
    "INSERT INTO users (username, full_name, role, password_hash, must_change_password) VALUES (?, ?, ?, ?, 1)",
    [username, fullName, role, bcrypt.hashSync(password, 10)],
  );
  const [created] = await db.query("SELECT id FROM users WHERE username = ? LIMIT 1", [username]);
  const createdId = (created as Array<{ id: number }>)[0]?.id;
  await auditLog({ action: "USER_CREATE", userId: user.id, username: user.username, role: user.role, entityType: "user", entityId: createdId, description: `Membuat akun ${username}.`, newValues: { username, fullName, role } });
  revalidatePath("/users");
  redirect("/users");
}

export async function editUserAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const userId = Number(formData.get("user_id"));
  const fullName = String(formData.get("full_name") ?? "").trim();
  const role = String(formData.get("role") ?? "");
  if (!Number.isInteger(userId) || !fullName || !["receptionist","manager"].includes(role)) redirect("/users");
  const [openShift] = await db.query("SELECT id FROM shifts WHERE user_id=? AND status='open' LIMIT 1", [userId]);
  if ((openShift as Array<unknown>).length > 0) redirect("/users?error=open_shift");
  await db.query("UPDATE users SET full_name=?,role=? WHERE id=?", [fullName,role,userId]);
  await auditLog({ action:"USER_UPDATE", userId:user.id, username:user.username, role:user.role, entityType:"user", entityId:userId, description:"Data pengguna diperbarui.", newValues:{ fullName,role } });
  revalidatePath("/users");
  redirect("/users");
}

export async function resetPasswordAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const userId = Number(formData.get("user_id"));
  if (!Number.isInteger(userId)) redirect("/users");
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let temporary = "";
  for (let i=0;i<10;i+=1) temporary += chars[Math.floor(Math.random()*chars.length)];
  await db.query("UPDATE users SET password_hash=?,must_change_password=1,failed_login_count=0,locked_until=NULL WHERE id=?", [bcrypt.hashSync(temporary,10),userId]);
  await auditLog({ action:"USER_RESET_PASSWORD", userId:user.id, username:user.username, role:user.role, entityType:"user", entityId:userId, description:"Password sementara dibuat.", newValues:{ mustChangePassword:true } });
  redirect(`/users?reset=${encodeURIComponent(temporary)}`);
}

export async function toggleUserAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const userId = Number(formData.get("user_id"));
  const active = Number(formData.get("active")) === 1 ? 0 : 1;
  if (!Number.isInteger(userId) || userId === user.id) redirect("/users");
  const [openShift] = await db.query("SELECT id FROM shifts WHERE user_id=? AND status='open' LIMIT 1", [userId]);
  if ((openShift as Array<unknown>).length > 0) redirect("/users?error=open_shift");
  await db.query("UPDATE users SET is_active = ? WHERE id = ?", [active, userId]);
  await auditLog({ action: active ? "USER_ACTIVATE":"USER_DEACTIVATE", userId:user.id, username:user.username, role:user.role, entityType:"user", entityId:userId, description:active?"Pengguna diaktifkan.":"Pengguna dinonaktifkan." });
  revalidatePath("/users");
  redirect("/users");
}

export async function updateProfileAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "admin") redirect("/dashboard");
  const [oldRows] = await db.query(
    "SELECT name,address,phone,invoice_footer,weekend_days,cancel_refund_percent,noshow_refund_percent FROM hotel_profile WHERE id=1",
  );
  const oldValue = (oldRows as Array<Record<string, unknown>>)[0];
  const weekendDays = formData.getAll("weekend_days").map(String).filter((day) => ["1","2","3","4","5","6","7"].includes(day)).join(",");
  const cancelRefund = Number(formData.get("cancel_refund_percent"));
  const noshowRefund = Number(formData.get("noshow_refund_percent"));
  if (!weekendDays || !Number.isInteger(cancelRefund) || cancelRefund < 0 || cancelRefund > 100 || !Number.isInteger(noshowRefund) || noshowRefund < 0 || noshowRefund > 100) {
    redirect("/profile?error=invalid");
  }
  let logoPath: string | null = null;
  const logo = formData.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > 1024 * 1024) redirect("/profile?error=logo");
    const bytes = new Uint8Array(await logo.arrayBuffer());
    if (bytes.length < 12) redirect("/profile?error=logo");
    const isPng = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    const isJpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (!isPng && !isJpeg) redirect("/profile?error=logo");
    const extension = isPng ? "png" : "jpg";
    const directory = path.join(process.cwd(), "storage", "logo");
    await mkdir(directory, { recursive: true });
    logoPath = `storage/logo/${randomUUID()}.${extension}`;
    await writeFile(path.join(process.cwd(), logoPath), bytes);
  }
  await db.query(
    `UPDATE hotel_profile SET name=?, address=?, phone=?, invoice_footer=?,
       weekend_days=?, cancel_refund_percent=?, noshow_refund_percent=?${logoPath ? ", logo_path=?" : ""} WHERE id=1`,
    [
      String(formData.get("name") ?? "").trim(),
      String(formData.get("address") ?? "").trim(),
      String(formData.get("phone") ?? "").trim(),
      String(formData.get("invoice_footer") ?? "").trim(),
      weekendDays,
      cancelRefund,
      noshowRefund,
      ...(logoPath ? [logoPath] : []),
    ],
  );
  await auditLog({
    action: "HOTEL_PROFILE_UPDATE",
    userId: user.id,
    username: user.username,
    role: user.role,
    entityType: "hotel_profile",
    entityId: 1,
    oldValues: oldValue,
    newValues: {
      name: String(formData.get("name") ?? "").trim(),
      address: String(formData.get("address") ?? "").trim(),
      phone: String(formData.get("phone") ?? "").trim(),
      invoice_footer: String(formData.get("invoice_footer") ?? "").trim(),
      weekend_days: weekendDays,
      cancel_refund_percent: cancelRefund,
      noshow_refund_percent: noshowRefund,
    },
  });
  revalidatePath("/profile");
  redirect("/profile");
}

export async function createReservationAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");

  const fullName = String(formData.get("full_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const source = String(formData.get("source") ?? "");
  const guestCount = Number(formData.get("guest_count"));
  const notes = String(formData.get("notes") ?? "").trim();
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const arrival = source === "walk_in"
    ? today
    : String(formData.get("arrival_date") ?? "").trim();
  const departure = String(formData.get("departure_date") ?? "");
  if (!fullName) redirect("/reservations/new?error=Nama+tamu+wajib+diisi");
  if (!phone) redirect("/reservations/new?error=Nomor+telepon+wajib+diisi");
  if (!address) redirect("/reservations/new?error=Alamat+wajib+diisi");
  if (!["walk_in", "phone"].includes(source)) redirect("/reservations/new?error=Sumber+reservasi+tidak+valid");
  if (!Number.isInteger(guestCount) || guestCount < 1) redirect("/reservations/new?error=Jumlah+tamu+tidak+valid");
  if (!arrival) redirect("/reservations/new?error=Tanggal+kedatangan+wajib+diisi");
  if (!departure) redirect("/reservations/new?error=Tanggal+keberangkatan+wajib+diisi");
  if (departure <= arrival) redirect("/reservations/new?error=Tanggal+keberangkatan+harus+setelah+kedatangan");
  if (source === "phone" && arrival < today) redirect("/reservations/new?error=Reservasi+telepon+tidak+boleh+tanggal+kedatangan+lampau");
  const arrivalTime = new Date(`${arrival}T12:00:00`).getTime();
  const departureTime = new Date(`${departure}T12:00:00`).getTime();
  const nightCount = Math.round((departureTime - arrivalTime) / 86400000);
  if (nightCount < 1) redirect("/reservations/new?error=Durasi+minimal+1+malam");
  if (nightCount > 30) redirect("/reservations/new?error=Durasi+maksimal+30+malam");

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [shiftRows] = await connection.query(
      "SELECT id FROM shifts WHERE user_id=? AND status='open' LIMIT 1",
      [user.id],
    );
    const openShift = (shiftRows as Array<{ id: number }>)[0];
    const deposit = Number(formData.get("deposit") ?? 0);
    if (deposit > 0 && !openShift) throw new Error("Deposit membutuhkan shift terbuka.");

    const [guestRows] = await connection.query(
      "SELECT id FROM guests WHERE phone=? LIMIT 1",
      [phone],
    );
    let guestId = (guestRows as Array<{ id: number }>)[0]?.id;
    if (guestId) {
      await connection.query(
        "UPDATE guests SET full_name=?, address=? WHERE id=?",
        [fullName, address, guestId],
      );
    } else {
      const [insertGuest] = await connection.query(
        "INSERT INTO guests (full_name, phone, address) VALUES (?, ?, ?)",
        [fullName, phone, address],
      );
      guestId = (insertGuest as { insertId: number }).insertId;
    }

    const year = new Date().getFullYear();
    const month = String(new Date().getMonth() + 1).padStart(2, "0");
    const sequenceKey = `RSV-${year}-${month}`;
    const [sequenceRows] = await connection.query(
      "SELECT last_number FROM number_sequences WHERE seq_key=? FOR UPDATE",
      [sequenceKey],
    );
    let nextNumber = 1;
    if ((sequenceRows as Array<{ last_number: number }>)[0]) {
      nextNumber = Number((sequenceRows as Array<{ last_number: number }>)[0].last_number) + 1;
      await connection.query("UPDATE number_sequences SET last_number=? WHERE seq_key=?", [nextNumber, sequenceKey]);
    } else {
      await connection.query("INSERT INTO number_sequences (seq_key,last_number) VALUES (?,1)", [sequenceKey]);
    }
    const reservationNo = `RSV/${year}/${month}/${String(nextNumber).padStart(4, "0")}`;

    const [reservationResult] = await connection.query(
      `INSERT INTO reservations
       (reservation_no,guest_id,source,status,arrival_date,departure_date,guest_count,notes,created_by)
       VALUES (?,?,?, 'booked',?,?,?,?,?)`,
      [reservationNo, guestId, source, arrival, departure, guestCount, notes, user.id],
    );
    const reservationId = (reservationResult as { insertId: number }).insertId;

    if (source === "walk_in") {
      const roomTypeId = Number(formData.get("room_type_id"));
      if (!Number.isInteger(roomTypeId) || roomTypeId < 1) {
        throw new Error("Pilih tipe kamar.");
      }
      const [roomTypeRows] = await connection.query(
        "SELECT id,base_rate FROM room_types WHERE id=? AND is_active=1 FOR UPDATE",
        [roomTypeId],
      );
      const roomType = (roomTypeRows as Array<{ id: number; base_rate: number }>)[0];
      if (!roomType) throw new Error("Tipe kamar tidak ditemukan.");
      if (Number(roomType.base_rate) < 1000) {
        throw new Error("Tarif tipe kamar belum ditetapkan.");
      }

      const [roomRows] = await connection.query(
        `SELECT r.id,r.room_type_id,r.room_number
           FROM rooms r
          WHERE r.room_type_id=? AND r.is_active=1 AND r.status='available'
            AND NOT EXISTS (
              SELECT 1 FROM reservation_rooms rr
              JOIN reservations res ON res.id=rr.reservation_id
              WHERE rr.room_id=r.id
                AND res.status NOT IN ('cancelled','no_show','checked_out')
                AND res.arrival_date < ? AND res.departure_date > ?
            )
          ORDER BY r.room_number
          FOR UPDATE`,
        [roomTypeId, departure, arrival],
      );
      const [nullLines] = await connection.query(
        `SELECT COUNT(*) AS quantity
           FROM reservation_rooms rr
           JOIN reservations res ON res.id=rr.reservation_id
          WHERE rr.room_type_id=? AND rr.room_id IS NULL
            AND res.status NOT IN ('cancelled','no_show','checked_out')
            AND res.arrival_date < ? AND res.departure_date > ?`,
        [roomTypeId, departure, arrival],
      );
      const availableRooms = roomRows as Array<{ id: number; room_type_id: number }>;
      const reservedCount = Number((nullLines as Array<{ quantity: number }>)[0]?.quantity ?? 0);
      if (availableRooms.length <= reservedCount) {
        throw new Error("Stok kamar sudah tidak tersedia.");
      }
      const room = availableRooms[reservedCount];
      const roomId = room.id;
      const [reservationRoomResult] = await connection.query(
        "INSERT INTO reservation_rooms (reservation_id,room_type_id,room_id) VALUES (?,?,?)",
        [reservationId, room.room_type_id, roomId],
      );
      const reservationRoomId = (reservationRoomResult as { insertId: number }).insertId;
      const nights = await calculateStay(room.room_type_id, arrival, departure);
      for (const night of nights) {
        await connection.query(
          "INSERT INTO stay_nights (reservation_room_id,night_date,room_id,rate,rate_basis) VALUES (?,?,?,?,?)",
          [reservationRoomId, night.date, roomId, night.rate, night.basis],
        );
      }
      await connection.query(
        "UPDATE rooms SET status='occupied' WHERE id=?",
        [roomId],
      );
      await connection.query(
        "UPDATE reservations SET status='checked_in', checked_in_at=NOW(), checked_in_by=? WHERE id=?",
        [user.id, reservationId],
      );
    } else {
      const typeIds = formData.getAll("room_type_id").map(Number);
      const quantities = formData.getAll("quantity").map(Number);
      let totalRooms = 0;
      for (let index = 0; index < typeIds.length; index += 1) {
        const roomTypeId = typeIds[index];
        const quantity = quantities[index] ?? 0;
        if (quantity > 10) throw new Error("Jumlah kamar tiap tipe maksimal 10.");
        if (quantity < 0) throw new Error("Jumlah kamar tidak boleh negatif.");
        totalRooms += quantity;
        if (quantity === 0) continue;
        if (!Number.isInteger(roomTypeId) || roomTypeId < 1 || !Number.isInteger(quantity) || quantity < 1) {
          throw new Error("Tipe dan jumlah kamar tidak valid.");
        }
        const [typeRows] = await connection.query(
          "SELECT id,base_rate FROM room_types WHERE id=? AND is_active=1 FOR UPDATE",
          [roomTypeId],
        );
        const roomType = (typeRows as Array<{ id: number; base_rate: number }>)[0];
        if (!roomType) throw new Error("Tipe kamar tidak ditemukan.");
        if (Number(roomType.base_rate) < 1000) {
          throw new Error("Ada tipe kamar yang belum memiliki tarif.");
        }
        const [roomRows] = await connection.query(
          "SELECT id FROM rooms WHERE room_type_id=? AND is_active=1 FOR UPDATE",
          [roomTypeId],
        );
        const [lineRows] = await connection.query(
          `SELECT COUNT(*) AS quantity
             FROM reservation_rooms rr
             JOIN reservations res ON res.id=rr.reservation_id
            WHERE rr.room_type_id=?
              AND res.status NOT IN ('cancelled','no_show','checked_out')
              AND res.arrival_date < ? AND res.departure_date > ?`,
          [roomTypeId, departure, arrival],
        );
        const available = (roomRows as Array<unknown>).length -
          Number((lineRows as Array<{ quantity: number }>)[0]?.quantity ?? 0);
        if (available < quantity) {
          throw new Error(`Stok tipe kamar tidak mencukupi. Tersisa ${Math.max(0, available)} kamar.`);
        }
        for (let count = 0; count < quantity; count += 1) {
          await connection.query(
            "INSERT INTO reservation_rooms (reservation_id,room_type_id,room_id) VALUES (?, ?, NULL)",
            [reservationId, roomTypeId],
          );
        }
      }
      if (totalRooms < 1) throw new Error("Pilih minimal satu kamar pada salah satu tipe.");
    }

    if (deposit > 0) {
      if (!Number.isInteger(deposit) || deposit < 1) throw new Error("Deposit tidak valid.");
      const paymentKey = `PAY-${year}-${month}`;
      const [paymentSequence] = await connection.query(
        "SELECT last_number FROM number_sequences WHERE seq_key=? FOR UPDATE",
        [paymentKey],
      );
      let paymentNumber = 1;
      if ((paymentSequence as Array<{ last_number: number }>)[0]) {
        paymentNumber = Number((paymentSequence as Array<{ last_number: number }>)[0].last_number) + 1;
        await connection.query("UPDATE number_sequences SET last_number=? WHERE seq_key=?", [paymentNumber, paymentKey]);
      } else {
        await connection.query("INSERT INTO number_sequences (seq_key,last_number) VALUES (?,1)", [paymentKey]);
      }
      const method = String(formData.get("deposit_method") ?? "cash");
      if (!["cash", "edc"].includes(method)) throw new Error("Metode deposit tidak valid.");
      const approval = String(formData.get("deposit_approval") ?? "").trim();
      if (method === "edc" && !approval) throw new Error("Nomor approval EDC wajib diisi.");
      const paymentNo = `PAY/${year}/${month}/${String(paymentNumber).padStart(4, "0")}`;
      await connection.query(
        `INSERT INTO payments
         (payment_no,reservation_id,shift_id,payment_type,method,amount,cash_tendered,edc_approval_code,edc_card_last4,received_by)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [
          paymentNo, reservationId, openShift.id, "deposit", method, deposit,
          method === "cash" ? Number(formData.get("deposit_cash_tendered") || deposit) : null,
          method === "edc" ? approval : null,
          method === "edc" ? String(formData.get("deposit_card_last4") ?? "").trim() || null : null,
          user.id,
        ],
      );
    }

    await connection.commit();
    await auditLog({ action: "RESERVATION_CREATE", userId: user.id, username: user.username, role: user.role, entityType: "reservation", entityId: reservationId, description: `Reservasi ${reservationNo} dibuat.`, newValues: { reservationNo, source, arrival, departure, guestCount } });
  } catch (error) {
    await connection.rollback();
    const message = error instanceof Error ? error.message : "Gagal menyimpan reservasi.";
    redirect(`/reservations/new?error=${encodeURIComponent(message)}`);
  } finally {
    connection.release();
  }
  redirect("/reservations?success=created");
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
  const [shiftRows] = await db.query(
    "SELECT id FROM shifts WHERE user_id = ? AND status = 'open' LIMIT 1",
    [user.id],
  );
  const shift = (shiftRows as Array<{ id: number }>)[0];
  if (shift) {
    await auditLog({ action: "SHIFT_OPEN", userId: user.id, username: user.username, role: user.role, entityType: "shift", entityId: shift.id, description: "Shift dibuka.", newValues: { openingCash } });
  }
  revalidatePath("/shift");
  redirect("/shift");
}

export async function closeShiftAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const shiftId = Number(formData.get("shift_id"));
  const countedCash = Number(formData.get("counted_cash"));
  if (!Number.isInteger(shiftId) || !Number.isFinite(countedCash) || countedCash < 0) redirect("/shift");
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      "SELECT id, opening_cash FROM shifts WHERE id = ? AND user_id = ? AND status = 'open' FOR UPDATE",
      [shiftId, user.id],
    );
    const shift = (rows as Array<{ id: number; opening_cash: number }>)[0];
    if (!shift) throw new Error("Shift terbuka tidak ditemukan.");
    const [totals] = await connection.query(
      `SELECT
         COALESCE(SUM(CASE WHEN method='cash' AND payment_type IN ('deposit','payment') THEN amount ELSE 0 END),0) AS cash_in,
         COALESCE(SUM(CASE WHEN method='cash' AND payment_type='refund' THEN amount ELSE 0 END),0) AS cash_refund,
         COALESCE(SUM(CASE WHEN method='edc' THEN amount ELSE 0 END),0) AS edc_total
       FROM payments WHERE shift_id = ? AND is_voided = 0`,
      [shiftId],
    );
    const transaction = (totals as Array<{ cash_in: number; cash_refund: number; edc_total: number }>)[0];
    const expectedCash = Number(shift.opening_cash) + Number(transaction.cash_in) - Number(transaction.cash_refund);
    const difference = countedCash - expectedCash;
    const note = String(formData.get("difference_note") ?? "").trim();
    if (difference !== 0 && note.length === 0) throw new Error("Catatan wajib diisi jika kas berbeda.");
    await connection.query(
      "UPDATE shifts SET status='closed', closed_at=NOW(), counted_cash=?, expected_cash=?, cash_difference=?, difference_note=? WHERE id=?",
      [countedCash, expectedCash, difference, note || null, shiftId],
    );
    await connection.commit();
    await auditLog({ action: "SHIFT_CLOSE", userId: user.id, username: user.username, role: user.role, entityType: "shift", entityId: shiftId, description: "Shift ditutup.", newValues: { countedCash, expectedCash, difference } });
  } catch (error) {
    await connection.rollback();
    const message = error instanceof Error ? error.message : "Gagal menutup shift.";
    redirect(`/shift?error=${encodeURIComponent(message)}`);
  } finally {
    connection.release();
  }
  revalidatePath("/shift");
  redirect("/shift");
}

export async function checkInReservationAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reservationRows] = await connection.query(
      "SELECT id,status,arrival_date,departure_date FROM reservations WHERE id=? FOR UPDATE",
      [reservationId],
    );
    const reservation = (reservationRows as Array<{ id: number; status: string; arrival_date: string | Date; departure_date: string | Date }>)[0];
    if (!reservation || reservation.status !== "booked") throw new Error("Reservasi tidak dapat di-check-in.");
    const today = new Date().toLocaleDateString("en-CA");
    const arrival = new Date(reservation.arrival_date).toISOString().slice(0, 10);
    if (arrival !== today) throw new Error("Check-in hanya dapat dilakukan pada tanggal kedatangan.");
    const departure = new Date(reservation.departure_date).toISOString().slice(0, 10);
    const [roomLines] = await connection.query(
      "SELECT id,room_type_id,room_id FROM reservation_rooms WHERE reservation_id=? FOR UPDATE",
      [reservationId],
    );
    for (const line of roomLines as Array<{ id: number; room_type_id: number; room_id: number | null }>) {
      const roomNumber = String(formData.get(`room_${line.id}`) ?? "").trim();
      const [roomRows] = await connection.query(
        "SELECT id,room_type_id,status FROM rooms WHERE room_number=? AND is_active=1 FOR UPDATE",
        [roomNumber],
      );
      const room = (roomRows as Array<{ id: number; room_type_id: number; status: string }>)[0];
      if (!room || room.status !== "available") throw new Error(`Kamar ${roomNumber || "-"} tidak tersedia.`);
      if (room.room_type_id !== line.room_type_id) throw new Error(`Kamar ${roomNumber} tidak bertipe sesuai reservasi.`);
      await connection.query("UPDATE reservation_rooms SET room_id=? WHERE id=?", [room.id, line.id]);
      await connection.query("UPDATE rooms SET status='occupied' WHERE id=?", [room.id]);
      const nights = await calculateStay(room.room_type_id, arrival, departure);
      for (const night of nights) {
        await connection.query(
          "INSERT INTO stay_nights (reservation_room_id,night_date,room_id,rate,rate_basis) VALUES (?,?,?,?,?)",
          [line.id, night.date, room.id, night.rate, night.basis],
        );
      }
    }
    await connection.query(
      "UPDATE reservations SET status='checked_in',checked_in_at=NOW(),checked_in_by=? WHERE id=?",
      [user.id, reservationId],
    );
    await connection.commit();
    await auditLog({ action: "CHECK_IN", userId: user.id, username: user.username, role: user.role, entityType: "reservation", entityId: reservationId, description: "Reservasi berhasil di-check-in." });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal check-in.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=checkin`);
}

export async function addPaymentAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const amount = Number(formData.get("amount"));
  const method = String(formData.get("method"));
  const paymentType = String(formData.get("payment_type"));
  const approval = String(formData.get("edc_approval_code") ?? "").trim();
  if (!Number.isInteger(amount) || amount < 1 || !["cash","edc"].includes(method) || !["deposit","payment"].includes(paymentType) || (method === "edc" && !approval)) {
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent("Data pembayaran tidak valid.")}`);
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [shiftRows] = await connection.query("SELECT id FROM shifts WHERE user_id=? AND status='open' FOR UPDATE", [user.id]);
    const shift = (shiftRows as Array<{ id: number }>)[0];
    if (!shift) throw new Error("Pembayaran membutuhkan shift terbuka.");
    const [reservationRows] = await connection.query("SELECT id FROM reservations WHERE id=? FOR UPDATE", [reservationId]);
    if (!(reservationRows as Array<unknown>).length) throw new Error("Reservasi tidak ditemukan.");
    const year = new Date().getFullYear();
    const month = String(new Date().getMonth() + 1).padStart(2, "0");
    const key = `PAY-${year}-${month}`;
    const [sequenceRows] = await connection.query("SELECT last_number FROM number_sequences WHERE seq_key=? FOR UPDATE", [key]);
    let number = 1;
    if ((sequenceRows as Array<{ last_number: number }>)[0]) {
      number = Number((sequenceRows as Array<{ last_number: number }>)[0].last_number) + 1;
      await connection.query("UPDATE number_sequences SET last_number=? WHERE seq_key=?", [number, key]);
    } else {
      await connection.query("INSERT INTO number_sequences (seq_key,last_number) VALUES (?,1)", [key]);
    }
    const paymentNo = `PAY/${year}/${month}/${String(number).padStart(4, "0")}`;
    await connection.query(
      `INSERT INTO payments (payment_no,reservation_id,shift_id,payment_type,method,amount,cash_tendered,edc_approval_code,received_by)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [paymentNo, reservationId, shift.id, paymentType, method, amount, method === "cash" ? amount : null, method === "edc" ? approval : null, user.id],
    );
    await connection.commit();
    await auditLog({ action: "PAYMENT_ADD", userId: user.id, username: user.username, role: user.role, entityType: "payment", description: `Pembayaran ${paymentNo} sebesar ${amount}.`, newValues: { paymentNo, amount, method, paymentType } });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal menambah pembayaran.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=payment`);
}

export async function addChargeAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const serviceId = Number(formData.get("service_id"));
  const qty = Number(formData.get("qty") ?? 1);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reservationRows] = await connection.query("SELECT status FROM reservations WHERE id=? FOR UPDATE", [reservationId]);
    if ((reservationRows as Array<{ status: string }>)[0]?.status !== "checked_in") throw new Error("Extra charge hanya untuk tamu menginap.");
    const [serviceRows] = await connection.query(
      "SELECT id,name,category,price,is_open_price,inventory_item_id FROM services WHERE id=? AND is_active=1",
      [serviceId],
    );
    const service = (serviceRows as Array<{ id: number; name: string; category: string; price: number; is_open_price: number; inventory_item_id: number | null }>)[0];
    if (!service || !Number.isInteger(qty) || qty < 1) throw new Error("Layanan atau jumlah tidak valid.");
    let unitPrice = Number(service.price);
    let description = service.name;
    if (service.is_open_price) {
      unitPrice = Number(formData.get("open_price"));
      const detail = String(formData.get("description") ?? "").trim();
      if (!Number.isInteger(unitPrice) || unitPrice < 1 || !detail) throw new Error("Nominal dan keterangan wajib untuk layanan dengan harga terbuka.");
      description = `${service.name} - ${detail}`;
    }
    const amount = unitPrice * qty;
    const [chargeResult] = await connection.query(
      `INSERT INTO charges (reservation_id,service_id,category,description,qty,unit_price,amount,created_by)
       VALUES (?,?,?,?,?,?,?,?)`,
      [reservationId, serviceId, service.category, description, qty, unitPrice, amount, user.id],
    );
    const chargeId = (chargeResult as { insertId: number }).insertId;
    if (service.category === "minibar") {
      if (!service.inventory_item_id) throw new Error("Layanan minibar tidak terhubung ke item persediaan.");
      const [roomRows] = await connection.query(
        "SELECT rr.room_id FROM reservation_rooms rr WHERE rr.reservation_id=? AND rr.room_id IS NOT NULL LIMIT 1",
        [reservationId],
      );
      const roomId = (roomRows as Array<{ room_id: number }>)[0]?.room_id;
      if (!roomId) throw new Error("Kamar minibar tidak ditemukan.");
      await connection.query(
        "INSERT INTO room_minibar_stock (room_id,item_id,qty,par_qty) VALUES (?,?,0,0) ON DUPLICATE KEY UPDATE qty=qty",
        [roomId, service.inventory_item_id],
      );
      await connection.query(
        "UPDATE room_minibar_stock SET qty=qty-? WHERE room_id=? AND item_id=?",
        [qty, roomId, service.inventory_item_id],
      );
      await connection.query(
        `INSERT INTO stock_movements (item_id,room_id,movement_type,central_delta,room_delta,reservation_id,charge_id,note,created_by)
         VALUES (?,?,'minibar_usage',0,-?, ?, ?, 'Pemakaian minibar',?)`,
        [service.inventory_item_id, roomId, qty, reservationId, chargeId, user.id],
      );
    }
    await connection.commit();
    await auditLog({ action: "CHARGE_ADD", userId: user.id, username: user.username, role: user.role, entityType: "charge", entityId: chargeId, description: "Extra charge ditambahkan.", newValues: { reservationId, serviceId, qty, amount } });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal menambah charge.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=charge`);
}

export async function voidChargeAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const chargeId = Number(formData.get("charge_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isInteger(chargeId) || reason.length < 5) redirect("/reservations?error=void_invalid");
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [chargeRows] = await connection.query(
      "SELECT c.id,c.reservation_id,c.category,c.qty,c.is_voided,c.room_id,c.category,r.status,c.reservation_room_id,i.id AS inventory_item_id FROM charges c JOIN reservations r ON r.id=c.reservation_id LEFT JOIN services s ON s.id=c.service_id LEFT JOIN inventory_items i ON i.id=s.inventory_item_id WHERE c.id=? FOR UPDATE",
      [chargeId],
    );
    const charge = (chargeRows as Array<{ id: number; reservation_id: number; category: string; qty: number; is_voided: number; room_id: number | null; status: string; inventory_item_id: number | null }>)[0];
    if (!charge || charge.is_voided || charge.status !== "checked_in") throw new Error("Charge tidak dapat di-void.");
    await connection.query("UPDATE charges SET is_voided=1,void_reason=?,voided_by=?,voided_at=NOW() WHERE id=?", [reason, user.id, chargeId]);
    if (charge.category === "minibar" && charge.inventory_item_id) {
      const [roomRows] = await connection.query("SELECT room_id FROM reservation_rooms WHERE reservation_id=? AND room_id IS NOT NULL LIMIT 1", [charge.reservation_id]);
      const roomId = (roomRows as Array<{ room_id: number }>)[0]?.room_id;
      if (roomId) {
        await connection.query("UPDATE room_minibar_stock SET qty=qty+? WHERE room_id=? AND item_id=?", [charge.qty, roomId, charge.inventory_item_id]);
        await connection.query(
          "INSERT INTO stock_movements (item_id,room_id,movement_type,central_delta,room_delta,reservation_id,charge_id,note,created_by) VALUES (?,?,'minibar_usage',0,?,?,?,'Pengembalian charge minibar void',?)",
          [charge.inventory_item_id, roomId, charge.qty, charge.reservation_id, chargeId, user.id],
        );
      }
    }
    await connection.commit();
    await auditLog({ action: "CHARGE_VOID", userId: user.id, username: user.username, role: user.role, entityType: "charge", entityId: chargeId, description: "Charge di-void.", newValues: { reason } });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal void charge.")}`);
  } finally {
    connection.release();
  }
  redirect("/reservations");
}

export async function voidPaymentAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const paymentId = Number(formData.get("payment_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isInteger(paymentId) || reason.length < 5) redirect("/reservations?error=void_invalid");
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [paymentRows] = await connection.query(
      `SELECT p.id,p.is_voided,p.shift_id,s.status,s.user_id,r.status AS reservation_status
       FROM payments p
       JOIN shifts s ON s.id=p.shift_id
       JOIN reservations r ON r.id=p.reservation_id
       WHERE p.id=? FOR UPDATE`,
      [paymentId],
    );
    const payment = (paymentRows as Array<{ id: number; is_voided: number; status: string; user_id: number; reservation_status: string }>)[0];
    if (!payment || payment.is_voided || payment.status !== "open" || payment.user_id !== user.id || payment.reservation_status !== "checked_in") throw new Error("Pembayaran tidak dapat di-void setelah reservasi selesai.");
    await connection.query("UPDATE payments SET is_voided=1,void_reason=?,voided_by=?,voided_at=NOW() WHERE id=?", [reason, user.id, paymentId]);
    await connection.commit();
    await auditLog({ action: "PAYMENT_VOID", userId: user.id, username: user.username, role: user.role, entityType: "payment", entityId: paymentId, description: "Pembayaran di-void.", newValues: { reason } });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal void pembayaran.")}`);
  } finally {
    connection.release();
  }
  redirect("/reservations");
}

export async function editReservationAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");

  const reservationId = Number(formData.get("reservation_id"));
  const fullName = String(formData.get("full_name") ?? "").trim();
  const identityNumber = String(formData.get("identity_number") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const guestCount = Number(formData.get("guest_count"));
  const arrival = String(formData.get("arrival_date") ?? "").trim();
  const departure = String(formData.get("departure_date") ?? "").trim();
  const roomTypeId = Number(formData.get("room_type_id"));
  const roomQuantity = Number(formData.get("room_quantity"));
  const notes = String(formData.get("notes") ?? "").trim();

  if (!Number.isInteger(reservationId) || !fullName || !phone || !address ||
      !Number.isInteger(guestCount) || guestCount < 1 ||
      !arrival || !departure || departure <= arrival ||
      !Number.isInteger(roomTypeId) || roomTypeId < 1 ||
      !Number.isInteger(roomQuantity) || roomQuantity < 1 || roomQuantity > 10) {
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent("Data reservasi tidak valid.")}`);
  }
  const arrivalTime = new Date(`${arrival}T12:00:00`).getTime();
  const departureTime = new Date(`${departure}T12:00:00`).getTime();
  const nightCount = Math.round((departureTime - arrivalTime) / 86400000);
  if (nightCount < 1 || nightCount > 30) {
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent("Durasi menginap harus 1 sampai 30 malam.")}`);
  }

  const [identityColumns] = await db.query("SHOW COLUMNS FROM guests LIKE 'identity_number'");
  if ((identityColumns as Array<unknown>).length === 0) {
    await db.query("ALTER TABLE guests ADD COLUMN identity_number VARCHAR(50) NULL AFTER address");
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reservationRows] = await connection.query(
      "SELECT id,guest_id,status FROM reservations WHERE id=? FOR UPDATE",
      [reservationId],
    );
    const reservation = (reservationRows as Array<{ id:number; guest_id:number; status:string }>)[0];
    if (!reservation) throw new Error("Reservasi tidak ditemukan.");
    if (reservation.status !== "checked_in") {
      throw new Error("Reservasi yang sudah selesai atau tidak aktif tidak dapat diedit.");
    }

    const [roomTypeRows] = await connection.query(
      "SELECT id,base_rate FROM room_types WHERE id=? AND is_active=1 FOR UPDATE",
      [roomTypeId],
    );
    const roomType = (roomTypeRows as Array<{ id:number; base_rate:number }>)[0];
    if (!roomType) throw new Error("Tipe kamar tidak ditemukan.");
    if (Number(roomType.base_rate) < 1000) throw new Error("Tarif tipe kamar belum ditetapkan.");

    await connection.query(
      "UPDATE guests SET full_name=?,identity_number=?,phone=?,address=? WHERE id=?",
      [fullName, identityNumber || null, phone, address, reservation.guest_id],
    );

    const [lineRows] = await connection.query(
      "SELECT id,room_id,room_type_id FROM reservation_rooms WHERE reservation_id=? ORDER BY id FOR UPDATE",
      [reservationId],
    );
    const lines = lineRows as Array<{ id:number; room_id:number | null; room_type_id:number }>;

    for (let index = 0; index < lines.length; index += 1) {
      if (index < roomQuantity) continue;
      const line = lines[index];
      await connection.query(
        "DELETE FROM stay_nights WHERE reservation_room_id=?",
        [line.id],
      );
      await connection.query(
        "DELETE FROM reservation_rooms WHERE id=?",
        [line.id],
      );
      if (line.room_id) {
        await connection.query(
          "UPDATE rooms SET status='available' WHERE id=?",
          [line.room_id],
        );
      }
    }

    const [keptRows] = await connection.query(
      "SELECT id,room_id,room_type_id FROM reservation_rooms WHERE reservation_id=? ORDER BY id FOR UPDATE",
      [reservationId],
    );
    const keptLines = keptRows as Array<{ id:number; room_id:number | null; room_type_id:number }>;

    for (let index = 0; index < roomQuantity; index += 1) {
      let line = keptLines[index];
      if (!line) {
        const [insertLine] = await connection.query(
          "INSERT INTO reservation_rooms (reservation_id,room_type_id,room_id) VALUES (?, ?, NULL)",
          [reservationId, roomTypeId],
        );
        line = {
          id: (insertLine as { insertId:number }).insertId,
          room_id: null,
          room_type_id: roomTypeId,
        };
      }

      let roomId = line.room_id;
      if (roomId) {
        const [roomRows] = await connection.query(
          "SELECT id,room_type_id,status FROM rooms WHERE id=? AND is_active=1 FOR UPDATE",
          [roomId],
        );
        const room = (roomRows as Array<{ id:number; room_type_id:number; status:string }>)[0];
        if (!room) throw new Error("Kamar reservasi tidak ditemukan.");

        const [conflictRows] = await connection.query(
          `SELECT COUNT(*) AS quantity
             FROM reservation_rooms rr
             JOIN reservations res ON res.id=rr.reservation_id
            WHERE rr.room_id=? AND rr.reservation_id<>?
              AND res.status NOT IN ('cancelled','no_show','checked_out')
              AND res.arrival_date < ? AND res.departure_date > ?`,
          [roomId, reservationId, departure, arrival],
        );
        const conflictCount = Number((conflictRows as Array<{ quantity:number }>)[0]?.quantity ?? 0);
        if (room.room_type_id !== roomTypeId || conflictCount > 0) {
          await connection.query("UPDATE rooms SET status='available' WHERE id=?", [roomId]);
          roomId = null;
        }
      }

      if (!roomId) {
        const [candidateRows] = await connection.query(
          `SELECT r.id,r.room_type_id,r.status
             FROM rooms r
            WHERE r.room_type_id=? AND r.is_active=1 AND r.status='available'
              AND NOT EXISTS (
                SELECT 1 FROM reservation_rooms rr
                JOIN reservations res ON res.id=rr.reservation_id
                WHERE rr.room_id=r.id AND rr.reservation_id<>?
                  AND res.status NOT IN ('cancelled','no_show','checked_out')
                  AND res.arrival_date < ? AND res.departure_date > ?
              )
            ORDER BY r.room_number
            FOR UPDATE`,
          [roomTypeId, reservationId, departure, arrival],
        );
        const candidate = (candidateRows as Array<{ id:number }>)[0];
        if (!candidate) throw new Error("Stok kamar tidak mencukupi untuk perubahan reservasi.");
        roomId = candidate.id;
      }

      await connection.query(
        "UPDATE reservation_rooms SET room_type_id=?,room_id=? WHERE id=?",
        [roomTypeId, roomId, line.id],
      );
      await connection.query(
        "UPDATE rooms SET status='occupied' WHERE id=?",
        [roomId],
      );
    }

    await connection.query(
      "DELETE sn FROM stay_nights sn JOIN reservation_rooms rr ON rr.id=sn.reservation_room_id WHERE rr.reservation_id=?",
      [reservationId],
    );
    const [finalLines] = await connection.query(
      "SELECT id,room_id,room_type_id FROM reservation_rooms WHERE reservation_id=? ORDER BY id",
      [reservationId],
    );
    for (const line of finalLines as Array<{ id:number; room_id:number; room_type_id:number }>) {
      const nights = await calculateStay(line.room_type_id, arrival, departure);
      for (const night of nights) {
        await connection.query(
          "INSERT INTO stay_nights (reservation_room_id,night_date,room_id,rate,rate_basis) VALUES (?,?,?,?,?)",
          [line.id, night.date, line.room_id, night.rate, night.basis],
        );
      }
    }

    await connection.query(
      "UPDATE reservations SET arrival_date=?,departure_date=?,guest_count=?,notes=? WHERE id=?",
      [arrival, departure, guestCount, notes || null, reservationId],
    );

    await connection.commit();
    await auditLog({
      action: "RESERVATION_EDIT",
      userId: user.id,
      username: user.username,
      role: user.role,
      entityType: "reservation",
      entityId: reservationId,
      description: "Data reservasi aktif diperbarui.",
      newValues: { fullName, identityNumber, phone, address, guestCount, arrival, departure, roomTypeId, roomQuantity, notes },
    });
  } catch (error) {
    await connection.rollback();
    const message = error instanceof Error ? error.message : "Gagal memperbarui reservasi.";
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(message)}`);
  } finally {
    connection.release();
  }

  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=edit`);
}

export async function cancelReservationAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  const method = String(formData.get("method") ?? "");
  if (!Number.isInteger(reservationId) || reason.length < 1 || !["cash","edc"].includes(method)) redirect("/reservations?error=invalid");
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query("SELECT r.status,g.full_name FROM reservations r JOIN guests g ON g.id=r.guest_id WHERE r.id=? FOR UPDATE", [reservationId]);
    const reservation = (rows as Array<{ status: string }>)[0];
    if (!reservation || reservation.status !== "booked") throw new Error("Reservasi tidak dapat dibatalkan.");
    const [profileRows] = await connection.query("SELECT cancel_refund_percent FROM hotel_profile WHERE id=1");
    const percent = Number((profileRows as Array<{ cancel_refund_percent: number }>)[0]?.cancel_refund_percent ?? 80);
    const [depositRows] = await connection.query("SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE reservation_id=? AND payment_type='deposit' AND is_voided=0", [reservationId]);
    const deposit = Number((depositRows as Array<{ total: number }>)[0].total);
    const refund = Math.round(deposit * percent / 100);
    const forfeited = deposit - refund;
    const [shiftRows] = await connection.query("SELECT id FROM shifts WHERE user_id=? AND status='open' FOR UPDATE", [user.id]);
    const shift = (shiftRows as Array<{ id: number }>)[0];
    if (refund > 0 && !shift) throw new Error("Refund membutuhkan shift terbuka.");
    await connection.query("UPDATE reservations SET status='cancelled',forfeited_amount=?,cancel_reason=?,cancelled_at=NOW(),cancelled_by=? WHERE id=?", [forfeited, reason, user.id, reservationId]);
    if (refund > 0) {
      const year = new Date().getFullYear();
      const month = String(new Date().getMonth() + 1).padStart(2, "0");
      const key = `PAY-${year}-${month}`;
      const [seq] = await connection.query("SELECT last_number FROM number_sequences WHERE seq_key=? FOR UPDATE", [key]);
      let number = 1;
      if ((seq as Array<{ last_number: number }>)[0]) {
        number = Number((seq as Array<{ last_number: number }>)[0].last_number) + 1;
        await connection.query("UPDATE number_sequences SET last_number=? WHERE seq_key=?", [number, key]);
      } else {
        await connection.query("INSERT INTO number_sequences (seq_key,last_number) VALUES (?,1)", [key]);
      }
      const paymentNo = `PAY/${year}/${month}/${String(number).padStart(4, "0")}`;
      await connection.query(
        "INSERT INTO payments (payment_no,reservation_id,shift_id,payment_type,method,amount,note,received_by) VALUES (?,?,?,?,?,'Refund pembatalan',?)",
        [paymentNo, reservationId, shift.id, "refund", method, refund, user.id],
      );
    }
    await connection.commit();
    await auditLog({ action: "RESERVATION_CANCEL", userId: user.id, username: user.username, role: user.role, entityType: "reservation", entityId: reservationId, description: "Reservasi dibatalkan.", newValues: { reason, refund, forfeited } });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal membatalkan reservasi.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=cancelled`);
}

export async function checkoutReservationAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reservationRows] = await connection.query("SELECT status FROM reservations WHERE id=? FOR UPDATE", [reservationId]);
    if ((reservationRows as Array<{ status: string }>)[0]?.status !== "checked_in") throw new Error("Reservasi tidak dapat di-check-out.");
    const [nightRows] = await connection.query("SELECT SUM(rate) AS total FROM stay_nights sn JOIN reservation_rooms rr ON rr.id=sn.reservation_room_id WHERE rr.reservation_id=?", [reservationId]);
    const [chargeRows] = await connection.query("SELECT COALESCE(SUM(amount),0) AS total FROM charges WHERE reservation_id=? AND is_voided=0", [reservationId]);
    const [paymentRows] = await connection.query("SELECT payment_type,COALESCE(SUM(amount),0) AS total FROM payments WHERE reservation_id=? AND is_voided=0 GROUP BY payment_type", [reservationId]);
    let payments = 0;
    for (const row of paymentRows as Array<{ payment_type: string; total: number }>) {
      payments += row.payment_type === "refund" ? -Number(row.total) : Number(row.total);
    }
    const roomTotal = Number((nightRows as Array<{ total: number }>)[0]?.total ?? 0);
    const chargeTotal = Number((chargeRows as Array<{ total: number }>)[0]?.total ?? 0);
    const balance = roomTotal + chargeTotal - payments;
    if (balance !== 0) throw new Error("Saldo folio harus nol sebelum check-out.");
    const [amenityRows] = await connection.query(
      `SELECT am.item_id,am.qty_per_checkout,rr.room_id
       FROM reservation_rooms rr
       JOIN rooms r ON r.id=rr.room_id
       JOIN amenity_standards am ON am.room_type_id=r.room_type_id
       WHERE rr.reservation_id=?`,
      [reservationId],
    );
    for (const amenity of amenityRows as Array<{ item_id: number; qty_per_checkout: number; room_id: number }>) {
      await connection.query("UPDATE inventory_items SET central_stock=central_stock-? WHERE id=?", [amenity.qty_per_checkout, amenity.item_id]);
      await connection.query(
        "INSERT INTO stock_movements (item_id,room_id,movement_type,central_delta,room_delta,reservation_id,note,created_by) VALUES (?,?,'amenity_usage',?,?, ?, 'Pemakaian amenities saat check-out',?)",
        [amenity.item_id, amenity.room_id, -Number(amenity.qty_per_checkout), 0, reservationId, user.id],
      );
    }
    await connection.query("UPDATE reservations SET status='checked_out',checked_out_at=NOW(),checked_out_by=? WHERE id=?", [user.id, reservationId]);
    await connection.query("UPDATE rooms r JOIN reservation_rooms rr ON rr.room_id=r.id SET r.status='dirty' WHERE rr.reservation_id=?", [reservationId]);
    const year = new Date().getFullYear();
    const month = String(new Date().getMonth() + 1).padStart(2, "0");
    const key = `INV-${year}-${month}`;
    const [seq] = await connection.query("SELECT last_number FROM number_sequences WHERE seq_key=? FOR UPDATE", [key]);
    let number = 1;
    if ((seq as Array<{ last_number: number }>)[0]) {
      number = Number((seq as Array<{ last_number: number }>)[0].last_number) + 1;
      await connection.query("UPDATE number_sequences SET last_number=? WHERE seq_key=?", [number, key]);
    } else {
      await connection.query("INSERT INTO number_sequences (seq_key,last_number) VALUES (?,1)", [key]);
    }
    const invoiceNo = `INV/${year}/${month}/${String(number).padStart(4, "0")}`;
    await connection.query(
      "INSERT INTO invoices (invoice_no,reservation_id,room_total,charges_total,grand_total,issued_by) VALUES (?,?,?,?,?,?)",
      [invoiceNo, reservationId, roomTotal, chargeTotal, roomTotal + chargeTotal, user.id],
    );
    await connection.commit();
    await auditLog({ action: "CHECK_OUT", userId: user.id, username: user.username, role: user.role, entityType: "reservation", entityId: reservationId, description: "Check-out berhasil.", newValues: { invoiceNo, grandTotal: roomTotal + chargeTotal } });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal check-out.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=checkout`);
}

export async function updateRateAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "manager") redirect("/dashboard");
  const roomTypeId = Number(formData.get("room_type_id"));
  const baseRate = Number(formData.get("base_rate"));
  if (!Number.isInteger(roomTypeId) || !Number.isFinite(baseRate) || baseRate < 0) redirect("/rates");
  await db.query("UPDATE room_types SET base_rate = ? WHERE id = ?", [baseRate, roomTypeId]);
  await auditLog({ action:"RATE_BASE_UPDATE", userId:user.id, username:user.username, role:user.role, entityType:"room_type", entityId:roomTypeId, description:"Tarif dasar diperbarui.", newValues:{ baseRate } });
  revalidatePath("/rates");
  redirect("/rates");
}

export async function saveWeekendRateAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "manager") redirect("/dashboard");
  const roomTypeId = Number(formData.get("room_type_id"));
  const rate = Number(formData.get("weekend_rate"));
  if (!Number.isInteger(roomTypeId) || !Number.isInteger(rate) || rate < 0) redirect("/rates");
  if (rate === 0) {
    await db.query("UPDATE rate_rules SET is_active=0 WHERE room_type_id=? AND rule_type='weekend'", [roomTypeId]);
  } else {
    const [existing] = await db.query("SELECT id FROM rate_rules WHERE room_type_id=? AND rule_type='weekend' LIMIT 1", [roomTypeId]);
    const row = (existing as Array<{ id:number }>)[0];
    if (row) {
      await db.query("UPDATE rate_rules SET name='Weekend',rate=?,is_active=1 WHERE id=?", [rate,row.id]);
    } else {
      await db.query("INSERT INTO rate_rules (room_type_id,rule_type,name,rate,is_active) VALUES (?,'weekend','Weekend',?,1)", [roomTypeId,rate]);
    }
  }
  await auditLog({ action:"RATE_RULE_CREATE", userId:user.id, username:user.username, role:user.role, entityType:"room_type", entityId:roomTypeId, description:"Tarif weekend diperbarui.", newValues:{ rate } });
  revalidatePath("/rates");
  redirect("/rates");
}

export async function saveHighSeasonAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "manager") redirect("/dashboard");
  const ruleId = Number(formData.get("rule_id") || 0);
  const roomTypeId = Number(formData.get("room_type_id"));
  const name = String(formData.get("name") ?? "").trim();
  const startDate = String(formData.get("start_date") ?? "");
  const endDate = String(formData.get("end_date") ?? "");
  const rate = Number(formData.get("rate"));
  if (!Number.isInteger(roomTypeId) || !name || !startDate || !endDate || endDate < startDate || !Number.isInteger(rate) || rate < 1) redirect("/rates");
  const [overlapRows] = await db.query(
    `SELECT id FROM rate_rules
     WHERE room_type_id=? AND rule_type='high_season' AND is_active=1
       AND start_date<=? AND end_date>=? AND id<>? LIMIT 1`,
    [roomTypeId, endDate, startDate, ruleId],
  );
  if ((overlapRows as Array<unknown>).length > 0) redirect("/rates?error=overlap");
  if (ruleId) {
    await db.query(
      "UPDATE rate_rules SET room_type_id=?,name=?,start_date=?,end_date=?,rate=?,is_active=1 WHERE id=?",
      [roomTypeId, name, startDate, endDate, rate, ruleId],
    );
  } else {
    await db.query(
      "INSERT INTO rate_rules (room_type_id,rule_type,name,start_date,end_date,rate,is_active) VALUES (?,'high_season',?,?,?,?,1)",
      [roomTypeId, name, startDate, endDate, rate],
    );
  }
  await auditLog({ action:"RATE_RULE_CREATE", userId:user.id, username:user.username, role:user.role, entityType:"rate_rule", entityId:ruleId || null, description:"Aturan high season disimpan.", newValues:{ roomTypeId,name,startDate,endDate,rate } });
  revalidatePath("/rates");
  redirect("/rates");
}

export async function deactivateHighSeasonAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "manager") redirect("/dashboard");
  const ruleId = Number(formData.get("rule_id"));
  if (!Number.isInteger(ruleId)) redirect("/rates");
  await db.query("UPDATE rate_rules SET is_active=0 WHERE id=? AND rule_type='high_season'", [ruleId]);
  await auditLog({ action:"RATE_RULE_DEACTIVATE", userId:user.id, username:user.username, role:user.role, entityType:"rate_rule", entityId:ruleId, description:"Aturan high season dinonaktifkan." });
  revalidatePath("/rates");
  redirect("/rates");
}

export async function inventoryMovementAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "manager") redirect("/dashboard");
  const kind = String(formData.get("kind") ?? "");
  const itemId = Number(formData.get("item_id"));
  const qty = Number(formData.get("qty"));
  const roomId = Number(formData.get("room_id") || 0);
  const note = String(formData.get("note") ?? "").trim();
  if (!Number.isInteger(itemId) || !Number.isInteger(qty) || qty === 0 || !["restock","transfer","adjust_center","adjust_room"].includes(kind)) redirect("/inventory");
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    if (kind === "restock") {
      if (qty < 1) throw new Error("Jumlah restock harus positif.");
      await connection.query("UPDATE inventory_items SET central_stock=central_stock+? WHERE id=?", [qty,itemId]);
      await connection.query(
        "INSERT INTO stock_movements (item_id,movement_type,central_delta,note,created_by) VALUES (?,'restock_central',?,?,?)",
        [itemId,qty,note,user.id],
      );
      await auditLog({ action:"STOCK_RESTOCK", userId:user.id, username:user.username, role:user.role, entityType:"inventory_item", entityId:itemId, description:"Stok pusat ditambah.", newValues:{ qty,note } });
    } else if (kind === "transfer") {
      if (qty < 1) throw new Error("Jumlah transfer harus positif.");
      if (!Number.isInteger(roomId) || roomId < 1) throw new Error("Kamar wajib dipilih.");
      const [stockRows] = await connection.query("SELECT central_stock FROM inventory_items WHERE id=? FOR UPDATE", [itemId]);
      if (Number((stockRows as Array<{ central_stock:number }>)[0]?.central_stock) < qty) throw new Error("Stok pusat tidak mencukupi.");
      await connection.query("UPDATE inventory_items SET central_stock=central_stock-? WHERE id=?", [qty,itemId]);
      await connection.query(
        "INSERT INTO room_minibar_stock (room_id,item_id,qty,par_qty) VALUES (?,?,0,0) ON DUPLICATE KEY UPDATE qty=qty",
        [roomId,itemId],
      );
      await connection.query("UPDATE room_minibar_stock SET qty=qty+? WHERE room_id=? AND item_id=?", [qty,roomId,itemId]);
      await connection.query(
        "INSERT INTO stock_movements (item_id,room_id,movement_type,central_delta,room_delta,note,created_by) VALUES (?,?,'transfer_to_room',-?,?,?,?,?)",
        [itemId,roomId,qty,qty,note,user.id],
      );
    } else if (kind === "adjust_center") {
      if (!note) throw new Error("Alasan penyesuaian wajib diisi.");
      await connection.query("UPDATE inventory_items SET central_stock=central_stock+? WHERE id=?", [qty,itemId]);
      await connection.query(
        "INSERT INTO stock_movements (item_id,movement_type,central_delta,note,created_by) VALUES (?,'adjustment_central',?,?,?)",
        [itemId,qty,note,user.id],
      );
      await auditLog({ action:"STOCK_ADJUST", userId:user.id, username:user.username, role:user.role, entityType:"inventory_item", entityId:itemId, description:"Stok pusat disesuaikan.", newValues:{ qty,note } });
    } else {
      if (!Number.isInteger(roomId) || roomId < 1 || !note) throw new Error("Kamar dan alasan wajib diisi.");
      await connection.query(
        "INSERT INTO room_minibar_stock (room_id,item_id,qty,par_qty) VALUES (?,?,0,0) ON DUPLICATE KEY UPDATE qty=qty",
        [roomId,itemId],
      );
      await connection.query("UPDATE room_minibar_stock SET qty=qty+? WHERE room_id=? AND item_id=?", [qty,roomId,itemId]);
      await connection.query(
        "INSERT INTO stock_movements (item_id,room_id,movement_type,room_delta,note,created_by) VALUES (?,?,'adjustment_room',?,?,?)",
        [itemId,roomId,qty,note,user.id],
      );
      await auditLog({ action:"STOCK_ADJUST", userId:user.id, username:user.username, role:user.role, entityType:"inventory_item", entityId:itemId, description:"Stok kamar disesuaikan.", newValues:{ roomId,qty,note } });
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    redirect(`/inventory?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal memperbarui stok.")}`);
  } finally {
    connection.release();
  }
  revalidatePath("/inventory");
  redirect("/inventory?success=stock");
}

export async function moveReservationRoomAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const reservationRoomId = Number(formData.get("reservation_room_id"));
  const destinationNumber = String(formData.get("room_number") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!Number.isInteger(reservationId) || !Number.isInteger(reservationRoomId) || !destinationNumber || reason.length < 1) {
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent("Data pindah kamar tidak valid.")}`);
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reservationRows] = await connection.query(
      "SELECT id,status,departure_date FROM reservations WHERE id=? FOR UPDATE",
      [reservationId],
    );
    const reservation = (reservationRows as Array<{ status:string; departure_date:string | Date }>)[0];
    if (!reservation || reservation.status !== "checked_in") throw new Error("Pindah kamar hanya untuk reservasi yang sedang menginap.");

    const [lineRows] = await connection.query(
      "SELECT id,room_id,room_type_id FROM reservation_rooms WHERE id=? AND reservation_id=? FOR UPDATE",
      [reservationRoomId, reservationId],
    );
    const line = (lineRows as Array<{ id:number; room_id:number; room_type_id:number }>)[0];
    if (!line?.room_id) throw new Error("Baris kamar tidak ditemukan.");

    const [destinationRows] = await connection.query(
      "SELECT r.id,r.room_number,r.room_type_id,r.status,rt.name FROM rooms r JOIN room_types rt ON rt.id=r.room_type_id WHERE r.room_number=? AND r.is_active=1 FOR UPDATE",
      [destinationNumber],
    );
    const destination = (destinationRows as Array<{ id:number; room_number:string; room_type_id:number; status:string; name:string }>)[0];
    if (!destination || destination.status !== "available") throw new Error("Kamar tujuan tidak tersedia.");

    const today = new Date().toLocaleDateString("en-CA");
    const [sourceRows] = await connection.query("SELECT room_number,status FROM rooms WHERE id=? FOR UPDATE", [line.room_id]);
    const source = (sourceRows as Array<{ room_number:string }>)[0];

    await connection.query("UPDATE rooms SET status='occupied' WHERE id=?", [destination.id]);
    await connection.query("UPDATE rooms SET status='dirty' WHERE id=?", [line.room_id]);
    await connection.query("UPDATE reservation_rooms SET room_id=? WHERE id=?", [destination.id, reservationRoomId]);

    const [futureNights] = await connection.query(
      "SELECT id,night_date FROM stay_nights WHERE reservation_room_id=? AND night_date>=? FOR UPDATE",
      [reservationRoomId, today],
    );
    for (const night of futureNights as Array<{ id:number }>) {
      await connection.query("DELETE FROM stay_nights WHERE id=?", [night.id]);
    }

    const departure = new Date(reservation.departure_date).toISOString().slice(0,10);
    const nights = await calculateStay(destination.room_type_id, today, departure);
    for (const night of nights) {
      await connection.query(
        "INSERT INTO stay_nights (reservation_room_id,night_date,room_id,rate,rate_basis) VALUES (?,?,?,?,?)",
        [reservationRoomId, night.date, destination.id, night.rate, night.basis],
      );
    }

    await connection.query(
      "INSERT INTO room_moves (reservation_room_id,from_room_id,to_room_id,reason,moved_by,moved_at) VALUES (?,?,?,?,?,NOW())",
      [reservationRoomId, line.room_id, destination.id, reason, user.id],
    );
    await connection.commit();
    await auditLog({
      action:"ROOM_MOVE",
      userId:user.id,
      username:user.username,
      role:user.role,
      entityType:"reservation",
      entityId:reservationId,
      description:`Pindah kamar dari ${source?.room_number ?? "-"} ke ${destination.room_number}.`,
      newValues:{ from:source?.room_number, to:destination.room_number, reason },
    });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal pindah kamar.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=move`);
}

export async function extendReservationAction(formData: FormData) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") redirect("/dashboard");
  const reservationId = Number(formData.get("reservation_id"));
  const newDeparture = String(formData.get("departure_date") ?? "");
  if (!Number.isInteger(reservationId) || !newDeparture) {
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent("Tanggal keberangkatan baru tidak valid.")}`);
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [reservationRows] = await connection.query(
      "SELECT status,departure_date,arrival_date FROM reservations WHERE id=? FOR UPDATE",
      [reservationId],
    );
    const reservation = (reservationRows as Array<{ status:string; departure_date:string | Date; arrival_date:string | Date }>)[0];
    if (!reservation || reservation.status !== "checked_in") throw new Error("Perpanjang hanya untuk tamu yang sedang menginap.");
    const oldDeparture = new Date(reservation.departure_date).toISOString().slice(0,10);
    if (newDeparture <= oldDeparture) throw new Error("Tanggal baru harus setelah tanggal keberangkatan lama.");
    const totalNights = Math.floor((new Date(newDeparture).getTime() - new Date(reservation.arrival_date).getTime()) / 86400000);
    if (totalNights > 30) throw new Error("Durasi menginap maksimal 30 malam.");

    const [lines] = await connection.query(
      "SELECT rr.id,rr.room_id,rt.id AS room_type_id FROM reservation_rooms rr JOIN room_types rt ON rt.id=rr.room_type_id WHERE rr.reservation_id=? FOR UPDATE",
      [reservationId],
    );
    let addedCost = 0;
    for (const line of lines as Array<{ id:number; room_id:number; room_type_id:number }>) {
      if (!line.room_id) throw new Error("Kamar reservasi belum dipilih.");
      const nights = await calculateStay(line.room_type_id, oldDeparture, newDeparture);
      for (const night of nights) {
        await connection.query(
          "INSERT INTO stay_nights (reservation_room_id,night_date,room_id,rate,rate_basis) VALUES (?,?,?,?,?)",
          [line.id, night.date, line.room_id, night.rate, night.basis],
        );
        addedCost += night.rate;
      }
    }
    await connection.query("UPDATE reservations SET departure_date=? WHERE id=?", [newDeparture,reservationId]);
    await connection.commit();
    await auditLog({
      action:"EXTEND_STAY",
      userId:user.id,
      username:user.username,
      role:user.role,
      entityType:"reservation",
      entityId:reservationId,
      description:"Tanggal menginap diperpanjang.",
      newValues:{ from:oldDeparture,to:newDeparture,addedCost },
    });
  } catch (error) {
    await connection.rollback();
    redirect(`/reservations/${reservationId}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal memperpanjang menginap.")}`);
  } finally {
    connection.release();
  }
  revalidatePath(`/reservations/${reservationId}`);
  redirect(`/reservations/${reservationId}?success=extend`);
}
