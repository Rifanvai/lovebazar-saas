import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaInstall from "@/components/pwa-install";

export const metadata: Metadata = {
  title: "Love Bazar — Mini-Store & Landing Page Builder for F-commerce Sellers",
  description:
    "No website? Create high-converting landing pages in 2 minutes. Pay only ৳5 per order. Free mini-store for Facebook and TikTok sellers in Bangladesh.",
  manifest: "/manifest.webmanifest",
  applicationName: "Love Bazar",
  appleWebApp: {
    capable: true,
    title: "Love Bazar",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" }],
    apple: [{ url: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FF005A",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased bg-white text-gray-900">
        {children}
        <PwaInstall />
      </body>
    </html>
  );
}
