import { db } from "./db";

export type NightRate = {
  date: string;
  rate: number;
  basis: "base" | "weekend" | "high_season";
};

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function calculateNightlyRate(roomTypeId: number, date: string): Promise<NightRate> {
  const [typeRows] = await db.query(
    "SELECT base_rate FROM room_types WHERE id = ? AND is_active = 1",
    [roomTypeId],
  );
  const roomType = (typeRows as Array<{ base_rate: number }>)[0];
  if (!roomType) throw new Error("Tipe kamar tidak ditemukan.");

  const [rules] = await db.query(
    `SELECT rule_type, name, start_date, end_date, rate
       FROM rate_rules
      WHERE room_type_id = ? AND is_active = 1
        AND (rule_type = 'weekend' OR (start_date <= ? AND end_date >= ?))
      ORDER BY rule_type, id`,
    [roomTypeId, date, date],
  );

  const candidates: Array<{ rate: number; basis: NightRate["basis"] }> = [];
  for (const rule of rules as Array<{ rule_type: string; rate: number }>) {
    if (rule.rule_type === "high_season") {
      candidates.push({ rate: Number(rule.rate), basis: "high_season" });
    }
  }

  const weekday = new Date(`${date}T12:00:00`).getDay();
  const isoDay = weekday === 0 ? 7 : weekday;
  const [profileRows] = await db.query(
    "SELECT weekend_days FROM hotel_profile WHERE id = 1",
  );
  const weekendDays = String(
    (profileRows as Array<{ weekend_days: string }>)[0]?.weekend_days ?? "5,6",
  ).split(",").map((value) => value.trim());

  if (weekendDays.includes(String(isoDay))) {
    const weekendRule = (rules as Array<{ rule_type: string; rate: number }>).find(
      (rule) => rule.rule_type === "weekend",
    );
    if (weekendRule) {
      candidates.push({ rate: Number(weekendRule.rate), basis: "weekend" });
    }
  }

  if (candidates.length === 0) {
    return { date, rate: Number(roomType.base_rate), basis: "base" };
  }
  candidates.sort((a, b) => a.rate - b.rate);
  return { date, rate: candidates[0].rate, basis: candidates[0].basis };
}

export async function calculateStay(roomTypeId: number, arrivalDate: string, departureDate: string) {
  const nights: NightRate[] = [];
  const cursor = new Date(`${arrivalDate}T12:00:00`);
  const end = new Date(`${departureDate}T12:00:00`);
  while (cursor < end) {
    const date = formatDate(cursor);
    nights.push(await calculateNightlyRate(roomTypeId, date));
    cursor.setDate(cursor.getDate() + 1);
  }
  return nights;
}
