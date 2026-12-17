import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { escapeXml, rupiah, svgToPng } from "@/lib/png";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSession();
  if (!user || !["receptionist","manager"].includes(user.role)) {
    return new Response("Forbidden", { status: 403 });
  }
  const { id } = await params;
  const paymentId = Number(id);
  if (!Number.isInteger(paymentId)) notFound();

  const [rows] = await db.query(
    `SELECT p.*,r.reservation_no,g.full_name,u.full_name AS cashier_name
     FROM payments p JOIN reservations r ON r.id=p.reservation_id
     JOIN guests g ON g.id=r.guest_id JOIN users u ON u.id=p.received_by
     WHERE p.id=?`,
    [paymentId],
  );
  const payment = (rows as Array<Record<string, unknown>>)[0];
  if (!payment) notFound();
  if (user.role === "receptionist" && Number(payment.received_by) !== user.id) {
    return new Response("Forbidden", { status: 403 });
  }
  const [profileRows] = await db.query("SELECT name,address,phone FROM hotel_profile WHERE id=1");
  const profile = (profileRows as Array<Record<string, unknown>>)[0] ?? {};

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="576" height="760">
      <rect width="576" height="760" fill="#ffffff"/>
      <text x="288" y="70" text-anchor="middle" font-family="Arial" font-size="28" font-weight="700" fill="#143340">${escapeXml(profile.name)}</text>
      <text x="288" y="105" text-anchor="middle" font-family="Arial" font-size="16" fill="#53686e">${escapeXml(profile.address)}</text>
      <line x1="50" y1="135" x2="526" y2="135" stroke="#aebec2"/>
      <text x="50" y="180" font-family="Arial" font-size="18" font-weight="700" fill="#263a40">STRUK ${String(payment.payment_type ?? "").toUpperCase()}</text>
      <text x="50" y="215" font-family="Arial" font-size="16" fill="#263a40">No. ${escapeXml(payment.payment_no)}</text>
      <text x="50" y="250" font-family="Arial" font-size="16" fill="#263a40">Reservasi: ${escapeXml(payment.reservation_no)}</text>
      <text x="50" y="285" font-family="Arial" font-size="16" fill="#263a40">Tamu: ${escapeXml(payment.full_name)}</text>
      <text x="50" y="320" font-family="Arial" font-size="16" fill="#263a40">Kasir: ${escapeXml(payment.cashier_name)}</text>
      <line x1="50" y1="350" x2="526" y2="350" stroke="#d8e2e4"/>
      <text x="50" y="395" font-family="Arial" font-size="20" fill="#263a40">Nominal</text>
      <text x="526" y="395" text-anchor="end" font-family="Arial" font-size="24" font-weight="700" fill="#167c79">${rupiah(payment.amount)}</text>
      <text x="50" y="440" font-family="Arial" font-size="16" fill="#263a40">Metode: ${escapeXml(payment.method).toUpperCase()}</text>
      ${payment.edc_approval_code ? `<text x="50" y="475" font-family="Arial" font-size="16" fill="#263a40">Approval: ${escapeXml(payment.edc_approval_code)}</text>` : ""}
      ${payment.edc_card_last4 ? `<text x="50" y="510" font-family="Arial" font-size="16" fill="#263a40">Kartu: ****${escapeXml(payment.edc_card_last4)}</text>` : ""}
      ${payment.cash_tendered ? `<text x="50" y="475" font-family="Arial" font-size="16" fill="#263a40">Uang diterima: ${rupiah(payment.cash_tendered)}</text><text x="50" y="510" font-family="Arial" font-size="16" fill="#263a40">Kembalian: ${rupiah(Number(payment.cash_tendered)-Number(payment.amount))}</text>` : ""}
      <text x="288" y="650" text-anchor="middle" font-family="Arial" font-size="18" fill="#263a40">Terima kasih</text>
    </svg>`;

  const { auditLog } = await import("@/lib/audit");
  await auditLog({ action:"RECEIPT_PRINT", userId:user.id, username:user.username, role:user.role, entityType:"payment", entityId:paymentId, description:`Struk ${payment.payment_no} dicetak.` });
  const png = await svgToPng(svg);
  return new Response(png, {
    headers:{
      "Content-Type":"image/png",
      "Cache-Control":"no-store",
      "Content-Disposition":`inline; filename="${String(payment.payment_no).replaceAll("/","-")}.png"`,
    },
  });
}
