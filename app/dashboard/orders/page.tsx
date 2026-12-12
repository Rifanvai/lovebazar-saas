"use client";

/**
 * Love Bazar Seller Dashboard — Orders page.
 * Route: app/dashboard/orders/page.tsx
 *
 * Data comes from the shared DashboardProvider (see _lib/data.tsx) —
 * real orders only, never seeded or invented. Test orders are
 * local-only dev artifacts and are never shown here at all — tab
 * counts and the visible list both use d.realOrders, so they can
 * never disagree.
 *
 *  - Summary cards (10) with real counts; clicking a card sets the tab.
 *  - Filter tabs (10): All / New-Locked / Confirmed / Processing /
 *    Ready to Ship / Shipped / Delivered / Cancelled / Failed Delivery
 *    / Return-Refund. The initial filter is read from ?filter= (the
 *    bell notification links here with ?filter=locked). Old
 *    ?filter=pending maps to 'locked'; unknown values fall back to 'all'.
 *    The overview links here with ?order=<id> to expand and highlight
 *    one specific order.
 *  - Search (Order ID / Customer Name / Product Name / Phone — phone
 *    matches unlocked orders only, locked phones are null) + Advanced
 *    Filters (date range, order status, payment status, courier,
 *    product) + Clear Filters. Filters combine with the tab (AND).
 *  - Desktop table (lg+) with checkbox bulk select, pagination and
 *    rows-per-page; mobile cards below lg (the existing OrderCard,
 *    improved with a View Details button). No horizontal overflow.
 *  - Order details drawer: customer / product / payment / courier /
 *    internal notes (d.saveOrderNote) / activity timeline
 *    (d.loadOrderEvents). Locked orders show masked placeholders and
 *    NEVER fetch the real phone/address any other way.
 *  - Unlock: the Unlock button first opens a confirmation modal
 *    (1 Credit / ৳5, balance, remaining, exact Bengali text). If
 *    credits < 1 an Insufficient Credits modal opens instead. No
 *    credit is deducted before Confirm.
 *  - Bulk actions: Confirm (unlocked only — locked are skipped and
 *    the toast says how many and why), Mark as Processing, Export CSV
 *    (locked rows masked), Print Invoices (d.printInvoices).
 *    Confirm / Processing / Print each confirm in a modal first.
 *  - Locked orders: masked phone, blurred address, pulsing Unlock
 *    button (1 Credit / ৳5). A locked order can also be Rejected —
 *    that cancels it for 0 credits, without the unlock RPC.
 *  - Unlocked orders: full phone + Call, full address, tracking line
 *    when shipped, "1-Click Copy for Courier" (Name / Phone / Address /
 *    COD amount incl. delivery), status dropdown, Courier / Print
 *    Invoice / In-App Chat actions.
 *  - Status dropdown offers only valid next statuses (see
 *    ALLOWED_TRANSITIONS); a locked pending order can never be
 *    confirmed from the dropdown — unlock is the only path.
 *  - COD is total_amount itself — the order API stores total_amount =
 *    price × qty + delivery, so total + delivery would overcharge.
 *    Every COD figure here uses codAmount() from _lib/helpers.
 *  - Courier modal: the vendor picks a courier and pastes the REAL
 *    tracking ID from the courier's own app. A tracking ID is never
 *    generated or invented — shipping without one is done via the
 *    status dropdown instead. The courier select defaults to the
 *    vendor's preferred courier when one is set.
 *  - Print Invoice renders a REAL scannable Code 39 barcode of the
 *    order number (digits 0–9 + start/stop '*'). If an order number
 *    ever contained characters Code 39 cannot encode, the number is
 *    shown in large type instead — never a decorative fake barcode.
 *  - Every card expands to an order timeline (Placed → Confirmed →
 *    Shipped → Delivered) plus payment / delivery / tracking details.
 *  - Payment status (M7, D8): the stored orders.payment_status
 *    wins — "Paid" / "Pending Verification" / "Unpaid". Rows that
 *    predate the column (or a view not yet rebuilt to include it)
 *    fall back to the old derived rule (Paid = not COD or delivered).
 *    A delivered COD order reads as Paid at display level only — the
 *    stored status is never flipped on delivery. Only a
 *    pending_verification (bKash/Nagad + TrxID) order can be verified
 *    and marked Paid, from the order drawer / list, after a confirm.
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Cog,
  Copy,
  CreditCard,
  Crown,
  Download,
  Eye,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  PackageCheck,
  Phone,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  StickyNote,
  Truck,
  Unlock,
  Wallet,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { getDashboardSupabase, maskPhone, useDashboard, type DashboardContextValue } from "../_lib/data";
import {
  COURIERS,
  CREDIT_PRICE_BDT,
  UNLOCK_COST_CREDITS,
  type OrderEvent,
  type OrderRow,
  type OrderStatus,
} from "../_lib/types";
import {
  codAmount,
  deriveVipPhones,
  formatBdt,
  formatDate,
  normalizePhone,
  productAmount,
  timeAgo,
} from "../_lib/helpers";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  FraudBadge,
  Modal,
  PageHeader,
  inputCls,
} from "../_lib/ui";
import { cn } from "../../../lib/utils/cn";

/* ------------------------------------------------------------------ */
/* Blocked numbers (fake-order protection, migration 0025)             */
/* Seller-managed blacklist: a blocked mobile number cannot order      */
/* from this store (enforced in POST /api/orders/create). Before       */
/* migration 0025 runs the table does not exist — the panel says so    */
/* honestly instead of crashing or faking a list.                      */
/* ------------------------------------------------------------------ */

type BlockedRow = { id: string; phone: string; reason: string | null; created_at: string };

function BlockedNumbersPanel({ vendorId }: { vendorId: string | null }) {
  const [rows, setRows] = useState<BlockedRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = async () => {
    if (!vendorId) return;
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("blocked_customers")
        .select("id, phone, reason, created_at")
        .eq("vendor_id", vendorId)
        .order("created_at", { ascending: false });
      if (error) {
        setLoadError(
          "Blocked numbers need migration 0025 (fake-order protection) run in Supabase first."
        );
        return;
      }
      setLoadError(null);
      setRows((data ?? []) as BlockedRow[]);
    } catch {
      setLoadError("Could not load blocked numbers. Please try again.");
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId]);

  const add = async () => {
    const clean = phone.trim().replace(/[\s-]/g, "");
    if (!/^01[3-9]\d{8}$/.test(clean)) {
      setMsg("Enter a valid 11-digit mobile number (01XXXXXXXXX).");
      return;
    }
    if (!vendorId) return;
    setBusy(true);
    setMsg(null);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase.from("blocked_customers").insert({
        vendor_id: vendorId,
        phone: clean,
        reason: reason.trim() || null,
      });
      if (error) {
        setMsg(
          error.code === "23505"
            ? "This number is already blocked."
            : "Could not block this number. Please try again."
        );
        return;
      }
      setPhone("");
      setReason("");
      setMsg("Number blocked. It can no longer order from your store.");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("blocked_customers")
        .delete()
        .eq("id", id);
      if (!error) setRows((prev) => prev.filter((r) => r.id !== id));
    } catch {
      /* keep list as-is on failure */
    }
  };

  return (
    <Card className="p-4 sm:p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span>
          <span className="block text-[15px] font-extrabold text-gray-900">
            Blocked Numbers (fake-order protection)
          </span>
          <span className="mt-0.5 block text-[12px] text-gray-500">
            {rows.length} number{rows.length === 1 ? "" : "s"} blocked — they
            cannot order from your store.
          </span>
        </span>
        <ChevronDown
          size={18}
          className={cn("shrink-0 text-gray-400 transition", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          {loadError ? (
            <p className="text-[12px] font-bold text-red-600">{loadError}</p>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className={inputCls}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mobile number 01XXXXXXXXX"
                  inputMode="tel"
                  maxLength={13}
                />
                <input
                  className={inputCls}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (optional), e.g. fake order"
                  maxLength={120}
                />
                <BtnPrimary onClick={() => void add()} disabled={busy} className="shrink-0">
                  {busy ? "Blocking…" : "Block Number"}
                </BtnPrimary>
              </div>
              {msg && (
                <p className="text-[12px] font-bold text-gray-600">{msg}</p>
              )}
              {rows.length === 0 ? (
                <p className="text-[12px] text-gray-500">
                  No blocked numbers yet. Block a fake-order number here, or
                  from an unlocked order&apos;s details.
                </p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {rows.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-gray-900">
                          {r.phone}
                        </span>
                        {r.reason && (
                          <span className="block truncate text-[12px] text-gray-500">
                            {r.reason}
                          </span>
                        )}
                      </span>
                      <BtnOutline
                        onClick={() => void remove(r.id)}
                        className="shrink-0 py-1.5"
                      >
                        Unblock
                      </BtnOutline>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs & constants                                                    */
/* ------------------------------------------------------------------ */

type TabId =
  | "all"
  | "locked"
  | "confirmed"
  | "processing"
  | "ready_to_ship"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "failed_delivery"
  | "returns";

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "All Orders" },
  { id: "locked", label: "New / Locked" },
  { id: "confirmed", label: "Confirmed" },
  { id: "processing", label: "Processing" },
  { id: "ready_to_ship", label: "Ready to Ship" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
  { id: "failed_delivery", label: "Failed Delivery" },
  { id: "returns", label: "Return / Refund" },
];

const TAB_IDS: TabId[] = TABS.map((t) => t.id);

/** ?filter= values: current ids pass through; old ids map forward
 * ('pending' -> 'locked', 'returned' -> 'returns'); anything unknown
 * falls back to 'all' instead of showing an empty page. */
function parseFilterParam(v: string | null): TabId {
  if (v === null) return "all";
  if ((TAB_IDS as string[]).includes(v)) return v as TabId;
  if (v === "pending") return "locked";
  if (v === "returned") return "returns";
  return "all";
}

/* Statuses reachable from each current status — the dropdown must never
 * offer a nonsense jump (e.g. delivered → pending). Cancelled and
 * refunded are terminal: no changes. The current status is always
 * offered too (see statusOptionsFor), so the control never looks
 * broken. A shipped order can still be cancelled — the handler confirms
 * first and warns to cancel the shipment in the courier's own app too.
 * failed_delivery may go back to shipped/delivered/cancelled/returned
 * for a re-attempt. This map must match the backend trigger. */
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "shipped", "delivered", "cancelled"],
  confirmed: ["processing", "ready_to_ship", "shipped", "delivered", "cancelled", "returned"],
  processing: ["ready_to_ship", "shipped", "delivered", "cancelled", "returned"],
  ready_to_ship: ["shipped", "delivered", "cancelled", "returned"],
  shipped: ["delivered", "cancelled", "returned", "failed_delivery"],
  delivered: ["return_requested", "returned"],
  return_requested: ["returned"],
  returned: ["refunded"],
  cancelled: [],
  failed_delivery: ["shipped", "delivered", "cancelled", "returned"],
  refunded: [],
};

/** Valid dropdown options for an order. A locked pending order can
 * NEVER be confirmed from the dropdown — unlock is the only path to
 * Confirmed, so 'confirmed' is removed for locked orders. */
function statusOptionsFor(current: OrderStatus, locked: boolean): OrderStatus[] {
  const next = ALLOWED_TRANSITIONS[current] ?? [];
  const filtered =
    locked && current === "pending" ? next.filter((s) => s !== "confirmed") : next;
  return [current, ...filtered.filter((s) => s !== current)];
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  ready_to_ship: "Ready to Ship",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed_delivery: "Failed Delivery",
  return_requested: "Return Requested",
  returned: "Returned",
  refunded: "Refunded",
};

/** Local status pill covering all 11 statuses (the shared StatusPill
 * in _lib/ui only knows the original 6 — this page must not change
 * the shared design system). */
function OrderStatusPill({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, { bg: string; fg: string }> = {
    pending: { bg: "#FFF7ED", fg: "#D97706" },
    confirmed: { bg: "#EFF6FF", fg: "#2563EB" },
    processing: { bg: "#F3E8FF", fg: "#7C3AED" },
    ready_to_ship: { bg: "#ECFEFF", fg: "#0891B2" },
    shipped: { bg: "#EFF6FF", fg: "#2563EB" },
    delivered: { bg: "#E6F7F3", fg: "#008B74" },
    cancelled: { bg: "#FEF2F2", fg: "#DC2626" },
    failed_delivery: { bg: "#FFF1F2", fg: "#E11D48" },
    return_requested: { bg: "#FFFBEB", fg: "#B45309" },
    returned: { bg: "#FEF2F2", fg: "#DC2626" },
    refunded: { bg: "#F3F4F6", fg: "#4B5563" },
  };
  const s = map[status] ?? { bg: "#F3F4F6", fg: "#4B5563" };
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {status === "delivered" && <CheckCircle2 size={12} />}
      {STATUS_LABELS[status] ?? String(status)}
    </span>
  );
}

/** M7 (Checkout, D8) — reconciled paid rule. The STORED
 * orders.payment_status wins when present: "paid" is Paid, and
 * "pending_verification" is never Paid (an unverified bKash/Nagad
 * payment must never read as Paid, even if the order was delivered).
 * "unpaid" is Paid only for a delivered COD order — display level
 * only; the stored status is never flipped to "paid" on delivery.
 * A null status (row predates the column, or the orders_seller view
 * has not been rebuilt to include it yet — migration 0018) falls
 * back to the old derived rule: paid online (not COD) or delivered.
 * Every paid/unpaid call site on this page uses this one function. */
function isPaid(o: OrderRow): boolean {
  if (o.payment_status === "paid") return true;
  if (o.payment_status === "pending_verification") return false;
  if (o.payment_status === "unpaid")
    return o.payment_method === "COD" && o.order_status === "delivered";
  return o.payment_method !== "COD" || o.order_status === "delivered";
}

/** The three payment labels shown everywhere on this page (table,
 * mobile card, expanded details, drawer, filter). "Pending
 * Verification" appears only when the stored status says so. */
function paymentStatusLabel(o: OrderRow): "Paid" | "Pending Verification" | "Unpaid" {
  if (o.payment_status === "pending_verification") return "Pending Verification";
  return isPaid(o) ? "Paid" : "Unpaid";
}

/** One shared payment-status badge: Paid (emerald), Pending
 * Verification (amber), Unpaid (grey). Used in the table, the mobile
 * card, the expanded details and the drawer so the three places can
 * never disagree. */
function PaymentStatusBadge({
  order,
  className,
}: {
  order: OrderRow;
  className?: string;
}) {
  const label = paymentStatusLabel(order);
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold",
        label === "Paid"
          ? "bg-emerald-50 text-[#008B74]"
          : label === "Pending Verification"
            ? "bg-amber-50 text-amber-700"
            : "bg-gray-100 text-gray-600",
        className
      )}
    >
      {label}
    </span>
  );
}

const QUICK_REPLIES = [
  "Your order is confirmed! We will ship it today.",
  "Your parcel is on the way. Tracking will be shared soon.",
  "Thank you for shopping with us!",
];

const TIMELINE_STEPS = ["Placed", "Confirmed", "Shipped", "Delivered"] as const;

const EMPTY_COPY: Record<TabId, { title: string; body: string }> = {
  all: {
    title: "No orders yet",
    body: "New orders from your store will appear here as soon as a customer places one. Share your store link to get your first order.",
  },
  locked: {
    title: "No locked orders",
    body: "Locked orders are brand-new orders waiting for you to unlock them. When a customer orders, it will wait here first.",
  },
  confirmed: {
    title: "No confirmed orders",
    body: "Confirmed orders will show up here after you unlock them.",
  },
  processing: {
    title: "No orders being processed",
    body: "Orders you move to Processing will appear here while you prepare them.",
  },
  ready_to_ship: {
    title: "No orders ready to ship",
    body: "Orders marked Ready to Ship will wait here until you hand them to a courier.",
  },
  shipped: {
    title: "Nothing shipped yet",
    body: "Orders you send to a courier will appear here with their tracking ID.",
  },
  delivered: {
    title: "No delivered orders yet",
    body: "Delivered orders will appear here once couriers complete delivery.",
  },
  cancelled: {
    title: "No cancelled orders",
    body: "Good news — no orders have been cancelled.",
  },
  failed_delivery: {
    title: "No failed deliveries",
    body: "Good news — no delivery has failed. Failed deliveries will appear here so you can retry them.",
  },
  returns: {
    title: "No returns or refunds",
    body: "Good news — no orders have been returned or refunded.",
  },
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function matchesTab(o: OrderRow, tab: TabId): boolean {
  switch (tab) {
    case "all":
      return true;
    case "locked":
      // Only genuinely waiting locked orders — a cancelled/returned/
      // refunded locked order is no longer waiting to be unlocked.
      return (
        !o.is_unlocked &&
        o.order_status !== "cancelled" &&
        o.order_status !== "returned" &&
        o.order_status !== "refunded"
      );
    case "returns":
      return (
        o.order_status === "return_requested" ||
        o.order_status === "returned" ||
        o.order_status === "refunded"
      );
    default:
      return o.order_status === tab;
  }
}

/** "Rana Mahmud" -> "Rana M." — locked cards never show the full name. */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "Customer";
  const lastInitial = parts[parts.length - 1][0] ?? "";
  return `${parts[0]} ${lastInitial.toUpperCase()}.`;
}

function statusStepIndex(status: OrderStatus): number {
  switch (status) {
    case "pending":
      return 0;
    case "confirmed":
    case "processing":
    case "ready_to_ship":
      return 1;
    case "shipped":
    case "failed_delivery":
      return 2;
    case "delivered":
      return 3;
    default:
      return 0; // cancelled / returned / refunded / return_requested — handled separately
  }
}

/** "2026-12-10T08:15:00Z" -> "10 Dec, 2026, 08:15". Falls back to raw. */
function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function csvCell(v: string | number | null | undefined): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ */
/* Order details (expanded timeline + payment/delivery/tracking)       */
/* ------------------------------------------------------------------ */

function OrderDetails({ order }: { order: OrderRow }) {
  const idx = statusStepIndex(order.order_status);
  const closed =
    order.order_status === "cancelled" ||
    order.order_status === "returned" ||
    order.order_status === "refunded";
  return (
    <div
      className="mt-3 rounded-xl bg-gray-50 p-3 sm:p-4"
      style={{ border: "1px solid #EAEAEA" }}
    >
      <p className="text-[12px] font-extrabold text-gray-700">Order Timeline</p>
      {closed ? (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] font-bold text-red-600">
          This order was {STATUS_LABELS[order.order_status].toLowerCase()}. Placed on{" "}
          {formatDate(order.created_at)}.
        </p>
      ) : (
        <div className="relative mt-4">
          <div
            className="absolute left-[12.5%] right-[12.5%] top-3 h-0.5 bg-gray-200"
            aria-hidden="true"
          />
          <ol className="relative grid grid-cols-4">
            {TIMELINE_STEPS.map((label, i) => {
              const done = i <= idx;
              return (
                <li key={label} className="flex flex-col items-center text-center">
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold",
                      done ? "bg-[#008B74] text-white" : "bg-gray-200 text-gray-500"
                    )}
                  >
                    {done ? <Check size={13} /> : i + 1}
                  </span>
                  <span
                    className={cn(
                      "mt-1.5 text-[10px] font-bold leading-tight",
                      done ? "text-gray-800" : "text-gray-400"
                    )}
                  >
                    {label}
                  </span>
                  {i === 0 && (
                    <span className="mt-0.5 text-[10px] text-gray-400">
                      {formatDate(order.created_at)}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <dl className="mt-4 space-y-1.5 border-t border-gray-200 pt-3 text-[12px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-gray-500">Order ID</dt>
          <dd className="font-bold text-gray-800">#LB-{order.order_number}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-gray-500">Payment</dt>
          <dd className="font-bold text-gray-800">
            {order.payment_method}
            {order.trx_id ? ` • TrxID: ${order.trx_id}` : ""}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-gray-500">Payment Status</dt>
          <dd>
            <PaymentStatusBadge order={order} />
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-gray-500">Product</dt>
          <dd className="font-bold text-gray-800">{formatBdt(productAmount(order))}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-gray-500">Delivery</dt>
          <dd className="font-bold text-gray-800">
            {order.delivery_zone} • {formatBdt(order.delivery_charge)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-gray-500">COD to collect</dt>
          <dd className="font-extrabold text-[#F85606]">
            {formatBdt(codAmount(order))}
          </dd>
        </div>
        {order.courier_tracking_id && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-gray-500">Courier</dt>
            <dd className="font-bold text-gray-800">
              {order.courier_name ?? "Courier"} • {order.courier_tracking_id}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Order card (mobile view)                                            */
/* ------------------------------------------------------------------ */

type OrderCardProps = {
  order: OrderRow;
  vip: boolean;
  d: DashboardContextValue;
  expanded: boolean;
  highlighted: boolean;
  onToggleExpand: () => void;
  unlocking: boolean;
  onUnlock: (o: OrderRow) => void;
  rejecting: boolean;
  onReject: (o: OrderRow) => void;
  onOpenCourier: (o: OrderRow) => void;
  onPrintInvoice: (o: OrderRow) => void;
  onCopyForCourier: (o: OrderRow) => void;
  onStatusChange: (o: OrderRow, s: OrderStatus) => void;
  onViewDetails: (o: OrderRow) => void;
  /** M7: opens the Verify Payment confirm modal (page level). Only
   * ever called for pending_verification orders — the button is only
   * rendered for those. */
  onVerifyRequest: (o: OrderRow) => void;
  selected: boolean;
  onToggleSelect: (o: OrderRow) => void;
};

function OrderCard({
  order: o,
  vip,
  d,
  expanded,
  highlighted,
  onToggleExpand,
  unlocking,
  onUnlock,
  rejecting,
  onReject,
  onOpenCourier,
  onPrintInvoice,
  onCopyForCourier,
  onStatusChange,
  onViewDetails,
  onVerifyRequest,
  selected,
  onToggleSelect,
}: OrderCardProps) {
  // Only real orders ever reach this card (test orders are excluded
  // from the visible list), so a not-yet-unlocked order is simply
  // locked, and an unlocked order is fully revealed.
  const locked = !o.is_unlocked;
  const revealed = o.is_unlocked;
  // A locked order that was already cancelled/returned can never be
  // unlocked or rejected again — show that state honestly instead of
  // the unlock / reject buttons.
  const closedLocked =
    locked &&
    (o.order_status === "cancelled" ||
      o.order_status === "returned" ||
      o.order_status === "refunded");
  const trackingId = o.courier_tracking_id;
  const courierCopied = d.copiedKey === `courier-${o.id}`;
  const trackingCopied = d.copiedKey === `track-${o.id}`;

  return (
    <Card
      className={cn(
        "p-4 transition hover:shadow-md sm:p-5",
        highlighted && "ring-2 ring-[#F85606]",
        selected && "ring-2 ring-[#008B74]"
      )}
    >
      {/* Header: select checkbox, order no, badges, status, date */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(o)}
            aria-label={`Select order #LB-${o.order_number}`}
            className="mt-1 h-4 w-4 shrink-0 accent-[#F85606]"
          />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
              <span>#LB-{o.order_number}</span>
              {vip && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
                  <Crown size={11} /> VIP
                </span>
              )}
              {locked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
                  <Lock size={11} /> Locked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">
                  <Unlock size={11} /> Unlocked
                </span>
              )}
            </p>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-gray-400">
              <Clock size={11} /> {formatDate(o.created_at)} • {timeAgo(o.minutes_ago)}
            </p>
          </div>
        </div>
        <OrderStatusPill status={o.order_status} />
      </div>

      {/* Product */}
      <div className="mt-3 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={o.product_img}
          alt={o.product_title}
          className="h-14 w-14 shrink-0 rounded-lg object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-gray-900">{o.product_title}</p>
          <p className="mt-0.5 text-[12px] text-gray-500">
            {o.variant} • Qty {o.quantity}
          </p>
          <p className="mt-0.5 text-[14px] font-extrabold text-[#F85606]">
            {formatBdt(o.total_amount)}
          </p>
        </div>
      </div>

      {/* Meta chips: zone, payment, fraud */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-gray-100 px-2 py-1 text-[11px] font-semibold text-gray-600">
          {o.delivery_zone} • {formatBdt(o.delivery_charge)}
        </span>
        <span className="rounded-full bg-gray-100 px-2 py-1 text-[11px] font-semibold text-gray-600">
          {o.payment_method === "COD"
            ? "COD"
            : `${o.payment_method}${o.trx_id ? ` • TrxID: ${o.trx_id}` : ""}`}
        </span>
        <PaymentStatusBadge order={o} className="px-2 py-1 text-[11px]" />
        <FraudBadge rate={o.customer_success_rate} />
      </div>

      {/* ---- PAYMENT VERIFICATION (M7) ---- */}
      {o.payment_status === "pending_verification" && (
        <button
          type="button"
          onClick={() => onVerifyRequest(o)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#008B74] py-2.5 text-[12px] font-bold text-white transition hover:bg-[#007362]"
        >
          <BadgeCheck size={14} />
          Verify Payment{o.trx_id ? ` • TrxID: ${o.trx_id}` : ""}
        </button>
      )}

      {/* ---- LOCKED ---- */}
      {locked && (
        <div
          className="mt-3 rounded-xl bg-gray-50 p-3"
          style={{ border: "1px dashed #D1D5DB" }}
        >
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-gray-700">
            <Lock size={13} className="shrink-0 text-gray-400" />
            {shortName(o.customer_name)} • {maskPhone(o.customer_phone)}
          </p>
          <p className="mt-1.5 flex items-start gap-1.5 text-[12px] text-gray-500">
            <MapPin size={13} className="mt-0.5 shrink-0 text-gray-400" />
            <span className="select-none blur-sm" aria-hidden="true">
              {o.customer_address}
            </span>
          </p>
          <p className="mt-1 text-[11px] font-semibold text-gray-400">
            Address locked — unlock to view
          </p>
          {closedLocked ? (
            <p className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-[12px] font-bold text-red-600" style={{ border: "1px solid #FECACA" }}>
              This order was {STATUS_LABELS[o.order_status].toLowerCase()} — no credit was
              used and it cannot be unlocked.
            </p>
          ) : (
            <>
              <BtnPrimary
                onClick={() => onUnlock(o)}
                disabled={unlocking}
                className="mt-3 w-full animate-pulse py-3"
              >
                <Unlock size={15} />
                {unlocking
                  ? "Unlocking…"
                  : `Tap to Unlock • ${UNLOCK_COST_CREDITS} Credit (${formatBdt(CREDIT_PRICE_BDT)})`}
              </BtnPrimary>
              <button
                type="button"
                onClick={() => onReject(o)}
                disabled={rejecting}
                className="mt-2 w-full rounded-full border border-red-200 bg-white py-2.5 text-[12px] font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
              >
                {rejecting ? "Rejecting…" : "Reject order"}
              </button>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                Check the delivery success rate above first — only spend credits on orders
                that look real. Rejecting costs no credit and the customer is not charged.
              </p>
            </>
          )}
        </div>
      )}

      {/* ---- UNLOCKED ---- */}
      {revealed && (
        <div
          className="mt-3 rounded-xl bg-emerald-50 p-3"
          style={{ border: "1px solid #A7F3D0" }}
        >
          <p className="text-[13px] font-bold text-gray-900">{o.customer_name}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-gray-700">
            <Phone size={13} className="shrink-0 text-gray-400" />
            <span className="font-semibold">{o.customer_phone ?? "—"}</span>
            {o.customer_phone && (
              <a
                href={`tel:${o.customer_phone.replace(/\D/g, "")}`}
                className="rounded-full bg-[#008B74] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#007362]"
              >
                Call
              </a>
            )}
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-[12px] leading-relaxed text-gray-600">
            <MapPin size={13} className="mt-0.5 shrink-0 text-gray-400" />
            {o.customer_address ?? "—"}
          </p>
          {trackingId && (
            <p
              className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-white px-2.5 py-2 text-[12px] font-bold text-gray-700"
              style={{ border: "1px solid #EAEAEA" }}
            >
              <Truck size={13} className="shrink-0 text-[#F85606]" />
              <span>
                {o.courier_name ?? "Courier"} • Tracking: {trackingId}
              </span>
              <button
                type="button"
                onClick={() =>
                  void d.handleCopy(`track-${o.id}`, trackingId, "Tracking ID copied!")
                }
                className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-gray-100 px-2 py-1 text-[10px] font-extrabold text-gray-600 transition hover:bg-gray-200"
              >
                {trackingCopied ? <Check size={11} /> : <Copy size={11} />}
                {trackingCopied ? "Copied" : "Copy"}
              </button>
            </p>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            <BtnPrimary onClick={() => onOpenCourier(o)} className="py-2.5 text-[12px]">
              <Truck size={14} /> Courier
            </BtnPrimary>
            <BtnOutline onClick={() => onPrintInvoice(o)} className="py-2.5 text-[12px]">
              <Printer size={14} /> Print Invoice
            </BtnOutline>
            <BtnOutline onClick={() => d.chat.open(o)} className="py-2.5 text-[12px]">
              <MessageCircle size={14} /> In-App Chat
            </BtnOutline>
            <div className="relative">
              <select
                value={o.order_status}
                onChange={(e) => onStatusChange(o, e.target.value as OrderStatus)}
                className="w-full appearance-none rounded-full border border-gray-300 bg-white py-2.5 pl-3 pr-8 text-[12px] font-bold text-gray-700 outline-none transition focus:border-[#F85606]"
                aria-label="Update order status"
              >
                {statusOptionsFor(o.order_status, locked).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onCopyForCourier(o)}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-gray-900 py-2.5 text-[12px] font-bold text-white transition hover:bg-gray-800 active:scale-[0.98]"
          >
            {courierCopied ? <Check size={14} /> : <Copy size={14} />}
            {courierCopied ? "Copied!" : "1-Click Copy for Courier"}
          </button>
          {o.customer_phone && (
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const vendorId = d.vendor?.id;
                  if (!vendorId) return;
                  try {
                    const supabase = getDashboardSupabase();
                    const { error } = await supabase
                      .from("blocked_customers")
                      .insert({
                        vendor_id: vendorId,
                        phone: o.customer_phone.replace(/[\s-]/g, ""),
                        reason: `Blocked from order #LB-${o.order_number}`,
                      });
                    if (error) {
                      d.showToast(
                        error.code === "23505"
                          ? "This number is already blocked."
                          : "Could not block — run migration 0025 first."
                      );
                      return;
                    }
                    d.showToast("Number blocked. It can no longer order from your store.");
                  } catch {
                    d.showToast("Could not block this number. Please try again.");
                  }
                })();
              }}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full border border-red-200 bg-white py-2.5 text-[12px] font-bold text-red-600 transition hover:bg-red-50"
            >
              Block this number (fake-order protection)
            </button>
          )}
        </div>
      )}

      {/* Details toggle + View Details (drawer) */}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex flex-1 items-center justify-center gap-1 rounded-full bg-gray-50 py-2 text-[12px] font-bold text-gray-600 transition hover:bg-gray-100"
        >
          {expanded ? "Hide Order Details" : "Order Details"}
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        <button
          type="button"
          onClick={() => onViewDetails(o)}
          className="flex items-center justify-center gap-1 rounded-full border border-[#F85606]/30 bg-orange-50 px-4 py-2 text-[12px] font-bold text-[#F85606] transition hover:bg-orange-100"
        >
          <Eye size={14} /> View Details
        </button>
      </div>
      {expanded && <OrderDetails order={o} />}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Order details drawer (slide-over / full-screen sheet)               */
/* ------------------------------------------------------------------ */

type OrderDrawerProps = {
  order: OrderRow;
  d: DashboardContextValue;
  onClose: () => void;
  onUnlock: (o: OrderRow) => void;
  unlocking: boolean;
  onOpenCourier: (o: OrderRow) => void;
  onPrintInvoice: (o: OrderRow) => void;
  onCopyForCourier: (o: OrderRow) => void;
  onStatusChange: (o: OrderRow, s: OrderStatus) => void;
  /** M7: opens the Verify Payment confirm modal (page level). Only
   * ever called for pending_verification orders — the button is only
   * rendered for those. */
  onVerifyRequest: (o: OrderRow) => void;
};

function DrawerSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-gray-100 px-4 py-4 sm:px-5">
      <h3 className="flex items-center gap-2 text-[13px] font-extrabold text-gray-900">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-[#F85606]">
          {icon}
        </span>
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function DrawerRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-[13px]">
      <span className="shrink-0 text-gray-500">{label}</span>
      <span className="text-right font-bold text-gray-800">{value}</span>
    </div>
  );
}

function OrderDrawer({
  order: o,
  d,
  onClose,
  onUnlock,
  unlocking,
  onOpenCourier,
  onPrintInvoice,
  onCopyForCourier,
  onStatusChange,
  onVerifyRequest,
}: OrderDrawerProps) {
  const locked = !o.is_unlocked;
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [noteText, setNoteText] = useState(o.internal_notes ?? "");
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);

  // Load the real activity timeline when the drawer opens.
  useEffect(() => {
    let alive = true;
    setEvents([]);
    setEventsError(false);
    setEventsLoading(true);
    void d
      .loadOrderEvents(o.id)
      .then((ev) => {
        if (alive) setEvents(ev ?? []);
      })
      .catch(() => {
        if (alive) setEventsError(true);
      })
      .finally(() => {
        if (alive) setEventsLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id]);

  // If the real events have no 'placed' entry, prepend one from the
  // order's own created_at — an order was always placed to exist.
  const hasPlaced = events.some((e) => e.event === "placed");
  const timeline: OrderEvent[] = hasPlaced
    ? events
    : [{ id: "placed-fallback", event: "placed", label: "Order placed", at: o.created_at }, ...events];

  const unitPrice = o.quantity > 0 ? productAmount(o) / o.quantity : productAmount(o);
  const trackingId = o.courier_tracking_id;
  const trackingCopied = d.copiedKey === `track-drawer-${o.id}`;
  const deliveryStatus =
    o.order_status === "delivered"
      ? "Delivered"
      : o.order_status === "shipped"
        ? "Out for delivery"
        : o.order_status === "failed_delivery"
          ? "Delivery failed"
          : "Not shipped yet";

  async function handleSaveNote() {
    setSavingNote(true);
    try {
      await d.saveOrderNote(o, noteText);
      setNoteSaved(true);
      d.showToast("Note saved.");
      window.setTimeout(() => setNoteSaved(false), 2500);
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[75] bg-black/40" onClick={onClose}>
      <div
        className="absolute right-0 top-0 flex h-full w-full max-w-[520px] flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Order #LB-${o.order_number} details`}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[16px] font-extrabold text-gray-900">
              <span>#LB-{o.order_number}</span>
              <OrderStatusPill status={o.order_status} />
              {locked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
                  <Lock size={11} /> Locked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">
                  <Unlock size={11} /> Unlocked
                </span>
              )}
            </p>
            <p className="mt-1 text-[12px] text-gray-400">
              {formatDateTime(o.created_at)} • {timeAgo(o.minutes_ago)}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition hover:bg-gray-200"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* ---- Customer Information ---- */}
          <DrawerSection title="Customer Information" icon={<Phone size={14} />}>
            {locked ? (
              <div>
                <DrawerRow label="Customer" value={shortName(o.customer_name)} />
                <DrawerRow
                  label="Phone"
                  value={<span className="tracking-widest text-gray-400">••• ••• •••</span>}
                />
                <DrawerRow
                  label="Alt Phone"
                  value={<span className="tracking-widest text-gray-400">••• ••• •••</span>}
                />
                <div className="py-1">
                  <p className="text-[13px] text-gray-500">Address</p>
                  <p className="mt-1 select-none rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-400 blur-sm" aria-hidden="true">
                    Hidden address — unlock to view
                  </p>
                </div>
                <DrawerRow label="District" value={o.district ?? "—"} />
                <p className="mt-2 text-[12px] leading-relaxed text-gray-400">
                  Phone, alternative phone, full address, upazila and delivery instructions
                  are hidden until you unlock this order.
                </p>
                <BtnPrimary
                  onClick={() => onUnlock(o)}
                  disabled={unlocking}
                  className="mt-3 w-full py-3"
                >
                  <Unlock size={15} />
                  {unlocking
                    ? "Unlocking…"
                    : `Unlock Order • ${UNLOCK_COST_CREDITS} Credit (${formatBdt(CREDIT_PRICE_BDT)})`}
                </BtnPrimary>
              </div>
            ) : (
              <div>
                <DrawerRow label="Customer" value={o.customer_name} />
                <div className="flex items-start justify-between gap-3 py-1 text-[13px]">
                  <span className="shrink-0 text-gray-500">Phone</span>
                  <span className="flex items-center gap-2 text-right font-bold text-gray-800">
                    {o.customer_phone ?? "—"}
                    {o.customer_phone && (
                      <a
                        href={`tel:${o.customer_phone.replace(/\D/g, "")}`}
                        className="rounded-full bg-[#008B74] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#007362]"
                      >
                        Call
                      </a>
                    )}
                  </span>
                </div>
                <DrawerRow label="Alt Phone" value={o.alt_phone ?? "—"} />
                <div className="py-1 text-[13px]">
                  <p className="text-gray-500">Full Address</p>
                  <p className="mt-0.5 font-bold leading-relaxed text-gray-800">
                    {o.customer_address ?? "—"}
                  </p>
                </div>
                <DrawerRow label="District" value={o.district ?? "—"} />
                <DrawerRow label="Upazila / Thana" value={o.upazila ?? "—"} />
                <DrawerRow
                  label="Delivery Instructions"
                  value={o.delivery_instructions ?? "—"}
                />
              </div>
            )}
          </DrawerSection>

          {/* ---- Product Information ---- */}
          <DrawerSection title="Product Information" icon={<Package size={14} />}>
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={o.product_img}
                alt={o.product_title}
                className="h-16 w-16 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold leading-snug text-gray-900">
                  {o.product_title}
                </p>
                <p className="mt-0.5 text-[12px] text-gray-500">{o.variant}</p>
              </div>
            </div>
            <div className="mt-2">
              <DrawerRow label="SKU" value={o.sku ? o.sku : "—"} />
              <DrawerRow label="Selected Variant" value={o.variant || "—"} />
              <DrawerRow label="Quantity" value={o.quantity} />
              <DrawerRow label="Unit Price" value={formatBdt(unitPrice)} />
              <DrawerRow label="Product Subtotal" value={formatBdt(productAmount(o))} />
            </div>
          </DrawerSection>

          {/* ---- Payment Summary ---- */}
          <DrawerSection title="Payment Summary" icon={<CreditCard size={14} />}>
            <DrawerRow label="Subtotal" value={formatBdt(productAmount(o))} />
            <DrawerRow label="Discount" value={formatBdt(o.discount_amount ?? 0)} />
            <DrawerRow label="Shipping Charge" value={formatBdt(o.delivery_charge)} />
            <DrawerRow label="Tax" value="—" />
            <div className="my-1 border-t border-gray-100" />
            <DrawerRow
              label="Grand Total"
              value={<span className="text-[15px] text-[#F85606]">{formatBdt(o.total_amount)}</span>}
            />
            <DrawerRow label="Payment Method" value={o.payment_method} />
            <DrawerRow
              label="Payment Status"
              value={<PaymentStatusBadge order={o} className="px-2.5 py-1 text-[11px]" />}
            />
            {o.trx_id && <DrawerRow label="Transaction ID" value={o.trx_id} />}
            {o.advance_delivery_amount !== null &&
              o.advance_delivery_amount !== undefined && (
                <>
                  <DrawerRow
                    label="Advance Delivery Paid"
                    value={`${formatBdt(o.advance_delivery_amount)} via ${o.advance_payment_method ?? ""}`}
                  />
                  {o.advance_trx_id && (
                    <DrawerRow label="Advance TrxID" value={o.advance_trx_id} />
                  )}
                </>
              )}
            {o.sender_number && (
              <DrawerRow label="Sender Number" value={o.sender_number} />
            )}
            {/* M7 (D8): verify action — ONLY for bKash/Nagad orders
             * waiting for verification. COD and already-paid orders
             * never see this button. Confirm happens in the page-level
             * modal; the provider only flips the status when the DB
             * guard matches. */}
            {o.payment_status === "pending_verification" && (
              <div
                className="mt-3 rounded-xl bg-amber-50 px-3 py-3"
                style={{ border: "1px solid #FDE68A" }}
              >
                <p className="text-[12px] font-bold leading-relaxed text-amber-800">
                  This customer paid by {o.payment_method}. Check the TrxID
                  above in your own {o.payment_method} app — only mark it
                  Paid when the money is actually in your account.
                </p>
                <button
                  type="button"
                  onClick={() => onVerifyRequest(o)}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#008B74] py-2.5 text-[12px] font-bold text-white transition hover:bg-[#007362]"
                >
                  <BadgeCheck size={14} /> Verify Payment &amp; Mark as Paid
                </button>
              </div>
            )}
            {o.coupon_code && <DrawerRow label="Coupon Code" value={o.coupon_code} />}
            <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
              Paid means the bKash/Nagad payment was verified by you, or a
              COD order was delivered. Pending Verification means the
              customer sent a bKash/Nagad payment and it is waiting for
              your check. Unpaid means COD and not yet delivered.
            </p>
          </DrawerSection>

          {/* ---- Courier Information ---- */}
          <DrawerSection title="Courier Information" icon={<Truck size={14} />}>
            <DrawerRow label="Courier Provider" value={o.courier_name ?? "—"} />
            <DrawerRow label="Consignment / Tracking No." value={trackingId ?? "—"} />
            <DrawerRow
              label="Booking Status"
              value={trackingId ? "Shipped" : "Not booked"}
            />
            <DrawerRow label="Delivery Status" value={deliveryStatus} />
            {trackingId ? (
              <button
                type="button"
                onClick={() =>
                  void d.handleCopy(
                    `track-drawer-${o.id}`,
                    trackingId,
                    "Tracking ID copied — paste it in the courier's app to track."
                  )
                }
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-gray-900 py-2.5 text-[12px] font-bold text-white transition hover:bg-gray-800"
              >
                {trackingCopied ? <Check size={14} /> : <Truck size={14} />}
                {trackingCopied ? "Tracking ID Copied" : "Track Order"}
              </button>
            ) : (
              <p className="mt-2 text-[12px] leading-relaxed text-gray-400">
                No tracking ID yet — book this order with a courier to track it. A booking
                is never shown as successful without a real tracking ID.
              </p>
            )}
          </DrawerSection>

          {/* ---- Internal Notes ---- */}
          <DrawerSection title="Internal Notes" icon={<StickyNote size={14} />}>
            <textarea
              value={noteText}
              onChange={(e) => {
                setNoteText(e.target.value);
                setNoteSaved(false);
              }}
              rows={3}
              placeholder="Write a private note about this order…"
              className="w-full resize-y rounded-xl border border-gray-200 px-3 py-2.5 text-[13px] leading-relaxed outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
              Only you can see this note — customers never see it.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <BtnPrimary onClick={() => void handleSaveNote()} disabled={savingNote} className="py-2.5">
                {savingNote ? "Saving…" : "Save Note"}
              </BtnPrimary>
              {noteSaved && (
                <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#008B74]">
                  <Check size={14} /> Saved
                </span>
              )}
            </div>
          </DrawerSection>

          {/* ---- Activity Timeline ---- */}
          <DrawerSection title="Activity Timeline" icon={<Clock size={14} />}>
            {eventsLoading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="h-3 w-3 animate-pulse rounded-full bg-gray-200" />
                    <div className="h-3 flex-1 animate-pulse rounded bg-gray-100" />
                    <div className="h-3 w-20 animate-pulse rounded bg-gray-100" />
                  </div>
                ))}
              </div>
            ) : eventsError ? (
              <p className="text-[13px] leading-relaxed text-gray-500">
                Could not load the activity timeline. Please close and reopen the details.
              </p>
            ) : events.length === 0 ? (
              <p className="text-[13px] leading-relaxed text-gray-500">
                No activity recorded for this order yet.
              </p>
            ) : (
              <ol className="relative space-y-3 border-l-2 border-gray-100 pl-4">
                {timeline.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full border-2 border-white bg-[#008B74] shadow" />
                    <p className="text-[13px] font-bold text-gray-800">{ev.label}</p>
                    <p className="text-[11px] text-gray-400">{formatDateTime(ev.at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </DrawerSection>
        </div>

        {/* Footer actions */}
        <div className="shrink-0 border-t border-gray-100 px-4 py-3 sm:px-5">
          <div className="grid grid-cols-2 gap-2">
            <BtnPrimary onClick={() => onOpenCourier(o)} className="py-2.5 text-[12px]">
              <Truck size={14} /> Courier
            </BtnPrimary>
            <BtnOutline onClick={() => onPrintInvoice(o)} className="py-2.5 text-[12px]">
              <Printer size={14} /> Download / Print Invoice (PDF)
            </BtnOutline>
            <BtnOutline onClick={() => d.chat.open(o)} className="py-2.5 text-[12px]">
              <MessageCircle size={14} /> In-App Chat
            </BtnOutline>
            <div className="relative">
              <select
                value={o.order_status}
                onChange={(e) => onStatusChange(o, e.target.value as OrderStatus)}
                className="w-full appearance-none rounded-full border border-gray-300 bg-white py-2.5 pl-3 pr-8 text-[12px] font-bold text-gray-700 outline-none transition focus:border-[#F85606]"
                aria-label="Update order status"
              >
                {statusOptionsFor(o.order_status, locked).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
            </div>
          </div>
          {!locked && (
            <button
              type="button"
              onClick={() => onCopyForCourier(o)}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-gray-900 py-2.5 text-[12px] font-bold text-white transition hover:bg-gray-800 active:scale-[0.98]"
            >
              <Copy size={14} /> 1-Click Copy for Courier
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page content (inside <Suspense> — uses useSearchParams)             */
/* ------------------------------------------------------------------ */

function OrdersContent() {
  const d = useDashboard();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState<TabId>(() => parseFilterParam(searchParams.get("filter")));
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deepLinkedId, setDeepLinkedId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const deepLinkHandledRef = useRef(false);
  // Mirror of the latest real orders, so async handlers can check the
  // saved state after an await (their render-time closure is stale).
  const latestOrdersRef = useRef(d.realOrders);
  latestOrdersRef.current = d.realOrders;

  /* ---- Search + advanced filters ---- */
  const [search, setSearch] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">("all");
  const [paymentFilter, setPaymentFilter] = useState<"all" | "paid" | "unpaid" | "pending">("all");
  const [courierFilter, setCourierFilter] = useState<string>("all");
  const [productFilter, setProductFilter] = useState<string>("all");

  /* ---- Pagination ---- */
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  /* ---- Bulk selection ---- */
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkProcessingOpen, setBulkProcessingOpen] = useState(false);
  const [bulkPrintOpen, setBulkPrintOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  /* ---- Drawer + unlock modals ---- */
  const [drawerOrderId, setDrawerOrderId] = useState<string | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<OrderRow | null>(null);
  const [insufficientTarget, setInsufficientTarget] = useState<OrderRow | null>(null);
  /* ---- Verify payment modal (M7, D8) ---- */
  const [verifyTarget, setVerifyTarget] = useState<OrderRow | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  /* ---- Repeat buyers = VIP: normalized phone digits, 2+ orders, and
   * cancelled/returned orders never count (see deriveVipPhones). ---- */
  const repeatPhones = useMemo(() => deriveVipPhones(d.realOrders), [d.realOrders]);

  /* ---- Counts use real orders only (test orders never inflate them) ---- */
  const counts = useMemo(() => {
    const c: Record<TabId, number> = {
      all: 0,
      locked: 0,
      confirmed: 0,
      processing: 0,
      ready_to_ship: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
      failed_delivery: 0,
      returns: 0,
    };
    for (const o of d.realOrders) {
      c.all += 1;
      if (matchesTab(o, "locked")) c.locked += 1;
      if (o.order_status === "confirmed") c.confirmed += 1;
      if (o.order_status === "processing") c.processing += 1;
      if (o.order_status === "ready_to_ship") c.ready_to_ship += 1;
      if (o.order_status === "shipped") c.shipped += 1;
      if (o.order_status === "delivered") c.delivered += 1;
      if (o.order_status === "cancelled") c.cancelled += 1;
      if (o.order_status === "failed_delivery") c.failed_delivery += 1;
      if (matchesTab(o, "returns")) c.returns += 1;
    }
    return c;
  }, [d.realOrders]);

  /* New orders = placed in the last 24 hours (real orders only). */
  const newCount = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return d.realOrders.filter((o) => {
      const t = new Date(o.created_at).getTime();
      return !Number.isNaN(t) && t >= cutoff;
    }).length;
  }, [d.realOrders]);

  /* ---- Filtering: tab AND search AND advanced filters ---- */
  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return d.realOrders.filter((o) => {
      if (!matchesTab(o, activeTab)) return false;
      // Search: Order ID, Customer Name, Product Name, and Phone —
      // phone matches unlocked orders only (locked phones are null).
      if (q) {
        const phone = o.is_unlocked ? (o.customer_phone ?? "") : "";
        const phoneDigits = normalizePhone(phone);
        const qDigits = q.replace(/\D/g, "");
        const phoneHit =
          phone !== "" &&
          (phone.toLowerCase().includes(q) ||
            (qDigits.length >= 3 && phoneDigits.includes(qDigits)));
        if (
          !String(o.order_number).includes(q) &&
          !o.customer_name.toLowerCase().includes(q) &&
          !o.product_title.toLowerCase().includes(q) &&
          !phoneHit
        ) {
          return false;
        }
      }
      // Advanced filters.
      const day = o.created_at.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (statusFilter !== "all" && o.order_status !== statusFilter) return false;
      /* M7: the filter follows the same three labels as the badges, so
       * a pending-verification order is "Pending Verification" — never
       * lumped in with Unpaid. */
      if (paymentFilter === "paid" && paymentStatusLabel(o) !== "Paid") return false;
      if (paymentFilter === "unpaid" && paymentStatusLabel(o) !== "Unpaid") return false;
      if (paymentFilter === "pending" && paymentStatusLabel(o) !== "Pending Verification")
        return false;
      if (courierFilter === "not_shipped" && o.courier_tracking_id) return false;
      if (courierFilter !== "all" && courierFilter !== "not_shipped") {
        const label = COURIERS.find((c) => c.id === courierFilter)?.label;
        const name = (o.courier_name ?? "").toLowerCase();
        if (!label || (name !== label.toLowerCase() && name !== courierFilter)) return false;
      }
      if (productFilter !== "all") {
        const p = d.products.find((pp) => pp.id === productFilter);
        if (p) {
          if (o.product_id ? o.product_id !== p.id : o.product_title !== p.title) return false;
        }
      }
      return true;
    });
  }, [d.realOrders, d.products, activeTab, search, dateFrom, dateTo, statusFilter, paymentFilter, courierFilter, productFilter]);

  const hasActiveFilters =
    search.trim() !== "" ||
    dateFrom !== "" ||
    dateTo !== "" ||
    statusFilter !== "all" ||
    paymentFilter !== "all" ||
    courierFilter !== "all" ||
    productFilter !== "all";

  function clearFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setStatusFilter("all");
    setPaymentFilter("all");
    setCourierFilter("all");
    setProductFilter("all");
    changeTab("all");
  }

  /* ---- Pagination over the filtered list ---- */
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / rowsPerPage));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = filteredOrders.slice(
    (safePage - 1) * rowsPerPage,
    safePage * rowsPerPage
  );

  // Back to page 1 whenever the result set changes.
  useEffect(() => {
    setPage(1);
  }, [activeTab, search, dateFrom, dateTo, statusFilter, paymentFilter, courierFilter, productFilter, rowsPerPage]);

  /* ---- Bulk selection ---- */
  const selectedOrders = useMemo(
    () => d.realOrders.filter((o) => selectedIds.has(o.id)),
    [d.realOrders, selectedIds]
  );
  const pageAllSelected =
    pagedOrders.length > 0 && pagedOrders.every((o) => selectedIds.has(o.id));
  const pageSomeSelected = pagedOrders.some((o) => selectedIds.has(o.id));

  function toggleSelect(o: OrderRow) {
    setSelectedIds((cur) => {
      const next = new Set(cur);
      if (next.has(o.id)) next.delete(o.id);
      else next.add(o.id);
      return next;
    });
  }

  function toggleSelectPage() {
    setSelectedIds((cur) => {
      const next = new Set(cur);
      if (pageAllSelected) {
        for (const o of pagedOrders) next.delete(o.id);
      } else {
        for (const o of pagedOrders) next.add(o.id);
      }
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  /* ---- ?order=<id> deep link (from the overview page): expand and
   * highlight that order and scroll it into view. Runs once the real
   * orders have loaded; an unknown id is ignored silently. If the
   * order is hidden by the current tab, switch to All so it is visible. */
  useEffect(() => {
    if (deepLinkHandledRef.current) return;
    const id = searchParams.get("order");
    if (!id) return;
    const target = d.realOrders.find((o) => o.id === id);
    if (!target) return;
    deepLinkHandledRef.current = true;
    if (!matchesTab(target, activeTab)) setActiveTab("all");
    setExpandedId(target.id);
    setDeepLinkedId(target.id);
    window.setTimeout(() => {
      const el = rowRefs.current.get(target.id) ?? cardRefs.current.get(target.id);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  }, [d.realOrders, searchParams, activeTab]);

  /* ---- Chat auto-scroll to the newest message ---- */
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [d.chat.msgs, d.chat.order]);

  function changeTab(tab: TabId) {
    setActiveTab(tab);
    router.replace(`/dashboard/orders?filter=${tab}`, { scroll: false });
  }

  /* ---- Unlock: the button only OPENS a modal. No credit is deducted
   * until Confirm & Unlock is pressed; with < 1 credit the
   * Insufficient Credits modal opens instead. ---- */
  function handleUnlockClick(order: OrderRow) {
    if (d.credits < UNLOCK_COST_CREDITS) {
      setInsufficientTarget(order);
      return;
    }
    setUnlockTarget(order);
  }

  async function confirmUnlock() {
    if (!unlockTarget) return;
    setUnlockingId(unlockTarget.id);
    try {
      await d.unlockOrder(unlockTarget);
    } finally {
      setUnlockingId(null);
      setUnlockTarget(null);
    }
  }

  /** M7 (D8) — Verify a bKash/Nagad payment: the button only OPENS
   * the confirm modal below. Confirm calls d.verifyOrderPayment,
   * which only flips payment_status to "paid" when the DB guard
   * (own row + still pending_verification) matches. On success the
   * modal closes and the badge flips to Paid (the drawer shows the
   * live row). On failure the modal stays open and the provider's
   * error toast explains why — the badge never flips on a failure. */
  function handleVerifyClick(order: OrderRow) {
    if (order.payment_status !== "pending_verification") return;
    setVerifyTarget(order);
  }

  async function confirmVerifyPayment() {
    if (!verifyTarget) return;
    setVerifyingId(verifyTarget.id);
    try {
      const ok = await d.verifyOrderPayment(verifyTarget);
      if (ok) setVerifyTarget(null);
    } finally {
      setVerifyingId(null);
    }
  }

  /** Reject a LOCKED order: costs 0 credits, the unlock RPC is never
   * called. Unlocked orders keep the existing cancel flow (the status
   * dropdown). */
  function handleReject(order: OrderRow) {
    if (order.is_unlocked) return;
    if (
      !window.confirm(
        "Reject this order? The customer will not be charged and you spend no credit."
      )
    ) {
      return;
    }
    setRejectingId(order.id);
    void d.rejectLockedOrder(order).finally(() => setRejectingId(null));
  }

  function handleStatusChange(order: OrderRow, status: OrderStatus) {
    if (status === order.order_status) return;
    /* Cancelling a shipment that is already on its way: confirm, and
     * remind the vendor to cancel it in the courier's own app too, so
     * the rider does not deliver it. The select is controlled by the
     * order's real status, so declining leaves the value unchanged. */
    if (status === "cancelled" && order.order_status === "shipped") {
      if (
        !window.confirm(
          "Cancel this shipment? The order will be marked cancelled. Also cancel the shipment in the courier's own app, so the rider does not deliver it."
        )
      ) {
        return;
      }
    }
    void d.changeOrderStatus(order, status);
  }

  /** COD amount = total_amount itself: the order API stores
   * total_amount = price × qty + delivery, so adding delivery again
   * would overcharge the customer. Same figure as the invoice. */
  function copyForCourier(order: OrderRow) {
    const cod = codAmount(order);
    const text = [
      `Name: ${order.customer_name}`,
      `Phone: ${order.customer_phone ?? "—"}`,
      `Address: ${order.customer_address ?? "—"}`,
      `COD Amount: ${formatBdt(cod)} (incl. delivery)`,
    ].join("\n");
    void d.handleCopy(`courier-${order.id}`, text, "Courier details copied!");
  }

  function openCourier(order: OrderRow) {
    // Default to the vendor's preferred courier when one is set;
    // only fall back to Steadfast when no preference exists.
    d.courier.setChoice(d.preferredCourier ?? "steadfast");
    setTrackingId("");
    d.courier.setOrder(order);
  }

  function closeCourier() {
    d.courier.setOrder(null);
    setTrackingId("");
  }

  /** Ship with the REAL tracking ID the vendor pasted from the courier's
   * own app. The button stays disabled until an ID is entered — a
   * tracking ID is never generated or invented. The provider reverts
   * local state and shows an error toast when the DB save fails, so
   * the modal is only closed once the order is actually saved as
   * shipped — never closed over a failed ship as if it had worked. */
  async function handleShip() {
    const order = d.courier.order;
    const id = trackingId.trim();
    if (!order || !id) return;
    await d.shipOrder(order, d.courier.choice, id);
    window.setTimeout(() => {
      const saved = latestOrdersRef.current.find((o) => o.id === order.id);
      if (saved?.order_status === "shipped" && saved.courier_tracking_id === id) {
        d.courier.setOrder(null);
        setTrackingId("");
      }
    }, 0);
  }

  /* ---- Bulk actions ---- */
  /** Bulk Confirm: only unlocked + pending orders can be confirmed.
   * Locked orders are SKIPPED and the toast says how many and why. */
  async function runBulkConfirm() {
    const eligible = selectedOrders.filter((o) => o.is_unlocked && o.order_status === "pending");
    const skippedLocked = selectedOrders.filter((o) => !o.is_unlocked).length;
    const skippedOther = selectedOrders.length - eligible.length - skippedLocked;
    setBulkBusy(true);
    try {
      for (const o of eligible) {
        await d.changeOrderStatus(o, "confirmed");
      }
      const skippedParts: string[] = [];
      if (skippedLocked > 0)
        skippedParts.push(`${skippedLocked} locked (unlock first)`);
      if (skippedOther > 0) skippedParts.push(`${skippedOther} not pending`);
      d.showToast(
        `Confirmed ${eligible.length} order${eligible.length === 1 ? "" : "s"}.` +
          (skippedParts.length > 0 ? ` Skipped ${skippedParts.join(", ")}.` : "")
      );
    } finally {
      setBulkBusy(false);
      setBulkConfirmOpen(false);
      clearSelection();
    }
  }

  /** Bulk Mark as Processing: only unlocked + confirmed orders. */
  async function runBulkProcessing() {
    const eligible = selectedOrders.filter(
      (o) => o.is_unlocked && o.order_status === "confirmed"
    );
    const skippedLocked = selectedOrders.filter((o) => !o.is_unlocked).length;
    const skippedOther = selectedOrders.length - eligible.length - skippedLocked;
    setBulkBusy(true);
    try {
      for (const o of eligible) {
        await d.changeOrderStatus(o, "processing");
      }
      const skippedParts: string[] = [];
      if (skippedLocked > 0) skippedParts.push(`${skippedLocked} locked (unlock first)`);
      if (skippedOther > 0) skippedParts.push(`${skippedOther} not confirmed`);
      d.showToast(
        `Marked ${eligible.length} order${eligible.length === 1 ? "" : "s"} as Processing.` +
          (skippedParts.length > 0 ? ` Skipped ${skippedParts.join(", ")}.` : "")
      );
    } finally {
      setBulkBusy(false);
      setBulkProcessingOpen(false);
      clearSelection();
    }
  }

  /** CSV export of the selected orders — built client-side from the
   * real OrderRows. Locked rows get masked phone/address. */
  function exportSelectedCsv() {
    const header = [
      "Order ID",
      "Date",
      "Product",
      "Variant",
      "Qty",
      "Customer",
      "Phone",
      "Address",
      "District",
      "Total",
      "Delivery",
      "Payment Method",
      "TrxID",
      "Status",
      "Locked/Unlocked",
      "Courier",
      "Tracking",
    ];
    const rows = selectedOrders.map((o) => [
      `#LB-${o.order_number}`,
      formatDate(o.created_at),
      o.product_title,
      o.variant,
      o.quantity,
      o.customer_name,
      o.is_unlocked ? (o.customer_phone ?? "") : "•••",
      o.is_unlocked ? (o.customer_address ?? "") : "Hidden — locked",
      o.district ?? "",
      o.total_amount,
      o.delivery_charge,
      o.payment_method,
      o.trx_id ?? "",
      STATUS_LABELS[o.order_status],
      o.is_unlocked ? "Unlocked" : "Locked",
      o.courier_name ?? "",
      o.courier_tracking_id ?? "",
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`love-bazar-orders-${stamp}.csv`, csv);
    d.showToast(`Exported ${selectedOrders.length} order${selectedOrders.length === 1 ? "" : "s"} as CSV.`);
    clearSelection();
  }

  function runBulkPrint() {
    d.printInvoices(selectedOrders);
    setBulkPrintOpen(false);
    clearSelection();
  }

  const courierOrder = d.courier.order;
  const courierLabel =
    COURIERS.find((c) => c.id === d.courier.choice)?.label ?? "Steadfast";
  const chatOrder = d.chat.order;
  const empty = EMPTY_COPY[activeTab];

  // The drawer always shows the LIVE order row (so an unlock done
  // from inside the drawer updates the drawer immediately).
  const liveDrawerOrder = drawerOrderId
    ? (d.realOrders.find((o) => o.id === drawerOrderId) ?? null)
    : null;

  const summaryCards: {
    label: string;
    count: number;
    sub?: string;
    icon: React.ReactNode;
    bg: string;
    fg: string;
    tab: TabId;
  }[] = [
    { label: "Total Orders", count: counts.all, icon: <ShoppingBag size={18} />, bg: "#FFF1E6", fg: "#F85606", tab: "all" },
    { label: "New Orders", count: newCount, sub: "last 24 hours", icon: <Zap size={18} />, bg: "#FEF3C7", fg: "#D97706", tab: "locked" },
    { label: "Locked Orders", count: counts.locked, icon: <Lock size={18} />, bg: "#FEF3C7", fg: "#B45309", tab: "locked" },
    { label: "Confirmed", count: counts.confirmed, icon: <CheckCircle2 size={18} />, bg: "#EFF6FF", fg: "#2563EB", tab: "confirmed" },
    { label: "Processing", count: counts.processing, icon: <Cog size={18} />, bg: "#F3E8FF", fg: "#7C3AED", tab: "processing" },
    { label: "Ready to Ship", count: counts.ready_to_ship, icon: <PackageCheck size={18} />, bg: "#ECFEFF", fg: "#0891B2", tab: "ready_to_ship" },
    { label: "Shipped", count: counts.shipped, icon: <Truck size={18} />, bg: "#EFF6FF", fg: "#1D4ED8", tab: "shipped" },
    { label: "Delivered", count: counts.delivered, icon: <BadgeCheck size={18} />, bg: "#E6F7F3", fg: "#008B74", tab: "delivered" },
    { label: "Cancelled", count: counts.cancelled, icon: <XCircle size={18} />, bg: "#FEF2F2", fg: "#DC2626", tab: "cancelled" },
    { label: "Return / Refund", count: counts.returns, icon: <RotateCcw size={18} />, bg: "#FFF1F2", fg: "#E11D48", tab: "returns" },
  ];

  const bulkConfirmEligible = selectedOrders.filter(
    (o) => o.is_unlocked && o.order_status === "pending"
  ).length;
  const bulkProcessingEligible = selectedOrders.filter(
    (o) => o.is_unlocked && o.order_status === "confirmed"
  ).length;

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Orders"
        subtitle={`Unlock new orders for ${UNLOCK_COST_CREDITS} Credit (${formatBdt(CREDIT_PRICE_BDT)}) each to see the customer's phone and address. Check the delivery success rate before you spend a credit.`}
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-2 text-[12px] font-extrabold text-[#F85606]">
              <Wallet size={14} /> {d.credits} Credits
            </span>
            <BtnOutline onClick={() => d.recharge.setOpen(true)} className="py-2">
              Recharge
            </BtnOutline>
          </>
        }
      />

      <BlockedNumbersPanel vendorId={d.vendor?.id ?? null} />

      {/* ---- Summary cards ---- */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
        {summaryCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => changeTab(c.tab)}
            className={cn(
              "rounded-2xl bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition hover:shadow-md active:scale-[0.99] sm:p-4",
              activeTab === c.tab && "ring-2 ring-[#F85606]"
            )}
            style={{ border: "1px solid #EAEAEA" }}
          >
            <span className="flex items-center gap-2 text-[11.5px] font-bold leading-tight text-gray-500">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: c.bg, color: c.fg }}
              >
                {c.icon}
              </span>
              {c.label}
            </span>
            <span className="mt-2 block text-[22px] font-extrabold leading-none tracking-tight text-gray-900">
              {c.count}
            </span>
            {c.sub && (
              <span className="mt-1 block text-[11px] text-gray-400">{c.sub}</span>
            )}
          </button>
        ))}
      </div>

      {/* Filter tabs — scroll on phones; wrap into full rows on desktop so the
          last tab ("Return / Refund") is never sliced at the screen edge. */}
      <div className="flex gap-1.5 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] lg:flex-wrap lg:overflow-x-visible lg:pr-0 lg:[mask-image:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => changeTab(t.id)}
            className={cn(
              "shrink-0 rounded-full px-3 py-2 text-[12px] font-bold transition",
              activeTab === t.id
                ? "bg-[#F85606] text-white shadow-sm"
                : "border border-[#EAEAEA] bg-white text-gray-600 hover:bg-gray-50"
            )}
          >
            {t.label}{" "}
            <span
              className={cn(
                "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold",
                activeTab === t.id ? "bg-white/25 text-white" : "bg-gray-100 text-gray-500"
              )}
            >
              {counts[t.id]}
            </span>
          </button>
        ))}
      </div>

      {/* ---- Search + Advanced Filters ---- */}
      <Card className="space-y-3 p-3.5 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Order ID, customer name, product name or phone…"
              aria-label="Search orders"
              className="h-11 w-full rounded-xl border border-gray-200 pl-10 pr-3 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
            />
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-[12px] font-bold transition",
                showAdvanced || hasActiveFilters
                  ? "border-[#F85606]/40 bg-orange-50 text-[#F85606]"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              )}
            >
              <SlidersHorizontal size={14} /> Advanced Filters
              {hasActiveFilters && (
                <span className="rounded-full bg-[#F85606] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  Active
                </span>
              )}
              {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {(hasActiveFilters || activeTab !== "all") && (
              <BtnOutline onClick={clearFilters} className="py-2.5 text-[12px]">
                <X size={14} /> Clear Filters
              </BtnOutline>
            )}
          </div>
        </div>
        {showAdvanced && (
          <div className="grid grid-cols-1 gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Date From">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Date To">
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Order Status">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as OrderStatus | "all")}
                className={inputCls}
              >
                <option value="all">All Statuses</option>
                {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Payment Status"
              hint="Paid = payment verified, or COD order delivered. Pending Verification = bKash/Nagad payment awaiting your check. Unpaid = COD and not yet delivered."
            >
              <select
                value={paymentFilter}
                onChange={(e) =>
                  setPaymentFilter(e.target.value as "all" | "paid" | "unpaid" | "pending")
                }
                className={inputCls}
              >
                <option value="all">All Payments</option>
                <option value="paid">Paid</option>
                <option value="unpaid">Unpaid</option>
                <option value="pending">Pending Verification</option>
              </select>
            </Field>
            <Field label="Courier Provider">
              <select
                value={courierFilter}
                onChange={(e) => setCourierFilter(e.target.value)}
                className={inputCls}
              >
                <option value="all">All Couriers</option>
                {COURIERS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
                <option value="not_shipped">Not shipped yet</option>
              </select>
            </Field>
            <Field label="Product">
              <select
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value)}
                className={inputCls}
              >
                <option value="all">All Products</option>
                {d.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </Card>

      {/* ---- Bulk actions bar ---- */}
      {selectedOrders.length > 0 && (
        <Card className="flex flex-wrap items-center gap-2 p-3 sm:px-4">
          <span className="text-[13px] font-extrabold text-gray-900">
            {selectedOrders.length} selected
          </span>
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <BtnPrimary onClick={() => setBulkConfirmOpen(true)} className="py-2 text-[12px]">
              <Check size={14} /> Confirm Orders
            </BtnPrimary>
            <BtnOutline onClick={() => setBulkProcessingOpen(true)} className="py-2 text-[12px]">
              <Cog size={14} /> Mark as Processing
            </BtnOutline>
            <BtnOutline onClick={exportSelectedCsv} className="py-2 text-[12px]">
              <Download size={14} /> Export Orders
            </BtnOutline>
            <BtnOutline onClick={() => setBulkPrintOpen(true)} className="py-2 text-[12px]">
              <Printer size={14} /> Print Invoices
            </BtnOutline>
          </div>
          <button
            type="button"
            onClick={clearSelection}
            className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-2 text-[12px] font-bold text-gray-600 transition hover:bg-gray-200"
          >
            <X size={13} /> Clear
          </button>
        </Card>
      )}

      {/* ---- Orders list / empty state / loading skeleton ---- */}
      {d.loading ? (
        <div>
          {/* Desktop table skeleton */}
          <div className="hidden lg:block">
            <Card className="space-y-3 p-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="h-10 w-10 animate-pulse rounded-lg bg-gray-100" />
                  <div className="h-3 flex-1 animate-pulse rounded bg-gray-100" />
                  <div className="h-3 w-24 animate-pulse rounded bg-gray-100" />
                  <div className="h-6 w-20 animate-pulse rounded-full bg-gray-100" />
                </div>
              ))}
            </Card>
          </div>
          {/* Mobile card skeletons */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {[0, 1, 2, 3].map((i) => (
              <Card key={i} className="space-y-3 p-4">
                <div className="h-4 w-32 animate-pulse rounded bg-gray-100" />
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 animate-pulse rounded-lg bg-gray-100" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-3/4 animate-pulse rounded bg-gray-100" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
                  </div>
                </div>
                <div className="h-10 animate-pulse rounded-xl bg-gray-100" />
              </Card>
            ))}
          </div>
        </div>
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={<Package size={26} />}
          title={hasActiveFilters ? "No orders match your filters" : empty.title}
          body={
            hasActiveFilters
              ? "Try a different search or clear the filters to see more orders."
              : empty.body
          }
          action={
            hasActiveFilters ? (
              <BtnOutline onClick={clearFilters}>Clear Filters</BtnOutline>
            ) : activeTab === "all" ? (
              <Link href="/dashboard/products">
                <BtnPrimary>Add Products to Your Store</BtnPrimary>
              </Link>
            ) : (
              <BtnOutline onClick={() => changeTab("all")}>Show All Orders</BtnOutline>
            )
          }
        />
      ) : (
        <>
          {/* ---- Desktop table (lg+) ---- */}
          <div className="hidden lg:block">
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                    <th className="w-10 px-3 py-3">
                      <input
                        type="checkbox"
                        checked={pageAllSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = !pageAllSelected && pageSomeSelected;
                        }}
                        onChange={toggleSelectPage}
                        aria-label="Select all orders on this page"
                        className="h-4 w-4 accent-[#F85606]"
                      />
                    </th>
                    <th className="px-3 py-3 font-extrabold">Order ID</th>
                    <th className="px-3 py-3 font-extrabold">Product</th>
                    <th className="px-3 py-3 font-extrabold">Customer</th>
                    <th className="px-3 py-3 font-extrabold">Order Date</th>
                    <th className="px-3 py-3 font-extrabold">Total Amount</th>
                    <th className="px-3 py-3 font-extrabold">Payment</th>
                    <th className="px-3 py-3 font-extrabold">Order Status</th>
                    <th className="px-3 py-3 font-extrabold">Lock / Unlock</th>
                    <th className="px-3 py-3 text-right font-extrabold">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedOrders.map((o) => {
                    const locked = !o.is_unlocked;
                    const sel = selectedIds.has(o.id);
                    return (
                      <tr
                        key={o.id}
                        ref={(el) => {
                          if (el) rowRefs.current.set(o.id, el);
                          else rowRefs.current.delete(o.id);
                        }}
                        onClick={() => setDrawerOrderId(o.id)}
                        className={cn(
                          "cursor-pointer border-b border-gray-50 transition hover:bg-orange-50/40",
                          deepLinkedId === o.id && "bg-orange-50",
                          sel && "bg-emerald-50/50"
                        )}
                      >
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={sel}
                            onChange={() => toggleSelect(o)}
                            aria-label={`Select order #LB-${o.order_number}`}
                            className="h-4 w-4 accent-[#F85606]"
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-extrabold text-gray-900">
                          #LB-{o.order_number}
                        </td>
                        <td className="px-3 py-3">
                          <span className="flex items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={o.product_img}
                              alt={o.product_title}
                              className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            />
                            <span className="min-w-0">
                              <span className="block max-w-[180px] truncate font-bold text-gray-900">
                                {o.product_title}
                              </span>
                              <span className="block text-[11px] text-gray-400">
                                {o.variant} • Qty {o.quantity}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className="block font-bold text-gray-900">
                            {locked ? shortName(o.customer_name) : o.customer_name}
                          </span>
                          <span className="block text-[11px] text-gray-400">
                            {locked ? maskPhone(o.customer_phone) : (o.customer_phone ?? "—")}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-gray-600">
                          {formatDate(o.created_at)}
                          <span className="block text-[11px] text-gray-400">
                            {timeAgo(o.minutes_ago)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-extrabold text-gray-900">
                          {formatBdt(o.total_amount)}
                        </td>
                        <td className="px-3 py-3">
                          <span className="block font-bold text-gray-800">
                            {o.payment_method}
                          </span>
                          <span className="mt-0.5 block">
                            <PaymentStatusBadge order={o} />
                          </span>
                          {o.payment_status === "pending_verification" && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleVerifyClick(o);
                              }}
                              className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#008B74] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#007362]"
                            >
                              <BadgeCheck size={12} /> Verify Payment
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <OrderStatusPill status={o.order_status} />
                        </td>
                        <td className="px-3 py-3">
                          {locked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700">
                              <Lock size={11} /> Locked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-[#008B74]">
                              <Unlock size={11} /> Unlocked
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawerOrderId(o.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-[#F85606]/30 bg-orange-50 px-3 py-1.5 text-[12px] font-bold text-[#F85606] transition hover:bg-orange-100"
                          >
                            <Eye size={13} /> View Details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
                <p className="text-[12px] text-gray-500">
                  Showing{" "}
                  <b className="text-gray-800">
                    {filteredOrders.length === 0
                      ? 0
                      : (safePage - 1) * rowsPerPage + 1}
                    –{Math.min(safePage * rowsPerPage, filteredOrders.length)}
                  </b>{" "}
                  of <b className="text-gray-800">{filteredOrders.length}</b> orders
                </p>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[12px] font-bold text-gray-600">
                    Rows per page
                    <select
                      value={rowsPerPage}
                      onChange={(e) => setRowsPerPage(Number(e.target.value))}
                      className="rounded-full border border-gray-300 bg-white px-2.5 py-1.5 text-[12px] font-bold outline-none focus:border-[#F85606]"
                      aria-label="Rows per page"
                    >
                      {[10, 25, 50].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="text-[12px] font-bold text-gray-700">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
                    aria-label="Next page"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            </Card>
          </div>

          {/* ---- Mobile cards (below lg) ---- */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {pagedOrders.map((o) => (
              <div
                key={o.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(o.id, el);
                  else cardRefs.current.delete(o.id);
                }}
              >
                <OrderCard
                  order={o}
                  vip={o.is_vip || repeatPhones.has(normalizePhone(o.customer_phone ?? ""))}
                  d={d}
                  expanded={expandedId === o.id}
                  highlighted={deepLinkedId === o.id}
                  onToggleExpand={() =>
                    setExpandedId((cur) => (cur === o.id ? null : o.id))
                  }
                  unlocking={unlockingId === o.id}
                  onUnlock={handleUnlockClick}
                  rejecting={rejectingId === o.id}
                  onReject={handleReject}
                  onOpenCourier={openCourier}
                  onPrintInvoice={d.printInvoice}
                  onCopyForCourier={copyForCourier}
                  onStatusChange={handleStatusChange}
                  onViewDetails={(ord) => setDrawerOrderId(ord.id)}
                  onVerifyRequest={handleVerifyClick}
                  selected={selectedIds.has(o.id)}
                  onToggleSelect={toggleSelect}
                />
              </div>
            ))}
          </div>

          {/* Mobile pagination */}
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <p className="text-[12px] text-gray-500">
              Showing{" "}
              <b className="text-gray-800">
                {filteredOrders.length === 0 ? 0 : (safePage - 1) * rowsPerPage + 1}–
                {Math.min(safePage * rowsPerPage, filteredOrders.length)}
              </b>{" "}
              of <b className="text-gray-800">{filteredOrders.length}</b>
            </p>
            <div className="flex items-center gap-2">
              <select
                value={rowsPerPage}
                onChange={(e) => setRowsPerPage(Number(e.target.value))}
                className="rounded-full border border-gray-300 bg-white px-2.5 py-1.5 text-[12px] font-bold outline-none focus:border-[#F85606]"
                aria-label="Rows per page"
              >
                {[10, 25, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="text-[12px] font-bold text-gray-700">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-600 transition hover:bg-gray-50 disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </>
      )}

      {/* ===== Order details drawer ===== */}
      {liveDrawerOrder && (
        <OrderDrawer
          order={liveDrawerOrder}
          d={d}
          onClose={() => setDrawerOrderId(null)}
          onUnlock={handleUnlockClick}
          unlocking={unlockingId === liveDrawerOrder.id}
          onOpenCourier={openCourier}
          onPrintInvoice={d.printInvoice}
          onCopyForCourier={copyForCourier}
          onStatusChange={handleStatusChange}
          onVerifyRequest={handleVerifyClick}
        />
      )}

      {/* ===== Unlock confirmation modal ===== */}
      {unlockTarget && (
        <Modal
          title="Unlock Order Confirmation"
          subtitle={`Order #LB-${unlockTarget.order_number} • ${unlockTarget.product_title}`}
          onClose={() => setUnlockTarget(null)}
        >
          <dl className="space-y-2 rounded-xl bg-gray-50 p-4 text-[13px]" style={{ border: "1px solid #EAEAEA" }}>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Order ID</dt>
              <dd className="font-extrabold text-gray-900">#LB-{unlockTarget.order_number}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Unlock Cost</dt>
              <dd className="font-extrabold text-gray-900">
                {UNLOCK_COST_CREDITS} Credit
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Equivalent Amount</dt>
              <dd className="font-extrabold text-gray-900">
                {formatBdt(CREDIT_PRICE_BDT)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Available Credit Balance</dt>
              <dd className="font-extrabold text-gray-900">{d.credits} Credits</dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-2">
              <dt className="text-gray-500">Remaining Credit After Unlock</dt>
              <dd className="font-extrabold text-[#F85606]">
                {d.credits - UNLOCK_COST_CREDITS} Credits
              </dd>
            </div>
          </dl>
          <p className="mt-4 rounded-xl bg-orange-50 px-4 py-3 text-[13px] font-bold leading-relaxed text-gray-800">
            এই অর্ডারটি আনলক করতে আপনার Wallet থেকে ১ ক্রেডিট (৳৫) খরচ হবে। আপনি কি
            নিশ্চিত?
          </p>
          <div className="mt-4 flex gap-2">
            <BtnOutline onClick={() => setUnlockTarget(null)} className="flex-1 py-3">
              Cancel
            </BtnOutline>
            <BtnPrimary
              onClick={() => void confirmUnlock()}
              disabled={unlockingId !== null}
              className="flex-1 py-3"
            >
              <Unlock size={15} />
              {unlockingId ? "Unlocking…" : "Confirm & Unlock"}
            </BtnPrimary>
          </div>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-gray-400">
            No credit is deducted until you confirm. After unlocking, the order becomes
            Confirmed and the customer&apos;s phone and address become visible.
          </p>
        </Modal>
      )}

      {/* ===== Verify payment confirmation modal (M7, D8) ===== */}
      {verifyTarget && (
        <Modal
          title="Verify Payment"
          subtitle={`Order #LB-${verifyTarget.order_number} • ${verifyTarget.product_title}`}
          onClose={() => setVerifyTarget(null)}
        >
          <dl className="space-y-2 rounded-xl bg-gray-50 p-4 text-[13px]" style={{ border: "1px solid #EAEAEA" }}>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Order ID</dt>
              <dd className="font-extrabold text-gray-900">#LB-{verifyTarget.order_number}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Payment Method</dt>
              <dd className="font-extrabold text-gray-900">{verifyTarget.payment_method}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Transaction ID</dt>
              <dd className="font-extrabold text-gray-900">{verifyTarget.trx_id ?? "—"}</dd>
            </div>
            {verifyTarget.sender_number && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-gray-500">Sender Number</dt>
                <dd className="font-extrabold text-gray-900">{verifyTarget.sender_number}</dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-2">
              <dt className="text-gray-500">Order Total</dt>
              <dd className="font-extrabold text-[#F85606]">
                {formatBdt(verifyTarget.total_amount)}
              </dd>
            </div>
          </dl>
          <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[13px] font-bold leading-relaxed text-gray-800">
            Check this TrxID in your own {verifyTarget.payment_method} app first.
            Only confirm when the money is actually in your account — a
            verified payment cannot be undone from here.
          </p>
          <div className="mt-4 flex gap-2">
            <BtnOutline onClick={() => setVerifyTarget(null)} className="flex-1 py-3">
              Cancel
            </BtnOutline>
            <BtnPrimary
              onClick={() => void confirmVerifyPayment()}
              disabled={verifyingId !== null}
              className="flex-1 py-3"
            >
              <BadgeCheck size={15} />
              {verifyingId ? "Verifying…" : "Verify & Mark as Paid"}
            </BtnPrimary>
          </div>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-gray-400">
            If the payment cannot be verified, nothing changes — the order
            stays Pending Verification.
          </p>
        </Modal>
      )}

      {/* ===== Insufficient credit modal ===== */}
      {insufficientTarget && (
        <Modal
          title="Insufficient Credits"
          subtitle={`Order #LB-${insufficientTarget.order_number} • ${insufficientTarget.product_title}`}
          onClose={() => setInsufficientTarget(null)}
        >
          <div className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3" style={{ border: "1px solid #FECACA" }}>
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-500" />
            <p className="text-[13px] leading-relaxed text-red-700">
              You don&apos;t have enough credits to unlock this order. No credit was
              deducted and the customer&apos;s phone and address stay hidden.
            </p>
          </div>
          <dl className="mt-4 space-y-2 rounded-xl bg-gray-50 p-4 text-[13px]" style={{ border: "1px solid #EAEAEA" }}>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Required</dt>
              <dd className="font-extrabold text-gray-900">
                {UNLOCK_COST_CREDITS} Credit
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-gray-500">Available</dt>
              <dd className="font-extrabold text-red-600">{d.credits} Credits</dd>
            </div>
          </dl>
          <div className="mt-4 flex gap-2">
            <BtnOutline onClick={() => setInsufficientTarget(null)} className="flex-1 py-3">
              Cancel
            </BtnOutline>
            <BtnPrimary
              onClick={() => {
                setInsufficientTarget(null);
                d.recharge.setOpen(true);
              }}
              className="flex-1 py-3"
            >
              <Wallet size={15} /> Add Credits
            </BtnPrimary>
          </div>
        </Modal>
      )}

      {/* ===== Bulk Confirm modal ===== */}
      {bulkConfirmOpen && (
        <Modal
          title="Confirm Orders"
          subtitle={`${selectedOrders.length} order${selectedOrders.length === 1 ? "" : "s"} selected`}
          onClose={() => setBulkConfirmOpen(false)}
        >
          <p className="text-[13px] leading-relaxed text-gray-700">
            <b>{bulkConfirmEligible}</b> unlocked pending order
            {bulkConfirmEligible === 1 ? "" : "s"} will be marked Confirmed.
          </p>
          {selectedOrders.length - bulkConfirmEligible > 0 && (
            <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-800">
              {selectedOrders.length - bulkConfirmEligible} selected order
              {selectedOrders.length - bulkConfirmEligible === 1 ? "" : "s"} will be
              skipped — only unlocked pending orders can be confirmed. Locked orders
              must be unlocked first.
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <BtnOutline onClick={() => setBulkConfirmOpen(false)} className="flex-1 py-3">
              Cancel
            </BtnOutline>
            <BtnPrimary
              onClick={() => void runBulkConfirm()}
              disabled={bulkBusy || bulkConfirmEligible === 0}
              className="flex-1 py-3"
            >
              {bulkBusy ? "Confirming…" : `Confirm ${bulkConfirmEligible} Order${bulkConfirmEligible === 1 ? "" : "s"}`}
            </BtnPrimary>
          </div>
        </Modal>
      )}

      {/* ===== Bulk Mark as Processing modal ===== */}
      {bulkProcessingOpen && (
        <Modal
          title="Mark Orders as Processing"
          subtitle={`${selectedOrders.length} order${selectedOrders.length === 1 ? "" : "s"} selected`}
          onClose={() => setBulkProcessingOpen(false)}
        >
          <p className="text-[13px] leading-relaxed text-gray-700">
            <b>{bulkProcessingEligible}</b> unlocked confirmed order
            {bulkProcessingEligible === 1 ? "" : "s"} will be marked Processing.
          </p>
          {selectedOrders.length - bulkProcessingEligible > 0 && (
            <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-800">
              {selectedOrders.length - bulkProcessingEligible} selected order
              {selectedOrders.length - bulkProcessingEligible === 1 ? "" : "s"} will be
              skipped — only unlocked confirmed orders can move to Processing. Locked
              orders must be unlocked first.
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <BtnOutline onClick={() => setBulkProcessingOpen(false)} className="flex-1 py-3">
              Cancel
            </BtnOutline>
            <BtnPrimary
              onClick={() => void runBulkProcessing()}
              disabled={bulkBusy || bulkProcessingEligible === 0}
              className="flex-1 py-3"
            >
              {bulkBusy ? "Updating…" : `Mark ${bulkProcessingEligible} as Processing`}
            </BtnPrimary>
          </div>
        </Modal>
      )}

      {/* ===== Bulk Print Invoices modal ===== */}
      {bulkPrintOpen && (
        <Modal
          title="Print Invoices"
          subtitle={`${selectedOrders.length} order${selectedOrders.length === 1 ? "" : "s"} selected`}
          onClose={() => setBulkPrintOpen(false)}
        >
          <p className="text-[13px] leading-relaxed text-gray-700">
            Print invoices for <b>{selectedOrders.length}</b> selected order
            {selectedOrders.length === 1 ? "" : "s"}. The print window opens — choose
            &ldquo;Save as PDF&rdquo; there to download the invoices as PDF.
          </p>
          <p className="mt-2 rounded-xl bg-gray-50 px-4 py-3 text-[13px] leading-relaxed text-gray-600">
            Locked orders print without the customer&apos;s phone and full address.
          </p>
          <div className="mt-4 flex gap-2">
            <BtnOutline onClick={() => setBulkPrintOpen(false)} className="flex-1 py-3">
              Cancel
            </BtnOutline>
            <BtnPrimary onClick={runBulkPrint} className="flex-1 py-3">
              <Printer size={15} /> Print {selectedOrders.length} Invoice
              {selectedOrders.length === 1 ? "" : "s"}
            </BtnPrimary>
          </div>
        </Modal>
      )}

      {/* ===== Courier modal — manual real tracking ID only ===== */}
      {courierOrder && (
        <Modal
          title="Send to Courier"
          subtitle={`Order #LB-${courierOrder.order_number} • ${formatBdt(
            codAmount(courierOrder)
          )} (incl. delivery)`}
          onClose={closeCourier}
        >
          <div
            className="rounded-xl bg-gray-50 p-3 text-[13px] leading-relaxed text-gray-700"
            style={{ border: "1px solid #EAEAEA" }}
          >
            <p>
              <b>Customer:</b> {courierOrder.customer_name} • {courierOrder.customer_phone}
            </p>
            <p>
              <b>Address:</b> {courierOrder.customer_address}
            </p>
            <p>
              <b>Product:</b> {courierOrder.product_title} × {courierOrder.quantity}
            </p>
          </div>

          <p className="mt-4 text-[12px] font-bold text-gray-600">Choose courier</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {COURIERS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => d.courier.setChoice(c.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl border-2 py-3 text-[13px] font-extrabold transition",
                  d.courier.choice === c.id
                    ? "border-[#F85606] bg-orange-50 text-[#F85606]"
                    : "border-gray-200 text-gray-600 hover:border-gray-300"
                )}
              >
                <Truck size={14} /> {c.label}
                {d.preferredCourier === c.id ? " (Preferred)" : ""}
              </button>
            ))}
          </div>

          <div className="mt-4">
            <Field
              label={`Tracking ID — ${courierLabel}`}
              hint="Paste the real tracking ID from the courier's own app or website. Never invent a tracking ID — a wrong ID means the customer cannot track their parcel."
            >
              <input
                value={trackingId}
                onChange={(e) => setTrackingId(e.target.value)}
                placeholder="e.g. SF123456789"
                autoComplete="off"
                className={inputCls}
              />
            </Field>
          </div>

          <BtnPrimary
            onClick={() => void handleShip()}
            disabled={!trackingId.trim() || d.courier.busy}
            className="mt-4 w-full py-3"
          >
            {d.courier.busy ? "Sending…" : `Mark as Shipped via ${courierLabel}`}
          </BtnPrimary>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-gray-400">
            The order status will change to Shipped. No tracking ID yet? Use the status
            dropdown on the order card instead.
          </p>
        </Modal>
      )}

      {/* ===== In-App Chat drawer ===== */}
      {chatOrder && (
        <div className="fixed inset-0 z-[70] bg-black/40" onClick={() => d.chat.close()}>
          <div
            className="absolute bottom-0 right-0 flex h-[78vh] w-full max-w-[420px] flex-col rounded-t-3xl bg-white shadow-2xl sm:bottom-4 sm:right-4 sm:h-[560px] sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-gray-100 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F85606] text-[12px] font-extrabold text-white">
                {chatOrder.customer_name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-extrabold text-gray-900">
                  {chatOrder.customer_name}
                </p>
                <p className="text-[11px] text-gray-400">
                  Order #LB-{chatOrder.order_number} • In-App Chat
                </p>
              </div>
              <button
                onClick={() => d.chat.close()}
                className="rounded-full bg-gray-100 p-1.5 text-gray-500 transition hover:bg-gray-200"
                aria-label="Close chat"
              >
                <X size={16} />
              </button>
            </div>

            <div ref={chatScrollRef} className="flex-1 space-y-2.5 overflow-y-auto bg-[#F4F5F7] px-4 py-3">
              {d.chat.msgs.map((m, i) => (
                <div
                  key={i}
                  className={`flex ${m.from === "me" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed",
                      m.from === "me"
                        ? "bg-[#F85606] text-white"
                        : m.from === "system"
                          ? "bg-gray-200 text-gray-600"
                          : "bg-white text-gray-800 shadow-sm"
                    )}
                  >
                    {m.text}
                    <span className="ml-2 text-[10px] opacity-60">{m.at}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-gray-100 px-3 py-2">
              <div className="flex gap-1.5 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {QUICK_REPLIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => d.chat.quickReply(q)}
                    className="shrink-0 rounded-full bg-orange-50 px-3 py-1.5 text-[11px] font-bold text-[#F85606] transition hover:bg-orange-100"
                  >
                    {q}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  value={d.chat.input}
                  onChange={(e) => d.chat.setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") d.chat.send();
                  }}
                  placeholder="Type a message…"
                  className="h-11 min-w-0 flex-1 rounded-full border border-gray-200 px-4 text-[13px] outline-none transition focus:border-[#F85606]"
                />
                <button
                  onClick={() => d.chat.send()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F85606] text-white transition hover:bg-[#D94804] active:scale-[0.98]"
                  aria-label="Send message"
                >
                  <Send size={17} />
                </button>
              </div>
              <p className="mt-1.5 text-center text-[10px] text-gray-400">
                Chatting inside Love Bazar keeps your customer &amp; future orders safe.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Default export — Suspense is required: useSearchParams must be      */
/* wrapped or the production build fails.                              */
/* ------------------------------------------------------------------ */

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="py-10 text-center text-[13px] font-semibold text-gray-500">
          Loading orders…
        </div>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
