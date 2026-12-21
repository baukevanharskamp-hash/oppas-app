import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";
import { BottomNav, Shell, SideNav } from "@/components/ui";
import { Tour } from "@/components/Tour";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Besloten buurtapp om een oppas te vinden in de wijk.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  appleWebApp: { capable: true, title: "Oppassen", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fbf4e6",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="nl">
      <body className="antialiased">
        <Suspense fallback={null}>
          <AppProvider>
            <SideNav />
            <Shell>{children}</Shell>
            <BottomNav />
            <Tour />
          </AppProvider>
        </Suspense>
      </body>
    </html>
  );
}
