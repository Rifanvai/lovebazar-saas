/**
 * Love Bazar SaaS — Coupon availability API (read-only)
 * GET /api/coupons/available?vendor_id=…&subtotal=…
 *
 * MASTER product page (2026-12-11): the reference page shows a
 * "SPECIAL VOUCHER" badge ONLY when the product genuinely has an
 * applicable voucher. Coupons are vendor-wide (no per-product scope
 * in the coupons table) and RLS allows only the vendor to read them,
 * so the public product page cannot check directly — this route
 * answers the one question the badge needs, with the SAME rules the
 * checkout's /api/coupons/validate uses (active, not expired, usage
 * limit, min_order against the subtotal).
 *
 * Success: { available: boolean }
 * No coupon codes, values or discounts are ever returned — the badge
 * must never leak a code the customer has not entered.
 *
 * Uses the Supabase service-role key (SUPABASE_SERVICE_ROLE_KEY) —
 * never expose this key to the client.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase server env vars are not set.");
  }
  return createClient(url, key);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const vendorId = (searchParams.get("vendor_id") ?? "").trim();
  const subtotalRaw = (searchParams.get("subtotal") ?? "").trim();

  if (!vendorId) {
    return NextResponse.json(
      { available: false, error: "vendor_id is required." },
      { status: 400 }
    );
  }
  const subtotal = Number(subtotalRaw);
  if (subtotalRaw === "" || !Number.isFinite(subtotal) || subtotal < 0) {
    return NextResponse.json(
      { available: false, error: "subtotal must be a number >= 0." },
      { status: 400 }
    );
  }

  let supabase: ReturnType<typeof serviceClient>;
  try {
    supabase = serviceClient();
  } catch {
    return NextResponse.json(
      { available: false, error: "Server is not configured." },
      { status: 500 }
    );
  }

  const { data: coupons, error: cErr } = await supabase
    .from("coupons")
    .select("min_order, expiry, usage_limit, used, active")
    .eq("vendor_id", vendorId)
    .eq("active", true);
  if (cErr) {
    return NextResponse.json(
      { available: false, error: "Could not check coupons." },
      { status: 500 }
    );
  }

  // Same rules as /api/coupons/validate: not expired, usage limit
  // not reached, and the subtotal reaches min_order.
  const today = new Date().toISOString().slice(0, 10);
  const available = (coupons ?? []).some((coupon) => {
    if (coupon.expiry && coupon.expiry < today) return false;
    if (coupon.usage_limit > 0 && coupon.used >= coupon.usage_limit) {
      return false;
    }
    if (subtotal < Number(coupon.min_order ?? 0)) return false;
    return true;
  });

  return NextResponse.json({ available });
}
