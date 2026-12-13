/**
 * Love Bazar Seller Dashboard — Overview (route: /dashboard)
 *
 * The Dashboard home: share card, smart to-dos, real metric cards, a
 * date-filtered in-house SVG sales chart built from real sold orders,
 * recent orders, top sellers, store performance and quick actions.
 *
 * REAL DATA ONLY. Every number here is computed from the vendor's real
 * orders/products. No demo sales, no fake goal, no invented rates.
 * Empty states tell the vendor exactly what to do next.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Lock,
  Package,
  ShoppingCart,
  Store,
  TrendingDown,
  TrendingUp,
  Truck,
  Undo2,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { useDashboard } from "./_lib/data";
import {
  Card,
  EmptyState,
  Modal,
  PageHeader,
  StatCard,
  StatusPill,
} from "./_lib/ui";
import { ORDER_STATUS_CARDS, bucketSeries, chooseBucket, customersAcquiredInPeriod, deriveVipPhones, dhakaDayRanges, formatBdt, formatDate, growthPct, minutesSince, monthRanges, noRecentSalesProducts, productAmount, rangeForFilter, soldOrders, soldRevenue, splitCustomers, timeAgo } from "./_lib/helpers";
import type { BucketPoint, ChartFilter, OrderStatusCardId } from "./_lib/helpers";
import { LOW_STOCK_AT, FALLBACK_IMG } from "./_lib/types";
/* M6 (§11): the notifications digest below is a READ of the existing
   derived system only — buildNotifications is the same builder the
   header bell and the /dashboard/notifications page use. No second
   system is created here; read state stays localStorage-only. */
import {
  applyNotifPrefs,
  buildNotifications,
  loadReadIds,
  readNotifPrefs,
} from "./_lib/notifications";
import type { NotifPrefs } from "./_lib/notifications";

/* M2 (§05): one honest previous-period comparison line for a KPI card.
   growthPct is null when the previous period is 0 — show "New" when
   this period has activity, "—" when both periods are 0. NEVER show a
   fabricated %. `vs` labels the comparison period (M3 reuses this for
   the chart's selected range vs its prior equal-length range). */
function GrowthComparison({ current, previous, vs = "vs last month" }: { current: number; previous: number; vs?: string }) {
  const pct = growthPct(current, previous);
  if (pct === null) {
    return current > 0 ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-[#008B74]">
        New <span className="font-bold text-gray-400">{vs}</span>
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-extrabold text-gray-500">
        — <span className="font-bold text-gray-400">{vs}</span>
      </span>
    );
  }
  if (pct > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-[#008B74]">
        <TrendingUp size={11} /> +{pct}% <span className="font-bold text-gray-400">{vs}</span>
      </span>
    );
  }
  if (pct < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-extrabold text-red-600">
        <TrendingDown size={11} /> {pct}% <span className="font-bold text-gray-400">{vs}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-extrabold text-gray-500">
      0% <span className="font-bold text-gray-400">{vs}</span>
    </span>
  );
}

/* Md request: 1 Day / 7 Days / 30 Days options inside every
   dashboard card where a period applies. One shared pill row so
   every card looks the same. */
type CardPeriod = "1d" | "7d" | "30d";
const PERIOD_OPTIONS: Array<{ id: CardPeriod; label: string; days: number }> = [
  { id: "1d", label: "1 Day", days: 1 },
  { id: "7d", label: "7 Days", days: 7 },
  { id: "30d", label: "30 Days", days: 30 },
];
function PeriodPills({ value, onChange, label }: { value: CardPeriod; onChange: (p: CardPeriod) => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`${label} period`}>
      {PERIOD_OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={
            value === o.id
              ? "rounded-full bg-[#F85606] px-2.5 py-1 text-[10.5px] font-extrabold text-white"
              : "rounded-full bg-gray-100 px-2.5 py-1 text-[10.5px] font-extrabold text-gray-500 transition hover:bg-gray-200"
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* M3 (§06): date-filter presets for the Sales Analytics chart.
   `short` is the range name used in the badge / comparison labels. */
const CHART_FILTERS: Array<{ id: ChartFilter; label: string; short: string; badge: string }> = [
  { id: "today", label: "Today", short: "today", badge: "today" },
  { id: "7d", label: "Last 7 Days", short: "7 days", badge: "in the last 7 days" },
  { id: "30d", label: "Last 30 Days", short: "30 days", badge: "in the last 30 days" },
  { id: "90d", label: "Last 90 Days", short: "90 days", badge: "in the last 90 days" },
  { id: "year", label: "This Year", short: "this year", badge: "this year" },
  { id: "custom", label: "Custom", short: "period", badge: "in this range" },
];

/** Local "YYYY-MM-DD" for <input type="date"> (no UTC shift). */
function toLocalDateInput(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/* M4 (§07): Order Management summary cards — one style per card.
   Colours are the EXISTING StatusPill tones from _lib/ui.tsx (no new
   colour system): Pending #FFF7ED/#D97706, Processing uses the
   Processing tone #F3E8FF/#7C3AED, Completed the Delivered tone
   #E6F7F3/#008B74, Cancelled #FEF2F2/#DC2626, Return / Refund the
   Return Requested tone #FFFBEB/#B45309, Failed Delivery
   #FFF1F2/#E11D48. `sub` names the exact statuses the card holds
   (same labels as the Orders page's STATUS_LABELS) so the mapping is
   transparent to the seller. */
const STATUS_CARD_STYLE: Record<
  OrderStatusCardId,
  { bg: string; fg: string; sub: string; icon: typeof Clock }
> = {
  pending: {
    bg: "#FFF7ED",
    fg: "#D97706",
    sub: "Pending",
    icon: Clock,
  },
  processing: {
    bg: "#F3E8FF",
    fg: "#7C3AED",
    sub: "Confirmed • Processing • Ready to Ship • Shipped",
    icon: Package,
  },
  completed: {
    bg: "#E6F7F3",
    fg: "#008B74",
    sub: "Delivered",
    icon: CheckCircle2,
  },
  cancelled: {
    bg: "#FEF2F2",
    fg: "#DC2626",
    sub: "Cancelled",
    icon: XCircle,
  },
  returns: {
    bg: "#FFFBEB",
    fg: "#B45309",
    sub: "Return Requested • Returned • Refunded",
    icon: Undo2,
  },
  failed_delivery: {
    bg: "#FFF1F2",
    fg: "#E11D48",
    sub: "Failed Delivery",
    icon: Truck,
  },
};

/* M3 (§06): in-house SVG sales chart — revenue as an orange
   area/line, order count as neutral bars, two series sharing one
   time axis (each scaled to its own max; the tooltip shows both
   exact values, so the two scales never mislead). No chart library.
   viewBox + width 100% so it scales to its container with no
   horizontal overflow on mobile. X labels are thinned to at most
   ~7 so they never overlap. Hover is real React state (mouse enter
   on a per-bucket overlay rect), not a title attribute. */
function SalesChart({ buckets }: { buckets: BucketPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 220;
  const PL = 52;
  const PR = 10;
  const PT = 14;
  const PB = 26;
  const plotW = W - PL - PR;
  const plotH = H - PT - PB;
  const n = buckets.length;
  const maxRev = Math.max(...buckets.map((b) => b.revenue), 1);
  const maxCount = Math.max(...buckets.map((b) => b.orderCount), 1);
  const slot = plotW / Math.max(n, 1);
  const cx = (i: number) => PL + slot * i + slot / 2;
  const yRev = (v: number) => PT + plotH - (v / maxRev) * plotH;
  const yCount = (v: number) => PT + plotH - (v / maxCount) * plotH;
  const barW = Math.max(4, Math.min(26, slot * 0.45));
  const linePts = buckets.map((b, i) => `${i === 0 ? "M" : "L"}${cx(i).toFixed(1)},${yRev(b.revenue).toFixed(1)}`).join(" ");
  const areaPath = n > 0
    ? `${linePts} L${cx(n - 1).toFixed(1)},${PT + plotH} L${cx(0).toFixed(1)},${PT + plotH} Z`
    : "";
  /* At most ~7 x labels: show every nth bucket plus the last one. */
  const labelStep = Math.max(1, Math.ceil(n / 7));
  const hovered = hover !== null ? buckets[hover] : null;
  /* Tooltip position as % of the container width, clamped so it
     never spills off the card on the first/last bucket. */
  const tipLeftPct = hovered
    ? Math.min(Math.max((cx(hover as number) / W) * 100, 14), 86)
    : 0;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Sales chart: revenue and order count over time">
        <defs>
          <linearGradient id="m3RevGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F85606" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#F51957" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        {[0, 1 / 3, 2 / 3, 1].map((f) => {
          const y = PT + plotH - f * plotH;
          return (
            <g key={f}>
              <line x1={PL} y1={y} x2={W - PR} y2={y} stroke="#F3F4F6" strokeWidth="1" />
              <text x={PL - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill="#9CA3AF" fontWeight="600">
                {formatBdt(maxRev * f)}
              </text>
            </g>
          );
        })}
        {buckets.map((b, i) => (
          <rect
            key={`bar-${b.start}`}
            x={cx(i) - barW / 2}
            y={yCount(b.orderCount)}
            width={barW}
            height={Math.max(0, PT + plotH - yCount(b.orderCount))}
            rx={barW >= 8 ? 3 : 1}
            fill={hover === i ? "#94A3B8" : "#CBD5E1"}
          />
        ))}
        {n > 0 && (
          <>
            <path d={areaPath} fill="url(#m3RevGrad)" />
            <path d={linePts} fill="none" stroke="#F85606" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </>
        )}
        {buckets.map((b, i) =>
          (i % labelStep === 0 || i === n - 1) ? (
            <text key={`lbl-${b.start}`} x={cx(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#9CA3AF" fontWeight="600">
              {b.label}
            </text>
          ) : null
        )}
        {hover !== null && (
          <g>
            <line x1={cx(hover)} y1={PT} x2={cx(hover)} y2={PT + plotH} stroke="#F85606" strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />
            <circle cx={cx(hover)} cy={yRev(buckets[hover].revenue)} r="4" fill="#F85606" stroke="#fff" strokeWidth="2" />
          </g>
        )}
        {buckets.map((b, i) => (
          <rect
            key={`hit-${b.start}`}
            x={PL + slot * i}
            y={PT}
            width={slot}
            height={plotH}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      {hovered && (
        <div
          className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-gray-900 px-2.5 py-1.5 text-center shadow-lg"
          style={{ left: `${tipLeftPct}%` }}
        >
          <p className="text-[11px] font-bold text-white">{hovered.label}</p>
          <p className="text-[11px] font-semibold text-orange-300">{formatBdt(hovered.revenue)} revenue</p>
          <p className="text-[11px] font-semibold text-gray-300">{hovered.orderCount} order{hovered.orderCount === 1 ? "" : "s"}</p>
        </div>
      )}
      <div className="mt-1 flex items-center gap-4 text-[11px] font-semibold text-gray-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-[3px] w-4 rounded-full bg-[#F85606]" /> Revenue
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[#CBD5E1]" /> Orders
        </span>
      </div>
    </div>
  );
}

export default function DashboardOverviewPage() {
  const d = useDashboard();
  const vendor = d.vendor;
  const orders = d.realOrders;
  const storeUrl = d.storeUrl;

  /* Low / out of stock come from the provider (active products only):
     low = 1–LOW_STOCK_AT units, out = 0 units. They are counted
     separately everywhere below so "All stock healthy" can never show
     while a product is actually out of stock. */
  const lowStockCount = d.lowStockProducts.length;
  const outOfStockCount = d.outOfStockProducts.length;

  /* Re-render every 60 seconds so the relative times below (computed
   * fresh from created_at with minutesSince) stay accurate while the
   * dashboard sits open, instead of freezing at their load-time value. */
  const [, setTick] = useState(0);
  const [salesOpen, setSalesOpen] = useState(false);
  const [cardPeriods, setCardPeriods] = useState<Record<string, CardPeriod>>({});
  const periodOf = (key: string): CardPeriod => cardPeriods[key] ?? "30d";
  const setPeriod = (key: string) => (p: CardPeriod) =>
    setCardPeriods((prev) => ({ ...prev, [key]: p }));
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60000);
    return () => window.clearInterval(id);
  }, []);

  /* M6 (§11): digest read state — the SAME localStorage keys the bell
     and the Notifications page use (lb-notif-read / lb-notif-prefs).
     Refresh on focus + the 'lb-notif-changed' event (dispatched after
     marking items read) + cross-tab storage events, exactly like the
     shell bell in layout.tsx, so the digest can never disagree with
     the bell. This page never writes read state. */
  const [notifReadIds, setNotifReadIds] = useState<ReadonlySet<string>>(() => loadReadIds());
  const [notifPrefs, setNotifPrefs] = useState<NotifPrefs>(() => readNotifPrefs());
  useEffect(() => {
    const refresh = () => {
      setNotifReadIds(loadReadIds());
      setNotifPrefs(readNotifPrefs());
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("lb-notif-changed", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("lb-notif-changed", refresh);
    };
  }, []);

  /* ---------------- Real stats ---------------- */
  /* M4 (§07) AOV fix: the Store Performance card's average order
     value used the OLD activeOrders definition (only cancelled /
     returned excluded, via productRevenue) and counted refunded /
     failed-delivery / return-requested orders, so it disagreed with
     the chart/KPI revenue. It now uses the SAME sold set as M2/M3
     (D12, helpers.ts): soldRevenue / soldOrders.length. 0 sold
     orders -> "—" as before. The old activeOrders / totalSales
     variables are removed (unused after this fix). */
  const sold = soldOrders(orders);
  const now = new Date();
  const deliveredCount = orders.filter((o) => o.order_status === "delivered").length;
  const failedCount = orders.filter(
    (o) => o.order_status === "cancelled" || o.order_status === "returned"
  ).length;
  const closedCount = deliveredCount + failedCount;
  const successRate = closedCount > 0 ? Math.round((deliveredCount / closedCount) * 1000) / 10 : null;
  const avgOrder = sold.length > 0 ? Math.round(soldRevenue(orders) / sold.length) : 0;
  /* Repeat buyers: normalized-digit phones with 2+ orders that count.
     Cancelled/returned orders do not count — a customer whose orders
     were all cancelled is not a repeat buyer (see deriveVipPhones). */
  const repeatBuyers = deriveVipPhones(orders).size;

  /* ---------------- M2 (§05) KPI cards — this month vs last month ----
     ONE sold definition (D12, helpers.ts): revenue counts only orders
     that can still become delivered — cancelled / returned / refunded /
     failed_delivery / return_requested never count, and test orders
     never count (realOrders is already test-free). Revenue is PRODUCT
     revenue (total_amount − delivery_charge); the delivery charge is a
     courier cost, not store revenue. Total Orders counts EVERY
     non-test order placed in the period, any status — a cancelled
     order is still a real order. growthPct returns null when the
     previous period is 0 — the cards show "—" (both 0) or "New"
     (current > 0), NEVER a fabricated %. */
  const { current: curMonth, previous: prevMonth } = monthRanges(now);
  const inMonthRange = (createdAt: string, r: { start: Date; end: Date }) => {
    const t = new Date(createdAt).getTime();
    return t >= r.start.getTime() && t < r.end.getTime();
  };
  const curMonthOrders = orders.filter((o) => inMonthRange(o.created_at, curMonth));
  const prevMonthOrders = orders.filter((o) => inMonthRange(o.created_at, prevMonth));
  const curRevenue = soldRevenue(curMonthOrders);
  const prevRevenue = soldRevenue(prevMonthOrders);
  /* Today's Sales (Md request): real sold orders placed today in
     Asia/Dhaka, same D12 sold definition + product revenue
     (delivery excluded) as every other revenue number here.
     Comparison is yesterday's same elapsed stretch (dhakaDayRanges). */
  const dhakaDays = dhakaDayRanges(now);
  const todayOrders = orders.filter((o) => inMonthRange(o.created_at, dhakaDays.today));
  const yesterdayOrders = orders.filter((o) => inMonthRange(o.created_at, dhakaDays.yesterday));
  const todaySales = soldRevenue(todayOrders);
  const yesterdaySales = soldRevenue(yesterdayOrders);
  const todaySoldCount = soldOrders(todayOrders).length;
  const todayDhakaLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(now);
  /* Clicking Today's Sales opens the full sales breakdown (Md):
     today, yesterday, last 7 days, last 30 days (1 month), this
     month, last month, this year and all time — every row real
     sold orders, product revenue, Dhaka day boundaries. */
  const dayMs = 24 * 60 * 60 * 1000;
  const todayStart = dhakaDays.today.start;
  const dhakaParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit",
  }).formatToParts(now);
  const dYear = Number(dhakaParts.find((x) => x.type === "year")?.value ?? now.getFullYear());
  const dMonth = Number(dhakaParts.find((x) => x.type === "month")?.value ?? now.getMonth() + 1);
  const dhakaMonthStart = (y: number, m: number) =>
    new Date(Date.UTC(y, m - 1, 1) - 6 * 60 * 60 * 1000);
  const salesIn = (start: Date, end: Date) => {
    const subset = orders.filter((o) => inMonthRange(o.created_at, { start, end }));
    return { amount: soldRevenue(subset), count: soldOrders(subset).length };
  };
  const salesBreakdown = [
    { label: "Today", sub: todayDhakaLabel, ...salesIn(todayStart, now) },
    { label: "Yesterday", sub: "Full day", ...salesIn(new Date(todayStart.getTime() - dayMs), todayStart) },
    { label: "Last 7 Days", sub: "Including today", ...salesIn(new Date(todayStart.getTime() - 6 * dayMs), now) },
    { label: "Last 30 Days (1 Month)", sub: "Including today", ...salesIn(new Date(todayStart.getTime() - 29 * dayMs), now) },
    { label: "This Month", sub: "1st to today (Dhaka)", ...salesIn(dhakaMonthStart(dYear, dMonth), now) },
    { label: "Last Month", sub: "Full month (Dhaka)", ...salesIn(dhakaMonthStart(dYear, dMonth - 1), dhakaMonthStart(dYear, dMonth)) },
    { label: "This Year", sub: `${dYear} to today (Dhaka)`, ...salesIn(dhakaMonthStart(dYear, 1), now) },
    { label: "All Time", sub: "Since your store started", amount: soldRevenue(orders), count: soldOrders(orders).length },
  ];
  /* Per-card 1/7/30-day periods (Dhaka boundaries, today included;
     previous = equal-length stretch immediately before). */
  const periodData = (key: string) => {
    const days = PERIOD_OPTIONS.find((o) => o.id === periodOf(key))?.days ?? 30;
    const start = new Date(todayStart.getTime() - (days - 1) * dayMs);
    const length = now.getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - length);
    return {
      days,
      start,
      end: now,
      orders: orders.filter((o) => inMonthRange(o.created_at, { start, end: now })),
      prevOrders: orders.filter((o) => inMonthRange(o.created_at, { start: prevStart, end: start })),
      prevStart,
      prevEnd: start,
    };
  };
  const revenueP = periodData("revenue");
  const ordersP = periodData("orders");
  const productsP = periodData("products");
  const customersP = periodData("customers");
  const performanceP = periodData("performance");
  const statusP = periodData("status");
  const topP = periodData("top");
  const periodLabel = (days: number) => (days === 1 ? "today" : `last ${days} days`);
  const perfDelivered = performanceP.orders.filter((o) => o.order_status === "delivered").length;
  const perfFailed = performanceP.orders.filter(
    (o) => o.order_status === "cancelled" || o.order_status === "returned"
  ).length;
  const perfClosed = perfDelivered + perfFailed;
  const perfSuccessRate = perfClosed > 0 ? Math.round((perfDelivered / perfClosed) * 1000) / 10 : null;
  const perfSold = soldOrders(performanceP.orders);
  const perfAvgOrder = perfSold.length > 0 ? Math.round(soldRevenue(performanceP.orders) / perfSold.length) : 0;
  const perfRepeatBuyers = deriveVipPhones(performanceP.orders).size;
  const curDelivered = curMonthOrders.filter((o) => o.order_status === "delivered").length;
  const curCancelled = curMonthOrders.filter((o) => o.order_status === "cancelled").length;
  /* Card 3: active products only; "new this month" counts every
     product created this month (active or draft) from created_at. */
  const activeProducts = d.products.filter((p) => p.is_active);
  const draftProducts = d.products.filter((p) => !p.is_active);
  const newProductsThisMonth = d.products.filter(
    (p) => p.created_at !== "" && inMonthRange(p.created_at, curMonth)
  ).length;
  /* Card 4 (D4 option b): known unique customers + one unknown bucket
     for locked orders. Growth counts only customers whose FIRST order
     falls in the period — a repeat buyer is never acquired twice and a
     locked buyer is never acquired. */
  const customerBuckets = splitCustomers(orders);
  const curAcquired = customersAcquiredInPeriod(orders, curMonth.start, curMonth.end);
  const prevAcquired = customersAcquiredInPeriod(orders, prevMonth.start, prevMonth.end);

  /* ---------------- M3 (§06) Sales Analytics — date filters + SVG
     chart, both from the SAME sold set as KPI Card 1 (D12). The old
     fixed 14-day div-bar chart and its "৳X this month" badge used
     activeOrders (only cancelled/returned excluded) and disagreed
     with the KPI — that drift is fixed here: chart, badge and the
     stats below all come from bucketSeries over sold orders only.
     Default filter is Last 30 Days. Changing the filter recomputes
     the chart AND the revenue stats from rangeForFilter (selected
     range vs the immediately prior equal-length range) + growthPct
     (null -> "New"/"—", never a fabricated %). Invalid custom dates
     fall back to 30d inside rangeForFilter; the UI says so. ------- */
  const [chartFilter, setChartFilter] = useState<ChartFilter>("30d");
  const [customStart, setCustomStart] = useState(() =>
    toLocalDateInput(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29))
  );
  const [customEnd, setCustomEnd] = useState(() => toLocalDateInput(now));
  const chartFilterDef = CHART_FILTERS.find((f) => f.id === chartFilter) ?? CHART_FILTERS[2];
  const customStartDate = new Date(customStart);
  const customEndDate = new Date(customEnd);
  const customValid =
    chartFilter !== "custom" ||
    (!Number.isNaN(customStartDate.getTime()) &&
      !Number.isNaN(customEndDate.getTime()) &&
      customEndDate >= customStartDate);
  const chartRange = rangeForFilter(chartFilter, now, customStart, customEnd);
  const chartBucket = chooseBucket(chartFilter, chartRange.start, chartRange.end);
  const chartBuckets = bucketSeries(orders, chartRange.start, chartRange.end, chartBucket);
  const rangeRevenue = chartBuckets.reduce((s, b) => s + b.revenue, 0);
  const rangeOrderCount = chartBuckets.reduce((s, b) => s + b.orderCount, 0);
  const prevBuckets = bucketSeries(orders, chartRange.prevStart, chartRange.prevEnd, chartBucket);
  const chartPrevRevenue = prevBuckets.reduce((s, b) => s + b.revenue, 0);
  const prevOrderCount = prevBuckets.reduce((s, b) => s + b.orderCount, 0);
  const rangeText =
    chartFilter === "today"
      ? formatDate(chartRange.start.toISOString())
      : `${formatDate(chartRange.start.toISOString())} – ${formatDate(chartRange.end.toISOString())}`;

  /* ---------------- Top sellers (from real SOLD orders — M3) --------
     Same D12 sold set as the KPI cards and the chart: cancelled /
     returned / refunded / failed-delivery / return-requested orders
     never rank here (they did under the old activeOrders filter).
     Keyed by product_id — two different products sharing a title must
     not merge into one row. Falls back to the title only when an order
     has no product_id (legacy rows). */
  const topSellers = (() => {
    const map = new Map<string, { key: string; title: string; img: string; qty: number; revenue: number }>();
    for (const o of soldOrders(topP.orders)) {
      const key = o.product_id ? `id:${o.product_id}` : `title:${o.product_title}`;
      const cur = map.get(key) ?? { key, title: o.product_title, img: o.product_img, qty: 0, revenue: 0 };
      cur.qty += o.quantity;
      cur.revenue += productAmount(o);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  })();

  /* ---------------- M4 (§07) Order Management summary cards --------
     Counts from real orders via M0 ORDER_STATUS_CARDS (helpers.ts):
     6 cards, every one of the 11 real statuses in exactly one card
     (verified in dashboard-calc-verify/verify.cjs §18). Counts are
     over ALL real orders (any date — these are lifetime totals, not
     the chart's filtered range). Links are HONEST: the four cards
     with an exact Orders tab use ?filter=<tab> (Completed ->
     delivered, Cancelled -> cancelled, Return / Refund -> returns,
     Failed Delivery -> failed_delivery). Pending and Processing have
     NO exact tab, so they link to /dashboard/orders with NO filter
     (the full list) — do NOT link Pending to ?filter=locked, which
     shows every locked order, not only pending ones. */
  const statusCounts = ORDER_STATUS_CARDS.map((card) => ({
    ...card,
    count: statusP.orders.filter((o) => card.statuses.includes(o.order_status)).length,
    href:
      card.ordersFilter === null
        ? "/dashboard/orders"
        : `/dashboard/orders?filter=${card.ordersFilter}`,
  }));

  const recentOrders = orders.slice(0, 5);
  /* M6 (§10): "Products with no recent sales" — active products with
     no SOLD order in the last 30 days (helper in helpers.ts). The
     helper splits them honestly into "no-sales" (listed 30+ days ago
     or with an old last sale) and "new" (never sold, listed < 30 days
     ago). The page shows at most 5 rows; the whole card is hidden
     when the vendor has no products at all. */
  const noSalesRows = noRecentSalesProducts(d.products, sold, now);
  const noSalesShown = noSalesRows.slice(0, 5);
  /* M6 (§11): digest of the EXISTING derived notifications — the same
     buildNotifications(d) output the bell and the Notifications page
     render, filtered by the vendor's prefs, then only the unread ones
     (at most 3). Read state is localStorage-only, as today. */
  const notifItems = applyNotifPrefs(buildNotifications(d), notifPrefs);
  const unreadNotifs = notifItems.filter((n) => !notifReadIds.has(n.id));
  const digestNotifs = unreadNotifs.slice(0, 3);
  /* Low (1–5) AND out-of-stock (0) both need attention — "All caught
     up" must not show while anything is out. */
  const todoCount =
    d.lockedOrders.length +
    d.uncontactedLeads.length +
    d.lowStockProducts.length +
    d.outOfStockProducts.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard"
        subtitle="Overview of your store performance and business activities."
      />

      {/* ===== Smart To-Dos ===== */}
      {todoCount > 0 ? (
        <section className="flex gap-2 overflow-x-auto pb-1 pr-4 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_88%,transparent)] [&::-webkit-scrollbar]:hidden">
          {d.lockedOrders.length > 0 && (
            <Link
              href="/dashboard/orders?filter=locked"
              className="flex shrink-0 items-center gap-2 rounded-full border border-orange-200 bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm transition hover:shadow"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[#F85606]">
                <Lock size={13} />
              </span>
              {d.lockedOrders.length} Locked Orders Waiting
            </Link>
          )}
          {d.uncontactedLeads.length > 0 && (
            <Link
              href="/dashboard/leads"
              className="flex shrink-0 items-center gap-2 rounded-full border border-amber-200 bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm transition hover:shadow"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <Clock size={13} />
              </span>
              {d.uncontactedLeads.length} Incomplete Leads
            </Link>
          )}
          {d.lowStockProducts.length > 0 && (
            <Link
              href="/dashboard/inventory"
              className="flex shrink-0 items-center gap-2 rounded-full border border-red-200 bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm transition hover:shadow"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100 text-red-600">
                <AlertTriangle size={13} />
              </span>
              {d.lowStockProducts.length} Low Stock Items
            </Link>
          )}
          {d.outOfStockProducts.length > 0 && (
            <Link
              href="/dashboard/inventory"
              className="flex shrink-0 items-center gap-2 rounded-full border border-red-200 bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm transition hover:shadow"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100 text-red-600">
                <Box size={13} />
              </span>
              {d.outOfStockProducts.length} Out of Stock
            </Link>
          )}
        </section>
      ) : (
        <Card className="flex items-center gap-2.5 px-4 py-3.5">
          <CheckCircle2 size={18} className="shrink-0 text-[#008B74]" />
          <p className="text-[13px] font-bold text-gray-700">
            All caught up — no locked orders, no uncontacted leads, no low or out-of-stock products.
          </p>
        </Card>
      )}

      {/* ===== M2 (§05) KPI cards — Today's Sales first, then 4 this-month vs last-month cards.
          No insight was deleted: delivery success rate, average order
          value, repeat buyers and products-live still live in the Store
          Performance card below; low-stock detail is on Card 3 + the
          existing Smart To-Dos. ===== */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <button
          type="button"
          onClick={() => setSalesOpen(true)}
          aria-haspopup="dialog"
          aria-label="Today's Sales — tap to see 7 days, 1 month and all sales"
          className="col-span-2 rounded-3xl text-left transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#F85606]/40 active:scale-[0.99] xl:col-span-1"
        >
        <StatCard
          className="h-full cursor-pointer"
          icon={<Wallet size={15} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Today's Sales"
          value={formatBdt(todaySales)}
          comparison={<GrowthComparison current={todaySales} previous={yesterdaySales} vs="vs yesterday" />}
          sub={
            <>
              <span className="font-bold text-gray-700">
                {todaySoldCount} sold order{todaySoldCount === 1 ? "" : "s"} today • {todayDhakaLabel} (Dhaka)
              </span>
              <br />
              Product revenue, delivery excluded
              <span className="mt-1 flex items-center gap-0.5 font-extrabold text-[#F85606]">
                Tap to see 7 days, 1 month &amp; all sales <ChevronRight size={13} />
              </span>
            </>
          }
        />
        </button>

        <StatCard
          icon={<TrendingUp size={15} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Total Revenue"
          value={formatBdt(soldRevenue(revenueP.orders))}
          comparison={<GrowthComparison current={soldRevenue(revenueP.orders)} previous={soldRevenue(revenueP.prevOrders)} vs={`vs previous ${revenueP.days === 1 ? "day" : `${revenueP.days} days`}`} />}
          sub={`Product revenue ${periodLabel(revenueP.days)}, delivery excluded; cancelled / returned / refunded / failed-delivery / return-requested orders excluded.`}
          footer={<PeriodPills label="Total Revenue" value={periodOf("revenue")} onChange={setPeriod("revenue")} />}
        />

        <StatCard
          icon={<ShoppingCart size={15} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Total Orders"
          value={ordersP.orders.length}
          comparison={<GrowthComparison current={ordersP.orders.length} previous={ordersP.prevOrders.length} vs={`vs previous ${ordersP.days === 1 ? "day" : `${ordersP.days} days`}`} />}
          sub={
            <>
              <span className="font-bold text-gray-700">
                {ordersP.orders.filter((o) => o.order_status === "delivered").length} delivered •{" "}
                {ordersP.orders.filter((o) => o.order_status === "cancelled").length} cancelled
              </span>
              <br />
              Every order placed {periodLabel(ordersP.days)}, any status
            </>
          }
          footer={<PeriodPills label="Total Orders" value={periodOf("orders")} onChange={setPeriod("orders")} />}
        />

        <StatCard
          icon={<Box size={15} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Active Products"
          value={activeProducts.length}
          sub={
            <>
              {lowStockCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-extrabold text-red-600">
                  <AlertTriangle size={11} /> {lowStockCount} Low Stock (1–{LOW_STOCK_AT})
                </span>
              ) : outOfStockCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-extrabold text-red-600">
                  <AlertTriangle size={11} /> {outOfStockCount} Out of Stock
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-[#008B74]">
                  <CheckCircle2 size={11} /> All stock healthy
                </span>
              )}
              <br />
              {d.products.filter((pr) => pr.created_at !== "" && inMonthRange(pr.created_at, productsP)).length} new{" "}
              {periodLabel(productsP.days)} • {draftProducts.length} draft
            </>
          }
          footer={<PeriodPills label="Active Products" value={periodOf("products")} onChange={setPeriod("products")} />}
        />

        <StatCard
          icon={<Users size={15} />}
          iconBg="#F3E8FF"
          iconColor="#7C3AED"
          label="Total Customers"
          value={splitCustomers(customersP.orders).knownCount}
          comparison={
            <GrowthComparison
              current={customersAcquiredInPeriod(orders, customersP.start, customersP.end)}
              previous={customersAcquiredInPeriod(orders, customersP.prevStart, customersP.prevEnd)}
              vs={`new vs previous ${customersP.days === 1 ? "day" : `${customersP.days} days`}`}
            />
          }
          sub={
            splitCustomers(customersP.orders).unknownOrderCount > 0
              ? `Ordered ${periodLabel(customersP.days)} • ${splitCustomers(customersP.orders).unknownOrderCount} locked orders from unknown buyers`
              : `Known customers who ordered ${periodLabel(customersP.days)}`
          }
          footer={<PeriodPills label="Total Customers" value={periodOf("customers")} onChange={setPeriod("customers")} />}
        />
      </section>
      {salesOpen && (
        <Modal
          title="Sales Breakdown"
          subtitle="Real sold orders only — product revenue, delivery charge excluded. Days are counted in Dhaka time."
          onClose={() => setSalesOpen(false)}
        >
          <div className="divide-y divide-gray-100">
            {salesBreakdown.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-extrabold text-gray-900">{row.label}</p>
                  <p className="text-[11.5px] text-gray-500">
                    {row.sub} • {row.count} sold order{row.count === 1 ? "" : "s"}
                  </p>
                </div>
                <p className="shrink-0 text-[16px] font-extrabold tracking-tight text-gray-900">
                  {formatBdt(row.amount)}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 rounded-2xl bg-orange-50 px-3.5 py-2.5 text-[12px] font-bold leading-relaxed text-gray-600">
            Cancelled, returned, refunded, failed-delivery and return-requested orders are not counted as sales.
          </p>
        </Modal>
      )}
      {d.ordersTruncated && (
        <p className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-2.5 text-[12px] font-bold leading-relaxed text-amber-800">
          Showing your latest 10,000 orders — totals above are a lower bound; older orders were not loaded.
        </p>
      )}

      {/* ===== M3 (§06) Sales Analytics — date filters + SVG chart ===== */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 sm:p-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Sales Analytics</h2>
              <p className="mt-0.5 text-[12px] text-gray-500">Product revenue from real sold orders — {rangeText} (delivery excluded)</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-extrabold text-[#F85606]">
                {formatBdt(rangeRevenue)} {chartFilterDef.badge}
              </span>
              <GrowthComparison current={rangeRevenue} previous={chartPrevRevenue} vs={`vs previous ${chartFilterDef.short}`} />
            </div>
          </div>

          {/* Date filters — changing one recomputes the chart AND the
              badge/stats above from real sold orders. */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Sales date range">
            {CHART_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setChartFilter(f.id)}
                aria-pressed={chartFilter === f.id}
                className={
                  chartFilter === f.id
                    ? "rounded-full bg-[#F85606] px-3 py-1.5 text-[12px] font-bold text-white"
                    : "rounded-full border border-gray-300 bg-white px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
                }
              >
                {f.label}
              </button>
            ))}
          </div>
          {chartFilter === "custom" && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[12px] font-bold text-gray-600">
                From
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-gray-300 px-2 py-1.5 text-[12px] font-semibold text-gray-800"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[12px] font-bold text-gray-600">
                To
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-gray-300 px-2 py-1.5 text-[12px] font-semibold text-gray-800"
                />
              </label>
              {!customValid && (
                <p className="text-[11px] font-bold text-amber-700">
                  Invalid dates — showing the last 30 days instead.
                </p>
              )}
            </div>
          )}

          {orders.length === 0 ? (
            <div className="mt-5 rounded-2xl bg-gray-50 px-4 py-8 text-center" style={{ border: "1px dashed #D1D5DB" }}>
              <BarChart3 size={28} className="mx-auto text-gray-300" />
              <p className="mt-2 text-[13px] font-bold text-gray-700">No sales yet</p>
              <p className="mx-auto mt-1 max-w-[380px] text-[12px] leading-relaxed text-gray-500">
                Your sales chart will appear here once customers place orders. Share your store link to get your first order.
              </p>
              <button
                onClick={() => void d.handleCopy("store-chart", storeUrl, "Store link copied!")}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2 text-[12px] font-bold text-white"
              >
                <Copy size={13} /> Copy Store Link
              </button>
            </div>
          ) : rangeOrderCount === 0 ? (
            <div className="mt-5 rounded-2xl bg-gray-50 px-4 py-8 text-center" style={{ border: "1px dashed #D1D5DB" }}>
              <BarChart3 size={28} className="mx-auto text-gray-300" />
              <p className="mt-2 text-[13px] font-bold text-gray-700">No sales in this range</p>
              <p className="mx-auto mt-1 max-w-[380px] text-[12px] leading-relaxed text-gray-500">
                No sold orders between {rangeText}. Try a different date range, or go back to the last 30 days.
              </p>
              <button
                onClick={() => setChartFilter("30d")}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2 text-[12px] font-bold text-white"
              >
                Reset to Last 30 Days
              </button>
            </div>
          ) : (
            <div className="mt-5">
              <SalesChart buckets={chartBuckets} />
              <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
                {rangeOrderCount} sold order{rangeOrderCount === 1 ? "" : "s"} • average{" "}
                {rangeOrderCount > 0 ? formatBdt(Math.round(rangeRevenue / rangeOrderCount)) : "—"} per order • previous{" "}
                {chartFilterDef.short}: {formatBdt(chartPrevRevenue)} ({prevOrderCount} order{prevOrderCount === 1 ? "" : "s"})
              </p>
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Store Performance</h2>
              <p className="mt-0.5 text-[12px] text-gray-500">Computed from your real orders, {periodLabel(performanceP.days)}</p>
            </div>
            <PeriodPills label="Store Performance" value={periodOf("performance")} onChange={setPeriod("performance")} />
          </div>
          <dl className="mt-4 space-y-3">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <dt className="text-[13px] font-semibold text-gray-600">Delivery success rate</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">
                {perfSuccessRate === null ? "—" : `${perfSuccessRate}%`}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <dt className="text-[13px] font-semibold text-gray-600">Average order value</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">
                {perfSold.length === 0 ? "—" : formatBdt(perfAvgOrder)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <dt className="text-[13px] font-semibold text-gray-600">Repeat buyers</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">{perfRepeatBuyers}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[13px] font-semibold text-gray-600">Products live</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">
                {d.products.filter((p) => p.is_active).length} / {d.products.length}
              </dd>
            </div>
          </dl>
          <Link
            href="/dashboard/analytics"
            className="mt-4 flex items-center justify-center gap-1.5 rounded-full border border-gray-300 py-2.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
          >
            <BarChart3 size={14} /> View Full Analytics
          </Link>
        </Card>
      </section>

      {/* ===== M4 (§07) Order Management summary — 6 status cards,
          in prompt order (§06 chart -> §07 status -> §08 recent).
          Counts come from statusCounts above (real orders, lifetime
          totals). Each card links to the Orders page: exact
          ?filter= tab where one exists, the unfiltered list for
          Pending / Processing (no exact tab — see the comment on
          statusCounts). Colours reuse the StatusPill palette
          (STATUS_CARD_STYLE above); the one-line sub-label names the
          statuses each card holds. When there are no orders at all
          the section stays visible with 0 counts + a "No orders yet"
          note and a Copy Store Link action — it is never hidden. */}
      <section>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Order Management</h2>
            <p className="mt-0.5 text-[12px] text-gray-500">Orders by status, {periodLabel(statusP.days)} — tap a card to open it in Orders</p>
          </div>
          <PeriodPills label="Order Management" value={periodOf("status")} onChange={setPeriod("status")} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
          {statusCounts.map((card) => {
            const style = STATUS_CARD_STYLE[card.id];
            const Icon = style.icon;
            return (
              <Link
                key={card.id}
                href={card.href}
                className="block rounded-2xl border border-gray-200 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition hover:shadow-md"
              >
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{ backgroundColor: style.bg, color: style.fg }}
                >
                  <Icon size={17} />
                </span>
                <p className="mt-2.5 text-[22px] font-extrabold leading-none text-gray-900">{card.count}</p>
                <p className="mt-1.5 text-[13px] font-bold text-gray-900">{card.label}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-gray-500">{style.sub}</p>
              </Link>
            );
          })}
        </div>
        {orders.length === 0 && (
          <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] font-bold text-gray-700">
              No orders yet — share your store link to get your first order.
            </p>
            <button
              onClick={() => void d.handleCopy("store-status", storeUrl, "Store link copied!")}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-[#F85606] px-4 py-2 text-[12px] font-bold text-white sm:self-auto"
            >
              {d.copiedKey === "store-status" ? <Check size={13} /> : <Copy size={13} />}
              {d.copiedKey === "store-status" ? "Copied!" : "Copy Store Link"}
            </button>
          </div>
        )}
      </section>

      {/* ===== M5 (§08) Recent orders — professional card list.
          Per row: Order ID (#LB-{order_number}), product summary WITH
          explicit item count (×{quantity} — orders are single-product
          rows, so quantity IS the item count), customer name, order
          date + time-ago, total as honest "COD {total_amount}"
          (delivery already included), order status via the existing
          StatusPill, and an explicit labelled "View details" action
          (a real sibling link — never nested inside the row link —
          next to the row link on the product/customer block, which is
          kept from before). NO payment-status column anywhere here:
          decision 7 override — no derived payment display is added
          anywhere new; the Orders page's existing heuristic is left
          untouched. No phone/address is shown (masked by the view).
          Mobile: card-style rows, text truncates, right meta column
          is shrink-0 — no horizontal page overflow. Empty state
          ("No orders yet" + Copy Store Link) is unchanged below. */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 sm:p-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Recent Orders</h2>
              <p className="mt-0.5 text-[12px] text-gray-500">Latest orders from your customers</p>
            </div>
            <Link href="/dashboard/orders" className="shrink-0 rounded-full border border-gray-300 px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50">
              View All Orders
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={<ShoppingCart size={26} />}
                title="No orders yet"
                body="When a customer places an order from your store, it will appear here — locked, until you unlock it with 1 Credit."
                action={
                  <button
                    onClick={() => void d.handleCopy("store-orders", storeUrl, "Store link copied!")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[12px] font-bold text-white"
                  >
                    <Copy size={13} /> Copy Store Link
                  </button>
                }
              />
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {recentOrders.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-3">
                  {/* Row link: product + customer block navigates to the
                      order drawer, as before. */}
                  <Link
                    href={`/dashboard/orders?order=${o.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg transition hover:bg-gray-50"
                    aria-label={`View order #LB-${o.order_number}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={o.product_img} alt={o.product_title} className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline gap-1 text-[13px] font-bold text-gray-900">
                        <span className="min-w-0 truncate">#LB-{o.order_number} • {o.product_title}</span>
                        <span className="shrink-0 whitespace-nowrap text-[12px] font-extrabold text-[#F85606]">×{o.quantity}</span>
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-gray-400">
                        {o.customer_name} • {formatDate(o.created_at)} • {timeAgo(minutesSince(o.created_at))}
                      </p>
                    </div>
                  </Link>
                  {/* Right meta column: total, status, explicit action.
                      COD = total_amount (delivery already included) —
                      labelled honestly: this page otherwise speaks
                      product revenue. No payment-status column here
                      (decision 7 override — see the M5 section comment). */}
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[13px] font-extrabold text-gray-900">COD {formatBdt(o.total_amount)}</span>
                    <StatusPill status={o.order_status} />
                    <Link
                      href={`/dashboard/orders?order=${o.id}`}
                      aria-label={`View details for order #LB-${o.order_number}`}
                      className="inline-flex items-center gap-1 rounded-full px-1 py-0.5 text-[11px] font-bold text-[#F85606] transition hover:bg-orange-50"
                    >
                      <Eye size={12} /> View details
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Top Selling Products</h2>
              <p className="mt-0.5 text-[12px] text-gray-500">By product revenue, {periodLabel(topP.days)} (delivery excluded)</p>
            </div>
            <PeriodPills label="Top Selling Products" value={periodOf("top")} onChange={setPeriod("top")} />
          </div>
          {topSellers.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-gray-50 px-3 py-5 text-center text-[12.5px] leading-relaxed text-gray-500" style={{ border: "1px dashed #D1D5DB" }}>
              No sales in this period — your best sellers will rank here once orders come in.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {topSellers.map((p, i) => (
                <li key={p.key} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[12px] font-extrabold text-[#F85606]">
                    {i + 1}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.img} alt={p.title} className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-gray-900">{p.title}</p>
                    <p className="text-[11px] text-gray-400">{p.qty} sold</p>
                  </div>
                  <span className="shrink-0 text-[13px] font-extrabold text-gray-900">{formatBdt(p.revenue)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {/* ===== M6 (§10 + §11) Business Insights + Notifications digest.
          Insight: "Products with no recent sales" — at most 5 rows
          (thumb + title + honest "last sold: never / date" or "listed
          Xd ago"). Rows are PLAIN (no link): the Products page has no
          per-product URL (editing is local state there), so a link
          would be dead — the card header links to /dashboard/products
          instead. The whole insight card is hidden when the vendor has
          no products at all; when every active product sold recently
          it says so honestly instead of inventing a list. Top Sellers
          and Store Performance are untouched. No visitor / conversion
          / payment insights are added — that data does not exist.
          Digest: a READ of the existing derived notification system
          (same buildNotifications output as the bell + the
          Notifications page) — at most the 3 most recent UNREAD items,
          each linking to /dashboard/notifications, plus a View-all
          link. No second notification system; read state stays
          localStorage-only. ===== */}
      <section className="grid gap-4 lg:grid-cols-2">
        {d.products.length > 0 && (
          <Card className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Products with No Recent Sales</h2>
                <p className="mt-0.5 text-[12px] text-gray-500">Active products with no sold order in the last 30 days</p>
              </div>
              <Link href="/dashboard/products" className="shrink-0 rounded-full border border-gray-300 px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50">
                View All Products
              </Link>
            </div>
            {noSalesRows.length === 0 ? (
              <p className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-3.5 text-[13px] font-bold text-[#008B74]">
                <CheckCircle2 size={16} className="shrink-0" />
                Every active product sold in the last 30 days.
              </p>
            ) : (
              <>
                <ul className="mt-3 space-y-3">
                  {noSalesShown.map((p) => (
                    <li key={p.productId} className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.img || FALLBACK_IMG} alt={p.title} className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-gray-900">{p.title}</p>
                        <p className="text-[11px] text-gray-400">
                          {p.kind === "new"
                            ? p.daysListed === null
                              ? "New — recently listed"
                              : p.daysListed <= 0
                                ? "New — listed today"
                                : `New — listed ${p.daysListed}d ago`
                            : p.lastSoldAt === null
                              ? "Last sold: never"
                              : `Last sold ${formatDate(p.lastSoldAt)}`}
                        </p>
                      </div>
                      {p.kind === "new" ? (
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-[#008B74]">New</span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">No recent sales</span>
                      )}
                    </li>
                  ))}
                </ul>
                {noSalesRows.length > 5 && (
                  <p className="mt-3 text-[12px] font-semibold text-gray-500">
                    +{noSalesRows.length - 5} more in Products — see the full list there.
                  </p>
                )}
              </>
            )}
          </Card>
        )}

        <Card className={`p-4 sm:p-5 ${d.products.length === 0 ? "lg:col-span-2" : ""}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-gray-900">
                <Bell size={15} style={{ color: "#F85606" }} /> Notifications
              </h2>
              <p className="mt-0.5 text-[12px] text-gray-500">Your most recent unread updates</p>
            </div>
            {unreadNotifs.length > 0 && (
              <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-extrabold text-red-600">
                {unreadNotifs.length} unread
              </span>
            )}
          </div>
          {digestNotifs.length === 0 ? (
            <p className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-3.5 text-[13px] font-bold text-[#008B74]">
              <CheckCircle2 size={16} className="shrink-0" />
              All caught up — no unread notifications.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {digestNotifs.map((n) => (
                <li key={n.id}>
                  <Link
                    href="/dashboard/notifications"
                    className="flex items-start gap-2.5 rounded-xl border border-gray-100 px-3 py-2.5 transition hover:border-[#F85606] hover:bg-orange-50/50"
                  >
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#F85606]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold text-gray-900">{n.title}</span>
                      <span className="block truncate text-[11px] text-gray-400">{n.body}</span>
                    </span>
                    <span className="shrink-0 text-[11px] font-bold text-gray-400">
                      {n.minutesAgo === null ? "Ongoing" : timeAgo(n.minutesAgo)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            href="/dashboard/notifications"
            className="mt-4 flex items-center justify-center gap-1.5 rounded-full border border-gray-300 py-2.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
          >
            <Bell size={14} /> View all notifications
          </Link>
        </Card>
      </section>

      {/* ===== M6 (§09) Quick actions — the prompt's five real routes
          PLUS the two existing real actions sellers use (Unlock Orders
          with its locked count, Recharge Credits modal). 7 tiles in a
          responsive grid (2 cols mobile, 4 cols desktop, wrapping to
          two rows), every tile keeping the existing visual style.
          "My Store" opens the seller's PUBLIC storefront (storeUrl, new
          tab) — NOT the dashboard page /dashboard/store. Every tile
          hits a real existing route or the existing modal; no
          decorative buttons. ===== */}
      <Card className="p-4 sm:p-5">
        <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Quick Actions</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Link href="/dashboard/products" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Package size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Add Product</span><span className="block text-[11px] text-gray-400">Free • 0 credits</span></span>
          </Link>
          <a href={storeUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Store size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">My Store</span><span className="block text-[11px] text-gray-400">Public storefront</span></span>
          </a>
          <Link href="/dashboard/orders" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><ShoppingCart size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Manage Orders</span><span className="block text-[11px] text-gray-400">{orders.length} {orders.length === 1 ? "order" : "orders"}</span></span>
          </Link>
          <Link href="/dashboard/analytics" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><BarChart3 size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">View Analytics</span><span className="block text-[11px] text-gray-400">Revenue & trends</span></span>
          </Link>
          <Link href="/dashboard/orders?filter=locked" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Lock size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Unlock Orders</span><span className="block text-[11px] text-gray-400">{d.lockedOrders.length} waiting</span></span>
          </Link>
          <button onClick={() => d.recharge.setOpen(true)} className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 text-left transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Wallet size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Recharge Credits</span><span className="block text-[11px] text-gray-400">{d.credits} credits left</span></span>
          </button>
        </div>
      </Card>
    </div>
  );
}
