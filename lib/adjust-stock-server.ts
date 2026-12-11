/**
 * Love Bazar SaaS — server-side stock adjustment (order cancel / return /
 * reject / back-to-live).
 *
 * WHY THIS EXISTS: the dashboard used to call the adjust_stock RPC
 * straight from the browser client (app/dashboard/_lib/data.tsx
 * adjustStock). That can never work: adjust_stock is granted ONLY to
 * service_role (migrations 0009 + 0023 revoke it from public), so
 * PostgREST refuses every call from a logged-in seller and every
 * cancel/return stock-restore failed with a hidden "database error".
 * Stock moves now go through POST /api/orders/adjust-stock, which runs
 * the RPC with the service-role client after checking ownership.
 *
 * This module is pure logic with NO Next.js / Supabase imports, so the
 * ownership + validation rules can be unit-tested against a fake store
 * without touching the live database (see
 * ~/workspace/lovebazar-saas/adjust-stock-check/verify.cjs).
 *
 * SECURITY: the service-role client must NEVER be handed to the
 * browser. The route (app/api/orders/adjust-stock/route.ts) builds the
 * store from the service client server-side only, after verifying the
 * caller's session token and that the product (and order, when one is
 * supplied) belongs to that caller's own store. A blanket
 * `grant execute on function adjust_stock to authenticated` would let
 * ANY logged-in account change ANY product's stock — never ship that.
 */

export type AdjustStockRequest = {
  productId: string;
  qtyDelta: number;
  /** Canonical variant string ("Size: M, Color: Red") or null for no
   * real variant. The dashboard sends null for its "Standard"
   * placeholder. */
  variant: string | null;
  /** Optional: when supplied, the order must belong to the same vendor
   * AND be for this product — the stock move is that order's move. */
  orderId: string | null;
};

export type AdjustStockOutcome =
  | { status: 200; body: { ok: true } }
  | {
      status: number;
      body: { ok: false; error: string; code?: "not_applied" };
    };

/** Minimal store interface the route implements with the service-role
 * client. Getters return null when the row does not exist and THROW on
 * a real database error (the handler turns that into a 500 carrying
 * the real message). */
export interface AdjustStockStore {
  getVendorByUserId(userId: string): Promise<{ id: string } | null>;
  getProduct(
    productId: string
  ): Promise<{ id: string; vendor_id: string } | null>;
  getOrder(
    orderId: string
  ): Promise<{ id: string; vendor_id: string; product_id: string } | null>;
  adjustStock(
    productId: string,
    qtyDelta: number,
    variant: string | null
  ): Promise<{ applied: boolean; error: string | null }>;
}

/** One order can move at most 10 units (MAX_ORDER_QUANTITY), so 1000
 * is a generous safety ceiling against a forged giant delta. */
export const MAX_STOCK_DELTA = 1000;
const MAX_ID_LENGTH = 100;
const MAX_VARIANT_LENGTH = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate the raw POST body. Returns the typed request, or the exact
 * message the client should show. */
export function parseAdjustStockBody(
  body: unknown
):
  | { ok: true; value: AdjustStockRequest }
  | { ok: false; error: string } {
  if (!isRecord(body)) {
    return { ok: false, error: "Invalid request body." };
  }
  const productId =
    typeof body.product_id === "string" ? body.product_id.trim() : "";
  if (!productId) {
    return { ok: false, error: "product_id is required." };
  }
  if (productId.length > MAX_ID_LENGTH) {
    return { ok: false, error: "product_id is too long." };
  }
  const qtyDelta = body.qty_delta;
  if (typeof qtyDelta !== "number" || !Number.isInteger(qtyDelta)) {
    return { ok: false, error: "qty_delta must be a whole number." };
  }
  if (qtyDelta === 0) {
    return { ok: false, error: "qty_delta must not be zero." };
  }
  if (Math.abs(qtyDelta) > MAX_STOCK_DELTA) {
    return {
      ok: false,
      error: `qty_delta must be between -${MAX_STOCK_DELTA} and ${MAX_STOCK_DELTA}.`,
    };
  }
  let variant: string | null = null;
  if (typeof body.variant === "string" && body.variant.trim()) {
    variant = body.variant.trim();
    if (variant.length > MAX_VARIANT_LENGTH) {
      return { ok: false, error: "variant is too long." };
    }
  }
  let orderId: string | null = null;
  if (typeof body.order_id === "string" && body.order_id.trim()) {
    orderId = body.order_id.trim();
    if (orderId.length > MAX_ID_LENGTH) {
      return { ok: false, error: "order_id is too long." };
    }
  }
  return { ok: true, value: { productId, qtyDelta, variant, orderId } };
}

/**
 * Run one stock adjustment for the given session user. Ownership is
 * checked BEFORE the RPC runs, so a wrong-vendor product/order never
 * reaches adjust_stock at all. Returns the HTTP status + JSON body the
 * route should send back.
 */
export async function handleAdjustStock(
  store: AdjustStockStore,
  userId: string | null,
  body: unknown
): Promise<AdjustStockOutcome> {
  if (!userId) {
    return {
      status: 401,
      body: { ok: false, error: "Please log in again." },
    };
  }
  const parsed = parseAdjustStockBody(body);
  if (!parsed.ok) {
    return { status: 400, body: { ok: false, error: parsed.error } };
  }
  const req = parsed.value;
  try {
    const vendor = await store.getVendorByUserId(userId);
    if (!vendor) {
      return {
        status: 403,
        body: { ok: false, error: "No store found for this account." },
      };
    }
    const product = await store.getProduct(req.productId);
    if (!product) {
      return {
        status: 404,
        body: { ok: false, error: "Product not found." },
      };
    }
    if (product.vendor_id !== vendor.id) {
      return {
        status: 403,
        body: {
          ok: false,
          error: "This product does not belong to your store.",
        },
      };
    }
    if (req.orderId) {
      const order = await store.getOrder(req.orderId);
      if (!order) {
        return {
          status: 404,
          body: { ok: false, error: "Order not found." },
        };
      }
      if (order.vendor_id !== vendor.id) {
        return {
          status: 403,
          body: {
            ok: false,
            error: "This order does not belong to your store.",
          },
        };
      }
      if (order.product_id !== req.productId) {
        return {
          status: 400,
          body: {
            ok: false,
            error: "This order is for a different product.",
          },
        };
      }
    }
    const result = await store.adjustStock(
      req.productId,
      req.qtyDelta,
      req.variant
    );
    if (result.error) {
      // A real RPC/database failure — surface its message, never a
      // generic "database error".
      return { status: 500, body: { ok: false, error: result.error } };
    }
    if (!result.applied) {
      // The RPC ran but could not apply: not enough stock for a
      // deduction, or the product vanished for a restore. This is a
      // soft "cannot apply", not a crash — the caller keeps the old
      // status (code "not_applied" tells the dashboard to return
      // false instead of throwing).
      return {
        status: 400,
        body: {
          ok: false,
          error:
            req.qtyDelta < 0
              ? "Not enough stock available for this product."
              : "Could not adjust the stock for this product.",
          code: "not_applied",
        },
      };
    }
    return { status: 200, body: { ok: true } };
  } catch (err) {
    return {
      status: 500,
      body: {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not adjust the stock. Please try again.",
      },
    };
  }
}
