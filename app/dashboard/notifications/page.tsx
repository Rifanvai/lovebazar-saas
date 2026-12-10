"use client";

/**
 * Love Bazar Seller Dashboard — Notifications
 * Route: app/dashboard/notifications/page.tsx
 *
 * Notifications are DERIVED from real provider data — no new table, no
 * invented events:
 *  - locked (new) orders        -> "New order #LB-x"
 *  - low-stock products         -> "Low stock: {title} ({n} left)"
 *  - delivered orders           -> "Order #LB-x delivered"
 *  - credits < 5                -> low-credits payment reminder
 *
 * Read/unread state is session-only (a useState set). Clicking an item
 * marks it read and navigates: orders -> /dashboard/orders, stock ->
 * /dashboard/inventory, payment -> the recharge modal.
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CircleDollarSign,
  Package,
  PackageCheck,
  ShoppingCart,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import { BtnOutline, Card, EmptyState, PageHeader } from "../_lib/ui";
import { formatBdt, timeAgo } from "../_lib/helpers";
import { cn } from "../../../lib/utils/cn";

type NotifType = "order" | "stock" | "payment";

type NotifItem = {
  id: string;
  type: NotifType;
  title: string;
  body: string;
  minutesAgo: number;
  target: "orders" | "inventory" | "recharge";
};

type FilterKey = "all" | "unread" | "order" | "stock" | "payment";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "order", label: "Orders" },
  { key: "stock", label: "Stock" },
  { key: "payment", label: "Payments" },
];

export default function NotificationsPage() {
  const d = useDashboard();
  const router = useRouter();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());

  const items = useMemo<NotifItem[]>(() => {
    const list: NotifItem[] = [];

    for (const o of d.lockedOrders) {
      list.push({
        id: `order-new-${o.id}`,
        type: "order",
        title: `New order #LB-${o.order_number} — ${formatBdt(o.total_amount)}`,
        body: `${o.customer_name} ordered ${o.product_title}. Unlock it to see the customer details.`,
        minutesAgo: o.minutes_ago,
        target: "orders",
      });
    }

    for (const o of d.realOrders.filter((o) => o.order_status === "delivered")) {
      list.push({
        id: `order-delivered-${o.id}`,
        type: "order",
        title: `Order #LB-${o.order_number} delivered`,
        body: `${o.product_title} reached ${o.customer_name}.`,
        minutesAgo: o.minutes_ago,
        target: "orders",
      });
    }

    for (const p of d.lowStockProducts) {
      list.push({
        id: `stock-${p.id}`,
        type: "stock",
        title: `Low stock: ${p.title} (${p.stock_quantity} left)`,
        body: "Restock soon so this product stays available for customers.",
        minutesAgo: 0,
        target: "inventory",
      });
    }

    if (d.credits < 5) {
      list.push({
        id: "payment-low-credits",
        type: "payment",
        title: `Low credits — you have ${d.credits} credits left. Recharge to keep unlocking orders.`,
        body: "1 Credit = ৳5 per order unlock. Recharge before your next order arrives.",
        minutesAgo: 0,
        target: "recharge",
      });
    }

    // Most recent first.
    return list.sort((a, b) => a.minutesAgo - b.minutesAgo);
  }, [d.lockedOrders, d.realOrders, d.lowStockProducts, d.credits]);

  const unreadCount = items.filter((i) => !readIds.has(i.id)).length;

  const visible = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "unread") return items.filter((i) => !readIds.has(i.id));
    return items.filter((i) => i.type === filter);
  }, [items, filter, readIds]);

  const markAllRead = () => setReadIds(new Set(items.map((i) => i.id)));

  const openItem = (item: NotifItem) => {
    setReadIds((prev) => new Set(prev).add(item.id));
    if (item.target === "orders") router.push("/dashboard/orders");
    else if (item.target === "inventory") router.push("/dashboard/inventory");
    else d.recharge.setOpen(true);
  };

  const iconFor = (item: NotifItem) => {
    if (item.type === "stock")
      return { icon: <Package size={18} />, bg: "#FFF7ED", fg: "#D97706" };
    if (item.type === "payment")
      return { icon: <CircleDollarSign size={18} />, bg: "#FEF2F2", fg: "#DC2626" };
    if (item.id.startsWith("order-delivered-"))
      return { icon: <PackageCheck size={18} />, bg: "#E6F7F3", fg: "#008B74" };
    return { icon: <ShoppingCart size={18} />, bg: "#FFF1E6", fg: "#F85606" };
  };

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Notifications"
        subtitle="New orders, low stock and credit reminders — everything that needs your attention."
        actions={
          items.length > 0 && unreadCount > 0 ? (
            <BtnOutline onClick={markAllRead}>
              <CheckCheck size={15} /> Mark all read
            </BtnOutline>
          ) : undefined
        }
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell size={26} />}
          title="You're all caught up"
          body="You're all caught up — no notifications."
        />
      ) : (
        <>
          {/* Filter tabs */}
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => {
              const count =
                f.key === "all"
                  ? items.length
                  : f.key === "unread"
                    ? unreadCount
                    : items.filter((i) => i.type === f.key).length;
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-bold transition active:scale-[0.98]",
                    active
                      ? "bg-[#0A1B3D] text-white shadow-sm"
                      : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                  )}
                >
                  {f.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10.5px] font-extrabold leading-none",
                      active ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<Bell size={26} />}
              title="Nothing in this view"
              body={
                filter === "unread"
                  ? "No unread notifications — everything here is already read."
                  : "No notifications of this type right now."
              }
            />
          ) : (
            <Card className="divide-y divide-gray-100 overflow-hidden">
              {visible.map((item) => {
                const isRead = readIds.has(item.id);
                const visual = iconFor(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openItem(item)}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-gray-50 sm:px-5",
                      !isRead && "bg-orange-50/50"
                    )}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: visual.bg, color: visual.fg }}
                    >
                      {visual.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span
                          className={cn(
                            "text-[13.5px] leading-snug",
                            isRead ? "font-semibold text-gray-700" : "font-extrabold text-gray-900"
                          )}
                        >
                          {item.title}
                        </span>
                        {!isRead && (
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#F85606]" />
                        )}
                      </span>
                      <span className="mt-0.5 block text-[12.5px] leading-relaxed text-gray-500">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[11px] font-bold text-gray-400">
                        {timeAgo(item.minutesAgo)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </Card>
          )}

          {d.credits < 5 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] leading-relaxed text-red-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>
                Your credit balance is low. Recharge now so you can keep
                unlocking new orders as they arrive.
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
