/**
 * Love Bazar SaaS — Coupon validation API (read-only)
 * GET /api/coupons/validate?vendor_id=…&code=…&subtotal=…
 *
 * Same rules as the order API (active, not expired, usage limit,
 * min_order against the subtotal). Discount applies to the SUBTOTAL
 * only: percent is capped at 90%, flat is capped at the subtotal.
 * No writes — the coupon's `used` count is only incremented when an
 * order using it is actually created (POST /api/orders/create).
 *
 * Success: { valid: true, discount, kind, value }
 * Failure: { valid: false, error }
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

function invalid(message: string, status = 400) {
  return NextResponse.json({ valid: false, error: message }, { status });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const vendorId = (searchParams.get("vendor_id") ?? "").trim();
  const code = (searchParams.get("code") ?? "").trim();
  const subtotalRaw = (searchParams.get("subtotal") ?? "").trim();

  if (!vendorId) return invalid("vendor_id is required.");
  if (!code) return invalid("code is required.");
  const subtotal = Number(subtotalRaw);
  if (subtotalRaw === "" || !Number.isFinite(subtotal) || subtotal < 0) {
    return invalid("subtotal must be a number >= 0.");
  }

  let supabase: ReturnType<typeof serviceClient>;
  try {
    supabase = serviceClient();
  } catch {
    return NextResponse.json(
      { valid: false, error: "Server is not configured. Please try again later." },
      { status: 500 }
    );
  }

  const { data: coupons, error: cErr } = await supabase
    .from("coupons")
    .select("id, code, kind, value, min_order, expiry, usage_limit, used, active")
    .eq("vendor_id", vendorId)
    .eq("active", true);
  if (cErr) {
    return NextResponse.json(
      { valid: false, error: "Could not validate the coupon. Please try again." },
      { status: 500 }
    );
  }

  // Case-insensitive match, never across vendors.
  const coupon = (coupons ?? []).find(
    (c) => typeof c.code === "string" && c.code.toUpperCase() === code.toUpperCase()
  );
  if (!coupon) return invalid("Invalid coupon code.");

  const today = new Date().toISOString().slice(0, 10);
  if (coupon.expiry && coupon.expiry < today) {
    return invalid("This coupon has expired.");
  }
  if (coupon.usage_limit > 0 && coupon.used >= coupon.usage_limit) {
    return invalid("This coupon has reached its usage limit.");
  }
  if (subtotal < Number(coupon.min_order ?? 0)) {
    return invalid(
      `This coupon needs a minimum order of ৳${Number(coupon.min_order ?? 0)}.`
    );
  }

  let discount: number;
  if (coupon.kind === "percent") {
    discount = (subtotal * Math.min(90, Number(coupon.value))) / 100;
  } else {
    discount = Math.min(Number(coupon.value), subtotal);
  }
  discount = Math.round(discount * 100) / 100;

  return NextResponse.json({
    valid: true,
    discount,
    kind: coupon.kind,
    value: Number(coupon.value),
  });
}
