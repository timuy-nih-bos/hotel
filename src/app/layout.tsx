import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SIMHOTEL",
  description: "Sistem operasional Hotel Nusantara",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
