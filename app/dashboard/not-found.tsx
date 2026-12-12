"use client";

/**
 * Love Bazar Seller Dashboard — not found.
 * Route: app/dashboard/not-found.tsx
 *
 * Old links like /dashboard/customize (the removed Store Customize
 * editor) land here instead of a misleading error. Md removed the
 * Store Customizer option 2026-12-12; My Store in the menu opens
 * the seller's own store directly.
 */

import Link from "next/link";
import { LayoutDashboard, Store } from "lucide-react";
import { Card, PageHeader } from "./_lib/ui";
import { STORE_BLUE } from "./_lib/store-preview";

export default function DashboardNotFound() {
  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Page not found"
        subtitle="This dashboard page does not exist — it may have moved."
      />
      <Card className="flex flex-col items-center px-6 py-10 text-center sm:py-14">
        <span
          className="flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{ backgroundColor: "#EFF6FF", color: STORE_BLUE }}
        >
          <Store size={26} />
        </span>
        <p className="mt-4 text-[15px] font-extrabold text-gray-900">
          Looking for store settings?
        </p>
        <p className="mt-1.5 max-w-[420px] text-[13px] leading-relaxed text-gray-500">
          Tap My Store in the menu to see your own store exactly as
          customers see it.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link
            href="/dashboard/store"
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-[#1D4ED8] active:scale-[0.98]"
            style={{ backgroundColor: STORE_BLUE }}
          >
            <Store size={15} /> My Store
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 py-2.5 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
          >
            <LayoutDashboard size={15} /> Dashboard
          </Link>
        </div>
      </Card>
    </div>
  );
}
