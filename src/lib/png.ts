import sharp from "sharp";

export function escapeXml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function rupiah(value: unknown) {
  return `Rp ${Number(value ?? 0).toLocaleString("id-ID")}`;
}

export async function svgToPng(svg: string) {
  return sharp(Buffer.from(svg)).png().toBuffer();
}
