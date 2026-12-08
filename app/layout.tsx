import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Love Bazar — Mini-Store & Landing Page Builder for F-commerce Sellers",
  description:
    "No website? Create high-converting landing pages in 2 minutes. Pay only ৳5 per order. Free mini-store for Facebook and TikTok sellers in Bangladesh.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased bg-white text-gray-900">{children}</body>
    </html>
  );
}
