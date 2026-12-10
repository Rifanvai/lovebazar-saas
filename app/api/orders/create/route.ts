/**
 * Love Bazar SaaS — Part 3: Order creation API
 * POST /api/orders/create
 *
 * Creates a Cash on Delivery order in the Supabase `orders` table
 * (Part 1 schema). The order is created LOCKED (is_unlocked = false,
 * order_status = 'pending') — the vendor unlocks it with 1 credit.
 *
 * Security: totals are NEVER trusted from the client. The server
 * re-reads the product, computes delivery_charge from the product's
 * own delivery_inside_dhaka / delivery_outside_dhaka and
 * total_amount = (offer_price × quantity − discount) + delivery_charge.
 * Uses the Supabase service-role key (SUPABASE_SERVICE_ROLE_KEY) —
 * never expose this key to the client.
 *
 * Optional body fields:
 *   coupon_code   — vendor coupon, validated server-side (active, not
 *                   expired, usage limit, min_order). Discount applies
 *                   to the SUBTOTAL only; percent is capped at 90%.
 *   reseller_code — reseller share code; unknown codes are ignored
 *                   silently (the storefront only sends codes it made).
 *
 * Stock: the product's stock_quantity is decremented ATOMICALLY with
 * the adjust_stock RPC (migration 0009) — ONE guarded UPDATE, so two
 * concurrent orders can never both spend the same units. If the order
 * insert then fails, the stock is restored with the same RPC.
 * Stock can never go below 0. The matching variants[] entry is
 * adjusted by the same RPC when the customer picked a variant.
 *
 * Free delivery: if the product has free_delivery_above set and
 * (subtotal − discount) reaches it, delivery_charge is 0.
 *
 * Coupon usage: increment_coupon_used (migration 0009) runs BEFORE the
 * order insert, so a coupon that just ran out fails the order with a
 * clear 400 instead of silently taking the discount. If the order
 * insert then fails, the consumed use is given back.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const PHONE_RE = /^01[3-9]\d{8}$/;

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase server env vars are not set.");
  }
  return createClient(url, key);
}

type OrderBody = {
  vendor_id?: unknown;
  product_id?: unknown;
  quantity?: unknown;
  customer_name?: unknown;
  customer_phone?: unknown;
  customer_address?: unknown;
  alt_phone?: unknown;
  district?: unknown;
  upazila?: unknown;
  delivery_instructions?: unknown;
  delivery_zone?: unknown;
  variant?: unknown;
  coupon_code?: unknown;
  reseller_code?: unknown;
};

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

/** Round to 2 decimals (taka) so float maths never leaks into totals. */
function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export async function POST(req: NextRequest) {
  let body: OrderBody;
  try {
    body = (await req.json()) as OrderBody;
  } catch {
    return badRequest("Invalid JSON body.");
  }

  const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
  const productId = typeof body.product_id === "string" ? body.product_id.trim() : "";
  const quantity =
    typeof body.quantity === "number" ? body.quantity : Number(body.quantity);
  const customerName =
    typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  const customerPhone =
    typeof body.customer_phone === "string" ? body.customer_phone.trim() : "";
  const customerAddress =
    typeof body.customer_address === "string" ? body.customer_address.trim() : "";
  /* Optional delivery details (migration 0011): trimmed strings,
   * empty -> null. All four are optional — the order still succeeds
   * with them empty. alt_phone, when given, must be a valid BD mobile. */
  const altPhone =
    typeof body.alt_phone === "string" && body.alt_phone.trim()
      ? body.alt_phone.trim()
      : null;
  const district =
    typeof body.district === "string" && body.district.trim()
      ? body.district.trim()
      : null;
  const upazila =
    typeof body.upazila === "string" && body.upazila.trim()
      ? body.upazila.trim()
      : null;
  const deliveryInstructions =
    typeof body.delivery_instructions === "string" &&
    body.delivery_instructions.trim()
      ? body.delivery_instructions.trim()
      : null;
  const deliveryZone =
    typeof body.delivery_zone === "string" ? body.delivery_zone : "";
  const rawCouponCode =
    typeof body.coupon_code === "string" ? body.coupon_code.trim() : "";
  const rawResellerCode =
    typeof body.reseller_code === "string" ? body.reseller_code.trim() : "";
  // `variant` (Size/Color) is optional: the storefront sends e.g.
  // "Size: M, Color: Red". It is stored on the order and passed to
  // adjust_stock so the matching variants[] entry stays in sync.
  const variant =
    typeof body.variant === "string" && body.variant.trim()
      ? body.variant.trim()
      : null;

  /* ---- Field validation ---- */
  if (!vendorId) return badRequest("vendor_id is required.");
  if (!productId) return badRequest("product_id is required.");
  if (!Number.isInteger(quantity) || quantity < 1) {
    return badRequest("Quantity must be a positive integer.");
  }
  if (customerName.length < 2) {
    return badRequest("Please enter your full name.");
  }
  if (!PHONE_RE.test(customerPhone)) {
    return badRequest(
      "Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX)."
    );
  }
  if (customerAddress.length < 5) {
    return badRequest("Please enter your full delivery address.");
  }
  if (altPhone !== null && !PHONE_RE.test(altPhone)) {
    return badRequest(
      "Enter a valid 11-digit Bangladesh mobile number for the alternative phone (01XXXXXXXXX), or leave it empty."
    );
  }
  if (deliveryZone !== "inside_dhaka" && deliveryZone !== "outside_dhaka") {
    return badRequest("delivery_zone must be 'inside_dhaka' or 'outside_dhaka'.");
  }

  // Typed from serviceClient() (not ReturnType<typeof createClient>,
  // whose bare generic resolves to a `never` schema and breaks the
  // queries below). Logic unchanged.
  let supabase: ReturnType<typeof serviceClient>;
  try {
    supabase = serviceClient();
  } catch {
    return NextResponse.json(
      { success: false, error: "Server is not configured. Please try again later." },
      { status: 500 }
    );
  }

  /* ---- Verify vendor exists and is active ---- */
  const { data: vendor, error: vErr } = await supabase
    .from("vendors")
    .select("id, is_active")
    .eq("id", vendorId)
    .single();
  if (vErr || !vendor || !vendor.is_active) {
    return NextResponse.json(
      { success: false, error: "Vendor not found or inactive." },
      { status: 404 }
    );
  }

  /* ---- Verify product exists, is active, belongs to this vendor ---- */
  const { data: product, error: pErr } = await supabase
    .from("products")
    .select(
      "id, vendor_id, regular_price, offer_price, stock_quantity, delivery_inside_dhaka, delivery_outside_dhaka, free_delivery_above, is_active"
    )
    .eq("id", productId)
    .single();
  if (pErr || !product || !product.is_active) {
    return NextResponse.json(
      { success: false, error: "Product not found or inactive." },
      { status: 404 }
    );
  }
  if (product.vendor_id !== vendorId) {
    return badRequest("Product does not belong to this vendor.");
  }
  if (product.stock_quantity < quantity) {
    return badRequest("Not enough stock available for this product.");
  }

  /* ---- Compute the subtotal on the server (never trust client totals) ---- */
  const unitPrice = product.offer_price ?? product.regular_price;
  const subtotal = round2(unitPrice * quantity);

  /* ---- Optional coupon: same rules as GET /api/coupons/validate ---- */
  let discountAmount = 0;
  let couponCode: string | null = null;
  let appliedCoupon: { id: string } | null = null;
  if (rawCouponCode) {
    const { data: coupons, error: cErr } = await supabase
      .from("coupons")
      .select("id, code, kind, value, min_order, expiry, usage_limit, used, active")
      .eq("vendor_id", vendorId)
      .eq("active", true);
    if (cErr) {
      return NextResponse.json(
        { success: false, error: "Could not validate the coupon. Please try again." },
        { status: 500 }
      );
    }
    // Case-insensitive match (codes are stored uppercase by the dashboard,
    // but a customer may type lowercase). Never match across vendors.
    const coupon = (coupons ?? []).find(
      (c) => typeof c.code === "string" && c.code.toUpperCase() === rawCouponCode.toUpperCase()
    );
    if (!coupon) return badRequest("Invalid coupon code.");
    const today = new Date().toISOString().slice(0, 10);
    if (coupon.expiry && coupon.expiry < today) {
      return badRequest("This coupon has expired.");
    }
    if (coupon.usage_limit > 0 && coupon.used >= coupon.usage_limit) {
      return badRequest("This coupon has reached its usage limit.");
    }
    if (subtotal < Number(coupon.min_order ?? 0)) {
      return badRequest(
        `This coupon needs a minimum order of ৳${Number(coupon.min_order ?? 0)}.`
      );
    }
    if (coupon.kind === "percent") {
      // Percent is capped at 90% so a coupon can never wipe the subtotal.
      discountAmount = round2((subtotal * Math.min(90, Number(coupon.value))) / 100);
    } else {
      // Flat can never exceed the subtotal.
      discountAmount = round2(Math.min(Number(coupon.value), subtotal));
    }
    couponCode = coupon.code.toUpperCase();
    appliedCoupon = { id: coupon.id };
  }

  /* ---- Delivery charge + free-delivery threshold ---- */
  let deliveryCharge =
    deliveryZone === "inside_dhaka"
      ? product.delivery_inside_dhaka
      : product.delivery_outside_dhaka;
  const freeAbove = product.free_delivery_above;
  if (
    freeAbove !== null &&
    freeAbove !== undefined &&
    subtotal - discountAmount >= Number(freeAbove)
  ) {
    deliveryCharge = 0;
  }
  // total_amount already INCLUDES delivery — the dashboard must NOT add
  // delivery again when displaying this order.
  const totalAmount = round2(subtotal - discountAmount + deliveryCharge);

  /* ---- Optional reseller: unknown code is ignored, never fails the order.
     The reseller's CURRENT margin_pct is snapshotted onto the order, so
     later margin changes never rewrite this order's economics. ---- */
  let resellerId: string | null = null;
  let resellerMarginPct: number | null = null;
  if (rawResellerCode) {
    const { data: reseller } = await supabase
      .from("resellers")
      .select("id, margin_pct")
      .eq("vendor_id", vendorId)
      .eq("code", rawResellerCode)
      .eq("active", true)
      .maybeSingle();
    if (reseller) {
      resellerId = reseller.id;
      resellerMarginPct =
        reseller.margin_pct === null || reseller.margin_pct === undefined
          ? null
          : Number(reseller.margin_pct);
    }
  }

  /* ---- STOCK DECREMENT (atomic RPC) — BEFORE the order insert ----
     adjust_stock (migration 0009) does the whole decrement in ONE
     guarded UPDATE under the row lock, so two concurrent orders can
     never both read 10 and both write 7. It returns false when there
     is not enough stock (or the product is gone) — this order must
     NOT be created then. The chosen variant is passed along so the
     matching variants[] entry is adjusted too. */
  const { data: stockOk, error: stockErr } = await supabase.rpc(
    "adjust_stock",
    {
      p_product_id: productId,
      p_qty_delta: -quantity,
      p_variant: variant,
    }
  );
  if (stockErr || stockOk !== true) {
    return badRequest("Not enough stock available for this product.");
  }

  /* ---- Coupon usage: increment BEFORE the order insert, atomically ----
     increment_coupon_used returns false when the limit was hit between
     validation and now (another order took the last use). That is a
     real failure, not a silent discount drop: restore the stock and
     tell the customer the coupon just ran out. */
  let couponConsumed = false;
  if (appliedCoupon) {
    const { data: couponOk, error: couponErr } = await supabase.rpc(
      "increment_coupon_used",
      { p_coupon_id: appliedCoupon.id }
    );
    if (couponErr || couponOk !== true) {
      await supabase.rpc("adjust_stock", {
        p_product_id: productId,
        p_qty_delta: quantity,
        p_variant: variant,
      });
      return badRequest(
        "This coupon just ran out — another order used the last one. Please remove the coupon and try again."
      );
    }
    couponConsumed = true;
  }

  /* ---- Insert the order (locked, pending, COD) ---- */
  const { data: order, error: insErr } = await supabase
    .from("orders")
    .insert({
      vendor_id: vendorId,
      product_id: productId,
      quantity,
      variant,
      customer_name: customerName,
      customer_phone: customerPhone,
      customer_address: customerAddress,
      alt_phone: altPhone,
      district,
      upazila,
      delivery_instructions: deliveryInstructions,
      delivery_zone: deliveryZone,
      delivery_charge: deliveryCharge,
      total_amount: totalAmount,
      coupon_code: couponCode,
      discount_amount: discountAmount,
      reseller_id: resellerId,
      reseller_margin_pct: resellerMarginPct,
      payment_method: "COD",
      order_status: "pending",
      is_unlocked: false,
      // customer_success_rate is intentionally left null — it is set by
      // the fraud-checker flow, never invented here.
      // courier_tracking_id is set later by the vendor/courier.
    })
    .select("id, order_number")
    .single();

  if (insErr || !order) {
    // Order failed AFTER the stock was reserved (and possibly after a
    // coupon use was consumed): restore both, atomically, so the units
    // are sellable again and the coupon use is not burned.
    await supabase.rpc("adjust_stock", {
      p_product_id: productId,
      p_qty_delta: quantity,
      p_variant: variant,
    });
    if (couponConsumed && appliedCoupon) {
      await supabase.rpc("decrement_coupon_used", {
        p_coupon_id: appliedCoupon.id,
      });
    }
    return NextResponse.json(
      { success: false, error: "Could not create the order. Please try again." },
      { status: 500 }
    );
  }

  /* ---- Activity timeline: 'placed' event (migration 0011) ----
     Best-effort via the service role — a failed event insert must
     never fail an order that was already created. */
  try {
    await supabase.from("order_events").insert({
      order_id: order.id,
      vendor_id: vendorId,
      event: "placed",
      label: "Order placed",
    });
  } catch {
    /* Timeline logging is best-effort by design. */
  }

  return NextResponse.json(
    {
      success: true,
      order_id: order.id,
      order_number: order.order_number,
      discount_amount: discountAmount,
      delivery_charge: deliveryCharge,
      total_amount: totalAmount,
    },
    { status: 201 }
  );
}
