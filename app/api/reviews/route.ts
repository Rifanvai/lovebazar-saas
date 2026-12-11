/**
 * Love Bazar SaaS — Reviews API
 * POST /api/reviews — submit a customer review (stored as 'pending';
 *                     the vendor approves it in the dashboard).
 * GET  /api/reviews?product_id=…&vendor_id=… — approved reviews only,
 *                     newest first.
 *
 * POST guards (spam hole closed, migration 0009 wave):
 *   - when product_id is given, the product must exist AND belong to
 *     the vendor (400 otherwise);
 *   - comment is capped at 1000 characters (400 if longer);
 *   - an identical (product_id, reviewer, rating, comment) in the
 *     last 24h is a duplicate (409);
 *   - more than 20 reviews for one product in the last hour is
 *     rate-limited (429); without a product_id the same cap applies
 *     per vendor.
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

type ReviewBody = {
  vendor_id?: unknown;
  product_id?: unknown;
  product_title?: unknown;
  customer_name?: unknown;
  rating?: unknown;
  comment?: unknown;
};

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

function getClient() {
  try {
    return { supabase: serviceClient(), error: null as null | NextResponse };
  } catch {
    return {
      supabase: null,
      error: NextResponse.json(
        { success: false, error: "Server is not configured. Please try again later." },
        { status: 500 }
      ),
    };
  }
}

export async function POST(req: NextRequest) {
  let body: ReviewBody;
  try {
    body = (await req.json()) as ReviewBody;
  } catch {
    return badRequest("Invalid JSON body.");
  }

  const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
  const productId =
    typeof body.product_id === "string" && body.product_id.trim()
      ? body.product_id.trim()
      : null;
  const productTitle =
    typeof body.product_title === "string" && body.product_title.trim()
      ? body.product_title.trim()
      : "Product";
  const customerName =
    typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  const rating =
    typeof body.rating === "number" ? body.rating : Number(body.rating);
  const comment =
    typeof body.comment === "string" ? body.comment.trim() : "";

  /* ---- Field validation ---- */
  if (!vendorId) return badRequest("vendor_id is required.");
  if (customerName.length < 2) {
    return badRequest("Please enter your name.");
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return badRequest("Rating must be a whole number from 1 to 5.");
  }
  if (comment.length < 3) {
    return badRequest("Please write a short review (at least 3 characters).");
  }
  if (comment.length > 1000) {
    return badRequest("Please keep your review under 1000 characters.");
  }

  const { supabase, error } = getClient();
  if (error || !supabase) return error as NextResponse;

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

  /* ---- When a product is named, it must exist AND belong to this
     vendor — otherwise anyone could attach reviews to any product. ---- */
  if (productId) {
    const { data: product, error: pErr } = await supabase
      .from("products")
      .select("id, vendor_id")
      .eq("id", productId)
      .single();
    if (pErr || !product || product.vendor_id !== vendorId) {
      return badRequest("Product not found for this vendor.");
    }
  }

  /* ---- Dedupe: identical (product, reviewer, rating, comment) in
     the last 24h is the same review submitted twice (409). ---- */
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let dupQuery = supabase
    .from("reviews")
    .select("id")
    .eq("vendor_id", vendorId)
    .eq("customer_name", customerName)
    .eq("rating", rating)
    .eq("comment", comment)
    .gte("created_at", dayAgo)
    .limit(1);
  dupQuery =
    productId === null
      ? dupQuery.is("product_id", null)
      : dupQuery.eq("product_id", productId);
  const { data: dupes, error: dupErr } = await dupQuery;
  if (dupErr) {
    return NextResponse.json(
      { success: false, error: "Could not save the review. Please try again." },
      { status: 500 }
    );
  }
  if (dupes && dupes.length > 0) {
    return NextResponse.json(
      { success: false, error: "This review was already submitted." },
      { status: 409 }
    );
  }

  /* ---- Rate limit: more than 20 reviews for one product in the last
     hour is spam (429). Without a product_id the same cap applies
     per vendor, so a general-review flood cannot bypass it. ---- */
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  let rateQuery = supabase
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId)
    .gte("created_at", hourAgo);
  rateQuery =
    productId === null
      ? rateQuery.is("product_id", null)
      : rateQuery.eq("product_id", productId);
  const { count: recentCount, error: rateErr } = await rateQuery;
  if (rateErr) {
    return NextResponse.json(
      { success: false, error: "Could not save the review. Please try again." },
      { status: 500 }
    );
  }
  if ((recentCount ?? 0) >= 20) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many reviews right now. Please try again later.",
      },
      { status: 429 }
    );
  }

  const { data: review, error: insErr } = await supabase
    .from("reviews")
    .insert({
      vendor_id: vendorId,
      product_id: productId,
      product_title: productTitle,
      customer_name: customerName,
      rating,
      comment,
      status: "pending",
    })
    .select("id")
    .single();

  if (insErr || !review) {
    return NextResponse.json(
      { success: false, error: "Could not save the review. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { success: true, review_id: review.id },
    { status: 201 }
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const productId = (searchParams.get("product_id") ?? "").trim();
  const vendorId = (searchParams.get("vendor_id") ?? "").trim();
  if (!productId && !vendorId) {
    return badRequest("product_id or vendor_id is required.");
  }

  const { supabase, error } = getClient();
  if (error || !supabase) return error as NextResponse;

  // Approved reviews only — pending / hidden / reported never leak out.
  // M7: 500, not 50 — the product page's average rating is computed from
  // this set, so a product past 50 approved reviews would otherwise get
  // an average over only its newest 50. Same residual cap note as the
  // storefront queries; 500 is far past any realistic product today.
  let query = supabase
    .from("reviews")
    .select("customer_name, rating, comment, created_at")
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(500);
  if (productId) query = query.eq("product_id", productId);
  if (vendorId) query = query.eq("vendor_id", vendorId);

  const { data, error: qErr } = await query;
  if (qErr) {
    return NextResponse.json(
      { success: false, error: "Could not load reviews. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, reviews: data ?? [] });
}
