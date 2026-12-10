"use client";

/**
 * Love Bazar Seller Dashboard — Customers
 * Route: app/dashboard/customers/page.tsx
 *
 * Customers are derived from the vendor's own real orders (the provider
 * only loads this vendor's orders, so grouping them is already correctly
 * scoped — nothing else is fetched). One row per customer, grouped by
 * phone number.
 *
 * HONESTY / PRIVACY RULES (Md):
 * - Real data only: when there are no orders, an honest empty state.
 * - Total spent sums only active orders (cancelled / returned orders
 *   never count as spending).
 * - A customer's full phone and address are shown only when the vendor
 *   has unlocked at least one of that customer's orders — locked
 *   customers stay masked, so this page never bypasses the 1-Credit
 *   order unlock.
 * - VIP = 2+ orders.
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
import { formatBdt, formatDate } from "../_lib/helpers";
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
  orders: OrderRow[];
  totalSpent: number;
  lastOrderAt: string;
  isVip: boolean;
};

const ACTIVE_STATUSES: OrderRow["order_status"][] = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
];

function groupCustomers(orders: OrderRow[]): Customer[] {
  const byPhone = new Map<string, OrderRow[]>();
  for (const order of orders) {
    const digits = order.customer_phone.replace(/\D/g, "");
    const key = digits || `no-phone-${order.id}`;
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
    const activeOrders = sorted.filter((o) =>
      ACTIVE_STATUSES.includes(o.order_status)
    );
    customers.push({
      key,
      name: latest.customer_name,
      phone: latest.customer_phone,
      phoneDigits: key,
      latestAddress: latest.customer_address,
      hasUnlockedOrder: sorted.some((o) => o.is_unlocked),
      orders: sorted,
      totalSpent: activeOrders.reduce((s, o) => s + o.total_amount, 0),
      lastOrderAt: latest.created_at,
      isVip: sorted.length >= 2,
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
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (qDigits.length > 0 && c.phoneDigits.includes(qDigits))
    );
  }, [customers, query]);

  const vipCount = customers.filter((c) => c.isVip).length;
  const totalSpent = customers.reduce((s, c) => s + c.totalSpent, 0);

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
          value={customers.length}
          sub="From your orders"
        />
        <StatCard
          icon={<Crown size={16} />}
          iconBg="#FEF3C7"
          iconColor="#B45309"
          label="VIP Customers"
          value={vipCount}
          sub="2 or more orders"
        />
        <StatCard
          icon={<ShoppingBag size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Total Spent"
          value={formatBdt(totalSpent)}
          sub="Active orders only"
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
            const displayPhone = customer.hasUnlockedOrder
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
                    {customer.name.trim().charAt(0).toUpperCase() || "C"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-extrabold text-gray-900">
                        {customer.name}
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
                      <span>
                        {customer.orders.length}{" "}
                        {customer.orders.length === 1 ? "order" : "orders"}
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
                      {customer.hasUnlockedOrder ? (
                        customer.latestAddress || "No address saved"
                      ) : (
                        <span>
                          Address hidden — unlock one of this
                          customer&apos;s orders to see their full address.
                        </span>
                      )}
                    </p>

                    <p className="mb-2 mt-4 text-[12px] font-bold uppercase tracking-wide text-gray-400">
                      Order history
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
