"use client";

/**
 * Love Bazar SaaS — Analytics & Reports
 * Route: app/dashboard/analytics/page.tsx
 *
 * REAL DATA ONLY. Every figure is computed from the vendor's real orders —
 * nothing is seeded or invented. When there are no orders, the page shows
 * honest empty states instead of charts.
 *
 * - Date ranges: Last 7 / 30 / 90 days / All time.
 * - KPIs: Revenue (product revenue — delivery charges excluded), Orders,
 *   Average order value, Delivery success %
 *   (delivered / (delivered + cancelled + returned); "—" when there are
 *   no closed orders yet).
 * - Daily sales bar chart — same visual pattern as the overview chart
 *   (orange-pink gradient bars with ৳ labels).
 * - Weekly / Monthly / Yearly summary table (grouped orders, revenue, avg).
 * - Best Sellers: top 10 products by revenue in the selected range.
 * - Revenue report: per-day rows + client-side CSV download.
 * - Honest note: conversion rate is not calculated here; store/product
 *   visits are counted per browser session on the Store Links page.
 */

import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  Info,
  Package,
  Percent,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import {
  BtnOutline,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
} from "../_lib/ui";
import { formatBdt, formatDate, productAmount, soldOrders, soldRevenue } from "../_lib/helpers";

/* ------------------------------------------------------------------ */
/* Range + grouping helpers                                            */
/* ------------------------------------------------------------------ */

type RangeKey = "7" | "30" | "90" | "all";
const RANGES: Array<{ key: RangeKey; label: string; days: number | null }> = [
  { key: "7", label: "Last 7 days", days: 7 },
  { key: "30", label: "Last 30 days", days: 30 },
  { key: "90", label: "Last 90 days", days: 90 },
  { key: "all", label: "All time", days: null },
];

type GroupKey = "week" | "month" | "year";
const GROUPS: Array<{ key: GroupKey; label: string }> = [
  { key: "week", label: "Weekly" },
  { key: "month", label: "Monthly" },
  { key: "year", label: "Yearly" },
];

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function dayLabel(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Monday of the week containing d. */
function weekStart(d: Date): Date {
  const x = startOfDay(d);
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x;
}

function weekLabel(start: Date): string {
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const fmt = (x: Date) =>
    x.toLocaleDateString("en-GB", { day: "numeric", month: sameMonth ? undefined : "short" });
  return `${fmt(start)} – ${end.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
}

function monthLabel(d: Date): string {
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function groupLabel(kind: GroupKey, d: Date): string {
  if (kind === "week") return weekLabel(weekStart(d));
  if (kind === "month") return monthLabel(d);
  return String(d.getFullYear());
}

function groupKey(kind: GroupKey, d: Date): string {
  if (kind === "week") return dayKey(weekStart(d));
  if (kind === "month") return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return String(d.getFullYear());
}

function csvEscape(v: string | number): string {
  return `"${String(v).replace(/"/g, '""')}"`;
}

export default function AnalyticsPage() {
  const d = useDashboard();
  const [range, setRange] = useState<RangeKey>("30");
  const [group, setGroup] = useState<GroupKey>("week");

  const rangeDef = RANGES.find((r) => r.key === range) ?? RANGES[1];

  /* ---------------- Orders in the selected range ---------------- */
  const rangeOrders = useMemo(() => {
    const now = new Date();
    if (rangeDef.days === null) return d.realOrders;
    const start = startOfDay(now);
    start.setDate(start.getDate() - (rangeDef.days - 1));
    return d.realOrders.filter((o) => new Date(o.created_at) >= start);
  }, [d.realOrders, rangeDef]);

  /* M2 (D12): ONE shared "sold" set with the Dashboard overview —
     soldOrders() from helpers.ts. An order counts as sold when it can
     still become delivered: every status EXCEPT cancelled / returned /
     refunded / failed_delivery / return_requested (test orders never
     count either). This CHANGES the old definition, which counted only
     confirmed + shipped + delivered: pending / processing /
     ready_to_ship orders now count (they can still be delivered),
     while refunded / failed_delivery / return_requested orders newly
     drop out — so the revenue number WILL change versus before. */
  const soldInRange = useMemo(() => soldOrders(rangeOrders), [rangeOrders]);

  /* ---------------- KPIs ----------------
     Revenue is PRODUCT revenue — total_amount minus delivery charges
     (see soldRevenue). Delivery is a courier cost, not store revenue.
     All KPIs use the same soldInRange set as the chart, grouped summary
     and CSV, so the cards and the chart can never disagree. */
  const revenue = useMemo(() => soldRevenue(soldInRange), [soldInRange]);
  const orderCount = soldInRange.length;
  const avgOrderValue = orderCount > 0 ? revenue / orderCount : 0;

  const closed = useMemo(
    () =>
      rangeOrders.filter(
        (o) =>
          o.order_status === "delivered" ||
          o.order_status === "cancelled" ||
          o.order_status === "returned"
      ),
    [rangeOrders]
  );
  const deliveredCount = useMemo(
    () => closed.filter((o) => o.order_status === "delivered").length,
    [closed]
  );
  const deliverySuccess =
    closed.length > 0 ? Math.round((deliveredCount / closed.length) * 100) : null;

  /* ---------------- Daily series (for chart + report) ---------------- */
  const daily = useMemo(() => {
    const now = new Date();
    const days: Array<{ date: Date; label: string; orders: number; revenue: number }> = [];
    const span =
      rangeDef.days ??
      (() => {
        if (d.realOrders.length === 0) return 7;
        const oldest = Math.min(
          ...d.realOrders.map((o) => new Date(o.created_at).getTime())
        );
        return Math.min(
          365,
          Math.max(7, Math.ceil((now.getTime() - oldest) / 86400000) + 1)
        );
      })();
    for (let i = span - 1; i >= 0; i--) {
      const day = startOfDay(now);
      day.setDate(day.getDate() - i);
      const key = day.toDateString();
      const dayOrders = soldInRange.filter(
        (o) => new Date(o.created_at).toDateString() === key
      );
      days.push({
        date: day,
        label: dayLabel(day),
        orders: dayOrders.length,
        revenue: dayOrders.reduce((s, o) => s + productAmount(o), 0),
      });
    }
    return days;
  }, [soldInRange, d.realOrders, rangeDef]);

  const maxDaily = Math.max(...daily.map((x) => x.revenue), 1);

  /* ---------------- Grouped summary ---------------- */
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { label: string; sortKey: string; orders: number; revenue: number }
    >();
    for (const o of soldInRange) {
      const dt = new Date(o.created_at);
      const key = groupKey(group, dt);
      const cur = map.get(key) ?? {
        label: groupLabel(group, dt),
        sortKey: key,
        orders: 0,
        revenue: 0,
      };
      cur.orders += 1;
      cur.revenue += productAmount(o);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1));
  }, [soldInRange, group]);

  /* ---------------- Best sellers (top 10 by revenue) ----------------
     Only orders that actually sold count — the same shared soldInRange
     set (D12) as the KPIs, chart and CSV: every status except
     cancelled / returned / refunded / failed_delivery /
     return_requested. Keyed by product_id so two different products
     sharing a title never merge; falls back to the title only when an
     order has no product_id. Revenue is product revenue (delivery
     excluded). */
  const bestSellers = useMemo(() => {
    const map = new Map<string, { key: string; title: string; img: string; qty: number; revenue: number }>();
    for (const o of soldInRange) {
      const key = o.product_id ? `id:${o.product_id}` : `title:${o.product_title}`;
      const cur = map.get(key) ?? {
        key,
        title: o.product_title,
        img: o.product_img,
        qty: 0,
        revenue: 0,
      };
      cur.qty += o.quantity;
      cur.revenue += productAmount(o);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  }, [soldInRange]);

  /* ---------------- CSV download (per-day revenue report) ---------------- */
  const downloadCsv = () => {
    const header = "Date,Orders,Product Revenue (BDT)\n";
    const rows = daily
      .map((x) => [x.date.toLocaleDateString("en-GB"), x.orders, x.revenue].map(csvEscape).join(","))
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `love-bazar-revenue-report-${rangeDef.key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    d.showToast("Revenue report downloaded as CSV.");
  };

  /* ---------------- 365-day cap (All time) ----------------
     The daily chart/report silently caps at 365 days (see `daily`
     above). When the store's oldest order is older than that, say so
     honestly next to the chart AND next to the KPI cards and the CSV
     export, so the displayed scope is one consistent truth: the KPIs
     cover all time, the chart and CSV cover only the last 365 days. */
  const oldestOrderAgeDays = useMemo(() => {
    if (d.realOrders.length === 0) return 0;
    const oldest = Math.min(
      ...d.realOrders.map((o) => new Date(o.created_at).getTime())
    );
    return Math.floor((Date.now() - oldest) / 86400000);
  }, [d.realOrders]);
  const chartCappedAt365 = range === "all" && oldestOrderAgeDays > 365;

  const hasOrders = d.realOrders.length > 0;
  const hasRangeOrders = soldInRange.length > 0;
  /* Orders placed in the range but excluded from every figure above
   * (cancelled / returned / refunded / failed-delivery /
   * return-requested). Empty states must not claim "no orders were
   * placed" when these exist — that was the wrong empty-state text. */
  const excludedInRange = rangeOrders.length - soldInRange.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Analytics & Reports"
        subtitle="Your store's real performance — revenue, orders and best sellers, from your actual orders only."
        actions={
          <BtnOutline onClick={downloadCsv} disabled={!hasRangeOrders}>
            <Download size={15} /> Download CSV
          </BtnOutline>
        }
      />

      {/* ===== Date range pills ===== */}
      <div className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setRange(r.key)}
            className={`rounded-full px-4 py-2 text-[12px] font-bold transition active:scale-[0.98] ${
              range === r.key
                ? "bg-[#F85606] text-white shadow-sm"
                : "border border-gray-200 bg-white text-gray-700 hover:border-[#F85606] hover:text-[#F85606]"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* ===== KPI cards ===== */}
      {chartCappedAt365 && (
        <p className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-2.5 text-[12px] font-bold leading-relaxed text-amber-800">
          Showing the last 365 days — the chart and CSV below cover only the
          last 365 days, while these totals cover all time.
        </p>
      )}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={<TrendingUp size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Revenue"
          value={formatBdt(revenue)}
          sub={`Product revenue — delivery charges excluded • ${rangeDef.label} • orders that can still be delivered; cancelled / returned / refunded / failed-delivery / return-requested excluded`}
        />
        <StatCard
          icon={<ShoppingBag size={16} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Orders"
          value={orderCount}
          sub={`${rangeDef.label} • orders that can still be delivered (any status except cancelled / returned / refunded / failed-delivery / return-requested)`}
        />
        <StatCard
          icon={<BarChart3 size={16} />}
          iconBg="#EDE9FE"
          iconColor="#7C3AED"
          label="Avg. Order Value"
          value={orderCount > 0 ? formatBdt(avgOrderValue) : "—"}
          sub={orderCount > 0 ? "Revenue ÷ orders" : "No orders in this range yet"}
        />
        <StatCard
          icon={<Percent size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Delivery Success"
          value={deliverySuccess === null ? "—" : `${deliverySuccess}%`}
          sub={
            deliverySuccess === null
              ? "No delivered, cancelled or returned orders yet"
              : `${deliveredCount} of ${closed.length} closed orders delivered`
          }
        />
      </section>

      {/* ===== Conversion note (honest: not measured) ===== */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-[12.5px] leading-relaxed text-blue-800">
        <Info size={16} className="mt-0.5 shrink-0" />
        <span>
          Conversion rate is not calculated on this page yet. Store and product
          visits ARE counted — see the visit counts on the Store Links page —
          but they are counted once per browser session, not per unique
          visitor, so dividing orders by visits would not be an honest
          conversion rate.
        </span>
      </div>

      {/* ===== Daily sales chart ===== */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
              Daily Sales
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Product revenue — delivery charges excluded • {rangeDef.label.toLowerCase()}
              {chartCappedAt365 && (
                <span className="ml-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">
                  Showing the last 365 days
                </span>
              )}
            </p>
          </div>
          <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-extrabold text-[#F85606]">
            {formatBdt(revenue)} in range
          </span>
        </div>
        {!hasOrders ? (
          <div
            className="mt-5 rounded-2xl bg-gray-50 px-4 py-8 text-center"
            style={{ border: "1px dashed #D1D5DB" }}
          >
            <BarChart3 size={28} className="mx-auto text-gray-300" />
            <p className="mt-2 text-[13px] font-bold text-gray-700">No sales yet</p>
            <p className="mx-auto mt-1 max-w-[380px] text-[12px] leading-relaxed text-gray-500">
              Your sales chart will appear here once customers place orders. Share your
              store link to get your first order.
            </p>
          </div>
        ) : !hasRangeOrders ? (
          <div
            className="mt-5 rounded-2xl bg-gray-50 px-4 py-8 text-center"
            style={{ border: "1px dashed #D1D5DB" }}
          >
            <BarChart3 size={28} className="mx-auto text-gray-300" />
            <p className="mt-2 text-[13px] font-bold text-gray-700">
              {excludedInRange > 0 ? "No countable sales in this range" : "No orders in this range"}
            </p>
            <p className="mx-auto mt-1 max-w-[380px] text-[12px] leading-relaxed text-gray-500">
              {excludedInRange > 0
                ? `${excludedInRange} order${excludedInRange === 1 ? " was" : "s were"} placed in ${rangeDef.label.toLowerCase()}, but ${excludedInRange === 1 ? "it is" : "they are"} cancelled, returned or otherwise excluded from sales figures — so there is nothing to chart yet.`
                : `You have orders, but none in ${rangeDef.label.toLowerCase()}. Try a longer range to see them.`}
            </p>
          </div>
        ) : (
          <div className="mt-5">
            <div className="flex h-[160px] items-end gap-1 sm:gap-1.5">
              {daily.map((day, i) => (
                <div key={day.label + i} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                  <span className="h-3 whitespace-nowrap text-[10px] font-bold text-gray-500">
                    {day.revenue > 0 ? formatBdt(day.revenue) : ""}
                  </span>
                  <div
                    className="w-full max-w-[28px] rounded-t-lg transition-all"
                    style={{
                      /* No minimum height for real sales: a small day must
                         render shorter than a big day. Zero days get only
                         a thin gray placeholder bar. */
                      height: day.revenue > 0 ? `${(day.revenue / maxDaily) * 100}%` : "2%",
                      background:
                        day.revenue > 0
                          ? "linear-gradient(180deg,#F85606,#F51957)"
                          : "#E5E7EB",
                    }}
                    title={`${formatDate(day.date.toISOString())}: ${formatBdt(day.revenue)} (${day.orders} order${day.orders === 1 ? "" : "s"})`}
                  />
                  <span className="truncate text-[10px] font-semibold text-gray-400">
                    {daily.length > 45 && i % 7 !== 0 ? "" : day.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* ===== Weekly / Monthly / Yearly summary ===== */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
              Sales Summary
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Orders, product revenue (delivery charges excluded) and average order value — {rangeDef.label.toLowerCase()}
            </p>
          </div>
          <div className="flex gap-1 rounded-full border border-gray-200 bg-gray-50 p-1">
            {GROUPS.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setGroup(g.key)}
                className={`rounded-full px-3 py-1.5 text-[12px] font-bold transition active:scale-[0.98] ${
                  group === g.key ? "bg-white text-[#F85606] shadow-sm" : "text-gray-500 hover:text-gray-700"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
        {grouped.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<BarChart3 size={26} />}
              title="No sales to summarize"
              body={`There are no orders that can still be delivered in ${rangeDef.label.toLowerCase()}. The summary will fill in once orders come in.`}
            />
          </div>
        ) : (
          <>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-100 text-[12px] font-semibold text-gray-500">
                    <th className="py-2.5 pr-3">Period</th>
                    <th className="py-2.5 pr-3">Orders</th>
                    <th className="py-2.5 pr-3">Revenue</th>
                    <th className="py-2.5">Avg. Order Value</th>
                  </tr>
                </thead>
                <tbody>
                  {grouped.map((g) => (
                    <tr key={g.sortKey} className="border-b border-gray-50 text-[13px] last:border-0 hover:bg-gray-50">
                      <td className="py-3 pr-3 font-bold text-gray-900">{g.label}</td>
                      <td className="py-3 pr-3 text-gray-600">{g.orders}</td>
                      <td className="py-3 pr-3 font-extrabold text-gray-900">{formatBdt(g.revenue)}</td>
                      <td className="py-3 text-gray-600">
                        {g.orders > 0 ? formatBdt(g.revenue / g.orders) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-4 space-y-2.5 md:hidden">
              {grouped.map((g) => (
                <li key={g.sortKey} className="rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-3">
                  <p className="text-[13px] font-extrabold text-gray-900">{g.label}</p>
                  <p className="mt-1 text-[12px] text-gray-500">
                    {g.orders} order{g.orders === 1 ? "" : "s"} • {formatBdt(g.revenue)} • Avg{" "}
                    {g.orders > 0 ? formatBdt(g.revenue / g.orders) : "—"}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* ===== Best sellers ===== */}
      <Card className="p-4 sm:p-5">
        <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-gray-900">
          <Package size={16} style={{ color: "#F85606" }} /> Best Sellers
        </h2>
        <p className="mt-0.5 text-[12px] text-gray-500">
          Top 10 products by revenue — {rangeDef.label.toLowerCase()} • orders that can still be delivered only
        </p>
        {bestSellers.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Package size={26} />}
              title="No best sellers yet"
              body={
                excludedInRange > 0
                  ? `Orders were placed in ${rangeDef.label.toLowerCase()}, but they are cancelled, returned or otherwise excluded — best sellers rank only orders that can still be delivered.`
                  : "Your best-selling products will be ranked here by revenue once orders come in."
              }
            />
          </div>
        ) : (
          <>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-100 text-[12px] font-semibold text-gray-500">
                    <th className="py-2.5 pr-3">#</th>
                    <th className="py-2.5 pr-3">Product</th>
                    <th className="py-2.5 pr-3">Qty Sold</th>
                    <th className="py-2.5">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {bestSellers.map((p, i) => (
                    <tr key={p.key} className="border-b border-gray-50 text-[13px] last:border-0 hover:bg-gray-50">
                      <td className="py-3 pr-3 font-extrabold text-gray-400">{i + 1}</td>
                      <td className="py-3 pr-3">
                        <span className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.img}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-lg border border-gray-100 object-cover"
                          />
                          <span className="font-bold text-gray-900">{p.title}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-gray-600">{p.qty}</td>
                      <td className="py-3 font-extrabold text-gray-900">{formatBdt(p.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-4 space-y-2.5 md:hidden">
              {bestSellers.map((p, i) => (
                <li key={p.key} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-3">
                  <span className="text-[13px] font-extrabold text-gray-400">{i + 1}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.img} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-gray-100 object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-extrabold text-gray-900">{p.title}</p>
                    <p className="mt-0.5 text-[12px] text-gray-500">
                      {p.qty} sold • {formatBdt(p.revenue)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* ===== Revenue report ===== */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
              Revenue Report
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Per-day product revenue (delivery charges excluded) — {rangeDef.label.toLowerCase()} • download the same data as CSV
              {chartCappedAt365 && (
                <span className="ml-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">
                  Showing the last 365 days
                </span>
              )}
            </p>
          </div>
          <BtnOutline onClick={downloadCsv} disabled={!hasRangeOrders}>
            <Download size={15} /> Download CSV
          </BtnOutline>
        </div>
        {daily.filter((x) => x.orders > 0).length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<BarChart3 size={26} />}
              title="No revenue in this range"
              body={
                excludedInRange > 0
                  ? `${excludedInRange} order${excludedInRange === 1 ? " was" : "s were"} placed in ${rangeDef.label.toLowerCase()}, but ${excludedInRange === 1 ? "it is" : "they are"} cancelled, returned or otherwise excluded from revenue — so the per-day report is empty.`
                  : `No orders were placed in ${rangeDef.label.toLowerCase()}. The per-day report will appear once orders come in.`
              }
            />
          </div>
        ) : (
          <>
            <div className="mt-4 hidden max-h-[420px] overflow-y-auto md:block">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-gray-100 text-[12px] font-semibold text-gray-500">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Orders</th>
                    <th className="py-2.5">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {[...daily]
                    .reverse()
                    .filter((x) => x.orders > 0)
                    .map((x) => (
                    <tr key={x.label + x.date.toISOString()} className="border-b border-gray-50 text-[13px] last:border-0 hover:bg-gray-50">
                      <td className="py-3 pr-3 font-bold text-gray-900">{formatDate(x.date.toISOString())}</td>
                      <td className="py-3 pr-3 text-gray-600">{x.orders}</td>
                      <td className="py-3 font-extrabold text-gray-900">{formatBdt(x.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-4 space-y-2.5 md:hidden">
              {[...daily].reverse().filter((x) => x.orders > 0).map((x) => (
                <li key={x.label + x.date.toISOString()} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-3">
                  <div>
                    <p className="text-[13px] font-extrabold text-gray-900">{formatDate(x.date.toISOString())}</p>
                    <p className="mt-0.5 text-[12px] text-gray-500">{x.orders} order{x.orders === 1 ? "" : "s"}</p>
                  </div>
                  <span className="text-[13px] font-extrabold text-gray-900">{formatBdt(x.revenue)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <p className="pb-2 text-center text-[11px] leading-relaxed text-gray-400">
        All figures are calculated from your real orders. Revenue is product
        revenue — delivery charges excluded. Cancelled, returned, refunded,
        failed-delivery and return-requested orders are excluded from
        revenue, orders and best sellers.
      </p>
    </div>
  );
}
