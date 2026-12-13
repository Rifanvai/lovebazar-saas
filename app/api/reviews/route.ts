/**
 * Love Bazar SaaS — Reviews API (existing reviews table, migration 0007;
 * verified-purchase link + helpful count added by migration 0030).
 *
 * POST /api/reviews — submit a review. VERIFIED PURCHASERS ONLY
 *   (Md, 2026-12-13): the customer enters the mobile number used for
 *   their order; the server must find a DELIVERED order for this
 *   vendor + product with that number, otherwise 403. The reviewer
 *   name and product title come from the real order/product rows,
 *   never from the client. ONE review per order (each order row is
 *   one product item): a second review for the same order is 409.
 *   Stored as 'pending'; the vendor approves it in the dashboard
 *   (existing moderation, unchanged).
 * GET  /api/reviews?product_id=…&vendor_id=… — approved reviews only,
 *   newest first, with real `verified` (order-linked) + helpful count.
 * PATCH /api/reviews — { review_id } adds one real "Helpful" tap to an
 *   approved review and returns the new count.
 *
 * Before migration 0030 is run, order_id/helpful_count do not exist:
 * reads/writes fall back without them (verified=false, helpful=0)
 * instead of breaking the product page, and the one-review guard
 * falls back to product + order-customer-name. After 0030, the
 * unique index on reviews(order_id) enforces one-per-order in the DB.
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
  customer_phone?: unknown;
  rating?: unknown;
  comment?: unknown;
  review_id?: unknown;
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

/** Normalise a Bangladeshi mobile to 01XXXXXXXXX ("" when invalid). */
function normalizeBdPhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("880") && d.length === 13) d = "0" + d.slice(3);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return /^01[3-9]\d{8}$/.test(d) ? d : "";
}

function isMissingColumn(error: { message?: string } | null): boolean {
  const m = (error?.message ?? "").toLowerCase();
  return m.includes("order_id") || m.includes("helpful_count") || m.includes("column");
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
    typeof body.product_id === "string" ? body.product_id.trim() : "";
  const phone = normalizeBdPhone(
    typeof body.customer_phone === "string" ? body.customer_phone : ""
  );
  const rating =
    typeof body.rating === "number" ? body.rating : Number(body.rating);
  const comment =
    typeof body.comment === "string" ? body.comment.trim() : "";

  /* ---- Field validation ---- */
  if (!vendorId || !productId) {
    return badRequest("Reviews are for a purchased product.");
  }
  if (!phone) {
    return badRequest(
      "Enter the mobile number you used for your order — only verified purchasers can review."
    );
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

  /* ---- Product must exist AND belong to this vendor ---- */
  const { data: product, error: pErr } = await supabase
    .from("products")
    .select("id, vendor_id, title")
    .eq("id", productId)
    .single();
  if (pErr || !product || product.vendor_id !== vendorId) {
    return badRequest("Product not found for this vendor.");
  }

  /* ---- Verified purchaser: a DELIVERED order for this vendor +
     product with this mobile number. Phone formats in orders vary,
     so compare normalised numbers in JS. ---- */
  const { data: orders, error: oErr } = await supabase
    .from("orders")
    .select("id, customer_name, customer_phone, created_at")
    .eq("vendor_id", vendorId)
    .eq("product_id", productId)
    .eq("order_status", "delivered")
    .order("created_at", { ascending: false })
    .limit(500);
  if (oErr) {
    return NextResponse.json(
      { success: false, error: "Could not verify your purchase. Please try again." },
      { status: 500 }
    );
  }
  const myOrders = (orders ?? []).filter(
    (o) => normalizeBdPhone(String(o.customer_phone ?? "")) === phone
  );
  if (myOrders.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Only verified purchasers can review. Use the mobile number from your delivered order for this product.",
      },
      { status: 403 }
    );
  }

  /* ---- One review per order: pick the newest delivered order that
     has no review yet; if every order already has one, 409. ---- */
  let order = myOrders[0];
  const { data: linked, error: linkErr } = await supabase
    .from("reviews")
    .select("order_id")
    .in(
      "order_id",
      myOrders.map((o) => o.id)
    );
  const hasOrderLink = !linkErr;
  if (hasOrderLink) {
    const reviewed = new Set((linked ?? []).map((r) => String(r.order_id)));
    const fresh = myOrders.find((o) => !reviewed.has(String(o.id)));
    if (!fresh) {
      return NextResponse.json(
        {
          success: false,
          error: "You have already reviewed this order. One review per order item.",
        },
        { status: 409 }
      );
    }
    order = fresh;
  } else if (!isMissingColumn(linkErr)) {
    return NextResponse.json(
      { success: false, error: "Could not save the review. Please try again." },
      { status: 500 }
    );
  } else {
    /* Pre-0030 fallback guard: same product + same order customer
       name already reviewed (any status) = already reviewed. */
    const { data: existing } = await supabase
      .from("reviews")
      .select("id")
      .eq("vendor_id", vendorId)
      .eq("product_id", productId)
      .eq("customer_name", String(order.customer_name ?? ""))
      .limit(1);
    if (existing && existing.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "You have already reviewed this order. One review per order item.",
        },
        { status: 409 }
      );
    }
  }

  /* ---- Rate limit (existing anti-spam guard, kept): more than 20
     reviews for one product in the last hour is spam (429). ---- */
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentCount, error: rateErr } = await supabase
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId)
    .eq("product_id", productId)
    .gte("created_at", hourAgo);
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

  const row = {
    vendor_id: vendorId,
    product_id: productId,
    product_title: String(product.title ?? "Product"),
    customer_name: String(order.customer_name ?? "Customer"),
    rating,
    comment,
    status: "pending",
  };
  let { data: review, error: insErr } = await supabase
    .from("reviews")
    .insert((hasOrderLink ? { ...row, order_id: order.id } : row) as never)
    .select("id")
    .single();
  if (insErr && hasOrderLink && isMissingColumn(insErr)) {
    /* Column vanished between check and insert — retry unlinked. */
    ({ data: review, error: insErr } = await supabase
      .from("reviews")
      .insert(row)
      .select("id")
      .single());
  }
  if (insErr || !review) {
    const dup =
      (insErr?.message ?? "").toLowerCase().includes("duplicate") ||
      (insErr?.message ?? "").includes("reviews_one_per_order_idx");
    return NextResponse.json(
      {
        success: false,
        error: dup
          ? "You have already reviewed this order. One review per order item."
          : "Could not save the review. Please try again.",
      },
      { status: dup ? 409 : 500 }
    );
  }

  return NextResponse.json(
    { success: true, review_id: review.id, verified: hasOrderLink },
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
  // 500 cap: the product page's average is computed from this set.
  const build = (cols: string) => {
    let query = supabase
      .from("reviews")
      .select(cols)
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .limit(500);
    if (productId) query = query.eq("product_id", productId);
    if (vendorId) query = query.eq("vendor_id", vendorId);
    return query;
  };

  let { data, error: qErr } = await build(
    "id, customer_name, rating, comment, created_at, order_id, helpful_count"
  );
  if (qErr && isMissingColumn(qErr)) {
    ({ data, error: qErr } = await build(
      "id, customer_name, rating, comment, created_at"
    ));
  }
  if (qErr) {
    return NextResponse.json(
      { success: false, error: "Could not load reviews. Please try again." },
      { status: 500 }
    );
  }

  const reviews = ((data ?? []) as unknown as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id ?? ""),
    customer_name: String(r.customer_name ?? "Customer"),
    rating: Number(r.rating) || 0,
    comment: String(r.comment ?? ""),
    created_at: String(r.created_at ?? ""),
    /* Real verified flag: only order-linked reviews earn the badge. */
    verified: Boolean(r.order_id),
    helpful_count: Math.max(0, Number(r.helpful_count) || 0),
  }));

  return NextResponse.json({ success: true, reviews });
}

export async function PATCH(req: NextRequest) {
  let body: ReviewBody;
  try {
    body = (await req.json()) as ReviewBody;
  } catch {
    return badRequest("Invalid JSON body.");
  }
  const reviewId =
    typeof body.review_id === "string" ? body.review_id.trim() : "";
  if (!reviewId) return badRequest("review_id is required.");

  const { supabase, error } = getClient();
  if (error || !supabase) return error as NextResponse;

  const { data: current, error: cErr } = await supabase
    .from("reviews")
    .select("id, helpful_count")
    .eq("id", reviewId)
    .eq("status", "approved")
    .single();
  if (cErr || !current) {
    return NextResponse.json(
      {
        success: false,
        error: isMissingColumn(cErr)
          ? "Helpful votes need migration 0030. Please try again later."
          : "Review not found.",
      },
      { status: isMissingColumn(cErr) ? 503 : 404 }
    );
  }
  const next = Math.max(0, Number(current.helpful_count) || 0) + 1;
  const { error: uErr } = await supabase
    .from("reviews")
    .update({ helpful_count: next })
    .eq("id", reviewId)
    .eq("status", "approved");
  if (uErr) {
    return NextResponse.json(
      { success: false, error: "Could not save your vote. Please try again." },
      { status: 500 }
    );
  }
  return NextResponse.json({ success: true, helpful_count: next });
}
