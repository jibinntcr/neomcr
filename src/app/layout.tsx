import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { FleetProvider } from "@/context/fleet-context";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "LORRYFLEET | Interstate Dispatch, Lorry Hire Vouchers & Freight Control",
  description:
    "Mobile-first interstate truck dispatch, A4 lorry hire PDF voucher generator, and freight margin reconciliation platform.",
  applicationName: "LORRYFLEET",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "LORRYFLEET",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B1D3A",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <FleetProvider>
          <AppShell>{children}</AppShell>
          <Toaster position="top-right" richColors closeButton />
        </FleetProvider>
      </body>
    </html>
  );
}
