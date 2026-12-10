"use client";

/**
 * Love Bazar Seller Dashboard — Notifications
 * Route: app/dashboard/notifications/page.tsx
 *
 * Notifications are DERIVED from real provider data via the shared
 * helpers in ../_lib/notifications (no new table, no invented events):
 *  - locked (new) orders        -> "New order #LB-x" (< 24h old) or
 *                                  "Order #LB-x — still locked" (24h+)
 *  - delivered orders           -> "Order #LB-x delivered"
 *  - cancelled / returned orders -> "Order #LB-x cancelled" / "returned"
 *  - low-stock products         -> "Low stock: {title} ({n} left)"
 *  - credits < 5                -> low-credits payment reminder
 *
 * Read state PERSISTS in localStorage ('lb-notif-read') — refresh no
 * longer marks everything unread, and "Mark all read" sticks.
 * The Settings notification toggles are honoured here: order / payment /
 * stock items are hidden when the matching toggle is off (prefs are
 * re-read on mount and whenever the page gains focus). The list is
 * capped at the 50 most recent items. Low-stock / low-credits items
 * have no real time, so they show "Ongoing" — never "Just now".
 */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CircleDollarSign,
  Package,
  PackageCheck,
  ShoppingCart,
  XCircle,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import { BtnOutline, Card, EmptyState, PageHeader } from "../_lib/ui";
import { timeAgo } from "../_lib/helpers";
import {
  applyNotifPrefs,
  buildNotifications,
  loadReadIds,
  MAX_NOTIFICATIONS_SHOWN,
  readNotifPrefs,
  saveReadIds,
  unreadCount as countUnread,
  type NotifItem,
  type NotifPrefs,
} from "../_lib/notifications";
import { cn } from "../../../lib/utils/cn";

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
  const [readLoaded, setReadLoaded] = useState(false);
  const [prefs, setPrefs] = useState<NotifPrefs>(() => readNotifPrefs());

  // Load persisted read state once on mount; re-read the Settings
  // toggles on mount and whenever the page gains focus (so a toggle
  // changed in Settings applies the next time this page loads).
  useEffect(() => {
    setReadIds(loadReadIds());
    setReadLoaded(true);
    const refreshPrefs = () => setPrefs(readNotifPrefs());
    refreshPrefs();
    window.addEventListener("focus", refreshPrefs);
    return () => window.removeEventListener("focus", refreshPrefs);
  }, []);

  // Persist read state on every change (but not before the stored
  // state has loaded, or the first render would wipe it).
  useEffect(() => {
    if (!readLoaded) return;
    saveReadIds(readIds);
  }, [readIds, readLoaded]);

  const items = useMemo<NotifItem[]>(() => {
    const all = buildNotifications(d);
    return applyNotifPrefs(all, prefs);
  }, [d, prefs]);

  /* The FULL unfiltered list — used for "Mark all read" (so a
   * prefs-hidden item cannot resurrect as unread when its toggle is
   * turned back on) and for telling a truly empty inbox apart from
   * one hidden by the Settings toggles. */
  const allItems = useMemo<NotifItem[]>(() => buildNotifications(d), [d]);
  const prefsHideEverything = items.length === 0 && allItems.length > 0;

  const unreadCount = countUnread(items, readIds);

  const visible = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "unread") return items.filter((i) => !readIds.has(i.id));
    return items.filter((i) => i.type === filter);
  }, [items, filter, readIds]);

  // Cap the rendered list at the 50 most recent items.
  const capped = visible.slice(0, MAX_NOTIFICATIONS_SHOWN);
  const isCapped = visible.length > MAX_NOTIFICATIONS_SHOWN;

  /* The header bell only refreshes on mount/focus, so every save of
   * read-ids dispatches 'lb-notif-changed' for the layout listener. */
  const dispatchNotifChanged = () => {
    window.dispatchEvent(new CustomEvent("lb-notif-changed"));
  };

  const markAllRead = () => {
    /* Mark ALL notification ids — from the full unfiltered list, not
     * just the prefs-filtered ones — so re-enabling a toggle cannot
     * resurrect items as unread. */
    setReadIds(new Set(allItems.map((i) => i.id)));
    dispatchNotifChanged();
  };

  const openItem = (item: NotifItem) => {
    setReadIds((prev) => new Set(prev).add(item.id));
    dispatchNotifChanged();
    if (item.target === "orders") router.push("/dashboard/orders");
    else if (item.target === "inventory") router.push("/dashboard/inventory");
    else d.recharge.setOpen(true);
  };

  const iconFor = (item: NotifItem) => {
    if (item.type === "stock")
      return { icon: <Package size={18} />, bg: "#FFF7ED", fg: "#D97706" };
    if (item.type === "payment")
      return { icon: <CircleDollarSign size={18} />, bg: "#FEF2F2", fg: "#DC2626" };
    if (item.id.startsWith("order-cancelled-") || item.id.startsWith("order-returned-"))
      return { icon: <XCircle size={18} />, bg: "#FEF2F2", fg: "#DC2626" };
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
        prefsHideEverything ? (
          <EmptyState
            icon={<Bell size={26} />}
            title="Notifications are turned off"
            body="You have notifications, but every notification type is turned off in Settings — nothing is shown here until you turn one back on."
            action={
              <a
                href="/dashboard/settings"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#D94804] active:scale-[0.98]"
              >
                Open Notification Settings
              </a>
            }
          />
        ) : (
          <EmptyState
            icon={<Bell size={26} />}
            title="You're all caught up"
            body="You're all caught up — no notifications."
          />
        )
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

          {isCapped && (
            <p className="text-[12px] font-bold text-gray-500">
              Showing the {MAX_NOTIFICATIONS_SHOWN} most recent notifications.
            </p>
          )}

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
              {capped.map((item) => {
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
                        {item.minutesAgo === null ? "Ongoing" : timeAgo(item.minutesAgo)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </Card>
          )}

          {prefs.payment && d.credits < 5 && (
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
