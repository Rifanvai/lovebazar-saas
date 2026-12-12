/**
 * Love Bazar SaaS — Part 3: Order creation API
 * POST /api/orders/create
 *
 * Creates an order (COD, bKash or Nagad) in the Supabase `orders`
 * table (Part 1 schema). The order is created LOCKED
 * (is_unlocked = false, order_status = 'pending') — the vendor
 * unlocks it with 1 credit.
 *
 * M6 (checkout build) — order-creation hardening:
 *   payment_method / trx_id / customer_email / idempotency_key are
 *   read and validated here (payment method must be one the vendor
 *   actually offers — re-checked against vendors.payment_details,
 *   never trusted from the client); payment_status is set from the
 *   method (COD -> "unpaid", bKash/Nagad + TrxID ->
 *   "pending_verification" — never "paid" on submission); quantity
 *   is capped at MAX_ORDER_QUANTITY; variants are validated
 *   server-side against products.variants; a client UUID idempotency
 *   key is looked up BEFORE any stock/coupon step so a retried POST
 *   returns the original order instead of creating a second one.
 *
 * MIGRATION DEPENDENCY (M8) — READ BEFORE PUSHING: this route
 * references three columns that DO NOT EXIST in the live DB until
 * Md runs migrations 0018 (orders.payment_status), 0019
 * (orders.idempotency_key + unique constraint) and 0020
 * (orders.customer_email) in Supabase SQL Editor. Run 0018/0019/
 * 0020 BEFORE pushing this code — until then the idempotency
 * lookup and the order insert will fail. The code below is correct
 * against the post-migration schema.
 *
 * Security: totals are NEVER trusted from the client. The server
 * re-reads the product, computes delivery_charge from the product's
 * own delivery_inside_dhaka / delivery_outside_dhaka and
 * total_amount = (offer_price × quantity − discount) + delivery_charge.
 * The delivery zone itself is DERIVED server-side from the submitted
 * district (M4: Dhaka district -> Inside Dhaka, any other district ->
 * Outside Dhaka) — the client-sent delivery_zone is accepted but
 * ignored, so a client cannot claim the Inside-Dhaka charge from
 * another district. District is required and must be a known district.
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

/* M4: zone-derivation helpers. lib/bd-address.ts is server-safe — it
   wraps @bangladeshi/bangladesh-address, a pure in-memory dataset
   with no window/document/localStorage/fetch usage anywhere in its
   build output (verified 2026-12-11) — so it imports cleanly into
   this route handler. isValidDistrict comes straight from the
   package (the lib does not re-export it); it accepts both 2018 and
   pre-2018 spellings, case-insensitively, and rejects "Dhaka City". */
import { isDhakaDistrict, normalizeDistrictName } from "@/lib/bd-address";
import { isValidDistrict } from "@bangladeshi/bangladesh-address";
/* M6: per-order quantity ceiling — one shared constant, imported by
   the product-page stepper too (lib/constants.ts). */
import { MAX_ORDER_QUANTITY } from "@/lib/constants";
/* M7 (Product System §5D): variant validation + pricing go through
   the ONE shared implementation in lib/variants.ts (M0 decision 2)
   — the same helpers the seller form and the product page use, so a
   variant string the page builds is parsed the same way here. The
   import path is the same @/lib/... alias the route already uses
   for bd-address and constants. */
import {
  hasRealVariants as checkRealVariants,
  matchVariantCombo,
  normalizeVariantCombo,
  type VariantCombo,
} from "@/lib/variants";

const PHONE_RE = /^01[3-9]\d{8}$/;
/* M6: same rules as the product-page client. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TRX_ID_RE = /^[A-Za-z0-9]{8,15}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* M6: server-side length caps for free-text fields. The DB columns
   are unbounded text — without caps one order could store megabytes. */
const MAX_NAME_LENGTH = 100;
const MAX_ADDRESS_LENGTH = 500;
const MAX_DISTRICT_LENGTH = 100;
const MAX_UPAZILA_LENGTH = 100;
const MAX_INSTRUCTIONS_LENGTH = 500;
const MAX_EMAIL_LENGTH = 254;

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
  /* M6: payment method + TrxID (M5 client), optional email (M3
     client), idempotency key (D9 — client UUID per attempt). */
  payment_method?: unknown;
  trx_id?: unknown;
  /* Fake-order protection (2026-12-12): advance delivery charge —
     when the seller enabled it, a COD customer sends the delivery
     charge first via bKash/Nagad and sends method + TrxID here. */
  advance_payment_method?: unknown;
  advance_trx_id?: unknown;
  customer_email?: unknown;
  idempotency_key?: unknown;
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
  /* M4: accepted for backwards compatibility with older clients, but
     NEVER trusted — the zone is re-derived from `district` below and
     this value is ignored for pricing and storage. */
  const deliveryZone =
    typeof body.delivery_zone === "string" ? body.delivery_zone : "";
  void deliveryZone; // Accepted, intentionally ignored (M4).
  const rawCouponCode =
    typeof body.coupon_code === "string" ? body.coupon_code.trim() : "";
  const rawResellerCode =
    typeof body.reseller_code === "string" ? body.reseller_code.trim() : "";
  // `variant` is optional: the storefront sends the canonical string
  // e.g. "Size: M, Color: Red, Material: Cotton" (variantStringOf).
  // It is stored on the order and passed to adjust_stock so the
  // matching variants[] entry stays in sync.
  const variant =
    typeof body.variant === "string" && body.variant.trim()
      ? body.variant.trim()
      : null;
  /* M6: payment method + TrxID (M5 client sends them). Defaults to
     COD for back-compat with older clients that send neither. */
  const rawPaymentMethod =
    typeof body.payment_method === "string" ? body.payment_method.trim() : "";
  const paymentMethod = rawPaymentMethod === "" ? "COD" : rawPaymentMethod;
  const trxId =
    typeof body.trx_id === "string" && body.trx_id.trim()
      ? body.trx_id.trim()
      : null;
  const rawAdvanceMethod =
    typeof body.advance_payment_method === "string"
      ? body.advance_payment_method.trim()
      : "";
  const advanceTrxId =
    typeof body.advance_trx_id === "string" && body.advance_trx_id.trim()
      ? body.advance_trx_id.trim()
      : null;
  const customerEmail =
    typeof body.customer_email === "string" && body.customer_email.trim()
      ? body.customer_email.trim()
      : null;
  /* M6: idempotency key (D9) — the client sends one UUID per
     submission attempt and reuses it on retry. Required: without it
     a retried POST cannot be recognised as a duplicate. */
  const idempotencyKey =
    typeof body.idempotency_key === "string"
      ? body.idempotency_key.trim()
      : "";

  /* ---- Field validation ---- */
  if (!vendorId) return badRequest("vendor_id is required.");
  if (!productId) return badRequest("product_id is required.");
  if (!Number.isInteger(quantity) || quantity < 1) {
    return badRequest("Quantity must be a positive integer.");
  }
  /* M6: per-order ceiling — one unauthenticated order can no longer
     claim the entire stock of a product. */
  if (quantity > MAX_ORDER_QUANTITY) {
    return badRequest(
      `You can order up to ${MAX_ORDER_QUANTITY} items in a single order.`
    );
  }
  if (customerName.length < 2) {
    return badRequest("Please enter your full name.");
  }
  /* M6: length caps (see constants above). */
  if (customerName.length > MAX_NAME_LENGTH) {
    return badRequest("Your name must be 100 characters or fewer.");
  }
  if (!PHONE_RE.test(customerPhone)) {
    return badRequest(
      "Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX)."
    );
  }
  if (customerAddress.length < 5) {
    return badRequest("Please enter your full delivery address.");
  }
  if (customerAddress.length > MAX_ADDRESS_LENGTH) {
    return badRequest("Your delivery address must be 500 characters or fewer.");
  }
  /* M6: payment method must be one of the three real methods —
     anything else (e.g. "Card" from the demo page) is rejected,
     never stored. */
  if (
    paymentMethod !== "COD" &&
    paymentMethod !== "bKash" &&
    paymentMethod !== "Nagad"
  ) {
    return badRequest("Please choose a valid payment method.");
  }
  /* M6: bKash/Nagad require a TrxID in the same 8–15 alphanumeric
     shape the client enforces. COD never carries one (any trx_id
     sent with COD is dropped at insert, below). */
  if (paymentMethod !== "COD") {
    if (!trxId || !TRX_ID_RE.test(trxId)) {
      return badRequest(
        "Enter a valid TrxID (8–15 letters or numbers) from your payment."
      );
    }
  }
  /* M6: optional email — validated only when filled, same regex as
     the client (M3). */
  if (customerEmail !== null) {
    if (customerEmail.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(customerEmail)) {
      return badRequest("Enter a valid email address, or leave it empty.");
    }
  }
  /* M6: idempotency key (D9) is required and must be UUID-shaped —
     the client always sends one (crypto.randomUUID per attempt). */
  if (!UUID_RE.test(idempotencyKey)) {
    return badRequest(
      "A valid idempotency key is required to place this order."
    );
  }
  if (altPhone !== null && !PHONE_RE.test(altPhone)) {
    return badRequest(
      "Enter a valid 11-digit Bangladesh mobile number for the alternative phone (01XXXXXXXXX), or leave it empty."
    );
  }
  /* M4: zone derived from district — the client-sent delivery_zone is
     ignored (see above). District is required and must be a known
     district; this closes the old hole where any client could pick
     "Inside Dhaka" while shipping to Chattogram. */
  if (!district) {
    return badRequest("District is required.");
  }
  if (!isValidDistrict(district)) {
    return badRequest("Please select a valid district.");
  }
  /* M6: length caps for the remaining free-text fields. */
  if (district.length > MAX_DISTRICT_LENGTH) {
    return badRequest("District must be 100 characters or fewer.");
  }
  if (upazila !== null && upazila.length > MAX_UPAZILA_LENGTH) {
    return badRequest("Upazila must be 100 characters or fewer.");
  }
  if (
    deliveryInstructions !== null &&
    deliveryInstructions.length > MAX_INSTRUCTIONS_LENGTH
  ) {
    return badRequest(
      "Delivery instructions must be 500 characters or fewer."
    );
  }
  const derivedZone: "inside_dhaka" | "outside_dhaka" = isDhakaDistrict(district)
    ? "inside_dhaka"
    : "outside_dhaka";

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
    .select("id, is_active, payment_details")
    .eq("id", vendorId)
    .single();
  if (vErr || !vendor || !vendor.is_active) {
    return NextResponse.json(
      { success: false, error: "Vendor not found or inactive." },
      { status: 404 }
    );
  }

  /* M6: never trust the client's claim that bKash/Nagad is available
     — re-read the vendor's own payment_details (service-role) and
     reject a method the vendor has no number for. The client only
     offers methods the store-payment API returned, so this is a
     backstop against a forged POST, not a normal-path check. */
  if (paymentMethod !== "COD") {
    const details = vendor.payment_details as Record<string, unknown> | null;
    const num =
      details !== null && typeof details === "object"
        ? details[paymentMethod === "bKash" ? "bkash" : "nagad"]
        : null;
    if (typeof num !== "string" || !num.trim()) {
      return badRequest(
        `This store does not accept ${paymentMethod} payments. Please choose Cash on Delivery.`
      );
    }
  }

  /* ---- Verify product exists, is active, belongs to this vendor ---- */
  const { data: product, error: pErr } = await supabase
    .from("products")
    .select(
      "id, vendor_id, regular_price, offer_price, stock_quantity, delivery_inside_dhaka, delivery_outside_dhaka, free_delivery_above, variants, is_active"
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

  /* M7 (Product System §5D): server-side variant validation, generic
     over ALL option axes. products.variants is jsonb: combos
     { options: { [axis]: value }, stock, price?, sku?, image? }
     (new shape) or legacy { size, color, stock } (migration 0007) —
     both normalised by lib/variants.ts (ONE implementation, shared
     with the form and the product page; M0 decision 2). The dashboard
     stores a single { options: { Size: "Standard", Color: "Black" } }
     entry when the vendor entered no variants — that is the "no
     variants" placeholder, not a real choice (same rule as the
     product page). When the product HAS real variants the order must
     name a real combination with enough stock: the client sends the
     canonical string "Size: M, Color: Red, Material: Cotton"
     (variantStringOf), parsed here generically — every "Key: Value"
     pair, split on its FIRST ":" — and matched exact-set with
     matchVariantCombo, so a missing / mistyped / partial variant
     fails with a clear 400 instead of silently spending total stock.
     When the product has NO real variants, null/empty variant is
     accepted exactly as today. Until migration 0023 runs, the old
     adjust_stock() only adjusts the Size/Color breakdown (total
     stock stays correct); the validation + pricing below are already
     generic. */
  const rawVariants = product.variants as unknown;
  const combos: VariantCombo[] = (
    Array.isArray(rawVariants) ? (rawVariants as unknown[]) : []
  )
    .map((v) => normalizeVariantCombo(v))
    .filter(
      (v): v is VariantCombo =>
        v !== null && Object.keys(v.options).length > 0
    );
  const hasRealVariants = checkRealVariants(combos);
  /* The combo the customer ordered, if any — used for the unit price
     below (a variant price, when the seller set one, is the price). */
  let matchedVariant: VariantCombo | undefined;
  if (hasRealVariants) {
    const selection: Record<string, string> = {};
    if (variant) {
      for (const pair of variant.split(", ")) {
        const colon = pair.indexOf(":");
        if (colon > 0) {
          selection[pair.slice(0, colon).trim()] = pair
            .slice(colon + 1)
            .trim();
        }
      }
    }
    if (Object.keys(selection).length === 0) {
      return badRequest("Please choose a variant for this product.");
    }
    matchedVariant = matchVariantCombo(combos, selection);
    if (!matchedVariant) {
      return badRequest(
        "The selected variant is not available for this product."
      );
    }
    if (matchedVariant.stock < quantity) {
      return badRequest(
        "Not enough stock available for the selected variant."
      );
    }
  }

  /* M6: idempotency (D9) — look the key up BEFORE any stock or
     coupon step, and before the stock pre-check below (a retry
     arrives AFTER the original order already decremented stock, so
     the pre-check would wrongly reject it). A retried POST — same
     key, same vendor/product/phone — returns the ORIGINAL order
     with HTTP 200 and never touches stock or coupons again. A key
     reused for a DIFFERENT order (different vendor/product/phone)
     is a client bug or a replay: 409, no order created. Requires
     orders.idempotency_key (migration 0019) — see the header note. */
  const { data: existingOrder, error: idemErr } = await supabase
    .from("orders")
    .select(
      "id, order_number, vendor_id, product_id, customer_phone, discount_amount, delivery_charge, delivery_zone, total_amount, payment_method, payment_status"
    )
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (idemErr) {
    return NextResponse.json(
      {
        success: false,
        error: "Could not place the order. Please try again.",
      },
      { status: 500 }
    );
  }
  if (existingOrder) {
    if (
      existingOrder.vendor_id === vendorId &&
      existingOrder.product_id === productId &&
      existingOrder.customer_phone === customerPhone
    ) {
      return NextResponse.json(
        {
          success: true,
          order_id: existingOrder.id,
          order_number: existingOrder.order_number,
          discount_amount: Number(existingOrder.discount_amount ?? 0),
          delivery_charge: Number(existingOrder.delivery_charge ?? 0),
          delivery_zone: existingOrder.delivery_zone,
          total_amount: Number(existingOrder.total_amount ?? 0),
          payment_method: existingOrder.payment_method,
          payment_status: existingOrder.payment_status,
        },
        { status: 200 }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error:
          "This order request was already used for a different order. Please refresh the page and try again.",
      },
      { status: 409 }
    );
  }

  /* ---- Fake-order protection (2026-12-12) ----
     1) Blacklist: a number the seller blocked cannot order from this
        store. Generic error — never reveal the block. Fail-safe:
        if blocked_customers does not exist yet (migration 0025 not
        run) the query errors and the check is skipped, orders keep
        working.
     2) Duplicate/rate limit on the existing orders table (works
        before migration 0025): exact duplicate (same store + phone
        + product) within 10 minutes is rejected, and one number
        can place at most 3 orders per store per 24 hours
        (cancelled orders do not count). Runs AFTER the idempotency
        lookup above, so a legitimate retry still returns the
        original order instead of being rate-limited. */
  const { data: blockedRow } = await supabase
    .from("blocked_customers")
    .select("id")
    .eq("vendor_id", vendorId)
    .eq("phone", customerPhone)
    .maybeSingle();
  if (blockedRow) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Sorry, this order cannot be placed right now. Please contact the store for help. / দুঃখিত, এই মুহূর্তে অর্ডারটি করা যাচ্ছে না। সাহায্যের জন্য স্টোরে যোগাযোগ করুন।",
      },
      { status: 403 }
    );
  }
  const nowMs = Date.now();
  const { data: recentOrders, error: recentErr } = await supabase
    .from("orders")
    .select("product_id, order_status, created_at")
    .eq("vendor_id", vendorId)
    .eq("customer_phone", customerPhone)
    .gte("created_at", new Date(nowMs - 24 * 60 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(20);
  if (!recentErr && recentOrders) {
    const active = recentOrders.filter(
      (o) => o.order_status !== "cancelled"
    );
    const duplicate = active.some(
      (o) =>
        o.product_id === productId &&
        nowMs - new Date(o.created_at as string).getTime() <
          10 * 60 * 1000
    );
    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          error:
            "You just ordered this product. Please wait a few minutes before ordering again. / আপনি একটু আগেই এই প্রোডাক্টটি অর্ডার করেছেন। আবার অর্ডার করতে কিছুক্ষণ অপেক্ষা করুন।",
        },
        { status: 429 }
      );
    }
    if (active.length >= 3) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Too many orders from this number today. Please try again tomorrow or contact the store. / এই নম্বর থেকে আজ অনেক অর্ডার হয়েছে। আগামীকাল আবার চেষ্টা করুন অথবা স্টোরে যোগাযোগ করুন।",
        },
        { status: 429 }
      );
    }
  }

  if (product.stock_quantity < quantity) {
    return badRequest("Not enough stock available for this product.");
  }

  /* ---- Compute the subtotal on the server (never trust client totals) ----
     M7 (§5D): a selected variant's own price, when the seller set a
     positive one, is the unit price; otherwise the product's
     offer_price ?? regular_price. For every product in existence
     today (no variant prices stored) the totals are byte-identical. */
  const unitPrice =
    matchedVariant != null &&
    typeof matchedVariant.price === "number" &&
    matchedVariant.price > 0
      ? matchedVariant.price
      : (product.offer_price ?? product.regular_price);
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

  /* ---- Delivery charge + free-delivery threshold ----
     M4: priced by the DERIVED zone, never the client-sent one. The
     free-delivery threshold logic is unchanged. */
  let deliveryCharge =
    derivedZone === "inside_dhaka"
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

  /* ---- Advance delivery charge (fake-order protection) ----
     Seller opt-in stored in vendors.payment_details JSON
     (advance_delivery_enabled). When ON and the customer chose COD
     and there IS a delivery charge, the customer must first send
     the delivery charge to the seller's bKash/Nagad number and
     provide method + TrxID. Full bKash/Nagad payment needs no
     advance (already prepaid). Fail-safe before migration 0025:
     the flag defaults off; if a seller somehow enabled it before
     the advance columns exist, the insert below fails and stock is
     restored by the existing error path — Settings also probes
     the column before allowing the toggle. */
  const paymentDetails = vendor.payment_details as Record<
    string,
    unknown
  > | null;
  const advanceEnabled =
    paymentDetails !== null &&
    typeof paymentDetails === "object" &&
    paymentDetails.advance_delivery_enabled === true;
  const advanceRequired =
    advanceEnabled && paymentMethod === "COD" && deliveryCharge > 0;
  let advanceMethod: "bKash" | "Nagad" | null = null;
  if (advanceRequired) {
    if (rawAdvanceMethod !== "bKash" && rawAdvanceMethod !== "Nagad") {
      return badRequest(
        "Please send the delivery charge in advance via bKash or Nagad and select the method. / অনুগ্রহ করে ডেলিভারি চার্জ অগ্রিম bKash/Nagad-এ পাঠিয়ে মেথড সিলেক্ট করুন।"
      );
    }
    advanceMethod = rawAdvanceMethod;
    const sellerNum =
      paymentDetails !== null && typeof paymentDetails === "object"
        ? paymentDetails[advanceMethod === "bKash" ? "bkash" : "nagad"]
        : null;
    if (typeof sellerNum !== "string" || !sellerNum.trim()) {
      return badRequest(
        `This store does not accept ${advanceMethod} payments. Please choose the other method.`
      );
    }
    if (!advanceTrxId || !TRX_ID_RE.test(advanceTrxId)) {
      return badRequest(
        "Enter a valid TrxID (8–15 letters or numbers) from your advance delivery payment. / অগ্রিম ডেলিভারি পেমেন্টের সঠিক TrxID দিন।"
      );
    }
  }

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

  /* M6: payment_status (D8) — COD is unpaid until delivery;
     bKash/Nagad with a TrxID waits for the seller to verify it and
     is NEVER "paid" on submission. Requires orders.payment_status
     (migration 0018) — see the header note. */
  const paymentStatus: "unpaid" | "pending_verification" =
    paymentMethod !== "COD" || advanceRequired
      ? "pending_verification"
      : "unpaid";

  /* ---- Insert the order (locked, pending) ---- */
  const { data: order, error: insErr } = await supabase
    .from("orders")
    .insert({
      vendor_id: vendorId,
      product_id: productId,
      quantity,
      variant,
      customer_name: customerName,
      customer_phone: customerPhone,
      /* M6: stored (migration 0020 adds the column). */
      customer_email: customerEmail,
      customer_address: customerAddress,
      alt_phone: altPhone,
      /* M4: stored in the canonical 2018 spelling (e.g. "Barisal" ->
         "Barishal"); a no-op for the client selects, which already
         send 2018 spellings. */
      district: normalizeDistrictName(district),
      upazila,
      delivery_instructions: deliveryInstructions,
      /* M4: the DERIVED zone, not the client-sent one. */
      delivery_zone: derivedZone,
      delivery_charge: deliveryCharge,
      total_amount: totalAmount,
      coupon_code: couponCode,
      discount_amount: discountAmount,
      reseller_id: resellerId,
      reseller_margin_pct: resellerMarginPct,
      /* M6: the VALIDATED method — no longer hardcoded "COD". */
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      /* M6: TrxID only for bKash/Nagad; COD drops any trx_id sent.
         sender_number stays null — no such field exists (M5); the
         seller verifies by TrxID alone. */
      trx_id: paymentMethod === "COD" ? null : trxId,
      sender_number: null,
      /* M6: stored so a retried POST finds this order (D9). Requires
         orders.idempotency_key (migration 0019). */
      idempotency_key: idempotencyKey,
      /* Advance delivery (migration 0025): fields are ONLY sent
         when an advance payment was required, so normal orders
         insert identically before and after the migration. */
      ...(advanceRequired
        ? {
            advance_delivery_amount: deliveryCharge,
            advance_payment_method: advanceMethod,
            advance_trx_id: advanceTrxId,
          }
        : {}),
      order_status: "pending",
      is_unlocked: false,
      // customer_success_rate is intentionally left null — it is set by
      // the fraud-checker flow, never invented here.
      // courier_tracking_id is set later by the vendor/courier.
    })
    .select("id, order_number")
    .single();

  if (insErr || !order) {
    /* M6: a unique-violation on idempotency_key means a concurrent
       duplicate POST won the race and created the order first — the
       key is unique (migration 0019), so no second order exists.
       Return the original order instead of a 500, and give back
       THIS attempt's stock + coupon use (the created order already
       holds its own). */
    if (insErr && (insErr as { code?: string }).code === "23505") {
      const { data: raced } = await supabase
        .from("orders")
        .select(
          "id, order_number, discount_amount, delivery_charge, delivery_zone, total_amount, payment_method, payment_status"
        )
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (raced) {
        if (couponConsumed && appliedCoupon) {
          await supabase.rpc("decrement_coupon_used", {
            p_coupon_id: appliedCoupon.id,
          });
        }
        await supabase.rpc("adjust_stock", {
          p_product_id: productId,
          p_qty_delta: quantity,
          p_variant: variant,
        });
        return NextResponse.json(
          {
            success: true,
            order_id: raced.id,
            order_number: raced.order_number,
            discount_amount: Number(raced.discount_amount ?? 0),
            delivery_charge: Number(raced.delivery_charge ?? 0),
            delivery_zone: raced.delivery_zone,
            total_amount: Number(raced.total_amount ?? 0),
            payment_method: raced.payment_method,
            payment_status: raced.payment_status,
          },
          { status: 200 }
        );
      }
    }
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
      /* M4: the authoritative zone (derived from the district), so the
         confirmation screen can show it instead of the client hint. */
      delivery_zone: derivedZone,
      total_amount: totalAmount,
      /* M6: additive fields — the confirmation screen reads these
         (D8/D10). All pre-existing fields above are unchanged. */
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      advance_delivery_amount: advanceRequired ? deliveryCharge : null,
    },
    { status: 201 }
  );
}
