/**
 * Love Bazar SaaS — Leads API
 * POST /api/leads
 *
 * Records an abandoned checkout (a customer who started checkout but
 * did not finish) as a lead for the vendor to follow up. Called by the
 * storefront when a customer leaves the checkout page with a valid
 * name + phone filled in.
 *
 * Dedupe: an identical (vendor_id, customer_phone, product_title) lead
 * created in the last 24h is NOT inserted again — the call still
 * returns success so the storefront never blocks on it. The phone is
 * NORMALIZED before comparing and storing (digits only; a leading
 * country code 880 becomes 0), so "01712-345678" and "01712345678"
 * dedupe against each other instead of creating two leads.
 *
 * Optional product_id (uuid) is accepted and stored when provided.
 *
 * Uses the Supabase service-role key (SUPABASE_SERVICE_ROLE_KEY) —
 * never expose this key to the client.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const PHONE_RE = /^01[3-9]\d{8}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Normalize a Bangladesh mobile number for dedupe + storage: digits
 * only, and a leading country code 880 becomes the local 0 prefix, so
 * "01712-345678", "+8801712345678" and "01712345678" are one number. */
function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("880")) return `0${digits.slice(3)}`;
  return digits;
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase server env vars are not set.");
  }
  return createClient(url, key);
}

type LeadBody = {
  vendor_id?: unknown;
  customer_name?: unknown;
  customer_phone?: unknown;
  product_title?: unknown;
  product_img?: unknown;
  product_id?: unknown;
};

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

export async function POST(req: NextRequest) {
  let body: LeadBody;
  try {
    body = (await req.json()) as LeadBody;
  } catch {
    return badRequest("Invalid JSON body.");
  }

  const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
  const customerName =
    typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  const customerPhone =
    typeof body.customer_phone === "string"
      ? normalizePhone(body.customer_phone.trim())
      : "";
  const productTitle =
    typeof body.product_title === "string" && body.product_title.trim()
      ? body.product_title.trim()
      : "Product";
  const productImg =
    typeof body.product_img === "string" ? body.product_img.trim() : null;
  // Optional product link (migration 0009: leads.product_id). Only a
  // well-formed uuid is stored; anything else is ignored, never a 500.
  const productId =
    typeof body.product_id === "string" && UUID_RE.test(body.product_id.trim())
      ? body.product_id.trim()
      : null;

  /* ---- Field validation (on the NORMALIZED phone, so "+880..." and
     "01712-..." forms are accepted and stored as one number) ---- */
  if (!vendorId) return badRequest("vendor_id is required.");
  if (customerName.length < 2) {
    return badRequest("Please enter your full name.");
  }
  if (!PHONE_RE.test(customerPhone)) {
    return badRequest(
      "Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX)."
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

  /* ---- Verify vendor exists (a bad vendor_id would fail the FK) ---- */
  const { data: vendor, error: vErr } = await supabase
    .from("vendors")
    .select("id")
    .eq("id", vendorId)
    .single();
  if (vErr || !vendor) {
    return NextResponse.json(
      { success: false, error: "Vendor not found." },
      { status: 404 }
    );
  }

  /* ---- Dedupe: same vendor + phone + product within the last 24h ---- */
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: existing, error: dErr } = await supabase
    .from("leads")
    .select("id")
    .eq("vendor_id", vendorId)
    .eq("customer_phone", customerPhone)
    .eq("product_title", productTitle)
    .gte("created_at", since)
    .limit(1);
  if (dErr) {
    return NextResponse.json(
      { success: false, error: "Could not save the lead. Please try again." },
      { status: 500 }
    );
  }
  if (existing && existing.length > 0) {
    return NextResponse.json({ success: true, duplicate: true }, { status: 200 });
  }

  const { data: lead, error: insErr } = await supabase
    .from("leads")
    .insert({
      vendor_id: vendorId,
      customer_name: customerName,
      customer_phone: customerPhone,
      product_title: productTitle,
      product_img: productImg,
      product_id: productId,
      contacted: false,
    })
    .select("id")
    .single();

  if (insErr || !lead) {
    return NextResponse.json(
      { success: false, error: "Could not save the lead. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { success: true, lead_id: lead.id, duplicate: false },
    { status: 201 }
  );
}
