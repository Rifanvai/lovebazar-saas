"use client";

/**
 * Love Bazar Seller Dashboard — Resellers & Coupons
 * Route: app/dashboard/resellers/page.tsx
 *
 * Resellers promote the vendor's products on their own Facebook pages and
 * bring orders; each reseller earns a wholesale margin on every order they
 * bring. Coupons are discount codes customers apply at checkout.
 *
 * REAL DATA ONLY — no seeded resellers or coupons. When the vendor has no
 * real rows yet, honest empty states explain what to do next.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgePercent,
  Crown,
  Gift,
  Percent,
  Plus,
  Ticket,
  Trash2,
  Users,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  PageHeader,
  SetupNote,
  StatCard,
  Toggle,
  inputCls,
} from "../_lib/ui";
import { formatBdt, formatDate } from "../_lib/helpers";
import type { CouponRow, ResellerRow } from "../_lib/types";

function isExpired(c: CouponRow): boolean {
  if (c.usage_limit > 0 && c.used >= c.usage_limit) return true;
  if (!c.expiry) return false;
  const end = new Date(`${c.expiry}T23:59:59`);
  if (Number.isNaN(end.getTime())) return false;
  return end.getTime() < Date.now();
}

function couponValueLabel(c: CouponRow): string {
  if (c.kind === "flat") {
    return c.value === 0 ? "FREE Delivery" : `${formatBdt(c.value)} OFF`;
  }
  return `${c.value}% OFF`;
}

export default function ResellersPage() {
  const d = useDashboard();
  const resellers = useMemo(
    () => [...d.resellers].sort((a, b) => b.orders - a.orders),
    [d.resellers]
  );
  const activeCoupons = useMemo(
    () => d.coupons.filter((c) => !isExpired(c)),
    [d.coupons]
  );
  const expiredCoupons = useMemo(
    () => d.coupons.filter((c) => isExpired(c)),
    [d.coupons]
  );
  const totalEarned = useMemo(
    () => d.resellers.reduce((s, r) => s + r.earned, 0),
    [d.resellers]
  );
  const activeResellers = d.resellers.filter((r) => r.active).length;

  /* ---- Coupon maker form ---- */
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"flat" | "percent">("flat");
  const [value, setValue] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [expiry, setExpiry] = useState("");
  const [usageLimit, setUsageLimit] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setCreating(true);
    const err = await d.createCoupon({
      code,
      kind,
      value: parseFloat(value) || 0,
      min_order: parseFloat(minOrder) || 0,
      expiry,
      usage_limit: parseInt(usageLimit || "0", 10) || 0,
    });
    setCreating(false);
    if (err) {
      setFormError(err);
      return;
    }
    setCode("");
    setValue("");
    setMinOrder("");
    setExpiry("");
    setUsageLimit("");
  }

  const showSetupNote = !d.tablesReady.coupons || !d.tablesReady.resellers;

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Resellers & Coupons"
        subtitle="Grow sales through resellers who promote your products, and reward customers with discount codes — both cost 0 credits."
      />

      {showSetupNote && (
        <SetupNote>
          Coupons and resellers save permanently once migration 0007 is run in
          Supabase — until then they work on this device.
        </SetupNote>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={<Users size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Active Resellers"
          value={activeResellers}
          sub={`${d.resellers.length} reseller${d.resellers.length === 1 ? "" : "s"} in total`}
        />
        <StatCard
          icon={<Crown size={16} />}
          iconBg="#FEF3C7"
          iconColor="#D97706"
          label="Reseller Orders"
          value={d.resellers.reduce((s, r) => s + r.orders, 0)}
          sub="Orders brought by resellers"
        />
        <StatCard
          icon={<Gift size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Resellers Earned"
          value={formatBdt(totalEarned)}
          sub="Total margin paid to resellers"
        />
        <StatCard
          icon={<Ticket size={16} />}
          iconBg="#FDF2F8"
          iconColor="#DB2777"
          label="Active Coupons"
          value={activeCoupons.length}
          sub={`${expiredCoupons.length} expired`}
        />
      </div>

      {/* ---- Reseller leaderboard ---- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <Users size={17} className="text-[#F85606]" /> Reseller Leaderboard
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Resellers promote your products on their own Facebook pages and
          bring you orders. Set each reseller&apos;s wholesale margin — they
          earn the margin on every order they bring.
        </p>

        {resellers.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Users size={26} />}
              title="No resellers yet"
              body="When a reseller starts selling your products, they will appear here with their orders, earnings and margin. Turn on “Allow Resellers” on a product and set its wholesale price to get started."
              action={
                <Link href="/dashboard/products">
                  <BtnOutline>Go to Products</BtnOutline>
                </Link>
              }
            />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-100 text-[12px] font-semibold text-gray-500">
                    <th className="py-2 pr-2 font-semibold">#</th>
                    <th className="py-2 pr-2 font-semibold">Reseller</th>
                    <th className="py-2 pr-2 font-semibold">Orders</th>
                    <th className="py-2 pr-2 font-semibold">Earned</th>
                    <th className="py-2 pr-2 font-semibold">Margin</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {resellers.map((r, i) => (
                    <ResellerRowDesktop key={r.id} r={r} rank={i + 1} />
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {resellers.map((r, i) => (
                <ResellerCardMobile key={r.id} r={r} rank={i + 1} />
              ))}
            </div>
          </>
        )}

        <p className="mt-4 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-[12px] leading-relaxed text-blue-700">
          <Gift size={15} className="mt-0.5 shrink-0" />
          <span>
            Tip: turn on <b>“Allow Resellers”</b> on a product (Products page)
            and set its wholesale price — resellers can then sell it and earn
            their margin automatically.
          </span>
        </p>
      </Card>

      {/* ---- Coupon maker ---- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <Ticket size={17} className="text-[#F85606]" /> Store Promo &amp;
          Coupon Code Maker
        </p>
        <p className="mt-1 text-[12.5px] text-gray-500">
          Create discount codes for your store — customers apply them at
          checkout. Costs 0 credits.
        </p>

        <form onSubmit={(e) => void handleCreateCoupon(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Coupon Code">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. EID100"
                className={`${inputCls} font-extrabold uppercase`}
              />
            </Field>
            <Field label="Discount Type">
              <div className="grid h-11 grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1">
                <button
                  type="button"
                  onClick={() => setKind("flat")}
                  className={`flex items-center justify-center gap-1 rounded-lg text-[13px] font-bold transition ${
                    kind === "flat" ? "bg-white text-[#F85606] shadow-sm" : "text-gray-500"
                  }`}
                >
                  <BadgePercent size={14} /> Flat ৳ OFF
                </button>
                <button
                  type="button"
                  onClick={() => setKind("percent")}
                  className={`flex items-center justify-center gap-1 rounded-lg text-[13px] font-bold transition ${
                    kind === "percent" ? "bg-white text-[#F85606] shadow-sm" : "text-gray-500"
                  }`}
                >
                  <Percent size={14} /> % OFF
                </button>
              </div>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={kind === "flat" ? "Discount (৳)" : "Discount (%)"}>
              <input
                type="number"
                min={1}
                max={kind === "percent" ? 90 : undefined}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={kind === "flat" ? "100" : "10"}
                className={inputCls}
              />
            </Field>
            <Field label="Min. Order (৳)">
              <input
                type="number"
                min={0}
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value)}
                placeholder="500"
                className={inputCls}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expiry Date">
              <input
                type="date"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Usage Limit">
              <input
                type="number"
                min={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="100"
                className={inputCls}
              />
            </Field>
          </div>
          {formError && (
            <p className="text-[12.5px] font-bold text-red-600">{formError}</p>
          )}
          <BtnPrimary type="submit" disabled={creating} className="w-full">
            <Plus size={15} />
            {creating ? "Creating…" : "Create Coupon (Free)"}
          </BtnPrimary>
        </form>
      </Card>

      {/* ---- Coupons list ---- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <BadgePercent size={17} className="text-[#F85606]" /> Your Coupons
        </p>
        {d.coupons.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Ticket size={26} />}
              title="No coupons yet"
              body="Create your first discount code above — for example a welcome offer for new customers or a festival sale. Coupons you create will show up here."
            />
          </div>
        ) : (
          <>
            <p className="mt-3 text-[12px] font-extrabold uppercase tracking-wide text-gray-500">
              Active ({activeCoupons.length})
            </p>
            {activeCoupons.length === 0 ? (
              <p className="mt-2 text-[13px] text-gray-500">
                No active coupons right now.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {activeCoupons.map((c) => (
                  <CouponRowView key={c.id} c={c} />
                ))}
              </div>
            )}
            {expiredCoupons.length > 0 && (
              <>
                <p className="mt-5 text-[12px] font-extrabold uppercase tracking-wide text-gray-500">
                  Expired ({expiredCoupons.length})
                </p>
                <div className="mt-2 space-y-2 opacity-80">
                  {expiredCoupons.map((c) => (
                    <CouponRowView key={c.id} c={c} expired />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reseller rows                                                       */
/* ------------------------------------------------------------------ */

function rankBadgeClass(rank: number): string {
  if (rank === 1) return "bg-amber-500";
  if (rank === 2) return "bg-gray-400";
  if (rank === 3) return "bg-orange-700";
  return "bg-gray-300";
}

function MarginControl({ r }: { r: ResellerRow }) {
  const d = useDashboard();
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex items-center gap-1 text-[11px] font-bold text-gray-500">
        Margin
        <input
          type="number"
          min={0}
          max={50}
          value={r.margin_pct}
          onChange={(e) =>
            void d.setResellerMargin(r.id, parseInt(e.target.value || "0", 10))
          }
          className="w-14 rounded-lg border border-gray-200 px-1.5 py-1 text-center text-[12px] font-bold outline-none focus:border-[#F85606]"
          aria-label={`Margin percent for ${r.name}`}
        />
        %
      </label>
      <input
        type="range"
        min={0}
        max={50}
        step={1}
        value={r.margin_pct}
        onChange={(e) => void d.setResellerMargin(r.id, parseInt(e.target.value, 10))}
        className="h-1.5 w-32 cursor-pointer accent-[#F85606]"
        aria-label={`Margin slider for ${r.name}`}
      />
    </div>
  );
}

function ResellerRowDesktop({ r, rank }: { r: ResellerRow; rank: number }) {
  const d = useDashboard();
  return (
    <tr className="border-b border-gray-50 text-[13px] transition hover:bg-gray-50">
      <td className="py-3 pr-2">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-extrabold text-white ${rankBadgeClass(rank)}`}
        >
          {rank}
        </span>
      </td>
      <td className="py-3 pr-2">
        <p className="flex items-center gap-1.5 font-bold text-gray-900">
          {rank === 1 && <Crown size={13} className="text-amber-500" />}
          {r.name}
          {!r.active && (
            <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">
              Paused
            </span>
          )}
        </p>
        <p className="text-[11px] text-gray-500">{r.shop}</p>
      </td>
      <td className="py-3 pr-2 font-bold text-gray-900">{r.orders}</td>
      <td className="py-3 pr-2 font-bold text-gray-900">{formatBdt(r.earned)}</td>
      <td className="py-3 pr-2">
        <MarginControl r={r} />
      </td>
      <td className="py-3">
        <Toggle
          checked={r.active}
          onChange={() => void d.toggleReseller(r.id)}
          label={r.active ? `Pause ${r.name}` : `Activate ${r.name}`}
        />
      </td>
    </tr>
  );
}

function ResellerCardMobile({ r, rank }: { r: ResellerRow; rank: number }) {
  const d = useDashboard();
  return (
    <div className="rounded-xl bg-gray-50 p-3">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white ${rankBadgeClass(rank)}`}
        >
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate text-[13px] font-bold text-gray-900">
            {rank === 1 && <Crown size={13} className="text-amber-500" />}
            {r.name}
            {!r.active && (
              <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">
                Paused
              </span>
            )}
          </p>
          <p className="truncate text-[11px] text-gray-500">
            {r.shop} • {r.orders} orders • Earned {formatBdt(r.earned)}
          </p>
        </div>
        <Toggle
          checked={r.active}
          onChange={() => void d.toggleReseller(r.id)}
          label={r.active ? `Pause ${r.name}` : `Activate ${r.name}`}
        />
      </div>
      <div className="mt-2.5 border-t border-gray-200 pt-2.5">
        <MarginControl r={r} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Coupon rows                                                         */
/* ------------------------------------------------------------------ */

function CouponRowView({ c, expired }: { c: CouponRow; expired?: boolean }) {
  const d = useDashboard();
  const isExp = expired ?? isExpired(c);
  return (
    <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-[#F85606]">
        <Ticket size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-extrabold text-gray-900">
          {c.code}
          <span className="ml-2 text-[12px] font-bold text-[#F85606]">
            {couponValueLabel(c)}
          </span>
          {!c.active && !isExp && (
            <span className="ml-2 rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">
              Paused
            </span>
          )}
          {isExp && (
            <span className="ml-2 rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-600">
              Expired
            </span>
          )}
        </p>
        <p className="text-[11px] text-gray-500">
          Min {formatBdt(c.min_order)} • Expires{" "}
          {c.expiry ? formatDate(c.expiry) : "No expiry"} • Used {c.used}/
          {c.usage_limit > 0 ? c.usage_limit : "unlimited"}
        </p>
      </div>
      <Toggle
        checked={c.active}
        onChange={() => void d.toggleCoupon(c.id)}
        label={c.active ? `Deactivate ${c.code}` : `Activate ${c.code}`}
      />
      <button
        type="button"
        onClick={() => {
          if (window.confirm(`Delete coupon ${c.code}? This cannot be undone.`)) {
            void d.deleteCoupon(c.id);
          }
        }}
        className="shrink-0 rounded-full bg-red-50 p-2 text-red-500 transition hover:bg-red-100"
        aria-label={`Delete coupon ${c.code}`}
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}
