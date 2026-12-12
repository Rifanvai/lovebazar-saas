/**
 * Love Bazar SaaS — Store payment details API (M5 checkout build)
 * GET /api/store-payment?vendor_id=<uuid>
 *
 * Returns ONLY the one vendor's bKash/Nagad numbers (+ account type
 * and instructions) so the product page can offer bKash/Nagad as
 * payment methods. This is a NARROW service-role route by design:
 * `vendors` has NO public SELECT policy and `payment_details` is
 * deliberately absent from the `public_stores` view, so no client
 * query can read these numbers — only this route can, and it returns
 * nothing else from the vendor row: no phone, no email, no credit
 * balance, no tokens, and never another vendor's data.
 *
 * Money goes directly to the seller; Love Bazar holds nothing.
 * No auth on this route (customer-facing by design, same as order
 * creation). No rate limiting here — separate hardening task.
 *
 * Gate: the vendor must exist AND be active AND published — the same
 * two flags the product page requires from public_stores before it
 * renders at all. An unpublished/suspended store's numbers are never
 * served, even to a customer who somehow knows the vendor id.
 *
 * Success: { bkash, nagad, bkash_account_type, nagad_account_type,
 *             bkash_instructions, nagad_instructions }
 *   — every field is a string or null; a null number means the seller
 *   did not save one, so that method is simply not offered.
 * Failure: 400 (vendor_id missing / not UUID-shaped),
 *          404 (vendor not found, inactive, or unpublished),
 *          500 (server not configured).
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Account types the Settings page offers. Anything else stored in
 * payment_details (e.g. typed by an older build) is returned as null
 * rather than passed through unchecked. */
const ACCOUNT_TYPES = ["Personal", "Agent", "Merchant"] as const;
type AccountType = (typeof ACCOUNT_TYPES)[number];

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase server env vars are not set.");
  }
  return createClient(url, key);
}

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function cleanAccountType(value: unknown): AccountType | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return (ACCOUNT_TYPES as readonly string[]).includes(trimmed)
    ? (trimmed as AccountType)
    : null;
}

export async function GET(req: NextRequest) {
  const vendorId = (new URL(req.url).searchParams.get("vendor_id") ?? "").trim();

  if (!vendorId) {
    return NextResponse.json(
      { success: false, error: "vendor_id is required." },
      { status: 400 }
    );
  }
  if (!UUID_RE.test(vendorId)) {
    return NextResponse.json(
      { success: false, error: "vendor_id must be a valid UUID." },
      { status: 400 }
    );
  }

  let supabase: ReturnType<typeof serviceClient>;
  try {
    supabase = serviceClient();
  } catch {
    return NextResponse.json(
      { success: false, error: "Server is not configured. Please try again later." },
      { status: 500 }
    );
  }

  /* Read ONLY payment_details (plus the two gate flags) for this one
   * vendor. Never select the whole row — the vendors row holds secrets
   * (fb_capi_token) and balances that must never leave the server. */
  const { data: vendor, error } = await supabase
    .from("vendors")
    .select("id, is_active, is_published, payment_details")
    .eq("id", vendorId)
    .single();

  if (error || !vendor || !vendor.is_active || !vendor.is_published) {
    return NextResponse.json(
      { success: false, error: "Store not found or unavailable." },
      { status: 404 }
    );
  }

  const details =
    vendor.payment_details && typeof vendor.payment_details === "object"
      ? (vendor.payment_details as Record<string, unknown>)
      : {};

  return NextResponse.json({
    bkash: cleanString(details.bkash),
    nagad: cleanString(details.nagad),
    bkash_account_type: cleanAccountType(details.bkash_account_type),
    nagad_account_type: cleanAccountType(details.nagad_account_type),
    bkash_instructions: cleanString(details.bkash_instructions),
    nagad_instructions: cleanString(details.nagad_instructions),
    /* Fake-order protection: seller opt-in advance delivery charge
       (stored in payment_details JSON). Checkout shows the advance
       payment box only when true. Numbers above are still the only
       payment data exposed. */
    advance_delivery_enabled: details.advance_delivery_enabled === true,
  });
}
