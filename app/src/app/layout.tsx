import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { AppStatus } from "@/features/pwa/app-status";
import "./globals.css";

// Inter 4 (OFL-1.1) disimpan lokal di src/app/fonts; build tidak mengunduh font.
const inter = localFont({
  src: "./fonts/inter-latin-wght.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: {
    default: "SIMP 2.0",
    template: "%s • SIMP 2.0",
  },
  description: "Sistem Informasi Monitoring Proyek • prototipe data simulasi",
  applicationName: "SIMP 2.0",
  appleWebApp: { title: "SIMP 2.0", capable: true, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#123b58",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Suspense>
          <AppStatus />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
