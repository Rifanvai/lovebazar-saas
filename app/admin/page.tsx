"use client";
import { CardSkeleton, ListSkeleton, ChatSkeleton } from "@/components/skeleton";

/**
 * Love Bazar SaaS — Part 5: Super Admin Panel (Platform Owner Control)
 * Route: app/admin/page.tsx
 *
 * SECURITY: this page is guarded by middleware.ts — only emails in the
 * ADMIN_EMAILS allowlist may open /admin* routes, and when ADMIN_EMAILS
 * is unset nobody may enter (fail closed). The guard is already in
 * place; do not remove it.
 *
 * All data flows through the internal API route /api/admin/route.ts,
 * which uses the Supabase SERVICE-ROLE key (RLS blocks the anon client
 * from reading other vendors' rows) and ALSO re-checks the caller's
 * session token against the same ADMIN_EMAILS allowlist.
 *
 * Sections:
 *  1. Platform Overview (KPI boxes — tap a box for Today / 7 days /
 *     30 days breakdown).
 *  2. Credit Recharge Approval Queue (pending bKash/Nagad requests —
 *     "Approve & Add Credits" is atomic via the approve_credit_recharge
 *     RPC; "Reject" for invalid TrxIDs).
 *  3. Support Tickets Queue (all vendor tickets, newest first — click a
 *     ticket to open its thread, reply as Support, Mark Answered, Close).
 *  4. Vendor Management Table (search, manual Add/Deduct credits with
 *     an auditable ledger row, Suspend/Activate toggle).
 *
 * NOTE: there is NO withdrawal system. Money goes directly to the
 * seller (COD cash from the courier, bKash/Nagad straight to the
 * seller's own number) — Love Bazar never holds seller money, so no
 * withdrawal request can exist and no payout queue is kept here.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

type Overview = {
  kpi: Record<string, number>;
  periods?: Record<string, { today: number; days7: number; days30: number }>;
  pending: Record<string, number>;
  bestSelling: Array<{id:string;title:string;image:string|null;store_name:string|null;store_slug:string|null;slug:string|null;units:number;revenue:number;stock:number|null;is_active:boolean|null}>;
  recent: Array<{kind:string;label:string;at:string}>;
  newSellers: Array<{id:string;store_name:string|null;store_slug:string|null;is_active:boolean;created_at:string;referred:boolean}>;
  allOrders?: Array<{id:string;order_number:number;product:string;store:string;customer:string;phone:string|null;quantity:number;total:number;status:string;unlocked:boolean;payment:string;created_at:string}>;
  allProducts?: Array<{id:string;title:string;image:string|null;store:string;store_slug:string|null;slug:string;price:number;stock:number;is_active:boolean;created_at:string}>;
  customerList?: Array<{name:string;phone:string;orders:number;delivered:number;cancelled:number;spent:number;last:string}>;
  allStores?: Array<{id:string;store_name:string|null;store_slug:string|null;owner:string|null;phone:string|null;credits:number;is_active:boolean;products:number;orders:number;revenue:number;created_at:string}>;
};
type FraudResult = {phone:string;total:number;delivered:number;cancelled:number;returned:number;successRate:number|null;isNew:boolean};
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

type SupportTicket = {
  id: string;
  vendor_id: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
  updated_at?: string;
  vendors: { store_name: string | null; store_slug: string | null } | null;
};

type TicketReply = {
  id: string;
  ticket_id: string;
  vendor_id: string;
  author_role: string;
  body: string;
  created_at: string;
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

/** Messenger-style time: clock time today, short date before that. */
function formatChatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

/** Pill colours for the ticket queue. */
function statusPillClasses(status: string): string {
  switch (status) {
    case "pending":
    case "open":
      return "bg-amber-100 text-amber-800";
    case "approved":
    case "answered":
      return "bg-blue-100 text-blue-700";
    case "paid":
    case "closed":
      return "bg-green-100 text-green-700";
    case "rejected":
      return "bg-red-100 text-red-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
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

function OptionRow({title,badge,open,onToggle}:{title:string;badge?:string;open:boolean;onToggle:()=>void}) {
  return (
    <button type="button" aria-expanded={open} onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-orange-200">
      <span className="flex items-center gap-3">
        <span className="h-8 w-1 rounded-full bg-[#F97316]"/>
        <span className="text-base font-bold text-slate-900 sm:text-lg">{title}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {badge && <span className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-[#F97316]">{badge}</span>}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={open?"rotate-180 text-[#64748B] transition-transform":"text-[#64748B] transition-transform"}><path d="m6 9 6 6 6-6"/></svg>
      </span>
    </button>
  );
}

export default function AdminPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [selectedKpi, setSelectedKpi] = useState<{ label: string; money?: boolean; total: number; periodKey: string } | null>(null);
  const [fraudPhone, setFraudPhone] = useState("");
  const [fraud, setFraud] = useState<FraudResult | null>(null);
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [notifAudience, setNotifAudience] = useState("all_sellers");
  const [notifVendor, setNotifVendor] = useState("");
  const [notifSending, setNotifSending] = useState(false);
  const [queue, setQueue] = useState<RechargeRequest[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [actionId, setActionId] = useState<string | null>(null);
  const [adjustAmounts, setAdjustAmounts] = useState<Record<string, string>>(
    {}
  );
  const [confirmToggle, setConfirmToggle] = useState<VendorRow | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({ "admin-0": true });
  const toggleSection = (id: string) => setOpenSections(prev => ({ ...prev, [id]: !prev[id] }));
  const openSection = (id: string) => setOpenSections(prev => ({ ...prev, [id]: true }));

  /* Ticket thread (one open at a time). */
  const [openTicket, setOpenTicket] = useState<SupportTicket | null>(null);
  const [thread, setThread] = useState<TicketReply[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [replySending, setReplySending] = useState(false);
  const threadBoxRef = useRef<HTMLDivElement | null>(null);

  /* Keep the newest chat message in view, like Messenger. */
  useEffect(() => {
    const box = threadBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thread, openTicket?.id, threadLoading]);

  /* ---- Loaders ---------------------------------------------------- */
  const loadQueue = useCallback(async () => {
    const json = await adminFetch("/api/admin?type=queue");
    setQueue((json.queue as RechargeRequest[] | undefined) ?? []);
  }, []);

  const loadVendors = useCallback(async () => {
    const json = await adminFetch("/api/admin?type=vendors");
    setVendors((json.vendors as VendorRow[] | undefined) ?? []);
  }, []);

  const loadTickets = useCallback(async () => {
    // Never swallow this error: a failed load must not look like
    // "No seller messages yet" (that hid real seller messages).
    try {
      const json = await adminFetch("/api/admin?type=tickets");
      setTickets((json.tickets as SupportTicket[] | undefined) ?? []);
      setTicketsError(null);
    } catch (e) {
      setTicketsError(
        e instanceof Error ? e.message : "Could not load seller messages."
      );
    }
  }, []);

  const loadThread = useCallback(async (ticketId: string) => {
    setThreadLoading(true);
    try {
      const json = await adminFetch(
        `/api/admin?type=ticket_replies&ticket_id=${encodeURIComponent(ticketId)}`
      );
      setThread((json.replies as TicketReply[] | undefined) ?? []);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load the ticket thread."
      );
    } finally {
      setThreadLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    const json = await adminFetch("/api/admin?type=overview");
    setOverview(json as unknown as Overview);
  }, []);
  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.allSettled([
        loadQueue(),
        loadVendors(),
        loadTickets(), loadOverview(),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  }, [loadQueue, loadVendors, loadTickets, loadOverview]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  /* Seller Chat stays fresh: new seller messages appear without a
     manual page refresh (poll + refocus, same as the seller side). */
  useEffect(() => {
    const onFocus = () => void loadTickets();
    window.addEventListener("focus", onFocus);
    const id = window.setInterval(() => void loadTickets(), 30000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(id);
    };
  }, [loadTickets]);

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
      await Promise.allSettled([loadQueue(), loadVendors()]);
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
      await Promise.allSettled([loadQueue(), loadVendors()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reject.");
    } finally {
      setActionId(null);
    }
  }

  /* ---- Support ticket actions ------------------------------------- */
  async function handleOpenTicket(t: SupportTicket) {
    if (openTicket?.id === t.id) {
      setOpenTicket(null);
      setThread([]);
      return;
    }
    setOpenTicket(t);
    setReplyBody("");
    setError(null);
    await loadThread(t.id);
  }

  async function handleSendReply() {
    if (!openTicket) return;
    const body = replyBody.trim();
    if (body.length < 1 || body.length > 2000) {
      setError("Reply must be 1–2000 characters.");
      return;
    }
    setReplySending(true);
    setError(null);
    setNotice(null);
    try {
      await adminFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({
          action: "ticket_reply",
          ticket_id: openTicket.id,
          body,
        }),
      });
      setReplyBody("");
      setNotice("Reply sent — ticket marked as answered.");
      setOpenTicket((prev) =>
        prev ? { ...prev, status: "answered" } : prev
      );
      await Promise.allSettled([loadThread(openTicket.id), loadTickets()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send reply.");
    } finally {
      setReplySending(false);
    }
  }

  async function handleTicketStatus(
    t: SupportTicket,
    action: "ticket_answered" | "ticket_close"
  ) {
    if (
      action === "ticket_close" &&
      !window.confirm(
        `Close the ticket "${t.subject}"? The vendor will no longer be able to get a reply on it.`
      )
    ) {
      return;
    }
    setActionId(t.id);
    setError(null);
    setNotice(null);
    try {
      await adminFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({ action, ticket_id: t.id }),
      });
      const nextStatus = action === "ticket_close" ? "closed" : "answered";
      setNotice(
        `Ticket "${t.subject}" marked as ${nextStatus}.`
      );
      await loadTickets();
      if (openTicket?.id === t.id) {
        setOpenTicket({ ...t, status: nextStatus });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update ticket.");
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
      await Promise.allSettled([loadVendors()]);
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

  async function handleFraudCheck() {
    setError(null);
    try {
      const json = await adminFetch(`/api/admin?type=fraud&phone=${encodeURIComponent(fraudPhone.trim())}`);
      setFraud(json as unknown as FraudResult);
    } catch (e) { setError(e instanceof Error ? e.message : "Fraud check failed."); }
  }
  async function handleSendNotification() {
    setNotifSending(true); setError(null); setNotice(null);
    try {
      await adminFetch("/api/admin", { method: "POST", body: JSON.stringify({
        action: "send_notification", title: notifTitle, message: notifMessage,
        audience: notifAudience, vendor_id: notifVendor || null }) });
      setNotice("Notification sent to sellers."); setNotifTitle(""); setNotifMessage("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send notification."); }
    finally { setNotifSending(false); }
  }
  /* Seller Chat: one Messenger-style row per seller, newest first. */
  const ticketTime = (t: SupportTicket) => t.updated_at ?? t.created_at;
  const sellerChats = Array.from(
    tickets
      .reduce((map, t) => {
        const list = map.get(t.vendor_id) ?? [];
        list.push(t);
        map.set(t.vendor_id, list);
        return map;
      }, new Map<string, SupportTicket[]>())
      .entries()
  )
    .map(([vendorId, list]) => {
      const sorted = [...list].sort((a, b) =>
        ticketTime(b).localeCompare(ticketTime(a))
      );
      const latest = sorted[0];
      return {
        vendorId,
        storeName:
          latest.vendors?.store_name ?? latest.vendors?.store_slug ?? "Vendor",
        storeSlug: latest.vendors?.store_slug ?? null,
        tickets: sorted,
        latest,
        openCount: sorted.filter((t) => t.status === "open").length,
      };
    })
    .sort((a, b) => ticketTime(b.latest).localeCompare(ticketTime(a.latest)));
  const openSeller = openTicket
    ? sellerChats.find((c) => c.vendorId === openTicket.vendor_id) ?? null
    : null;

  /* ---- Render ------------------------------------------------------ */
  return (
    <main className="min-h-screen bg-[#F7F8FA] text-[#172033]">
      <div className="flex">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-[#142B4A] p-4 text-white lg:flex">
          <p className="text-lg font-extrabold">LOVE <span className="text-[#F97316]">BAZAR</span></p>
          <p className="mt-1 text-xs text-white/60">Super Admin</p>
          <nav className="mt-6 space-y-1 text-sm font-semibold">
            {([["Dashboard Overview","#admin-0"],["Best Selling Products","#admin-1"],["Pending Actions","#admin-2"],["All Orders","#admin-3"],["Customer List","#admin-5"],["Fraud Checker","#admin-9"],["Send Notification","#admin-10"],["Payment Requests","#admin-6"],["Seller Chat","#admin-7"],["Seller Management","#admin-8"],["All Stores","#admin-11"],["All Products","#admin-4"]] as const).map(([m,href],i)=>(
              <a key={m} href={href} onClick={()=>openSection(href.slice(1))} className={`block rounded-lg px-3 py-2 ${i===0?"bg-[#F97316] text-white":"text-white/80 hover:bg-white/10"}`}>{m}</a>
            ))}
          </nav>
          <p className="mt-auto text-xs text-white/50">Phase 1 · More modules coming one by one</p>
        </aside>
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Dashboard Overview</h1>
            <p className="mt-1 text-sm text-[#64748B]">Manage your entire Love Bazar marketplace from one place.</p>
          </div>
          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-700">● System Operational</span>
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


        {/* 1. Platform Overview — KPI boxes; tap a box for Today / 7 / 30 days */}
        <section id="admin-0" className="mt-6">
          <OptionRow title="Platform Overview" open={!!openSections["admin-0"]} onToggle={()=>toggleSection("admin-0")} />
          {openSections["admin-0"] && (<>
          {loading && !overview ? (
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4"><CardSkeleton /><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {([
                { label: "Total Revenue (BDT)", money: true, total: overview?.kpi.totalRevenue ?? 0, periodKey: "revenue" },
                { label: "Total Credits Sold", total: overview?.kpi.totalCreditsSold ?? 0, periodKey: "creditsSold" },
                { label: "Total Active Vendors", total: overview?.kpi.activeSellers ?? 0, periodKey: "activeVendors" },
                { label: "Total Platform Orders", total: overview?.kpi.totalOrders ?? 0, periodKey: "orders" },
                { label: "Total Sellers", total: overview?.kpi.totalSellers ?? 0, periodKey: "sellers" },
                { label: "Total Customers", total: overview?.kpi.totalCustomers ?? 0, periodKey: "customers" },
                { label: "Total Products", total: overview?.kpi.totalProducts ?? 0, periodKey: "products" },
                { label: "Total Returns", total: overview?.kpi.totalReturns ?? 0, periodKey: "returns" },
                { label: "New Sellers Today", total: overview?.periods?.sellers?.today ?? overview?.kpi.newSellersToday ?? 0, periodKey: "sellers" },
                { label: "New This Week", total: overview?.periods?.sellers?.days7 ?? overview?.kpi.newSellersWeek ?? 0, periodKey: "sellers" },
                { label: "New This Month", total: overview?.periods?.sellers?.days30 ?? overview?.kpi.newSellersMonth ?? 0, periodKey: "sellers" },
                { label: "Referral Signups", total: overview?.kpi.referralSignups ?? 0, periodKey: "referralSignups" },
              ] as const).map((box) => (
                <button
                  key={box.label}
                  type="button"
                  onClick={() => setSelectedKpi({ label: box.label, money: "money" in box ? box.money : undefined, total: box.total, periodKey: box.periodKey })}
                  className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-orange-200"
                >
                  <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">{box.label}</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {"money" in box && box.money ? formatTaka(box.total) : Number(box.total).toLocaleString("en-IN")}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#008B74]">
                    Today: {"money" in box && box.money ? formatTaka(overview?.periods?.[box.periodKey]?.today ?? 0) : Number(overview?.periods?.[box.periodKey]?.today ?? 0).toLocaleString("en-IN")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">Tap for 7 days / 30 days ›</p>
                </button>
              ))}
            </div>
          )}
          </>)}
        </section>

        <section id="admin-1" className="mt-4">
          <OptionRow title="Best Selling Products" badge={overview?.bestSelling?.length ? `${overview.bestSelling.length} products` : undefined} open={!!openSections["admin-1"]} onToggle={()=>toggleSection("admin-1")} />
          {openSections["admin-1"] && (<>
          <p className="mt-2 text-xs text-[#64748B]">Delivered orders only · revenue excludes delivery charge</p>
          {!overview || overview.bestSelling.length===0 ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
              <p className="font-semibold">No delivered sales yet</p>
              <p className="mt-1 text-sm text-[#64748B]">Best sellers will appear after orders are delivered.</p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead><tr className="border-b text-xs uppercase text-[#64748B]">
                  <th className="px-4 py-3"># Product</th><th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3">Units Sold</th><th className="px-4 py-3">Net Revenue</th><th className="px-4 py-3">Stock</th>
                </tr></thead>
                <tbody>{overview.bestSelling.map((b,i)=>(
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="px-4 py-3"><div className="flex items-center gap-3">
                      {b.image ? <img src={b.image} alt="" className="h-10 w-10 rounded-lg object-cover"/> : <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-xs">No img</span>}
                      <span className="font-semibold">{i+1}. {b.title}</span></div></td>
                    <td className="px-4 py-3">{b.store_name ?? "—"}</td>
                    <td className="px-4 py-3 font-bold">{b.units}</td>
                    <td className="px-4 py-3 font-bold text-[#F97316]">{formatTaka(b.revenue)}</td>
                    <td className="px-4 py-3">{b.stock ?? "—"}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}

          </>)}
        </section>

        <section id="admin-2" className="mt-4">
          <OptionRow title="Pending Actions" open={!!openSections["admin-2"]} onToggle={()=>toggleSection("admin-2")} />
          {openSections["admin-2"] && (<>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Payment Requests", overview?.pending.paymentRequests, "#admin-6"],
              ["Seller Chat", overview?.pending.supportTickets, "#admin-7"],
              ["Locked Orders", overview?.pending.lockedOrders, "#admin-3"],
              ["Suspended Sellers", overview?.pending.suspendedSellers, "#admin-8"],
            ].map(([label,val,href])=>(
              <a key={label as string} href={href as string} onClick={()=>openSection((href as string).slice(1))} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">{label}</p>
                <p className="mt-1 text-2xl font-bold text-[#F97316]">{Number(val ?? 0)}</p>
              </a>
            ))}
          </div>

          <div className="mt-6 grid gap-3 lg:grid-cols-2">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <h3 className="font-bold">Recent Activity</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {(overview?.recent ?? []).map((r,i)=>(<li key={i} className="flex justify-between gap-3"><span><b>{r.kind}:</b> {r.label}</span><span className="text-xs text-[#64748B]">{formatDateTime(r.at)}</span></li>))}
                {(!overview || overview.recent.length===0) && <li className="text-[#64748B]">No activity yet.</li>}
              </ul>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <h3 className="font-bold">New Seller Registrations</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {(overview?.newSellers ?? []).map(v=>(<li key={v.id} className="flex justify-between gap-3"><span>{v.store_name ?? v.store_slug}{v.referred?" · Referral":""}</span><span className="text-xs text-[#64748B]">{formatDateTime(v.created_at)}</span></li>))}
                {(!overview || overview.newSellers.length===0) && <li className="text-[#64748B]">No sellers yet.</li>}
              </ul>
            </div>
          </div>
          </>)}
        </section>

        {/* All Orders / Customer List */}
        <section id="admin-3" className="mt-4">
          <OptionRow title="All Orders" badge={`${overview?.allOrders?.length ?? 0} orders`} open={!!openSections["admin-3"]} onToggle={()=>toggleSection("admin-3")} />
          {openSections["admin-3"] && (<>
          <p className="mt-2 text-xs text-[#64748B]">Latest 100 orders from every seller · locked customer phone stays hidden</p>
          {!overview?.allOrders?.length ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200"><p className="font-semibold">No orders yet</p></div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead><tr className="border-b text-xs uppercase text-[#64748B]"><th className="px-4 py-3">Order</th><th className="px-4 py-3">Product / Store</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Date</th></tr></thead>
                <tbody>{overview.allOrders.map(o=>(
                  <tr key={o.id} className="border-b border-slate-100">
                    <td className="px-4 py-3 font-bold">#LB-{o.order_number}<span className="block text-xs font-normal text-[#64748B]">{o.unlocked?"Unlocked":"Locked"} · {o.payment}</span></td>
                    <td className="px-4 py-3"><span className="font-semibold">{o.product}</span><span className="block text-xs text-[#64748B]">{o.store} · Qty {o.quantity}</span></td>
                    <td className="px-4 py-3">{o.customer}<span className="block text-xs text-[#64748B]">{o.phone ?? "Phone hidden (locked)"}</span></td>
                    <td className="px-4 py-3 font-bold text-[#F97316]">{formatTaka(o.total)}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${statusPillClasses(o.status)}`}>{o.status}</span></td>
                    <td className="px-4 py-3 text-xs text-[#64748B]">{formatDateTime(o.created_at)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          </>)}
        </section>

        <section id="admin-5" className="mt-4">
          <OptionRow title="Customer List" badge={`${overview?.customerList?.length ?? 0} customers`} open={!!openSections["admin-5"]} onToggle={()=>toggleSection("admin-5")} />
          {openSections["admin-5"] && (<>
          <p className="mt-2 text-xs text-[#64748B]">Customers from real orders · spent counts delivered orders only</p>
          {!overview?.customerList?.length ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200"><p className="font-semibold">No customers yet</p></div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead><tr className="border-b text-xs uppercase text-[#64748B]"><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Orders</th><th className="px-4 py-3">Delivered</th><th className="px-4 py-3">Cancelled</th><th className="px-4 py-3">Spent</th><th className="px-4 py-3">Last Order</th></tr></thead>
                <tbody>{overview.customerList.map(c=>(
                  <tr key={c.phone} className="border-b border-slate-100">
                    <td className="px-4 py-3"><span className="font-semibold">{c.name}</span><span className="block text-xs text-[#64748B]">{c.phone}</span></td>
                    <td className="px-4 py-3 font-bold">{c.orders}</td>
                    <td className="px-4 py-3">{c.delivered}</td>
                    <td className="px-4 py-3">{c.cancelled}</td>
                    <td className="px-4 py-3 font-bold text-[#F97316]">{formatTaka(c.spent)}</td>
                    <td className="px-4 py-3 text-xs text-[#64748B]">{formatDateTime(c.last)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          </>)}
        </section>

        {/* Fraud Checker + Send Notification */}
        <section className="mt-4 grid items-start gap-3 lg:grid-cols-2">
          <div id="admin-9">
            <OptionRow title="Fraud Checker" open={!!openSections["admin-9"]} onToggle={()=>toggleSection("admin-9")} />
            {openSections["admin-9"] && (
            <div className="mt-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <p className="text-sm text-[#64748B]">Check a customer mobile number before delivery.</p>
            <div className="mt-3 flex gap-2">
              <input value={fraudPhone} onChange={e=>setFraudPhone(e.target.value)} placeholder="01XXXXXXXXX" inputMode="numeric"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm"/>
              <button type="button" onClick={()=>void handleFraudCheck()} className="rounded-xl bg-[#142B4A] px-4 py-2.5 text-sm font-bold text-white">Check</button>
            </div>
            {fraud && (fraud.isNew
              ? <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">New customer — no previous orders.</p>
              : <div className="mt-3 grid grid-cols-4 gap-2 text-center text-sm">
                  {[["Total",fraud.total],["Delivered",fraud.delivered],["Cancelled",fraud.cancelled],["Returned",fraud.returned]].map(([l,v])=>(
                    <div key={l as string} className="rounded-lg bg-slate-50 p-2"><p className="text-xs text-[#64748B]">{l}</p><p className="font-bold">{v}</p></div>))}
                  <p className="col-span-4 font-bold">Success rate: {fraud.successRate===null?"—":fraud.successRate+"%"}</p>
                </div>)}
            </div>)}
          </div>
          <div id="admin-10">
            <OptionRow title="Send Notification" open={!!openSections["admin-10"]} onToggle={()=>toggleSection("admin-10")} />
            {openSections["admin-10"] && (
            <div className="mt-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <select value={notifAudience} onChange={e=>setNotifAudience(e.target.value)} className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
              <option value="all_sellers">All Sellers</option><option value="specific_seller">Specific Seller</option>
            </select>
            {notifAudience==="specific_seller" && (
              <select value={notifVendor} onChange={e=>setNotifVendor(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                <option value="">Select seller…</option>
                {vendors.map(v=><option key={v.id} value={v.id}>{v.store_name ?? v.store_slug}</option>)}
              </select>)}
            <input value={notifTitle} onChange={e=>setNotifTitle(e.target.value)} placeholder="Title" maxLength={120}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"/>
            <textarea value={notifMessage} onChange={e=>setNotifMessage(e.target.value)} placeholder="Message" rows={3} maxLength={1000}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"/>
            <button type="button" disabled={notifSending} onClick={()=>void handleSendNotification()}
              className="mt-2 rounded-xl bg-[#F97316] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
              {notifSending?"Sending…":"Send Notification"}</button>
            </div>)}
          </div>
        </section>

        {/* 2. Credit recharge approval queue */}
        <section id="admin-6" className="mt-4">
          <OptionRow title="Payment Requests" badge={`${queue.length} pending`} open={!!openSections["admin-6"]} onToggle={()=>toggleSection("admin-6")} />
          {openSections["admin-6"] && (<>
          <p className="mt-2 text-xs text-[#64748B]">Credit Recharge Approval Queue</p>
          {loading && queue.length === 0 ? (
            <div className="mt-3"><ListSkeleton rows={3} /></div>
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
          </>)}
        </section>

        {/* 3. Seller Chat — Messenger-style: seller list, tap to chat */}
        <section id="admin-7" className="mt-4">
          <OptionRow title="Seller Chat" badge={tickets.filter(t=>t.status==="open").length ? `${tickets.filter(t=>t.status==="open").length} open` : undefined} open={!!openSections["admin-7"]} onToggle={()=>{ if (!openSections["admin-7"]) void loadTickets(); toggleSection("admin-7"); }} />
          {openSections["admin-7"] && (<>
          <p className="mt-2 text-sm text-slate-500">
            Sellers message you from their dashboard — tap a seller to open
            the chat and reply.
          </p>
          {loading && tickets.length === 0 ? (
            <div className="mt-3">
              <ListSkeleton rows={3} />
            </div>
          ) : tickets.length === 0 ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
              {ticketsError ? (
                <>
                  <p className="font-semibold text-red-700">
                    Could not load seller messages
                  </p>
                  <p className="mt-1 text-sm text-slate-500">{ticketsError}</p>
                  <button
                    type="button"
                    onClick={() => void loadTickets()}
                    className="mt-3 rounded-full bg-[#F97316] px-4 py-2 text-sm font-bold text-white"
                  >
                    Try again
                  </button>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-800">
                    No seller messages yet
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Seller chat messages will appear here.
                  </p>
                </>
              )}
            </div>
          ) : !openTicket || !openSeller ? (
            /* ---- Seller list (one row per seller) ---- */
            <div className="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <ul className="divide-y divide-slate-100">
                {sellerChats.map((c) => (
                  <li key={c.vendorId}>
                    <button
                      type="button"
                      onClick={() => void handleOpenTicket(c.latest)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 active:bg-slate-100"
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#142B4A] text-lg font-bold text-white">
                        {c.storeName.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-semibold text-slate-900">
                            {c.storeName}
                          </span>
                          <span className="shrink-0 text-xs text-slate-400">
                            {formatChatTime(ticketTime(c.latest))}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span
                            className={`min-w-0 flex-1 truncate text-sm ${
                              c.openCount > 0
                                ? "font-semibold text-slate-800"
                                : "text-slate-500"
                            }`}
                          >
                            {c.latest.subject === "Admin Chat"
                              ? c.latest.message
                              : `${c.latest.subject} · ${c.latest.message}`}
                          </span>
                          {c.openCount > 0 && (
                            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-bold text-white">
                              {c.openCount}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            /* ---- One seller's chat thread ---- */
            <div className="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <div className="flex items-center gap-3 border-b border-slate-200 px-3 py-2.5">
                <button
                  type="button"
                  aria-label="Back to seller list"
                  onClick={() => void handleOpenTicket(openTicket)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl font-bold text-slate-700 hover:bg-slate-100"
                >
                  ←
                </button>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#142B4A] font-bold text-white">
                  {openSeller.storeName.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">
                    {openSeller.storeName}
                  </span>
                  {openSeller.storeSlug && (
                    <span className="block truncate text-xs text-slate-500">
                      {openSeller.storeSlug}
                    </span>
                  )}
                </span>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold capitalize ${statusPillClasses(openTicket.status)}`}
                >
                  {openTicket.status}
                </span>
              </div>

              {openSeller.tickets.length > 1 && (
                <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-2.5">
                  {openSeller.tickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        if (t.id !== openTicket.id) void handleOpenTicket(t);
                      }}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${
                        t.id === openTicket.id
                          ? "bg-[#142B4A] text-white ring-[#142B4A]"
                          : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {t.subject} · {formatChatTime(ticketTime(t))}
                    </button>
                  ))}
                </div>
              )}

              <div ref={threadBoxRef} className="max-h-[480px] space-y-3 overflow-y-auto px-4 py-4">
                {threadLoading ? (
                  <ChatSkeleton />
                ) : (
                  <>
                    {openTicket.subject !== "Admin Chat" && (
                      <p className="text-center text-xs font-semibold text-slate-400">
                        {openTicket.subject}
                      </p>
                    )}
                    {/* The ticket itself is the first message. */}
                    <div className="flex flex-col items-start">
                      <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-slate-100 px-3.5 py-2.5 text-sm text-slate-800">
                        {openTicket.message}
                      </div>
                      <span className="mt-1 text-[11px] text-slate-400">
                        {formatDateTime(openTicket.created_at)}
                      </span>
                    </div>
                    {thread.map((r) =>
                      r.author_role === "admin" ? (
                        <div key={r.id} className="flex flex-col items-end">
                          <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-blue-600 px-3.5 py-2.5 text-sm text-white">
                            {r.body}
                          </div>
                          <span className="mt-1 text-[11px] text-slate-400">
                            You · {formatDateTime(r.created_at)}
                          </span>
                        </div>
                      ) : (
                        <div key={r.id} className="flex flex-col items-start">
                          <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-slate-100 px-3.5 py-2.5 text-sm text-slate-800">
                            {r.body}
                          </div>
                          <span className="mt-1 text-[11px] text-slate-400">
                            {formatDateTime(r.created_at)}
                          </span>
                        </div>
                      )
                    )}
                    {thread.length === 0 && (
                      <p className="text-center text-sm text-slate-400">
                        No replies yet.
                      </p>
                    )}
                  </>
                )}
              </div>

              {openTicket.status !== "closed" ? (
                <div className="border-t border-slate-200 px-3 py-3">
                  <div className="flex items-end gap-2">
                    <label htmlFor={`reply-${openTicket.id}`} className="sr-only">
                      Reply to seller
                    </label>
                    <textarea
                      id={`reply-${openTicket.id}`}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (!replySending && replyBody.trim().length > 0) {
                            void handleSendReply();
                          }
                        }
                      }}
                      rows={1}
                      maxLength={2000}
                      placeholder="Type a message…"
                      className="max-h-28 min-w-0 flex-1 resize-none rounded-3xl border border-slate-300 bg-white px-4 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      disabled={replySending || replyBody.trim().length === 0}
                      onClick={() => void handleSendReply()}
                      className="shrink-0 rounded-full bg-blue-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {replySending ? "Sending…" : "Send"}
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1">
                    <span className="flex gap-3">
                      {openTicket.status === "open" && (
                        <button
                          type="button"
                          disabled={actionId === openTicket.id}
                          onClick={() =>
                            void handleTicketStatus(openTicket, "ticket_answered")
                          }
                          className="text-xs font-bold text-blue-700 disabled:opacity-60"
                        >
                          Mark Answered
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionId === openTicket.id}
                        onClick={() =>
                          void handleTicketStatus(openTicket, "ticket_close")
                        }
                        className="text-xs font-bold text-slate-500 disabled:opacity-60"
                      >
                        Close Ticket
                      </button>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {replyBody.length}/2000
                    </span>
                  </div>
                </div>
              ) : (
                <p className="border-t border-slate-200 px-4 py-3 text-center text-sm text-slate-500">
                  This ticket is closed — no further replies.
                </p>
              )}
            </div>
          )}
          </>)}
        </section>

        {/* 4. Vendor management table */}
        <section id="admin-8" className="mt-4">
          <OptionRow title="Seller Management" badge={`${vendors.length} sellers`} open={!!openSections["admin-8"]} onToggle={()=>toggleSection("admin-8")} />
          {openSections["admin-8"] && (<>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search store, slug, or phone…"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm sm:w-72"
            />
          </div>

          {loading && vendors.length === 0 ? (
            <div className="mt-3"><ListSkeleton rows={4} /></div>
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
          </>)}
        </section>

        {/* All Stores — inside its option, real data */}
        <section id="admin-11" className="mt-4">
          <OptionRow title="All Stores" badge={`${overview?.allStores?.length ?? 0} stores`} open={!!openSections["admin-11"]} onToggle={()=>toggleSection("admin-11")} />
          {openSections["admin-11"] && (<>
          <p className="mt-2 text-xs text-[#64748B]">Every seller store on Love Bazar · click a store name to open it · revenue counts delivered orders only</p>
          {!overview?.allStores?.length ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200"><p className="font-semibold">No stores yet</p></div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead><tr className="border-b text-xs uppercase text-[#64748B]"><th className="px-4 py-3">Store</th><th className="px-4 py-3">Owner / Phone</th><th className="px-4 py-3">Products</th><th className="px-4 py-3">Orders</th><th className="px-4 py-3">Delivered Revenue</th><th className="px-4 py-3">Credits</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Joined</th></tr></thead>
                <tbody>{overview.allStores.map(st=>(
                  <tr key={st.id} className="border-b border-slate-100">
                    <td className="px-4 py-3">{st.store_slug ? <a className="font-semibold text-[#142B4A] underline" href={`/${st.store_slug}`} target="_blank" rel="noreferrer">{st.store_name ?? st.store_slug}</a> : <span className="font-semibold">{st.store_name ?? "—"}</span>}<span className="block text-xs text-[#64748B]">/{st.store_slug ?? "—"}</span></td>
                    <td className="px-4 py-3">{st.owner ?? "—"}<span className="block text-xs text-[#64748B]">{st.phone ?? "—"}</span></td>
                    <td className="px-4 py-3 font-bold">{st.products}</td>
                    <td className="px-4 py-3">{st.orders}</td>
                    <td className="px-4 py-3 font-bold text-[#F97316]">{formatTaka(st.revenue)}</td>
                    <td className="px-4 py-3 font-bold text-orange-600">{st.credits}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${st.is_active?"bg-green-100 text-green-700":"bg-red-100 text-red-700"}`}>{st.is_active?"Active":"Suspended"}</span></td>
                    <td className="px-4 py-3 text-xs text-[#64748B]">{formatDateTime(st.created_at)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          </>)}
        </section>

        {/* All Products — kept at the very bottom, inside its option */}
        <section id="admin-4" className="mt-4">
          <OptionRow title="All Products" badge={`${overview?.kpi.totalProducts ?? overview?.allProducts?.length ?? 0} products`} open={!!openSections["admin-4"]} onToggle={()=>toggleSection("admin-4")} />
          {openSections["admin-4"] && (<>
          <p className="mt-2 text-xs text-[#64748B]">Latest 100 products from every seller</p>
          {!overview?.allProducts?.length ? (
            <div className="mt-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200"><p className="font-semibold">No products yet</p></div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead><tr className="border-b text-xs uppercase text-[#64748B]"><th className="px-4 py-3">Product</th><th className="px-4 py-3">Store</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Stock</th><th className="px-4 py-3">Status</th></tr></thead>
                <tbody>{overview.allProducts.map(pr=>(
                  <tr key={pr.id} className="border-b border-slate-100">
                    <td className="px-4 py-3"><div className="flex items-center gap-3">{pr.image ? <img src={pr.image} alt="" className="h-10 w-10 rounded-lg object-cover"/> : <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-xs">No img</span>}{pr.store_slug ? <a className="font-semibold text-[#142B4A] underline" href={`/${pr.store_slug}/${pr.slug}`} target="_blank" rel="noreferrer">{pr.title}</a> : <span className="font-semibold">{pr.title}</span>}</div></td>
                    <td className="px-4 py-3">{pr.store}</td>
                    <td className="px-4 py-3 font-bold text-[#F97316]">{formatTaka(pr.price)}</td>
                    <td className="px-4 py-3">{pr.stock}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${pr.is_active?"bg-green-100 text-green-700":"bg-slate-100 text-slate-700"}`}>{pr.is_active?"Active":"Hidden"}</span></td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          </>)}
        </section>
        </div>
      </div>


      {/* KPI breakdown — Today / 7 days / 30 days */}
      {selectedKpi && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedKpi(null)}
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-slate-900">{selectedKpi.label}</h2>
            <div className="mt-4 space-y-2">
              {([
                ["Today", overview?.periods?.[selectedKpi.periodKey]?.today ?? 0],
                ["Last 7 Days", overview?.periods?.[selectedKpi.periodKey]?.days7 ?? 0],
                ["Last 30 Days", overview?.periods?.[selectedKpi.periodKey]?.days30 ?? 0],
                ["All Time", selectedKpi.total],
              ] as const).map(([label, val]) => (
                <div key={label} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
                  <span className="text-sm font-semibold text-slate-700">{label}</span>
                  <span className="text-base font-bold text-[#F97316]">
                    {selectedKpi.money ? formatTaka(val) : Number(val).toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-[#64748B]">7 days = today + previous 6 days, 30 days = today + previous 29 days (Dhaka time). Total-style boxes count new/added in the period.</p>
            <button
              type="button"
              onClick={() => setSelectedKpi(null)}
              className="mt-5 w-full rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700"
            >
              Close
            </button>
          </div>
        </div>
      )}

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
