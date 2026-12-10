/**
 * Love Bazar Seller Dashboard — Overview (route: /dashboard)
 *
 * The Dashboard home: share card, smart to-dos, real metric cards, a
 * 14-day sales chart built from real orders, recent orders, top sellers,
 * store performance and quick actions.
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
  Box,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Globe,
  Lock,
  Package,
  Plus,
  QrCode,
  Share2,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useDashboard } from "./_lib/data";
import {
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
  StatusPill,
} from "./_lib/ui";
import { deriveVipPhones, formatBdt, formatDate, minutesSince, productAmount, productRevenue, timeAgo } from "./_lib/helpers";
import { LOW_STOCK_AT } from "./_lib/types";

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
  /* Live Inventory counts ACTIVE products only — the provider's
     totalStockUnits also counts drafts (the Inventory page uses it for
     its own Total Stock Units card), so the active-only value is
     computed locally here. */
  const activeStockUnits = d.products
    .filter((p) => p.is_active)
    .reduce((s, p) => s + p.stock_quantity, 0);

  /* Re-render every 60 seconds so the relative times below (computed
   * fresh from created_at with minutesSince) stay accurate while the
   * dashboard sits open, instead of freezing at their load-time value. */
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60000);
    return () => window.clearInterval(id);
  }, []);

  /* ---------------- Real stats ---------------- */
  const activeOrders = orders.filter(
    (o) => o.order_status !== "cancelled" && o.order_status !== "returned"
  );
  /* Sales totals are PRODUCT revenue (total_amount − delivery_charge),
     the same definition analytics uses — delivery charges are not
     sales. Labels below say so honestly. */
  const totalSales = productRevenue(activeOrders);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthOrders = activeOrders.filter((o) => new Date(o.created_at) >= monthStart);
  const monthSales = productRevenue(monthOrders);
  const deliveredCount = orders.filter((o) => o.order_status === "delivered").length;
  const failedCount = orders.filter(
    (o) => o.order_status === "cancelled" || o.order_status === "returned"
  ).length;
  const closedCount = deliveredCount + failedCount;
  const successRate = closedCount > 0 ? Math.round((deliveredCount / closedCount) * 1000) / 10 : null;
  const avgOrder = activeOrders.length > 0 ? Math.round(totalSales / activeOrders.length) : 0;
  /* Repeat buyers: normalized-digit phones with 2+ orders that count.
     Cancelled/returned orders do not count — a customer whose orders
     were all cancelled is not a repeat buyer (see deriveVipPhones). */
  const repeatBuyers = deriveVipPhones(orders).size;

  /* ---------------- 14-day sales chart (real orders) ---------------- */
  const days: Array<{ label: string; total: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = day.toDateString();
    const total = activeOrders
      .filter((o) => new Date(o.created_at).toDateString() === key)
      .reduce((s, o) => s + productAmount(o), 0);
    days.push({
      label: day.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      total,
    });
  }
  const maxDay = Math.max(...days.map((x) => x.total), 1);

  /* ---------------- Top sellers (from real orders) ----------------
     Keyed by product_id — two different products sharing a title must
     not merge into one row. Falls back to the title only when an order
     has no product_id (legacy rows). */
  const topSellers = (() => {
    const map = new Map<string, { key: string; title: string; img: string; qty: number; revenue: number }>();
    for (const o of activeOrders) {
      const key = o.product_id ? `id:${o.product_id}` : `title:${o.product_title}`;
      const cur = map.get(key) ?? { key, title: o.product_title, img: o.product_img, qty: 0, revenue: 0 };
      cur.qty += o.quantity;
      cur.revenue += productAmount(o);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  })();

  const recentOrders = orders.slice(0, 5);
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
        title={`Welcome back, ${vendor?.store_name ?? "Seller"}`}
        subtitle="Here's what's happening with your store today."
        actions={
          <Link href="/dashboard/products">
            <BtnPrimary>
              <Plus size={15} /> Add Product
            </BtnPrimary>
          </Link>
        }
      />

      {/* ===== Share Your Store ===== */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[13px] font-extrabold text-gray-900">
          <Share2 size={15} style={{ color: "#F85606" }} /> Share Your Store
        </p>
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex h-[42px] min-w-0 flex-1 items-center rounded-xl border border-gray-200 bg-gray-50 px-3">
            <Globe size={14} className="mr-2 shrink-0 text-gray-400" />
            <span className="truncate text-[13px] font-semibold text-gray-700">{storeUrl}</span>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              onClick={() => void d.handleCopy("store", storeUrl, "Store link copied!")}
              className="flex h-[42px] items-center gap-1.5 rounded-xl bg-[#F85606] px-3.5 text-[12px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
            >
              {d.copiedKey === "store" ? <Check size={14} /> : <Copy size={14} />}
              {d.copiedKey === "store" ? "Copied!" : "Copy Store Link"}
            </button>
            <button
              onClick={() => d.setQrOpen(true)}
              className="flex h-[42px] items-center gap-1.5 rounded-xl border border-gray-300 px-3.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
            >
              <QrCode size={15} /> QR Code
            </button>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
          Share this link on Facebook & TikTok — customers order directly from your mini-store. Print the QR code on your packaging and shop banner.
        </p>
      </Card>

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

      {/* ===== Metric cards ===== */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        <StatCard
          icon={<TrendingUp size={15} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Product Revenue This Month"
          value={formatBdt(monthSales)}
          sub={
            <>
              <span className="font-bold text-gray-700">{monthOrders.length} orders this month</span>
              <br />
              Product revenue (all time, delivery excluded): {formatBdt(totalSales)}
            </>
          }
        />

        <StatCard
          icon={<BarChart3 size={15} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Order Funnel"
          value={
            <>
              {orders.length} <span className="text-[13px] font-bold text-gray-400">Total Orders</span>
            </>
          }
          sub={
            successRate === null ? (
              "No closed orders yet — delivery success rate will appear here."
            ) : (
              <>
                <span className="font-bold" style={{ color: "#008B74" }}>{successRate}% Delivery Success</span>
                {" • "}
                <span className="font-bold text-rose-600">{failedCount} failed / returned</span>
                <br />
                {deliveredCount} delivered • Avg product value {formatBdt(avgOrder)}
              </>
            )
          }
        />

        <StatCard
          icon={<Box size={15} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Live Inventory"
          value={
            <>
              {activeStockUnits} <span className="text-[13px] font-bold text-gray-400">Units in Stock</span>
            </>
          }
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
              {d.products.length} products • {d.products.filter((p) => p.is_active).length} active •{" "}
              {d.products.filter((p) => !p.is_active).length} draft
            </>
          }
        />
      </section>

      {/* ===== Sales chart + store performance ===== */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 sm:p-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Sales Analytics</h2>
              <p className="mt-0.5 text-[12px] text-gray-500">Product revenue from real orders — last 14 days (delivery excluded)</p>
            </div>
            <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-extrabold text-[#F85606]">
              {formatBdt(monthSales)} this month
            </span>
          </div>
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
          ) : (
            <div className="mt-5">
              <div className="flex h-[140px] items-end gap-1.5 sm:gap-2">
                {days.map((day) => (
                  <div key={day.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <span className="text-[10px] font-bold text-gray-500">
                      {day.total > 0 ? formatBdt(day.total) : ""}
                    </span>
                    <div
                      className="w-full max-w-[28px] rounded-t-lg transition-all"
                      style={{
                        /* No minimum height for real sales: a ৳50 day must
                           render shorter than a ৳500 day. Zero days get
                           only a thin gray placeholder bar. */
                        height: day.total > 0 ? `${(day.total / maxDay) * 100}%` : "2%",
                        background:
                          day.total > 0 ? "linear-gradient(180deg,#F85606,#F51957)" : "#E5E7EB",
                      }}
                      title={`${day.label}: ${formatBdt(day.total)}`}
                    />
                    <span className="truncate text-[10px] font-semibold text-gray-400">{day.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Store Performance</h2>
          <p className="mt-0.5 text-[12px] text-gray-500">Computed from your real orders</p>
          <dl className="mt-4 space-y-3">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <dt className="text-[13px] font-semibold text-gray-600">Delivery success rate</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">
                {successRate === null ? "—" : `${successRate}%`}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <dt className="text-[13px] font-semibold text-gray-600">Average order value</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">
                {activeOrders.length === 0 ? "—" : formatBdt(avgOrder)}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <dt className="text-[13px] font-semibold text-gray-600">Repeat buyers</dt>
              <dd className="text-[14px] font-extrabold text-gray-900">{repeatBuyers}</dd>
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

      {/* ===== Recent orders + top sellers ===== */}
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
                <li key={o.id}>
                  <Link href={`/dashboard/orders?order=${o.id}`} className="flex items-center gap-3 py-3 transition hover:bg-gray-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={o.product_img} alt={o.product_title} className="h-11 w-11 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-[13px] font-bold text-gray-900">
                        <span className="truncate">#LB-{o.order_number} • {o.product_title}</span>
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-gray-400">
                        {o.customer_name} • {formatDate(o.created_at)} • {timeAgo(minutesSince(o.created_at))}
                      </p>
                    </div>
                    {/* COD = total_amount (delivery already included) — labelled
                        honestly: this page otherwise speaks product revenue. */}
                    <span className="shrink-0 text-[13px] font-extrabold text-gray-900">COD {formatBdt(o.total_amount)}</span>
                    <StatusPill status={o.order_status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Top Selling Products</h2>
          <p className="mt-0.5 text-[12px] text-gray-500">By product revenue from real orders (delivery excluded)</p>
          {topSellers.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-gray-50 px-3 py-5 text-center text-[12.5px] leading-relaxed text-gray-500" style={{ border: "1px dashed #D1D5DB" }}>
              No sales yet — your best sellers will rank here once orders come in.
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

      {/* ===== Quick actions ===== */}
      <Card className="p-4 sm:p-5">
        <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">Quick Actions</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Link href="/dashboard/products" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Package size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Add Product</span><span className="block text-[11px] text-gray-400">Free • 0 credits</span></span>
          </Link>
          <Link href="/dashboard/orders?filter=locked" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Lock size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Unlock Orders</span><span className="block text-[11px] text-gray-400">{d.lockedOrders.length} waiting</span></span>
          </Link>
          <Link href="/dashboard/customize" className="flex items-center gap-2.5 rounded-2xl border border-gray-200 px-3.5 py-3 transition hover:border-[#F85606] hover:bg-orange-50/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"><Eye size={17} /></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-900">Customize Store</span><span className="block text-[11px] text-gray-400">Themes & banners</span></span>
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
