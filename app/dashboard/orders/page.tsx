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
 *  - Filter tabs: All / Locked-New / Pending / Confirmed / Shipped /
 *    Delivered / Cancelled / Returned, each with a count. The initial
 *    filter is read from ?filter= (the bell notification links here
 *    with ?filter=locked). The overview links here with ?order=<id> to
 *    expand and highlight one specific order.
 *  - Locked orders: masked phone, blurred address, pulsing Unlock
 *    button (1 Credit / ৳5). Insufficient credits is handled by the
 *    provider (toast + recharge modal). A locked order can also be
 *    Rejected — that cancels it for 0 credits, without the unlock RPC.
 *  - Unlocked orders: full phone + Call, full address, tracking line
 *    when shipped, "1-Click Copy for Courier" (Name / Phone / Address /
 *    COD amount incl. delivery), status dropdown, Courier / Print
 *    Invoice / In-App Chat actions.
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
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Printer,
  Send,
  Truck,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { maskPhone, useDashboard, type DashboardContextValue } from "../_lib/data";
import {
  COURIERS,
  CREDIT_PRICE_BDT,
  UNLOCK_COST_CREDITS,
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
  StatusPill,
  inputCls,
} from "../_lib/ui";
import { cn } from "../../../lib/utils/cn";

/* ------------------------------------------------------------------ */
/* Tabs & constants                                                    */
/* ------------------------------------------------------------------ */

type TabId =
  | "all"
  | "locked"
  | "pending"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned";

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "locked", label: "Locked-New" },
  { id: "pending", label: "Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
  { id: "returned", label: "Returned" },
];

const TAB_IDS: TabId[] = TABS.map((t) => t.id);

function isTabId(v: string | null): v is TabId {
  return v !== null && (TAB_IDS as string[]).includes(v);
}

/* Statuses reachable from each current status — the dropdown must never
 * offer a nonsense jump (e.g. delivered → pending). Cancelled/returned
 * are terminal: no changes. The current status is always offered too
 * (see statusOptionsFor), so the control never looks broken. A shipped
 * order can still be cancelled — the handler confirms first and warns
 * to cancel the shipment in the courier's own app too. */
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "shipped", "delivered", "cancelled"],
  confirmed: ["shipped", "delivered", "cancelled", "returned"],
  shipped: ["delivered", "cancelled", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

function statusOptionsFor(current: OrderStatus): OrderStatus[] {
  const next = ALLOWED_TRANSITIONS[current] ?? [];
  return [current, ...next.filter((s) => s !== current)];
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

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
  pending: {
    title: "No pending orders",
    body: "No orders are waiting for confirmation right now.",
  },
  confirmed: {
    title: "No confirmed orders",
    body: "Confirmed orders will show up here after you unlock them.",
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
  returned: {
    title: "No returned orders",
    body: "Good news — no orders have been returned.",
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
      // Only genuinely waiting locked orders — a cancelled/returned
      // locked order is no longer waiting to be unlocked.
      return (
        !o.is_unlocked &&
        o.order_status !== "cancelled" &&
        o.order_status !== "returned"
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
      return 1;
    case "shipped":
      return 2;
    case "delivered":
      return 3;
    default:
      return 0; // cancelled / returned — handled separately
  }
}

/* ------------------------------------------------------------------ */
/* Order details (expanded timeline + payment/delivery/tracking)       */
/* ------------------------------------------------------------------ */

function OrderDetails({ order }: { order: OrderRow }) {
  const idx = statusStepIndex(order.order_status);
  const closed = order.order_status === "cancelled" || order.order_status === "returned";
  return (
    <div
      className="mt-3 rounded-xl bg-gray-50 p-3 sm:p-4"
      style={{ border: "1px solid #EAEAEA" }}
    >
      <p className="text-[12px] font-extrabold text-gray-700">Order Timeline</p>
      {closed ? (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] font-bold text-red-600">
          This order was {order.order_status}. Placed on {formatDate(order.created_at)}.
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
/* Order card                                                          */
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
    locked && (o.order_status === "cancelled" || o.order_status === "returned");
  const trackingId = o.courier_tracking_id;
  const courierCopied = d.copiedKey === `courier-${o.id}`;
  const trackingCopied = d.copiedKey === `track-${o.id}`;

  return (
    <Card
      className={cn(
        "p-4 transition hover:shadow-md sm:p-5",
        highlighted && "ring-2 ring-[#F85606]"
      )}
    >
      {/* Header: order no, badges, status, date */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
            <span>#LB-{o.order_number}</span>
            {vip && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
                <Crown size={11} /> VIP
              </span>
            )}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-gray-400">
            <Clock size={11} /> {formatDate(o.created_at)} • {timeAgo(o.minutes_ago)}
          </p>
        </div>
        <StatusPill status={o.order_status} />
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
        <FraudBadge rate={o.customer_success_rate} />
      </div>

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
              This order was {o.order_status} — no credit was used and it
              cannot be unlocked.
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
            <span className="font-semibold">{o.customer_phone}</span>
            <a
              href={`tel:${o.customer_phone.replace(/\D/g, "")}`}
              className="rounded-full bg-[#008B74] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#007362]"
            >
              Call
            </a>
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-[12px] leading-relaxed text-gray-600">
            <MapPin size={13} className="mt-0.5 shrink-0 text-gray-400" />
            {o.customer_address}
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
                {statusOptionsFor(o.order_status).map((s) => (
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
        </div>
      )}

      {/* Details toggle + expanded timeline */}
      <button
        type="button"
        onClick={onToggleExpand}
        aria-expanded={expanded}
        className="mt-3 flex w-full items-center justify-center gap-1 rounded-full bg-gray-50 py-2 text-[12px] font-bold text-gray-600 transition hover:bg-gray-100"
      >
        {expanded ? "Hide Order Details" : "Order Details"}
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {expanded && <OrderDetails order={o} />}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Page content (inside <Suspense> — uses useSearchParams)             */
/* ------------------------------------------------------------------ */

function OrdersContent() {
  const d = useDashboard();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const f = searchParams.get("filter");
    return isTabId(f) ? f : "all";
  });
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deepLinkedId, setDeepLinkedId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const deepLinkHandledRef = useRef(false);
  // Mirror of the latest real orders, so async handlers can check the
  // saved state after an await (their render-time closure is stale).
  const latestOrdersRef = useRef(d.realOrders);
  latestOrdersRef.current = d.realOrders;

  /* ---- Repeat buyers = VIP: normalized phone digits, 2+ orders, and
   * cancelled/returned orders never count (see deriveVipPhones). ---- */
  const repeatPhones = useMemo(() => deriveVipPhones(d.realOrders), [d.realOrders]);

  /* ---- Counts use real orders only (test orders never inflate them) ---- */
  const counts = useMemo(() => {
    const c: Record<TabId, number> = {
      all: 0,
      locked: 0,
      pending: 0,
      confirmed: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
      returned: 0,
    };
    for (const o of d.realOrders) {
      c.all += 1;
      if (
        !o.is_unlocked &&
        o.order_status !== "cancelled" &&
        o.order_status !== "returned"
      )
        c.locked += 1;
      if (o.order_status === "pending") c.pending += 1;
      if (o.order_status === "confirmed") c.confirmed += 1;
      if (o.order_status === "shipped") c.shipped += 1;
      if (o.order_status === "delivered") c.delivered += 1;
      if (o.order_status === "cancelled") c.cancelled += 1;
      if (o.order_status === "returned") c.returned += 1;
    }
    return c;
  }, [d.realOrders]);

  /* ---- Visible list: real orders only, so the tab counts and the
   * cards can never disagree. Test orders are local-only dev artifacts
   * and are never shown as if they were real orders. ---- */
  const visibleOrders = useMemo(
    () => d.realOrders.filter((o) => matchesTab(o, activeTab)),
    [d.realOrders, activeTab]
  );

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
      cardRefs.current.get(target.id)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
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

  async function handleUnlock(order: OrderRow) {
    setUnlockingId(order.id);
    try {
      await d.unlockOrder(order);
    } finally {
      setUnlockingId(null);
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
      `Phone: ${order.customer_phone}`,
      `Address: ${order.customer_address}`,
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

  const courierOrder = d.courier.order;
  const courierLabel =
    COURIERS.find((c) => c.id === d.courier.choice)?.label ?? "Steadfast";
  const chatOrder = d.chat.order;
  const empty = EMPTY_COPY[activeTab];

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

      {/* Filter tabs */}
      <div className="flex gap-1.5 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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

      {/* Orders list / empty state */}
      {visibleOrders.length === 0 ? (
        <EmptyState
          icon={<Package size={26} />}
          title={empty.title}
          body={empty.body}
          action={
            activeTab === "all" ? (
              <Link href="/dashboard/products">
                <BtnPrimary>Add Products to Your Store</BtnPrimary>
              </Link>
            ) : (
              <BtnOutline onClick={() => changeTab("all")}>Show All Orders</BtnOutline>
            )
          }
        />
      ) : (
        <div className="grid gap-3 sm:gap-4 xl:grid-cols-2">
          {visibleOrders.map((o) => (
            <div
              key={o.id}
              ref={(el) => {
                if (el) cardRefs.current.set(o.id, el);
                else cardRefs.current.delete(o.id);
              }}
            >
              <OrderCard
                order={o}
                vip={o.is_vip || repeatPhones.has(normalizePhone(o.customer_phone))}
                d={d}
                expanded={expandedId === o.id}
                highlighted={deepLinkedId === o.id}
                onToggleExpand={() =>
                  setExpandedId((cur) => (cur === o.id ? null : o.id))
                }
                unlocking={unlockingId === o.id}
                onUnlock={handleUnlock}
                rejecting={rejectingId === o.id}
                onReject={handleReject}
                onOpenCourier={openCourier}
                onPrintInvoice={d.printInvoice}
                onCopyForCourier={copyForCourier}
                onStatusChange={handleStatusChange}
              />
            </div>
          ))}
        </div>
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
