"use client";

/**
 * Love Bazar SaaS — Payments & Earnings
 * Route: app/dashboard/payments/page.tsx
 *
 * REAL DATA ONLY. Every figure comes from the vendor's real orders and
 * real ledger rows — nothing is seeded or invented.
 *
 * - Gross Revenue: sum of total_amount over ACTIVE real orders
 *   (cancelled / returned orders are excluded).
 * - Platform Fees: ৳0 — Love Bazar charges 0% commission.
 * - Available Earnings: sum of DELIVERED orders.
 * - Pending Earnings: sum of CONFIRMED + SHIPPED orders.
 * - Withdrawable Balance: Available Earnings minus withdrawals with
 *   status approved/paid (from the withdrawals table, migration 0007).
 * - Withdrawal requests insert into the withdrawals table. If that table
 *   does not exist yet (migration 0007 not run), the form is disabled and
 *   explains why — money is never faked with a local entry.
 * - Transaction History reads the real credit_transactions ledger
 *   (migration 0001): signup bonus, recharges and order unlocks.
 * - Refunds lists the vendor's real returned / cancelled orders.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  Banknote,
  CircleDollarSign,
  Clock,
  Coins,
  CreditCard,
  Landmark,
  Receipt,
  Undo2,
  Wallet,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  inputCls,
  PageHeader,
  SetupNote,
  StatCard,
} from "../_lib/ui";
import { CREDIT_PRICE_BDT, RECHARGE_PACKAGES } from "../_lib/types";
import { formatBdt, formatDate } from "../_lib/helpers";

/* ------------------------------------------------------------------ */
/* Row types (match the Supabase schema)                               */
/* ------------------------------------------------------------------ */

type WithdrawalStatus = "pending" | "approved" | "rejected" | "paid";

type WithdrawalRow = {
  id: string;
  amount: number;
  method: string;
  account_number: string;
  status: WithdrawalStatus;
  created_at: string;
};

type CreditTxRow = {
  id: string;
  amount: number;
  transaction_type: "signup_bonus" | "recharge" | "order_unlock";
  payment_method: string;
  sender_number: string | null;
  trx_id: string | null;
  status: string;
  created_at: string;
};

const WITHDRAWAL_METHODS = [
  { id: "bkash", label: "bKash" },
  { id: "nagad", label: "Nagad" },
  { id: "bank", label: "Bank Transfer" },
] as const;

type WithdrawMethod = (typeof WITHDRAWAL_METHODS)[number]["id"];

const TX_TYPE_LABEL: Record<CreditTxRow["transaction_type"], string> = {
  signup_bonus: "Signup Bonus",
  recharge: "Credit Recharge",
  order_unlock: "Order Unlock",
};

function WithdrawalPill({ status }: { status: WithdrawalStatus }) {
  const map: Record<WithdrawalStatus, { bg: string; fg: string; label: string }> = {
    pending: { bg: "#FFF7ED", fg: "#D97706", label: "Pending" },
    approved: { bg: "#EFF6FF", fg: "#2563EB", label: "Approved" },
    rejected: { bg: "#FEF2F2", fg: "#DC2626", label: "Rejected" },
    paid: { bg: "#E6F7F3", fg: "#008B74", label: "Paid" },
  };
  const s = map[status];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {s.label}
    </span>
  );
}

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

  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [withdrawalsReady, setWithdrawalsReady] = useState(false);
  const [withdrawalsChecked, setWithdrawalsChecked] = useState(false);
  const [txRows, setTxRows] = useState<CreditTxRow[]>([]);
  const [txReady, setTxReady] = useState(false);

  const [wdAmount, setWdAmount] = useState("");
  const [wdMethod, setWdMethod] = useState<WithdrawMethod>("bkash");
  const [wdAccount, setWdAccount] = useState("");
  const [wdError, setWdError] = useState<string | null>(null);
  const [wdBusy, setWdBusy] = useState(false);

  /* ---------------- Earnings from real orders ---------------- */
  const activeOrders = useMemo(
    () => d.realOrders.filter((o) => o.order_status !== "cancelled" && o.order_status !== "returned"),
    [d.realOrders]
  );
  const grossRevenue = useMemo(
    () => activeOrders.reduce((s, o) => s + o.total_amount, 0),
    [activeOrders]
  );
  const availableEarnings = useMemo(
    () =>
      d.realOrders
        .filter((o) => o.order_status === "delivered")
        .reduce((s, o) => s + o.total_amount, 0),
    [d.realOrders]
  );
  const pendingEarnings = useMemo(
    () =>
      d.realOrders
        .filter((o) => o.order_status === "confirmed" || o.order_status === "shipped")
        .reduce((s, o) => s + o.total_amount, 0),
    [d.realOrders]
  );
  const refunds = useMemo(
    () =>
      d.realOrders.filter(
        (o) => o.order_status === "cancelled" || o.order_status === "returned"
      ),
    [d.realOrders]
  );

  /* ---------------- Withdrawals (migration 0007 table) ---------------- */
  const paidOut = useMemo(
    () =>
      withdrawals
        .filter((w) => w.status === "approved" || w.status === "paid")
        .reduce((s, w) => s + w.amount, 0),
    [withdrawals]
  );
  const withdrawableBalance = Math.max(0, availableEarnings - paidOut);

  useEffect(() => {
    if (!vendor) return;
    let cancelled = false;
    (async () => {
      const supabase = getDashboardSupabase();
      const [wdRes, txRes] = await Promise.all([
        supabase
          .from("withdrawals")
          .select("*")
          .eq("vendor_id", vendor.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("credit_transactions")
          .select("*")
          .eq("vendor_id", vendor.id)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
      if (cancelled) return;
      if (!wdRes.error && wdRes.data) {
        setWithdrawalsReady(true);
        setWithdrawals(
          (wdRes.data as Array<Record<string, unknown>>).map((w) => ({
            id: String(w.id),
            amount: Number(w.amount ?? 0),
            method: String(w.method ?? ""),
            account_number: String(w.account_number ?? ""),
            status: (w.status as WithdrawalStatus) ?? "pending",
            created_at: String(w.created_at ?? ""),
          }))
        );
      } else {
        // Table does not exist yet (migration 0007 not run) — withdrawals
        // stay unavailable rather than faked locally.
        setWithdrawalsReady(false);
        setWithdrawals([]);
      }
      setWithdrawalsChecked(true);
      if (!txRes.error && txRes.data) {
        setTxReady(true);
        setTxRows(
          (txRes.data as Array<Record<string, unknown>>).map((t) => ({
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

  const submitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdError(null);
    if (!vendor) return;
    if (!withdrawalsReady) {
      setWdError(
        "Withdrawal requests are not available yet — the withdrawals table is created by migration 0007, which has not been run. Your request cannot be submitted until then."
      );
      return;
    }
    const amount = Math.floor(Number(wdAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      setWdError("Enter a withdrawal amount greater than ৳0.");
      return;
    }
    if (amount > withdrawableBalance) {
      setWdError(
        `Amount exceeds your withdrawable balance of ${formatBdt(withdrawableBalance)}.`
      );
      return;
    }
    if (!wdAccount.trim()) {
      setWdError("Enter the account number for the selected payment method.");
      return;
    }
    setWdBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("withdrawals")
        .insert({
          vendor_id: vendor.id,
          amount,
          method: wdMethod,
          account_number: wdAccount.trim(),
          status: "pending",
        })
        .select("*")
        .single();
      if (error) throw error;
      const row = data as Record<string, unknown>;
      setWithdrawals((prev) => [
        {
          id: String(row.id),
          amount: Number(row.amount ?? amount),
          method: String(row.method ?? wdMethod),
          account_number: String(row.account_number ?? wdAccount.trim()),
          status: "pending",
          created_at: String(row.created_at ?? new Date().toISOString()),
        },
        ...prev,
      ]);
      setWdAmount("");
      setWdAccount("");
      d.showToast("Withdrawal request submitted — status: Pending.");
    } catch (err) {
      setWdError(err instanceof Error ? err.message : "Could not submit the withdrawal request.");
    } finally {
      setWdBusy(false);
    }
  };

  const walletPackages = RECHARGE_PACKAGES.filter((p) => p.id !== "trial");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments & Earnings"
        subtitle="Your real earnings, withdrawals and credit wallet — every figure comes from your actual orders and ledger."
      />

      {/* ===== Earnings stat cards ===== */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={<Banknote size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Gross Revenue"
          value={formatBdt(grossRevenue)}
          sub={`${activeOrders.length} active order${activeOrders.length === 1 ? "" : "s"} — cancelled & returned excluded`}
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
          sub="From delivered orders — ready to withdraw"
        />
        <StatCard
          icon={<Clock size={16} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Pending Earnings"
          value={formatBdt(pendingEarnings)}
          sub="Confirmed + shipped orders — available once delivered"
        />
      </section>

      {/* ===== Withdrawable balance strip ===== */}
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
            <Landmark size={20} />
          </span>
          <div>
            <p className="text-[12px] font-bold text-gray-500">Withdrawable Balance</p>
            <p className="text-[24px] font-extrabold leading-tight tracking-tight text-gray-900">
              {formatBdt(withdrawableBalance)}
            </p>
            <p className="text-[12px] text-gray-500">
              Available earnings {formatBdt(availableEarnings)}
              {paidOut > 0 ? ` minus ${formatBdt(paidOut)} already approved / paid out` : " — no withdrawals paid out yet"}
            </p>
          </div>
        </div>
        <BtnPrimary
          onClick={() => document.getElementById("withdrawal-form")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        >
          <ArrowDownToLine size={15} /> Request Withdrawal
        </BtnPrimary>
      </Card>

      {/* ===== Withdrawal request + history ===== */}
      <section className="grid gap-4 lg:grid-cols-5">
        <div id="withdrawal-form" className="lg:col-span-2">
        <Card className="h-full p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Request a Withdrawal
          </h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">
            Paid out to your bKash, Nagad or bank account after admin approval.
          </p>
          {!withdrawalsChecked ? (
            <p className="mt-5 text-[13px] text-gray-500">Checking withdrawal availability…</p>
          ) : !withdrawalsReady ? (
            <div className="mt-4">
              <SetupNote>
                Withdrawal requests need the withdrawals table, which is created by
                migration 0007 — it has not been run yet. The form below is disabled
                until then, so no request can be lost or faked.
              </SetupNote>
              <form className="space-y-3 opacity-60" onSubmit={(e) => e.preventDefault()}>
                <Field label="Amount (৳)">
                  <input className={inputCls} type="number" placeholder="e.g. 1000" disabled />
                </Field>
                <Field label="Payment Method">
                  <select className={inputCls} disabled>
                    {WITHDRAWAL_METHODS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Account Number">
                  <input className={inputCls} type="text" placeholder="01XXXXXXXXX" disabled />
                </Field>
                <BtnPrimary type="submit" className="w-full" disabled>
                  Submit Withdrawal Request
                </BtnPrimary>
              </form>
            </div>
          ) : (
            <form className="mt-4 space-y-3" onSubmit={(e) => void submitWithdrawal(e)}>
              <Field
                label="Amount (৳)"
                hint={`Withdrawable balance: ${formatBdt(withdrawableBalance)}`}
              >
                <input
                  className={inputCls}
                  type="number"
                  min={1}
                  max={withdrawableBalance}
                  value={wdAmount}
                  onChange={(e) => setWdAmount(e.target.value)}
                  placeholder="e.g. 1000"
                />
              </Field>
              <Field label="Payment Method">
                <select
                  className={inputCls}
                  value={wdMethod}
                  onChange={(e) => setWdMethod(e.target.value as WithdrawMethod)}
                >
                  {WITHDRAWAL_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Account Number"
                hint={
                  wdMethod === "bank"
                    ? "Your bank account number"
                    : "Your bKash / Nagad mobile number (01XXXXXXXXX)"
                }
              >
                <input
                  className={inputCls}
                  type="text"
                  value={wdAccount}
                  onChange={(e) => setWdAccount(e.target.value)}
                  placeholder={wdMethod === "bank" ? "Account number" : "01XXXXXXXXX"}
                />
              </Field>
              {wdError && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-[12px] font-semibold leading-relaxed text-red-600">
                  {wdError}
                </p>
              )}
              <BtnPrimary type="submit" className="w-full" disabled={wdBusy || withdrawableBalance <= 0}>
                {wdBusy ? "Submitting…" : "Submit Withdrawal Request"}
              </BtnPrimary>
              {withdrawableBalance <= 0 && (
                <p className="text-center text-[11px] text-gray-400">
                  No withdrawable balance yet — it appears once an order is delivered.
                </p>
              )}
            </form>
          )}
        </Card>
        </div>

        <Card className="p-4 sm:p-5 lg:col-span-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Withdrawal History
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Every withdrawal request you have made, with its current status.
          </p>
          {!withdrawalsChecked ? (
            <p className="mt-5 text-[13px] text-gray-500">Loading withdrawal history…</p>
          ) : !withdrawalsReady ? (
            <div className="mt-4">
              <EmptyState
                icon={<Landmark size={26} />}
                title="Withdrawals not set up yet"
                body="Withdrawal history will appear here once migration 0007 creates the withdrawals table. No requests have been made."
              />
            </div>
          ) : withdrawals.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<Landmark size={26} />}
                title="No withdrawals yet"
                body="You have not requested a withdrawal. Once an order is delivered, your earnings become withdrawable — request one from the form on the left."
              />
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {withdrawals.map((w) => (
                <li
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-extrabold text-gray-900">
                      {formatBdt(w.amount)}
                      <span className="ml-2 text-[12px] font-semibold capitalize text-gray-500">
                        {w.method === "bank" ? "Bank Transfer" : w.method} • {w.account_number}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">{formatDate(w.created_at)}</p>
                  </div>
                  <WithdrawalPill status={w.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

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
          <p className="mt-5 text-[13px] text-gray-500">Loading transactions…</p>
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

      {/* ===== Refunds ===== */}
      <Card className="p-4 sm:p-5">
        <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold tracking-tight text-gray-900">
          <Undo2 size={16} style={{ color: "#F85606" }} /> Refunds — Returned & Cancelled Orders
        </h2>
        <p className="mt-0.5 text-[12px] text-gray-500">
          Cancelled and returned orders are excluded from your revenue — these are the
          orders that did not complete.
        </p>
        {refunds.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Undo2 size={26} />}
              title="No refunds"
              body="You have no cancelled or returned orders. When an order is cancelled or returned, it will be listed here with its amount and date."
            />
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {refunds.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-extrabold text-gray-900">
                    Order #LB-{o.order_number} — {o.product_title}
                  </p>
                  <p className="mt-0.5 text-[12px] text-gray-500">
                    {o.customer_name} • {formatDate(o.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-[13px] font-extrabold text-gray-900">{formatBdt(o.total_amount)}</span>
                  <span
                    className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize"
                    style={{
                      backgroundColor: "#FEF2F2",
                      color: "#DC2626",
                    }}
                  >
                    {o.order_status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="pb-2 text-center text-[11px] leading-relaxed text-gray-400">
        Earnings are calculated from delivered orders only. Love Bazar charges 0%
        commission — the amounts above are yours in full.
      </p>
    </div>
  );
}
