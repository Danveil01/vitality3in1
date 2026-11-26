import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Vitality Purified Mineral Water | Techiman, Ghana",
    template: "%s | Vitality Purified Mineral Water",
  },
  description:
    "Pure sachet water, chilled sachets and ice blocks delivered fresh across Bono and Bono East. Order Vitality Purified Mineral Water today.",
  icons: { icon: "/images/dove.png" },
};

export const viewport: Viewport = { themeColor: "#0e2d6e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Oleo+Script:wght@400;700&family=Open+Sans:wght@400;600;700;800&family=Poppins:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
