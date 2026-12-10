"use client";

/**
 * Love Bazar SaaS — Part 5: Super Admin Panel (Platform Owner Control)
 * Route: app/admin/page.tsx
 *
 * ⚠️  SECURITY — READ BEFORE LAUNCH:
 * This page MUST be protected by middleware before it ever ships.
 * Add an admin-email allowlist guard in middleware.ts that only lets
 * allowlisted admin emails open /admin* routes (set ADMIN_EMAILS in
 * env, e.g. "owner@lovebazar.com,admin@lovebazar.com"). Do NOT ship
 * this page open — it can add credits, suspend stores, and see every
 * vendor's recharge requests.
 *
 * All data flows through the internal API route /api/admin/route.ts,
 * which uses the Supabase SERVICE-ROLE key (RLS blocks the anon client
 * from reading other vendors' rows) and ALSO re-checks the caller's
 * session token against the same ADMIN_EMAILS allowlist.
 *
 * Sections:
 *  1. Platform Revenue & Analytics Overview (4 cards).
 *  2. Credit Recharge Approval Queue (pending bKash/Nagad requests —
 *     "Approve & Add Credits" is atomic via the approve_credit_recharge
 *     RPC; "Reject" for invalid TrxIDs).
 *  3. Vendor Management Table (search, manual Add/Deduct credits with
 *     an auditable ledger row, Suspend/Activate toggle).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

let supabaseClient: SupabaseClient | null = null;

/** Lazy browser Supabase client (anon key).
 * Cookie-based (@supabase/ssr) — the session is shared with the
 * middleware, so the /admin guard sees a logged-in admin.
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

type Stats = {
  totalRevenue: number;
  totalCreditsSold: number;
  totalActiveVendors: number;
  totalOrders: number;
};

type RechargeRequest = {
  id: string;
  vendor_id: string;
  amount: number;
  payment_method: string;
  sender_number: string | null;
  trx_id: string | null;
  status: string;
  created_at: string;
  vendors: { full_name: string | null; store_slug: string | null } | null;
};

type VendorRow = {
  id: string;
  full_name: string | null;
  store_name: string | null;
  store_slug: string | null;
  phone: string | null;
  credit_balance: number;
  is_active: boolean;
  created_at: string;
  total_orders: number;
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

/** Call the internal admin API with the current session token. */
async function adminFetch(
  path: string,
  init?: RequestInit
): Promise<Record<string, unknown>> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? "";
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof json.error === "string" ? json.error : `Request failed (${res.status}).`
    );
  }
  return json;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function AdminPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [queue, setQueue] = useState<RechargeRequest[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [actionId, setActionId] = useState<string | null>(null);
  const [adjustAmounts, setAdjustAmounts] = useState<Record<string, string>>(
    {}
  );
  const [confirmToggle, setConfirmToggle] = useState<VendorRow | null>(null);

  /* ---- Loaders ---------------------------------------------------- */
  const loadStats = useCallback(async () => {
    const json = await adminFetch("/api/admin?type=stats");
    setStats({
      totalRevenue: Number(json.totalRevenue ?? 0),
      totalCreditsSold: Number(json.totalCreditsSold ?? 0),
      totalActiveVendors: Number(json.totalActiveVendors ?? 0),
      totalOrders: Number(json.totalOrders ?? 0),
    });
  }, []);

  const loadQueue = useCallback(async () => {
    const json = await adminFetch("/api/admin?type=queue");
    setQueue((json.queue as RechargeRequest[] | undefined) ?? []);
  }, []);

  const loadVendors = useCallback(async () => {
    const json = await adminFetch("/api/admin?type=vendors");
    setVendors((json.vendors as VendorRow[] | undefined) ?? []);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([loadStats(), loadQueue(), loadVendors()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  }, [loadStats, loadQueue, loadVendors]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  /* ---- Vendor search (client-side over the loaded list) ------------ */
  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        v.store_name?.toLowerCase().includes(q) ||
        v.store_slug?.toLowerCase().includes(q) ||
        v.phone?.toLowerCase().includes(q)
    );
  }, [vendors, search]);

  /* ---- Queue actions ---------------------------------------------- */
  async function handleApprove(req: RechargeRequest) {
    setActionId(req.id);
    setError(null);
    setNotice(null);
    try {
      const json = await adminFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({ action: "approve", transaction_id: req.id }),
      });
      const result = json.result as { new_balance?: number } | undefined;
      setNotice(
        `Approved — ${req.amount} credits added to ${req.vendors?.store_slug ?? "vendor"} (new balance: ${result?.new_balance ?? "?"}).`
      );
      await Promise.all([loadQueue(), loadVendors(), loadStats()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not approve.");
    } finally {
      setActionId(null);
    }
  }

  async function handleReject(req: RechargeRequest) {
    setActionId(req.id);
    setError(null);
    setNotice(null);
    try {
      await adminFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({ action: "reject", transaction_id: req.id }),
      });
      setNotice(`Rejected TrxID ${req.trx_id ?? req.id} — no credits added.`);
      await Promise.all([loadQueue(), loadVendors()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reject.");
    } finally {
      setActionId(null);
    }
  }

  /* ---- Vendor actions --------------------------------------------- */
  async function handleAdjust(vendor: VendorRow, sign: 1 | -1) {
    const raw = adjustAmounts[vendor.id] ?? "";
    const amount = Math.abs(Math.trunc(Number(raw)));
    if (!Number.isInteger(amount) || amount <= 0) {
      setError("Enter a valid credit amount to adjust.");
      return;
    }
    setActionId(vendor.id);
    setError(null);
    setNotice(null);
    try {
      const json = await adminFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({
          action: "adjust",
          vendor_id: vendor.id,
          amount: sign * amount,
        }),
      });
      const result = json.result as { new_balance?: number } | undefined;
      setNotice(
        `${sign > 0 ? "Added" : "Deducted"} ${amount} credits ${sign > 0 ? "to" : "from"} ${vendor.store_slug ?? vendor.phone} (new balance: ${result?.new_balance ?? "?"}).`
      );
      setAdjustAmounts((prev) => ({ ...prev, [vendor.id]: "" }));
      await Promise.all([loadVendors(), loadStats()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not adjust credits.");
    } finally {
      setActionId(null);
    }
  }

  async function handleToggle(vendor: VendorRow) {
    setActionId(vendor.id);
    setError(null);
    setNotice(null);
    try {
      await adminFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({
          action: "toggle",
          vendor_id: vendor.id,
          is_active: !vendor.is_active,
        }),
      });
      setNotice(
        `${vendor.store_slug ?? vendor.phone} is now ${!vendor.is_active ? "Active" : "Suspended"}.`
      );
      setConfirmToggle(null);
      await loadVendors();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update vendor.");
    } finally {
      setActionId(null);
    }
  }

  /* ---- Render ------------------------------------------------------ */
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Admin Panel — Platform Owner
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Revenue, recharge approvals, and vendor management for Love Bazar.
          </p>
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
            Protected area — this page must be restricted to allowlisted admin
            emails via middleware before launch. Never share its link.
          </p>
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
            {notice}
          </p>
        )}

        {/* 1. Revenue & analytics overview */}
        <section className="mt-6">
          <h2 className="text-lg font-bold text-slate-900">
            Platform Overview
          </h2>
          {loading && !stats ? (
            <p className="mt-3 text-sm text-slate-500">Loading stats…</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Revenue (BDT)
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {formatTaka(stats?.totalRevenue ?? 0)}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Credits Sold
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {(stats?.totalCreditsSold ?? 0).toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Active Vendors
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {(stats?.totalActiveVendors ?? 0).toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total Platform Orders
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {(stats?.totalOrders ?? 0).toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* 2. Credit recharge approval queue */}
        <section className="mt-8">
          <h2 className="text-lg font-bold text-slate-900">
            Credit Recharge Approval Queue
          </h2>
          {loading && queue.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Loading queue…</p>
          ) : queue.length === 0 ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
              <p className="font-semibold text-slate-800">
                No pending requests
              </p>
              <p className="mt-1 text-sm text-slate-500">
                New bKash/Nagad recharge requests will appear here.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {queue.map((req) => (
                <article
                  key={req.id}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
                >
                  <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                    <div>
                      <p className="text-xs text-slate-500">Vendor</p>
                      <p className="font-semibold text-slate-900">
                        {req.vendors?.full_name ?? "—"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {req.vendors?.store_slug ?? ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Amount</p>
                      <p className="font-bold text-orange-600">
                        {req.amount} credits ({formatTaka(req.amount * 5)})
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Method</p>
                      <p className="font-semibold text-slate-900">
                        {req.payment_method === "bkash" ? "bKash" : "Nagad"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Sender Number</p>
                      <p className="font-semibold text-slate-900">
                        {req.sender_number ?? "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">TrxID</p>
                      <p className="font-semibold text-slate-900">
                        {req.trx_id ?? "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Submitted</p>
                      <p className="font-semibold text-slate-900">
                        {formatDateTime(req.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={actionId === req.id}
                      onClick={() => void handleApprove(req)}
                      className="rounded-xl bg-green-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {actionId === req.id
                        ? "Working…"
                        : "Approve & Add Credits"}
                    </button>
                    <button
                      type="button"
                      disabled={actionId === req.id}
                      onClick={() => void handleReject(req)}
                      className="rounded-xl bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 ring-1 ring-red-200 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 3. Vendor management table */}
        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">
              Vendor Management
            </h2>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search store, slug, or phone…"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm sm:w-72"
            />
          </div>

          {loading && vendors.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Loading vendors…</p>
          ) : filteredVendors.length === 0 ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
              <p className="font-semibold text-slate-800">No vendors found</p>
              <p className="mt-1 text-sm text-slate-500">
                Try a different search.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Vendor / Store</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Credits</th>
                    <th className="px-4 py-3">Orders</th>
                    <th className="px-4 py-3">Adjust Credits</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVendors.map((v) => (
                    <tr key={v.id} className="border-b border-slate-100">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {v.store_name ?? v.full_name ?? "—"}
                        </p>
                        <p className="text-xs text-slate-500">
                          {v.store_slug ?? ""} ·{" "}
                          {v.full_name ?? ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {v.phone ?? "—"}
                      </td>
                      <td className="px-4 py-3 font-bold text-orange-600">
                        {v.credit_balance}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {v.total_orders}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            inputMode="numeric"
                            value={adjustAmounts[v.id] ?? ""}
                            onChange={(e) =>
                              setAdjustAmounts((prev) => ({
                                ...prev,
                                [v.id]: e.target.value,
                              }))
                            }
                            placeholder="Credits"
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                          <button
                            type="button"
                            disabled={actionId === v.id}
                            onClick={() => void handleAdjust(v, 1)}
                            className="rounded-lg bg-green-600 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                          >
                            + Add
                          </button>
                          <button
                            type="button"
                            disabled={actionId === v.id}
                            onClick={() => void handleAdjust(v, -1)}
                            className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-200 disabled:opacity-60"
                          >
                            − Deduct
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={actionId === v.id}
                          onClick={() => setConfirmToggle(v)}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold disabled:opacity-60 ${
                            v.is_active
                              ? "bg-green-100 text-green-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {v.is_active ? "Active" : "Suspended"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Suspend / Activate confirmation */}
      {confirmToggle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              {confirmToggle.is_active ? "Suspend this store?" : "Activate this store?"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {confirmToggle.is_active
                ? `Suspending hides ${confirmToggle.store_slug ?? "this store"} from the public storefront and blocks new orders.`
                : `Activating makes ${confirmToggle.store_slug ?? "this store"} visible again.`}
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={actionId === confirmToggle.id}
                onClick={() => void handleToggle(confirmToggle)}
                className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-60 ${
                  confirmToggle.is_active ? "bg-red-600" : "bg-green-600"
                }`}
              >
                {confirmToggle.is_active ? "Suspend Store" : "Activate Store"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmToggle(null)}
                className="rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
