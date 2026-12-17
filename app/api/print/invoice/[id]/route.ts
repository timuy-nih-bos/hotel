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
  const reservationId = Number(id);
  if (!Number.isInteger(reservationId)) notFound();

  const [invoiceRows] = await db.query(
    `SELECT i.*,r.reservation_no,r.arrival_date,r.departure_date,r.checked_out_at,
            g.full_name,g.phone,g.address,u.full_name AS issued_name
     FROM invoices i
     JOIN reservations r ON r.id=i.reservation_id
     JOIN guests g ON g.id=r.guest_id
     JOIN users u ON u.id=i.issued_by
     WHERE i.reservation_id=?`,
    [reservationId],
  );
  const invoice = (invoiceRows as Array<Record<string, unknown>>)[0];
  if (!invoice) notFound();

  const [profileRows] = await db.query(
    "SELECT name,address,phone,invoice_footer FROM hotel_profile WHERE id=1",
  );
  const profile = (profileRows as Array<Record<string, unknown>>)[0] ?? {};
  const [nightRows] = await db.query(
    `SELECT r.room_number,rt.name AS type_name,sn.night_date,sn.rate,sn.rate_basis
     FROM stay_nights sn JOIN rooms r ON r.id=sn.room_id
     JOIN reservation_rooms rr ON rr.id=sn.reservation_room_id
     JOIN room_types rt ON rt.id=r.room_type_id
     WHERE rr.reservation_id=? ORDER BY r.room_number,sn.night_date`,
    [reservationId],
  );
  const [chargeRows] = await db.query(
    "SELECT description,qty,unit_price,amount FROM charges WHERE reservation_id=? AND is_voided=0 ORDER BY id",
    [reservationId],
  );
  const [paymentRows] = await db.query(
    "SELECT payment_no,payment_type,method,amount FROM payments WHERE reservation_id=? AND is_voided=0 ORDER BY id",
    [reservationId],
  );

  const nights = nightRows as Array<Record<string, unknown>>;
  const charges = chargeRows as Array<Record<string, unknown>>;
  const payments = paymentRows as Array<Record<string, unknown>>;
  const height = 1754 + Math.max(0, nights.length + charges.length + payments.length - 18) * 26;
  const nightLines = nights.map((night) =>
    `<text x="90" y="${280 + nights.indexOf(night) * 30}" font-size="18" fill="#263a40">Kamar ${escapeXml(night.room_number)} - ${escapeXml(night.type_name)} | ${escapeXml(night.night_date)} | ${rupiah(night.rate)}</text>`,
  ).join("");
  const chargeLines = charges.map((charge) =>
    `<text x="90" y="${390 + charges.indexOf(charge) * 30}" font-size="18" fill="#263a40">${escapeXml(charge.description)} (${escapeXml(charge.qty)} x ${rupiah(charge.unit_price)}) | ${rupiah(charge.amount)}</text>`,
  ).join("");
  const paymentLines = payments.map((payment) =>
    `<text x="90" y="${1120 + payments.indexOf(payment) * 30}" font-size="18" fill="#263a40">${escapeXml(payment.payment_no)} - ${escapeXml(payment.payment_type)} (${escapeXml(payment.method)}) | ${rupiah(payment.amount)}</text>`,
  ).join("");

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1240" height="${height}">
      <rect width="1240" height="${height}" fill="#ffffff"/>
      <rect x="70" y="70" width="1100" height="130" rx="12" fill="#143340"/>
      <text x="100" y="125" font-family="Arial" font-size="34" font-weight="700" fill="#ffffff">${escapeXml(profile.name)}</text>
      <text x="100" y="165" font-family="Arial" font-size="18" fill="#d7e5e8">${escapeXml(profile.address)} ${escapeXml(profile.phone)}</text>
      <text x="1170" y="125" text-anchor="end" font-family="Arial" font-size="34" font-weight="700" fill="#ffffff">INVOICE</text>
      <text x="1170" y="165" text-anchor="end" font-family="Arial" font-size="18" fill="#d7e5e8">${escapeXml(invoice.invoice_no)}</text>
      <text x="90" y="245" font-family="Arial" font-size="18" fill="#263a40">Reservasi: ${escapeXml(invoice.reservation_no)}</text>
      <text x="90" y="270" font-family="Arial" font-size="18" fill="#263a40">Tamu: ${escapeXml(invoice.full_name)} | ${escapeXml(invoice.phone)} | ${escapeXml(invoice.address)}</text>
      ${nightLines}
      <text x="90" y="350" font-family="Arial" font-size="22" font-weight="700" fill="#263a40">Extra charge</text>
      ${chargeLines}
      <text x="90" y="1080" font-family="Arial" font-size="22" font-weight="700" fill="#263a40">Pembayaran</text>
      ${paymentLines}
      <rect x="760" y="${height-220}" width="390" height="140" rx="10" fill="#f1f8f6"/>
      <text x="790" y="${height-180}" font-family="Arial" font-size="18" fill="#53686e">Kamar: ${rupiah(invoice.room_total)}</text>
      <text x="790" y="${height-150}" font-family="Arial" font-size="18" fill="#53686e">Charge: ${rupiah(invoice.charges_total)}</text>
      <text x="790" y="${height-115}" font-family="Arial" font-size="24" font-weight="700" fill="#167c79">TOTAL: ${rupiah(invoice.grand_total)}</text>
      <text x="90" y="${height-55}" font-family="Arial" font-size="16" fill="#64777d">${escapeXml(profile.invoice_footer)}</text>
    </svg>`;

  await db.query("UPDATE invoices SET print_count=print_count+1 WHERE id=?", [invoice.id]);
  await auditLogForPrint(user, "INVOICE_PRINT", "invoice", Number(invoice.id), `Invoice ${invoice.invoice_no} dicetak.`);
  const png = await svgToPng(svg);
  return new Response(png, {
    headers: {
      "Content-Type":"image/png",
      "Cache-Control":"no-store",
      "Content-Disposition":`inline; filename="${String(invoice.invoice_no).replaceAll("/","-")}.png"`,
    },
  });
}

async function auditLogForPrint(
  user: {id:number;username:string;role:string},
  action:string,
  entityType:string,
  entityId:number,
  description:string,
) {
  const { auditLog } = await import("@/lib/audit");
  await auditLog({ action,userId:user.id,username:user.username,role:user.role,entityType,entityId,description });
}
