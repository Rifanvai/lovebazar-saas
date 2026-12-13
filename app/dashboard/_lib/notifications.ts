/**
 * Love Bazar Seller Dashboard — shared notification helpers.
 *
 * Single source of truth for notifications, used by BOTH the
 * notifications page and the header bell in layout.tsx so the badge,
 * the dropdown and the page can never disagree.
 *
 * Notifications are DERIVED from real provider data — no new table, no
 * invented events:
 *  - locked (new) orders        -> "New order #LB-x" (or "still locked"
 *                                  once the order is 24h+ old)
 *  - delivered orders           -> "Order #LB-x delivered"
 *  - cancelled / returned orders -> "Order #LB-x cancelled" / "returned"
 *  - low-stock products         -> "Low stock: {title} ({n} left)"
 *                                  (active products, 1–5 units only)
 *  - out-of-stock products       -> "Out of stock: {title}"
 *                                  (active products, 0 units only)
 *  - credits < 5                -> low-credits payment reminder
 *
 * Read state is persisted in localStorage ('lb-notif-read', JSON array,
 * capped at 200 ids) — it survives a refresh. Item ids are stable across
 * reloads so a read item stays read.
 *
 * Low-stock / low-credits items have NO real time: their minutesAgo is
 * null (never 0), so they never claim "Just now" and always sort after
 * real orders.
 */

import type { DashboardContextValue } from "./data";
import type { ProductRow } from "./types";
import { formatBdt } from "./helpers";

export const NOTIF_PREFS_KEY = "lb-notif-prefs";
export const NOTIF_READ_KEY = "lb-notif-read";
export const MAX_READ_IDS = 200;
/** Most notifications ever rendered on the page at once. */
export const MAX_NOTIFICATIONS_SHOWN = 50;
/** A locked order stops being called "New" after 24 hours (1440 min). */
export const NEW_ORDER_MAX_MINUTES = 1440;

export type NotifType = "order" | "stock" | "payment";

export type NotifItem = {
  id: string;
  type: NotifType;
  title: string;
  body: string;
  /** Minutes since the event, or null when the item has no real time
   *  (low stock / low credits are ongoing conditions, not events). */
  minutesAgo: number | null;
  target: "orders" | "inventory" | "recharge";
};

export type NotifPrefs = { newOrder: boolean; payment: boolean; stock: boolean };

export const DEFAULT_NOTIF_PREFS: NotifPrefs = {
  newOrder: true,
  payment: true,
  stock: true,
};

/** The provider fields notifications are derived from.
 * outOfStockProducts is optional so this builder also compiles (and
 * stays correct) before the provider lands it: when it is absent,
 * out-of-stock items are derived from lowStockProducts rows with
 * stock 0 instead. */
export type NotificationSource = Pick<
  DashboardContextValue,
  "lockedOrders" | "realOrders" | "lowStockProducts" | "credits"
> & { outOfStockProducts?: ProductRow[] };

/**
 * Build the notification list from real provider data.
 * Real orders (with a real minutesAgo) sort first, most recent first;
 * ongoing low-stock / low-credits items sort last.
 */
export function buildNotifications(d: NotificationSource): NotifItem[] {
  const list: NotifItem[] = [];

  for (const o of d.lockedOrders) {
    // A locked order that was already cancelled/returned is not "new" —
    // it gets its own cancelled/returned item below instead.
    if (o.order_status === "cancelled" || o.order_status === "returned") continue;
    const isNew = o.minutes_ago < NEW_ORDER_MAX_MINUTES;
    list.push({
      id: `order-new-${o.id}`,
      type: "order",
      title: isNew
        ? `New order #LB-${o.order_number} — ${formatBdt(o.total_amount)}`
        : `Order #LB-${o.order_number} — still locked`,
      body: `${o.customer_name} ordered ${o.product_title}. Unlock it to see the customer details.`,
      minutesAgo: o.minutes_ago,
      target: "orders",
    });
  }

  for (const o of d.realOrders) {
    if (["confirmed","processing","ready_to_ship","shipped"].includes(o.order_status)) {
      list.push({
        id: `order-${o.order_status}-${o.id}`,
        type: "order",
        title: `Order #LB-${o.order_number} ${o.order_status.replace(/_/g, " ")}`,
        body: `${o.product_title} for ${o.customer_name}.`,
        minutesAgo: o.minutes_ago,
        target: "orders",
      });
    } else if (o.order_status === "delivered") {
      list.push({
        id: `order-delivered-${o.id}`,
        type: "order",
        title: `Order #LB-${o.order_number} delivered`,
        body: `${o.product_title} reached ${o.customer_name}.`,
        minutesAgo: o.minutes_ago,
        target: "orders",
      });
    } else if (o.order_status === "cancelled" || o.order_status === "returned") {
      list.push({
        id: `order-${o.order_status}-${o.id}`,
        type: "order",
        title:
          o.order_status === "cancelled"
            ? `Order #LB-${o.order_number} cancelled`
            : `Order #LB-${o.order_number} returned`,
        body: `${o.product_title} for ${o.customer_name} was ${o.order_status}.`,
        minutesAgo: o.minutes_ago,
        target: "orders",
      });
    }
  }

  /* Low stock: ACTIVE products with 1–5 units only. Hidden products
   * never produce a notification — the provider's lowStockProducts is
   * active-only, and the filter below also guards it, so a stale or
   * wider provider list cannot leak a hidden product in. */
  for (const p of d.lowStockProducts) {
    if (p.is_active === false) continue;
    if (p.stock_quantity <= 0 || p.stock_quantity > 5) continue;
    list.push({
      id: `stock-${p.id}`,
      type: "stock",
      title: `Low stock: ${p.title} (${p.stock_quantity} left)`,
      body: "Restock soon so this product stays available for customers.",
      minutesAgo: null,
      target: "inventory",
    });
  }

  /* Out of stock: ACTIVE products with 0 units. Uses the provider's
   * outOfStockProducts when present; otherwise derives it from any
   * 0-stock rows in lowStockProducts (the pre-landing shape). */
  const outOfStock =
    d.outOfStockProducts ??
    d.lowStockProducts.filter((p) => p.stock_quantity === 0);
  for (const p of outOfStock) {
    if (p.is_active === false) continue;
    if (p.stock_quantity !== 0) continue;
    list.push({
      id: `stock-out-${p.id}`,
      type: "stock",
      title: `Out of stock: ${p.title}`,
      body: "This product is out of stock — customers cannot buy it until you restock.",
      minutesAgo: null,
      target: "inventory",
    });
  }

  if (d.credits < 5) {
    list.push({
      id: "payment-low-credits",
      type: "payment",
      title: `Low credits — you have ${d.credits} credits left. Recharge to keep unlocking orders.`,
      body: "1 Credit = ৳5 per order unlock. Recharge before your next order arrives.",
      minutesAgo: null,
      target: "recharge",
    });
  }

  // Real orders first (most recent first), ongoing items last.
  return list.sort((a, b) => {
    if (a.minutesAgo === null && b.minutesAgo === null) return 0;
    if (a.minutesAgo === null) return 1;
    if (b.minutesAgo === null) return -1;
    return a.minutesAgo - b.minutesAgo;
  });
}

/** Hide items whose type the vendor turned off in Settings. */
export function applyNotifPrefs(items: NotifItem[], prefs: NotifPrefs): NotifItem[] {
  return items.filter((i) => {
    if (i.type === "order") return prefs.newOrder;
    if (i.type === "payment") return prefs.payment;
    return prefs.stock;
  });
}

/** Read the Settings notification toggles (localStorage 'lb-notif-prefs'). */
export function readNotifPrefs(): NotifPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_NOTIF_PREFS };
  try {
    const raw = window.localStorage.getItem(NOTIF_PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIF_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotifPrefs>;
    return {
      newOrder: parsed.newOrder !== false,
      payment: parsed.payment !== false,
      stock: parsed.stock !== false,
    };
  } catch {
    /* corrupted prefs — fall back to showing everything */
    return { ...DEFAULT_NOTIF_PREFS };
  }
}

/** Load the persisted read ids (localStorage 'lb-notif-read'). */
export function loadReadIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(NOTIF_READ_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

/** Persist read ids, capped at the 200 most recently added. */
export function saveReadIds(ids: ReadonlySet<string> | string[]): void {
  if (typeof window === "undefined") return;
  try {
    const arr = Array.from(ids).slice(-MAX_READ_IDS);
    window.localStorage.setItem(NOTIF_READ_KEY, JSON.stringify(arr));
  } catch {
    /* storage unavailable — read state is not persisted */
  }
}

/** How many items the vendor has not read yet. */
export function unreadCount(items: NotifItem[], readIds: ReadonlySet<string>): number {
  return items.filter((i) => !readIds.has(i.id)).length;
}
