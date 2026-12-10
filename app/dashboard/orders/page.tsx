"use client";

/**
 * Love Bazar SaaS — Part 5: Vendor Order Manager
 * Route: app/dashboard/orders/page.tsx
 *
 * The logged-in vendor is the Supabase Auth user (auth.uid() = vendors.id).
 * Lists ONLY that vendor's orders (RLS), with the product title joined.
 *
 *  - Filter tabs: All / Locked (New) / Unlocked (Confirmed) / Shipped /
 *    Delivered / Cancelled, each with a count badge.
 *  - Fraud Checker badge from orders.customer_success_rate, shown BEFORE
 *    the vendor unlocks (green >= 70, amber 50–69, red < 50; neutral
 *    "Not checked yet" when null — a rate is never invented).
 *  - Locked orders: phone masked (01712-***890), address blurred, and a
 *    prominent "Unlock Order (1 Credit)" button that calls the
 *    RPC unlock_vendor_order(). Balance < 1 shows the insufficient
 *    credits popup with a direct Recharge Credits button.
 *  - Unlocked orders: full name, clickable tel: phone, full address,
 *    "1-Click Copy for Courier" (Name / Phone / Address / COD Amount)
 *    and a status dropdown (Confirmed / Shipped / Delivered / Cancelled).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

// Unlocking one order costs 1 credit (NEW MODEL: 1 credit = ৳5, decided 2026-12-10).
const UNLOCK_COST = 1;

let supabaseClient: SupabaseClient | null = null;

/** Lazy browser Supabase client (anon key).
 * Cookie-based (@supabase/ssr) — the session is shared with the
 * middleware, so the /dashboard guard sees a logged-in vendor.
 * (The plain supabase-js client keeps its session in localStorage,
 * which the middleware cannot read.) */
function getSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  supabaseClient = createBrowserClient(url, key);
  return supabaseClient;
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type OrderRow = {
  id: string;
  order_number: number;
  vendor_id: string;
  product_id: string;
  quantity: number;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  delivery_zone: string;
  delivery_charge: number;
  total_amount: number;
  payment_method: string;
  customer_success_rate: number | null;
  order_status: string;
  is_unlocked: boolean;
  courier_tracking_id: string | null;
  created_at: string;
  products: { title: string } | null;
};

type TabId =
  | "all"
  | "locked"
  | "unlocked"
  | "shipped"
  | "delivered"
  | "cancelled";

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "All Orders" },
  { id: "locked", label: "Locked (New)" },
  { id: "unlocked", label: "Unlocked (Confirmed)" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

const STATUS_OPTIONS = ["confirmed", "shipped", "delivered", "cancelled"];

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function formatTaka(n: number): string {
  return `৳${Number(n ?? 0).toLocaleString("en-IN")}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/** Mask a phone as 01712-***890 (first 5 digits, "***", last 3 digits). */
function maskPhone(phone: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 8) return "***********";
  return `${digits.slice(0, 5)}-***${digits.slice(-3)}`;
}

/** Fraud badge for a delivery success rate (null = not checked yet). */
function fraudBadge(rate: number | null): {
  label: string;
  className: string;
} {
  if (rate === null || rate === undefined) {
    return {
      label: "Not checked yet",
      className: "bg-slate-100 text-slate-600",
    };
  }
  if (rate >= 70) {
    return {
      label: `${rate}% Success Rate`,
      className: "bg-green-100 text-green-700",
    };
  }
  if (rate >= 50) {
    return {
      label: `${rate}% Medium Risk`,
      className: "bg-amber-100 text-amber-700",
    };
  }
  return {
    label: `${rate}% High Return Risk`,
    className: "bg-red-100 text-red-700",
  };
}

function statusPillClass(status: string): string {
  switch (status) {
    case "delivered":
      return "bg-green-100 text-green-700";
    case "shipped":
      return "bg-blue-100 text-blue-700";
    case "confirmed":
      return "bg-emerald-100 text-emerald-700";
    case "cancelled":
      return "bg-red-100 text-red-700";
    default:
      return "bg-amber-100 text-amber-700";
  }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function VendorOrdersPage() {
  const [vendorId, setVendorId] = useState<string | null>(null);
  const [creditBalance, setCreditBalance] = useState<number>(0);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("all");

  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [showInsufficient, setShowInsufficient] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null);

  /** Load the vendor's credit balance + all of their orders. */
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id ?? null;
      if (!uid) {
        setError("Please sign in to view your orders.");
        setLoading(false);
        return;
      }
      setVendorId(uid);

      const { data: vendor, error: vErr } = await supabase
        .from("vendors")
        .select("credit_balance")
        .eq("id", uid)
        .single();
      if (vErr) throw vErr;
      setCreditBalance(vendor?.credit_balance ?? 0);

      const { data: rows, error: oErr } = await supabase
        .from("orders")
        .select("*, products(title)")
        .eq("vendor_id", uid)
        .order("created_at", { ascending: false });
      if (oErr) throw oErr;
      setOrders((rows ?? []) as OrderRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  /* ---- Tab counts + filtering ------------------------------------ */
  const counts = useMemo(() => {
    const c: Record<TabId, number> = {
      all: orders.length,
      locked: 0,
      unlocked: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const o of orders) {
      if (!o.is_unlocked) c.locked += 1;
      if (o.is_unlocked) c.unlocked += 1;
      if (o.order_status === "shipped") c.shipped += 1;
      if (o.order_status === "delivered") c.delivered += 1;
      if (o.order_status === "cancelled") c.cancelled += 1;
    }
    return c;
  }, [orders]);

  const visibleOrders = useMemo(() => {
    switch (activeTab) {
      case "locked":
        return orders.filter((o) => !o.is_unlocked);
      case "unlocked":
        return orders.filter((o) => o.is_unlocked);
      case "shipped":
        return orders.filter((o) => o.order_status === "shipped");
      case "delivered":
        return orders.filter((o) => o.order_status === "delivered");
      case "cancelled":
        return orders.filter((o) => o.order_status === "cancelled");
      default:
        return orders;
    }
  }, [orders, activeTab]);

  /* ---- Unlock (1 credit) ----------------------------------------- */
  async function handleUnlock(order: OrderRow) {
    if (!vendorId) return;
    setUnlockError(null);

    // Client-side balance gate: never call the RPC without 1 credit.
    if (creditBalance < UNLOCK_COST) {
      setShowInsufficient(true);
      return;
    }

    setUnlockingId(order.id);
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.rpc("unlock_vendor_order", {
        p_order_id: order.id,
        p_vendor_id: vendorId,
      });
      if (error) throw new Error(error.message);

      // RPC returns { new_balance, ... } — refresh from it, then reload.
      const newBalance =
        (data as { new_balance?: number } | null)?.new_balance;
      if (typeof newBalance === "number") setCreditBalance(newBalance);
      await loadData();
    } catch (e) {
      setUnlockError(
        e instanceof Error ? e.message : "Could not unlock this order."
      );
    } finally {
      setUnlockingId(null);
    }
  }

  /* ---- Copy for courier ------------------------------------------- */
  async function handleCopyCourier(order: OrderRow) {
    const text = [
      `Name: ${order.customer_name}`,
      `Phone: ${order.customer_phone}`,
      `Address: ${order.customer_address}`,
      `COD Amount: ${formatTaka(order.total_amount)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(order.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === order.id ? null : cur)), 2000);
    } catch {
      setUnlockError("Could not copy — please copy the details manually.");
    }
  }

  /* ---- Status change (unlocked orders only) ------------------------ */
  async function handleStatusChange(order: OrderRow, next: string) {
    if (next === order.order_status) return;
    setStatusSavingId(order.id);
    try {
      const supabase = getSupabase();
      const { error } = await supabase
        .from("orders")
        .update({ order_status: next })
        .eq("id", order.id)
        .eq("vendor_id", vendorId ?? "");
      if (error) throw new Error(error.message);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, order_status: next } : o
        )
      );
    } catch (e) {
      setUnlockError(
        e instanceof Error ? e.message : "Could not update the status."
      );
    } finally {
      setStatusSavingId(null);
    }
  }

  /* ---- Render ------------------------------------------------------ */
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My Orders</h1>
            <p className="mt-1 text-sm text-slate-500">
              Unlock new orders for {UNLOCK_COST} credits each to see the
              customer&apos;s phone and address.
            </p>
          </div>
          <div className="rounded-xl bg-white px-4 py-2 shadow-sm ring-1 ring-slate-200">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Credit Balance
            </span>
            <p className="text-xl font-bold text-orange-600">
              {creditBalance} Credits
            </p>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {unlockError && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {unlockError}
          </p>
        )}

        {/* Filter tabs */}
        <div className="mt-6 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${
                activeTab === tab.id
                  ? "bg-orange-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200"
              }`}
            >
              {tab.label}{" "}
              <span
                className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                  activeTab === tab.id
                    ? "bg-white/25 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {counts[tab.id]}
              </span>
            </button>
          ))}
        </div>

        {/* Orders list */}
        {loading ? (
          <p className="mt-8 text-center text-sm text-slate-500">
            Loading your orders…
          </p>
        ) : visibleOrders.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
            <p className="text-base font-semibold text-slate-800">
              No orders here yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {activeTab === "all"
                ? "New orders from your landing pages will appear here."
                : "No orders match this filter right now."}
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {visibleOrders.map((order) => {
              const badge = fraudBadge(order.customer_success_rate);
              const locked = !order.is_unlocked;
              return (
                <article
                  key={order.id}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
                >
                  {/* Top row: order id, date, status */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      Order #{order.order_number}
                    </p>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusPillClass(order.order_status)}`}
                      >
                        {STATUS_LABELS[order.order_status] ??
                          order.order_status}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(order.created_at)}
                      </span>
                    </div>
                  </div>

                  {/* Product + money */}
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <p className="text-xs text-slate-500">Product</p>
                      <p className="font-semibold text-slate-900">
                        {order.products?.title ?? "Product"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Quantity</p>
                      <p className="font-semibold text-slate-900">
                        × {order.quantity}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Delivery Zone</p>
                      <p className="font-semibold text-slate-900">
                        {order.delivery_zone === "inside_dhaka"
                          ? "Inside Dhaka"
                          : "Outside Dhaka"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Total Amount</p>
                      <p className="font-bold text-orange-600">
                        {formatTaka(order.total_amount)}{" "}
                        <span className="text-xs font-medium text-slate-500">
                          (COD)
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Fraud checker badge — shown BEFORE unlocking */}
                  <div className="mt-3">
                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {locked ? (
                    /* ---- LOCKED ---- */
                    <div className="mt-4 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                      <p className="text-sm text-slate-700">
                        <span className="font-semibold">Phone: </span>
                        {maskPhone(order.customer_phone)}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        <span className="font-semibold">Address: </span>
                        <span className="blur-sm select-none" aria-hidden="true">
                          {order.customer_address}
                        </span>
                      </p>
                      <button
                        type="button"
                        disabled={unlockingId === order.id}
                        onClick={() => void handleUnlock(order)}
                        className="mt-3 w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60 sm:w-auto"
                      >
                        {unlockingId === order.id
                          ? "Unlocking…"
                          : `Unlock Order (${UNLOCK_COST} Credits)`}
                      </button>
                      <p className="mt-2 text-xs text-slate-500">
                        Check the success rate above first — only spend
                        credits on orders that look real.
                      </p>
                    </div>
                  ) : (
                    /* ---- UNLOCKED ---- */
                    <div className="mt-4 rounded-xl bg-green-50 p-4 ring-1 ring-green-200">
                      <p className="text-sm text-slate-800">
                        <span className="font-semibold">Name: </span>
                        {order.customer_name}
                      </p>
                      <p className="mt-1 text-sm text-slate-800">
                        <span className="font-semibold">Phone: </span>
                        <a
                          href={`tel:${order.customer_phone}`}
                          className="font-semibold text-orange-600 underline"
                        >
                          {order.customer_phone}
                        </a>
                      </p>
                      <p className="mt-1 text-sm text-slate-800">
                        <span className="font-semibold">Address: </span>
                        {order.customer_address}
                      </p>

                      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <button
                          type="button"
                          onClick={() => void handleCopyCourier(order)}
                          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white"
                        >
                          {copiedId === order.id
                            ? "Copied!"
                            : "1-Click Copy for Courier"}
                        </button>
                        <label className="flex items-center gap-2 text-sm">
                          <span className="font-medium text-slate-700">
                            Status:
                          </span>
                          <select
                            value={order.order_status}
                            disabled={statusSavingId === order.id}
                            onChange={(e) =>
                              void handleStatusChange(order, e.target.value)
                            }
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800"
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {STATUS_LABELS[s]}
                              </option>
                            ))}
                          </select>
                        </label>
                        {statusSavingId === order.id && (
                          <span className="text-xs text-slate-500">
                            Saving…
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Insufficient credits popup */}
      {showInsufficient && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Insufficient Credits!
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Insufficient Credits! Please recharge to unlock this order
            </p>
            <p className="mt-1 text-sm text-slate-500">
              You need {UNLOCK_COST} credits to unlock an order. Your balance
              is {creditBalance} credits.
            </p>
            <div className="mt-5 flex gap-2">
              <a
                href="/dashboard"
                className="flex-1 rounded-xl bg-orange-600 px-4 py-3 text-center text-sm font-bold text-white"
              >
                Recharge Credits
              </a>
              <button
                type="button"
                onClick={() => setShowInsufficient(false)}
                className="rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
