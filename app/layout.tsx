import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SIMHOTEL",
  description: "Sistem operasional Hotel Nusantara",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <head>
        <link rel="stylesheet" href="/assets/css/app.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
