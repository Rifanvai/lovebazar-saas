/**
 * Love Bazar SaaS — Part 3: Order creation API
 * POST /api/orders/create
 *
 * Creates a Cash on Delivery order in the Supabase `orders` table
 * (Part 1 schema). The order is created LOCKED (is_unlocked = false,
 * order_status = 'pending') — the vendor unlocks it with 5 credits.
 *
 * Security: totals are NEVER trusted from the client. The server
 * re-reads the product, computes delivery_charge from the product's
 * own delivery_inside_dhaka / delivery_outside_dhaka and
 * total_amount = offer_price × quantity + delivery_charge.
 * Uses the Supabase service-role key (SUPABASE_SERVICE_ROLE_KEY) —
 * never expose this key to the client.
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
  delivery_zone?: unknown;
};

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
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
  const deliveryZone =
    typeof body.delivery_zone === "string" ? body.delivery_zone : "";
  // `variant` (Size/Color) is optional client-side metadata only — the
  // Part 1 orders table has no variant column, so it is accepted and
  // ignored here. A future `variant` column can store it.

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
      "id, vendor_id, regular_price, offer_price, stock_quantity, delivery_inside_dhaka, delivery_outside_dhaka, is_active"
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

  /* ---- Compute totals on the server (never trust client totals) ---- */
  const unitPrice = product.offer_price ?? product.regular_price;
  const deliveryCharge =
    deliveryZone === "inside_dhaka"
      ? product.delivery_inside_dhaka
      : product.delivery_outside_dhaka;
  const totalAmount = unitPrice * quantity + deliveryCharge;

  /* ---- Insert the order (locked, pending, COD) ---- */
  const { data: order, error: insErr } = await supabase
    .from("orders")
    .insert({
      vendor_id: vendorId,
      product_id: productId,
      quantity,
      customer_name: customerName,
      customer_phone: customerPhone,
      customer_address: customerAddress,
      delivery_zone: deliveryZone,
      delivery_charge: deliveryCharge,
      total_amount: totalAmount,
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
    return NextResponse.json(
      { success: false, error: "Could not create the order. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { success: true, order_id: order.id, order_number: order.order_number },
    { status: 201 }
  );
}
