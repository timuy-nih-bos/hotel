import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getSession();
  if (!user || user.role !== "receptionist") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const source = searchParams.get("source") === "phone" ? "phone" : "walk_in";
  const arrival = searchParams.get("arrival") ?? "";
  const departure = searchParams.get("departure") ?? "";
  if (!arrival || !departure || departure <= arrival) {
    return NextResponse.json({ error: "Rentang tanggal tidak valid" }, { status: 400 });
  }

  const [typeRows] = await db.query(
    "SELECT id FROM room_types WHERE is_active=1 ORDER BY name",
  );
  const stocks: Record<number, number> = {};

  for (const type of typeRows as Array<{ id: number }>) {
    const roomTypeId = Number(type.id);
    if (source === "walk_in") {
      const [candidateRows] = await db.query(
        `SELECT r.id
           FROM rooms r
          WHERE r.room_type_id=? AND r.is_active=1 AND r.status='available'
            AND NOT EXISTS (
              SELECT 1 FROM reservation_rooms rr
              JOIN reservations res ON res.id=rr.reservation_id
              WHERE rr.room_id=r.id
                AND res.status NOT IN ('cancelled','no_show','checked_out')
                AND res.arrival_date < ? AND res.departure_date > ?
            )
          ORDER BY r.room_number`,
        [roomTypeId, departure, arrival],
      );
      const [nullLines] = await db.query(
        `SELECT COUNT(*) AS quantity
           FROM reservation_rooms rr
           JOIN reservations res ON res.id=rr.reservation_id
          WHERE rr.room_type_id=? AND rr.room_id IS NULL
            AND res.status NOT IN ('cancelled','no_show','checked_out')
            AND res.arrival_date < ? AND res.departure_date > ?`,
        [roomTypeId, departure, arrival],
      );
      const candidateCount = (candidateRows as Array<unknown>).length;
      const reservedCount = Number((nullLines as Array<{ quantity: number }>)[0]?.quantity ?? 0);
      stocks[roomTypeId] = Math.max(0, candidateCount - reservedCount);
    } else {
      const [roomRows] = await db.query(
        "SELECT id FROM rooms WHERE room_type_id=? AND is_active=1",
        [roomTypeId],
      );
      const [lineRows] = await db.query(
        `SELECT COUNT(*) AS quantity
           FROM reservation_rooms rr
           JOIN reservations res ON res.id=rr.reservation_id
          WHERE rr.room_type_id=? 
            AND res.status NOT IN ('cancelled','no_show','checked_out')
            AND res.arrival_date < ? AND res.departure_date > ?`,
        [roomTypeId, departure, arrival],
      );
      const reservedCount = Number((lineRows as Array<{ quantity: number }>)[0]?.quantity ?? 0);
      stocks[roomTypeId] = Math.max(0, (roomRows as Array<unknown>).length - reservedCount);
    }
  }

  return NextResponse.json({ stocks });
}
