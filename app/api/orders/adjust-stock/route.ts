/**
 * Love Bazar SaaS — seller stock-adjustment API
 * POST /api/orders/adjust-stock
 *
 * Moves a product's stock through the adjust_stock RPC (migration
 * 0009) for the seller dashboard's order flows: cancelling/returning
 * restores units, moving back out of cancelled/returned re-deducts
 * them, and rejecting a locked order restores them.
 *
 * WHY A SERVER ROUTE: adjust_stock is granted ONLY to service_role
 * (migrations 0009 + 0023 revoke it from public), so the browser
 * client could never call it — every cancel/return stock-restore
 * failed with a hidden "database error" and the order stayed
 * Confirmed. This route runs the RPC with the service-role client
 * AFTER verifying (a) the caller's session token, (b) the caller has
 * a vendor row, and (c) the product (and order, when one is
 * supplied) belongs to that vendor. The client sends its session
 * access token as `Authorization: Bearer <token>` — the same pattern
 * as /api/admin (adminFetch) — and the token is verified here with
 * the anon client, never trusted blindly.
 *
 * Request JSON: { product_id, qty_delta, variant?, order_id? }
 *   product_id — the product whose stock moves (required)
 *   qty_delta  — whole number, non-zero, |delta| <= 1000 (required;
 *                positive = restore, negative = deduct)
 *   variant    — canonical variant string, or null (optional)
 *   order_id   — when supplied, the order must belong to the same
 *                vendor AND be for this product (optional)
 *
 * Response JSON: { ok: true } on success, or
 *   { ok: false, error: "<real message>" } — and, when the RPC ran
 *   but could not apply (not enough stock / product gone),
 *   { ok: false, error: "...", code: "not_applied" } so the dashboard
 *   can return false (status unchanged) instead of throwing.
 *
 * Security: no grant change is needed or shipped — adjust_stock
 * stays service_role-only. A blanket grant to `authenticated` would
 * let ANY logged-in account change ANY product's stock.
 */

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  handleAdjustStock,
  type AdjustStockStore,
} from "@/lib/adjust-stock-server";

function getAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error("Supabase anon client is not configured.");
  }
  return createClient(url, key);
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) {
    throw new Error(
      "Supabase service-role is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(url, key);
}

/** Implements the store interface with the service-role client.
 * Getters return null for a missing row (PostgREST PGRST116) and throw
 * on a real database error, so the handler can report it honestly. */
function supabaseStore(
  service: ReturnType<typeof getServiceClient>
): AdjustStockStore {
  return {
    async getVendorByUserId(userId) {
      const { data, error } = await service
        .from("vendors")
        .select("id")
        .eq("id", userId)
        .single();
      if (error && error.code !== "PGRST116") {
        throw new Error(error.message);
      }
      return (data as { id: string } | null) ?? null;
    },
    async getProduct(productId) {
      const { data, error } = await service
        .from("products")
        .select("id, vendor_id")
        .eq("id", productId)
        .single();
      if (error && error.code !== "PGRST116") {
        throw new Error(error.message);
      }
      return (data as { id: string; vendor_id: string } | null) ?? null;
    },
    async getOrder(orderId) {
      const { data, error } = await service
        .from("orders")
        .select("id, vendor_id, product_id")
        .eq("id", orderId)
        .single();
      if (error && error.code !== "PGRST116") {
        throw new Error(error.message);
      }
      return (
        (data as {
          id: string;
          vendor_id: string;
          product_id: string;
        } | null) ?? null
      );
    },
    async adjustStock(productId, qtyDelta, variant) {
      const { data, error } = await service.rpc("adjust_stock", {
        p_product_id: productId,
        p_qty_delta: qtyDelta,
        p_variant: variant,
      });
      if (error) return { applied: false, error: error.message };
      return { applied: data === true, error: null };
    },
  };
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = (await req.json()) as unknown;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  let anon;
  let service;
  try {
    anon = getAnonClient();
    service = getServiceClient();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Server is not configured. Please try again later.",
      },
      { status: 500 }
    );
  }

  // Verify the caller's session token (same pattern as /api/admin).
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  let userId: string | null = null;
  if (token) {
    const { data, error } = await anon.auth.getUser(token);
    if (!error && data.user) userId = data.user.id;
  }

  const outcome = await handleAdjustStock(
    supabaseStore(service),
    userId,
    body
  );
  return NextResponse.json(outcome.body, { status: outcome.status });
}
