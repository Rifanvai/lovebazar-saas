"use client";

/**
 * Love Bazar Seller Dashboard — Customers
 * Route: app/dashboard/customers/page.tsx
 *
 * Customers are derived from the vendor's own real orders (the provider
 * only loads this vendor's orders, so grouping them is already correctly
 * scoped — nothing else is fetched). One row per customer, grouped by
 * phone number. Locked orders (empty phone) share ONE "Unknown buyer"
 * row — one buyer with 2 locked orders never counts as 2 customers
 * (M2 / D4 option b); the bucket is never VIP and its order history
 * lists the locked orders without revealing any buyer.
 *
 * HONESTY / PRIVACY RULES (Md):
 * - Real data only: when there are no orders, an honest empty state.
 * - Total spent sums only DELIVERED orders (pending / unpaid COD orders
 *   never count as spending; cancelled / returned orders never count).
 * - A customer's full phone and address are shown only when the vendor
 *   has unlocked at least one of that customer's orders — locked
 *   customers stay masked, so this page never bypasses the 1-Credit
 *   order unlock. The full NAME is masked the same way: locked
 *   customers show the short name (e.g. "Rana M."), exactly as the
 *   Orders page does.
 * - VIP = 2+ orders, excluding cancelled / returned orders.
 */

import { useMemo, useState } from "react";
import {
  ChevronDown,
  Crown,
  MapPin,
  Phone,
  Search,
  ShoppingBag,
  Users,
} from "lucide-react";
import { maskPhone, useDashboard } from "../_lib/data";
import { formatBdt, formatDate, normalizePhone } from "../_lib/helpers";
import type { OrderRow } from "../_lib/types";
import {
  Card,
  EmptyState,
  PageHeader,
  StatCard,
  StatusPill,
  inputCls,
} from "../_lib/ui";

type Customer = {
  key: string;
  name: string;
  phone: string;
  phoneDigits: string;
  latestAddress: string;
  hasUnlockedOrder: boolean;
  /** M2 (D4 option b): true for the single "Unknown buyer" bucket that
   * groups ALL empty-phone (locked) orders — never a real customer,
   * never VIP, never searchable by name/phone. */
  isUnknownBucket: boolean;
  orders: OrderRow[];
  /** Orders that count (excludes cancelled / returned / test) — the
   * same set VIP and Total Spent are built from. */
  countableOrderCount: number;
  totalSpent: number;
  lastOrderAt: string;
  isVip: boolean;
};

/** "Rana Mahmud" -> "Rana M." — identical to the shortName on the Orders
 * page (app/dashboard/orders/page.tsx). Locked customers never show the
 * full name. */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "Customer";
  const lastInitial = parts[parts.length - 1][0] ?? "";
  return `${parts[0]} ${lastInitial.toUpperCase()}.`;
}

function groupCustomers(orders: OrderRow[]): Customer[] {
  const byPhone = new Map<string, OrderRow[]>();
  for (const order of orders) {
    /* Canonical phone digits — "+8801712…" and "01712…" are the same
     * buyer and must group into one customer, not two. */
    const digits = normalizePhone(order.customer_phone);
    /* M2 (D4 option b): an empty phone (locked order) is NOT a
     * customer — every locked order shares ONE "unknown" bucket, so
     * one buyer with 2 locked orders never counts as 2 customers and
     * 1 locked + 1 unlocked order never counts as 2 rows. */
    const key = digits || "unknown";
    const list = byPhone.get(key) ?? [];
    list.push(order);
    byPhone.set(key, list);
  }
  const customers: Customer[] = [];
  for (const [key, list] of byPhone) {
    const sorted = [...list].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const latest = sorted[0];
    // Orders that count towards VIP: cancelled / returned orders (and test
    // orders) are not repeat buying — same rule as deriveVipPhones.
    const countableOrders = sorted.filter(
      (o) =>
        !o.is_test &&
        o.order_status !== "cancelled" &&
        o.order_status !== "returned"
    );
    // Total spent: delivered orders only — pending / unpaid COD orders
    // have not been paid for yet, so they are not spending.
    const deliveredOrders = sorted.filter(
      (o) => !o.is_test && o.order_status === "delivered"
    );
    customers.push({
      key,
      /* The unknown bucket has no single buyer behind it, so it never
       * shows one locked order's name/phone — it is just "Unknown
       * buyer" with no phone. */
      name: key === "unknown" ? "Unknown buyer" : latest.customer_name,
      phone: key === "unknown" ? "" : latest.customer_phone,
      phoneDigits: key === "unknown" ? "" : key,
      latestAddress: latest.customer_address,
      hasUnlockedOrder: sorted.some((o) => o.is_unlocked),
      isUnknownBucket: key === "unknown",
      orders: sorted,
      countableOrderCount: countableOrders.length,
      totalSpent: deliveredOrders.reduce((s, o) => s + Math.max(0, o.total_amount - (o.delivery_charge ?? 0)), 0),
      lastOrderAt: latest.created_at,
      /* The bucket may mix several different buyers, so it can never
       * be VIP — VIP needs 2+ orders from ONE known customer. */
      isVip: key !== "unknown" && countableOrders.length >= 2,
    });
  }
  customers.sort(
    (a, b) =>
      new Date(b.lastOrderAt).getTime() - new Date(a.lastOrderAt).getTime()
  );
  return customers;
}

export default function CustomersPage() {
  const d = useDashboard();
  const [query, setQuery] = useState("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const customers = useMemo(
    () => groupCustomers(d.realOrders),
    [d.realOrders]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    const qDigits = q.replace(/\D/g, "");
    return customers.filter((c) => {
      if (c.isUnknownBucket) {
        /* The bucket has no name or phone to match — it matches the
           words "unknown" / "unknown buyer" only, never a real
           buyer's data. */
        return "unknown buyer".includes(q);
      }
      /* Locked customers show only the short name and the masked
       * phone, so search may only match what is displayed — matching
       * the full name / full phone would confirm unmasked data that
       * belongs behind the order unlock. */
      if (c.hasUnlockedOrder) {
        return (
          c.name.toLowerCase().includes(q) ||
          (qDigits.length > 0 && c.phoneDigits.includes(qDigits))
        );
      }
      const maskedDigits = maskPhone(c.phone).replace(/\D/g, "");
      return (
        shortName(c.name).toLowerCase().includes(q) ||
        (qDigits.length > 0 && maskedDigits.includes(qDigits))
      );
    });
  }, [customers, query]);

  const vipCount = customers.filter((c) => c.isVip).length;
  const totalSpent = customers.reduce((s, c) => s + c.totalSpent, 0);
  /* Total Customers = KNOWN unique customers only — the same number
     as the dashboard home card (splitCustomers().knownCount). The
     "Unknown buyer" bucket is a grouping of locked orders, not a
     customer, so it is NOT counted here (it used to add +1 and
     disagreed with the home card); it is explained in the sub-line
     and still appears as its own row below. */
  const unknownBucket = customers.find((c) => c.isUnknownBucket);
  const knownCount = customers.length - (unknownBucket ? 1 : 0);

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Customers"
        subtitle="Every customer who has ordered from your store — only your own customers appear here."
      />

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          icon={<Users size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Total Customers"
          value={knownCount}
          sub={
            unknownBucket
              ? `Known customers • plus ${unknownBucket.orders.length} locked order${unknownBucket.orders.length === 1 ? "" : "s"} from unknown buyers (row below)`
              : "Every known customer, from your orders"
          }
        />
        <StatCard
          icon={<Crown size={16} />}
          iconBg="#FEF3C7"
          iconColor="#B45309"
          label="VIP Customers"
          value={vipCount}
          sub="2+ orders, excluding cancelled & returned"
        />
        <StatCard
          icon={<ShoppingBag size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Total Spent"
          value={formatBdt(totalSpent)}
          sub="Delivered orders only"
        />
      </div>

      {/* Search */}
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by customer name or phone…"
          aria-label="Search customers by name or phone"
          className={`${inputCls} bg-white pl-10 pr-9`}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-gray-400 transition hover:text-gray-600"
          >
            Clear
          </button>
        )}
      </div>

      {/* Customer list */}
      {d.realOrders.length === 0 ? (
        <EmptyState
          icon={<Users size={28} />}
          title="No customers yet"
          body="No customers yet — customers appear here after their first order."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={28} />}
          title="No matching customers"
          body="No customer matches that name or phone number. Try a different search."
          action={
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
            >
              Clear Search
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((customer) => {
            const expanded = expandedKey === customer.key;
            const displayName = customer.isUnknownBucket
              ? "Unknown buyer"
              : customer.hasUnlockedOrder
                ? customer.name
                : shortName(customer.name);
            const displayPhone = customer.isUnknownBucket
              ? "Phone hidden until unlock"
              : customer.hasUnlockedOrder
                ? customer.phone
                : maskPhone(customer.phone);
            return (
              <Card
                key={customer.key}
                className="overflow-hidden transition hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedKey(expanded ? null : customer.key)
                  }
                  aria-expanded={expanded}
                  className="flex w-full items-center gap-3 p-4 text-left sm:p-5"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FFF1E6] text-[15px] font-extrabold text-[#F85606]">
                    {displayName.trim().charAt(0).toUpperCase() || "C"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-extrabold text-gray-900">
                        {displayName}
                      </span>
                      {customer.isVip && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">
                          <Crown size={11} /> VIP
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <Phone size={13} className="text-gray-400" />
                        {displayPhone}
                      </span>
                      <span aria-hidden="true" className="text-gray-300">•</span>
                      {/* The count must match the Order history list
                          below it, so it counts ALL of the customer's
                          orders (cancelled/returned included). VIP and
                          Total Spent use the smaller countable set —
                          when the two differ, say so instead of letting
                          the numbers look wrong. */}
                      <span>
                        {customer.orders.length}{" "}
                        {customer.orders.length === 1 ? "order" : "orders"}
                        {customer.countableOrderCount !== customer.orders.length &&
                          ` (${customer.orders.length - customer.countableOrderCount} cancelled/returned, not counted for VIP)`}
                      </span>
                      <span aria-hidden="true" className="text-gray-300">•</span>
                      <span className="font-bold text-gray-700">
                        {formatBdt(customer.totalSpent)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-gray-400">
                      Last order: {formatDate(customer.lastOrderAt)}
                    </span>
                  </span>
                  <ChevronDown
                    size={18}
                    className={`shrink-0 text-gray-400 transition-transform ${
                      expanded ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {expanded && (
                  <div className="border-t border-gray-100 px-4 py-3 sm:px-5">
                    <p className="flex items-start gap-1.5 text-[12.5px] leading-relaxed text-gray-500">
                      <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400" />
                      {customer.isUnknownBucket ? (
                        <span>
                          Addresses hidden — unlock an order to see that
                          buyer&apos;s full address.
                        </span>
                      ) : customer.hasUnlockedOrder ? (
                        customer.latestAddress || "No address saved"
                      ) : (
                        <span>
                          Address hidden — unlock one of this
                          customer&apos;s orders to see their full address.
                        </span>
                      )}
                    </p>

                    <p className="mb-2 mt-4 text-[12px] font-bold uppercase tracking-wide text-gray-400">
                      Order history ({customer.orders.length})
                    </p>
                    <ul className="space-y-2">
                      {customer.orders.map((order) => (
                        <li
                          key={order.id}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-gray-50 px-3 py-2.5"
                        >
                          <span className="text-[13px] font-extrabold text-gray-900">
                            #LB-{order.order_number}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[12.5px] text-gray-600">
                            {order.product_title}
                            {order.quantity > 1 && (
                              <span className="text-gray-400">
                                {" "}
                                × {order.quantity}
                              </span>
                            )}
                          </span>
                          <StatusPill status={order.order_status} />
                          <span className="text-[13px] font-extrabold text-gray-900">
                            {formatBdt(order.total_amount)}
                          </span>
                          <span className="w-full text-[11.5px] text-gray-400 sm:w-auto">
                            {formatDate(order.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
