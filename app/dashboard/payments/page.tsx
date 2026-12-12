"use client";
import { ListSkeleton } from "@/components/skeleton";

/**
 * Love Bazar SaaS — Payments & Earnings
 * Route: app/dashboard/payments/page.tsx
 *
 * REAL DATA ONLY. Every figure comes from the vendor's real orders and
 * real ledger rows — nothing is seeded or invented.
 *
 * - Gross Revenue: product-only sales (total_amount minus delivery
 *   charge) over CONFIRMED + SHIPPED + DELIVERED orders. Pending orders
 *   and delivery charges are excluded.
 * - Platform Fees: ৳0 — Love Bazar charges 0% commission.
 * - Available Earnings: sum of DELIVERED orders.
 * - Pending Earnings: sum of CONFIRMED + SHIPPED orders.
 * - Transaction History reads the real credit_transactions ledger
 *   (migration 0001): signup bonus, recharges and order unlocks.
 * - Cancelled COD orders are not refunds — no payment was collected
 *   on them, so they never appear here as refunds. Cancelled and
 *   returned orders are listed on the Orders page.
 *
 * HOW THE SELLER GETS PAID — money goes DIRECTLY to the seller.
 * Love Bazar never holds any seller money, so there is no withdrawal
 * system at all: no withdrawable balance, no withdrawal requests, no
 * payout queue. COD cash is handed to the seller by the courier, and
 * bKash / Nagad payments go straight to the seller's own number
 * (the numbers saved in Settings → Payment Details). Credits are a
 * separate platform thing (1 Credit = ৳5 per order unlock) and have
 * nothing to do with earnings.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Banknote,
  CircleDollarSign,
  Clock,
  Coins,
  CreditCard,
  Receipt,
  Wallet,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
} from "../_lib/ui";
import { CREDIT_PRICE_BDT, RECHARGE_PACKAGES } from "../_lib/types";
import { formatBdt, formatDate, productRevenue } from "../_lib/helpers";

/* ------------------------------------------------------------------ */
/* Row types (match the Supabase schema)                               */
/* ------------------------------------------------------------------ */

type CreditTxRow = {
  id: string;
  amount: number;
  transaction_type: "signup_bonus" | "recharge" | "order_unlock" | "adjustment" | "referral_bonus";
  payment_method: string;
  sender_number: string | null;
  trx_id: string | null;
  status: string;
  created_at: string;
};

const TX_TYPE_LABEL: Record<CreditTxRow["transaction_type"], string> = {
  signup_bonus: "Signup Bonus",
  recharge: "Credit Recharge",
  order_unlock: "Order Unlock",
  adjustment: "Manual Adjustment",
  referral_bonus: "Referral Bonus",
};

function TxStatusPill({ status }: { status: string }) {
  const map: Record<string, { bg: string; fg: string }> = {
    pending: { bg: "#FFF7ED", fg: "#D97706" },
    approved: { bg: "#E6F7F3", fg: "#008B74" },
    completed: { bg: "#E6F7F3", fg: "#008B74" },
    rejected: { bg: "#FEF2F2", fg: "#DC2626" },
  };
  const s = map[status] ?? { bg: "#F3F4F6", fg: "#6B7280" };
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {status}
    </span>
  );
}

export default function PaymentsPage() {
  const d = useDashboard();
  const vendor = d.vendor;

  const [txRows, setTxRows] = useState<CreditTxRow[]>([]);
  const [txReady, setTxReady] = useState(false);

  /* ---------------- Earnings from real orders ---------------- */
  /** Gross Revenue: product-only sales over confirmed + shipped + delivered. */
  const revenueOrders = useMemo(
    () =>
      d.realOrders.filter(
        (o) =>
          o.order_status === "confirmed" ||
          o.order_status === "shipped" ||
          o.order_status === "delivered"
      ),
    [d.realOrders]
  );
  const grossRevenue = useMemo(() => productRevenue(revenueOrders), [revenueOrders]);
  /* Available / Pending Earnings are PRODUCT revenue (total_amount
   * minus delivery charge) — the same productAmount helper Gross
   * Revenue uses. Delivery is a courier cost, not store revenue. */
  const availableEarnings = useMemo(
    () =>
      productRevenue(
        d.realOrders.filter((o) => o.order_status === "delivered")
      ),
    [d.realOrders]
  );
  const pendingEarnings = useMemo(
    () =>
      productRevenue(
        d.realOrders.filter(
          (o) => o.order_status === "confirmed" || o.order_status === "shipped"
        )
      ),
    [d.realOrders]
  );
  useEffect(() => {
    if (!vendor) return;
    let cancelled = false;
    (async () => {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("credit_transactions")
        .select("*")
        .eq("vendor_id", vendor.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (cancelled) return;
      if (!error && data) {
        setTxReady(true);
        setTxRows(
          (data as Array<Record<string, unknown>>).map((t) => ({
            id: String(t.id),
            amount: Number(t.amount ?? 0),
            transaction_type:
              (t.transaction_type as CreditTxRow["transaction_type"]) ?? "recharge",
            payment_method: String(t.payment_method ?? ""),
            sender_number: (t.sender_number as string | null) ?? null,
            trx_id: (t.trx_id as string | null) ?? null,
            status: String(t.status ?? "pending"),
            created_at: String(t.created_at ?? ""),
          }))
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendor]);

  const walletPackages = RECHARGE_PACKAGES.filter((p) => p.id !== "trial");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments & Earnings"
        subtitle="Your real earnings and credit wallet — every figure comes from your actual orders and ledger."
      />

      {/* ===== Earnings stat cards ===== */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={<Banknote size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Gross Revenue"
          value={formatBdt(grossRevenue)}
          sub={`${revenueOrders.length} confirmed / shipped / delivered order${revenueOrders.length === 1 ? "" : "s"} — product sales only, delivery charges and pending orders excluded`}
        />
        <StatCard
          icon={<CircleDollarSign size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Platform Fees"
          value={formatBdt(0)}
          sub="0% commission — Love Bazar takes nothing from your sales"
        />
        <StatCard
          icon={<Wallet size={16} />}
          iconBg="#EDE9FE"
          iconColor="#7C3AED"
          label="Available Earnings"
          value={formatBdt(availableEarnings)}
          sub="From delivered orders — product revenue only, delivery charges excluded — this money comes directly to you"
        />
        <StatCard
          icon={<Clock size={16} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Pending Earnings"
          value={formatBdt(pendingEarnings)}
          sub="Confirmed + shipped orders — product revenue only, delivery charges excluded — available once delivered"
        />
      </section>

      {/* ===== How you get paid — money goes directly to the seller ===== */}
      <Card className="p-4 sm:p-5">
        <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
          টাকা সরাসরি আপনার কাছে যায়
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-gray-600">
          Love Bazar আপনার কোনো টাকা ধরে রাখে না — তাই টাকা তোলার (withdrawal) কোনো
          ব্যবস্থা নেই। COD অর্ডারের টাকা কুরিয়ার সরাসরি আপনার হাতে দেবে, আর
          bKash / Nagad-এ কাস্টমার সরাসরি আপনার নম্বরে পাঠাবে — যে নম্বর আপনি
          Settings → Payment Details-এ সেভ করেছেন। উপরের আয়ের হিসাব শুধু
          তথ্যের জন্য — টাকা আলাদা করে তুলতে হয় না।
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-gray-600">
          Money goes directly to you — Love Bazar never holds your money, so
          there is no withdrawal. COD cash comes from the courier, and
          bKash / Nagad goes straight to your own number saved in
          Settings → Payment Details.
        </p>
      </Card>

      {/* ===== Credit wallet ===== */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
              <Coins size={20} />
            </span>
            <div>
              <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
                Credit Wallet
              </h2>
              <p className="mt-0.5 text-[12px] text-gray-500">
                1 Credit = ৳5 • Unlocking one order costs 1 Credit • 25 free credits on signup
              </p>
            </div>
          </div>
          <BtnPrimary onClick={() => d.recharge.setOpen(true)}>
            <CreditCard size={15} /> Recharge Credits
          </BtnPrimary>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-gray-50 px-4 py-3.5">
            <p className="text-[12px] font-bold text-gray-500">Current Balance</p>
            <p className="mt-1 text-[22px] font-extrabold leading-none text-gray-900">
              {d.credits} Credits
            </p>
            <p className="mt-1.5 text-[12px] text-gray-500">
              Worth {formatBdt(d.credits * CREDIT_PRICE_BDT)} • {d.credits} order unlock
              {d.credits === 1 ? "" : "s"}
            </p>
          </div>
          <div className="rounded-2xl bg-gray-50 px-4 py-3.5 sm:col-span-2">
            <p className="text-[12px] font-bold text-gray-500">Recharge Packages</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {walletPackages.map((pkg) => (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => {
                    d.recharge.setPkg(pkg.id);
                    d.recharge.setOpen(true);
                  }}
                  className="rounded-full border border-gray-200 bg-white px-3.5 py-2 text-[12px] font-bold text-gray-700 transition hover:border-[#F85606] hover:text-[#F85606] active:scale-[0.98]"
                >
                  {pkg.label} — {pkg.credits + pkg.bonus} Credits •{" "}
                  {pkg.priceBdt === 0 ? "Custom" : formatBdt(pkg.priceBdt)}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
              Starter 20 Credits / ৳100 • Growth 100 + 5 bonus Credits / ৳500 • Pro 200 + 20
              bonus Credits / ৳1,000 • Custom: any amount in ৳ ÷ 5 = Credits. Listings,
              products and coupons are free — credits are only spent on order unlocks.
            </p>
          </div>
        </div>
      </Card>

      {/* ===== Transaction history ===== */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-gray-900">
              <Receipt size={16} style={{ color: "#F85606" }} /> Transaction History
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Your credit ledger — signup bonus, recharges and order unlocks (latest 50).
            </p>
          </div>
        </div>
        {!txReady ? (
          <div className="mt-5"><ListSkeleton rows={4} /></div>
        ) : txRows.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Receipt size={26} />}
              title="No transactions yet"
              body="Your credit transactions will appear here — the 25-credit signup bonus, any recharges you make, and every order unlock (1 Credit each)."
            />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-100 text-[12px] font-semibold text-gray-500">
                    <th className="py-2.5 pr-3">Type</th>
                    <th className="py-2.5 pr-3">Credits</th>
                    <th className="py-2.5 pr-3">Payment Method</th>
                    <th className="py-2.5 pr-3">Sender Number</th>
                    <th className="py-2.5 pr-3">TrxID</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {txRows.map((t) => (
                    <tr key={t.id} className="border-b border-gray-50 text-[13px] last:border-0 hover:bg-gray-50">
                      <td className="py-3 pr-3 font-bold text-gray-900">{TX_TYPE_LABEL[t.transaction_type]}</td>
                      <td className={`py-3 pr-3 font-extrabold ${t.amount >= 0 ? "text-[#008B74]" : "text-red-600"}`}>
                        {t.amount >= 0 ? `+${t.amount}` : t.amount} Credits
                      </td>
                      <td className="py-3 pr-3 capitalize text-gray-600">{t.payment_method}</td>
                      <td className="py-3 pr-3 text-gray-600">{t.sender_number ?? "—"}</td>
                      <td className="py-3 pr-3 font-mono text-[12px] text-gray-600">{t.trx_id ?? "—"}</td>
                      <td className="py-3 pr-3"><TxStatusPill status={t.status} /></td>
                      <td className="py-3 text-gray-600">{formatDate(t.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <ul className="mt-4 space-y-2.5 md:hidden">
              {txRows.map((t) => (
                <li key={t.id} className="rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-extrabold text-gray-900">{TX_TYPE_LABEL[t.transaction_type]}</p>
                    <p className={`text-[13px] font-extrabold ${t.amount >= 0 ? "text-[#008B74]" : "text-red-600"}`}>
                      {t.amount >= 0 ? `+${t.amount}` : t.amount} Credits
                    </p>
                  </div>
                  <p className="mt-1 text-[12px] text-gray-500">
                    <span className="capitalize">{t.payment_method}</span>
                    {t.sender_number ? ` • ${t.sender_number}` : ""}
                    {t.trx_id ? ` • TrxID ${t.trx_id}` : ""} • {formatDate(t.created_at)}
                  </p>
                  <div className="mt-2"><TxStatusPill status={t.status} /></div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <p className="pb-2 text-center text-[11px] leading-relaxed text-gray-400">
        Available Earnings are product revenue from delivered orders only — delivery
        charges are excluded, because delivery is a courier cost, not store
        revenue. Love Bazar charges 0% commission — the amounts above are
        yours in full, and the money comes directly to you: COD cash from
        the courier, bKash / Nagad straight to your own number.
        Cancelled COD orders are not refunds — no payment was collected on
        them; cancelled and returned orders are listed on the Orders page.
      </p>
    </div>
  );
}
