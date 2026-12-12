"use client";

/**
 * Love Bazar Seller Dashboard — Resellers & Coupons
 * Route: app/dashboard/resellers/page.tsx
 *
 * Resellers promote the vendor's products on their own Facebook pages and
 * bring orders; each reseller earns the margin % set for them on every
 * order they bring. Coupons are discount codes customers apply at checkout.
 * The wholesale price on a product is only the vendor's own costing
 * reference — it does not drive reseller earnings.
 *
 * REAL DATA ONLY — no seeded resellers or coupons. When the vendor has no
 * real rows yet, honest empty states explain what to do next.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgePercent,
  Check,
  Copy,
  Crown,
  Gift,
  Link2,
  Percent,
  Plus,
  Ticket,
  Trash2,
  Users,
} from "lucide-react";
import { getDashboardSupabase, normalizePhone, useDashboard } from "../_lib/data";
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
import { BD_MOBILE_RE, type CouponRow, type ResellerRow } from "../_lib/types";
import { slugify } from "../../../lib/utils/slugify";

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

/** A reseller row with stats computed from real attributed orders
 * (never the stored orders/earned counters, which nothing updates),
 * plus its invite code/link when one exists. */
type ResellerStat = ResellerRow & {
  computedOrders: number | null;
  computedEarned: number | null;
  code: string | null;
  inviteLink: string | null;
};

/** Normalized phone for duplicate checks: digits only, with a
 * leading 880 country code folded back to 0, so "+8801712345678"
 * and "01712345678" count as the same number. */
function normalizeResellerPhone(phone: string): string {
  const digits = normalizePhone(phone);
  return digits.startsWith("880") ? `0${digits.slice(3)}` : digits;
}

/** URL-safe invite code: slug of the name + a short random suffix. */
function makeResellerCode(name: string): string {
  const base = slugify(name).replace(/-/g, "").toUpperCase().slice(0, 12) || "SELLER";
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = new Uint32Array(3);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return `${base}${suffix}`;
}

export default function ResellersPage() {
  const d = useDashboard();

  /* ---- Reseller codes (migration 0008 `code` column) ---- */
  const [codes, setCodes] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!d.vendor || !d.tablesReady.resellers) return;
    const vendorId = d.vendor.id;
    let cancelled = false;
    void (async () => {
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("resellers")
          .select("id, code")
          .eq("vendor_id", vendorId);
        if (error) throw error;
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const row of (data ?? []) as Array<Record<string, unknown>>) {
          if (typeof row.code === "string" && row.code) map[String(row.id)] = row.code;
        }
        setCodes(map);
      } catch {
        /* Code column missing (pre-0008) or unreadable — rows simply
         * show no invite link instead of a guessed code. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [d.vendor, d.tablesReady.resellers, d.resellers.length]);

  /* ---- Leaderboard from REAL attributed orders ----
   * The provider's order rows do NOT carry reseller_id (mapOrderRow
   * doesn't map it), so this page queries the orders table directly:
   * vendor-scoped, reseller_id not null. Earned per reseller =
   * margin_pct x product amount (total_amount - delivery_charge).
   * The margin is the per-order snapshot reseller_margin_pct written
   * onto the order when it was created (migration 0009); only legacy
   * orders without a snapshot fall back to the reseller's CURRENT
   * margin, so changing a margin never rewrites past earnings.
   * Cancelled/returned and test orders are excluded, same as
   * VIP/repeat-buyer counting. */
  const [attributed, setAttributed] = useState<Record<
    string,
    { orders: number; earned: number }
  > | null>(null);
  const [attributionError, setAttributionError] = useState(false);
  useEffect(() => {
    if (!d.vendor) return;
    const vendorId = d.vendor.id;
    const margins = new Map(d.resellers.map((r) => [r.id, r.margin_pct]));
    let cancelled = false;
    void (async () => {
      try {
        const supabase = getDashboardSupabase();
        const baseCols =
          "reseller_id, total_amount, delivery_charge, order_status, is_test";
        // Prefer the per-order margin snapshot; pre-0009 the column
        // doesn't exist yet, so fall back to the query without it
        // (margins below then use each reseller's current margin).
        const withSnapshot = await supabase
          .from("orders")
          .select(`${baseCols}, reseller_margin_pct`)
          .eq("vendor_id", vendorId)
          .not("reseller_id", "is", null);
        let rows: Array<Record<string, unknown>> | null = null;
        if (withSnapshot.error) {
          const legacy = await supabase
            .from("orders")
            .select(baseCols)
            .eq("vendor_id", vendorId)
            .not("reseller_id", "is", null);
          if (legacy.error) throw legacy.error;
          rows = (legacy.data ?? []) as Array<Record<string, unknown>>;
        } else {
          rows = (withSnapshot.data ?? []) as Array<Record<string, unknown>>;
        }
        if (cancelled) return;
        const agg: Record<string, { orders: number; earned: number }> = {};
        for (const row of rows) {
          /* Cancelled/returned orders never count toward a reseller's
           * earnings — same rule as VIP/repeat-buyer counting. Test
           * orders never count either. */
          if (row.is_test) continue;
          if (row.order_status === "cancelled" || row.order_status === "returned") continue;
          const rid = String(row.reseller_id ?? "");
          if (!rid) continue;
          const productAmount = Math.max(
            0,
            Number(row.total_amount ?? 0) - Number(row.delivery_charge ?? 0)
          );
          /* Per-order snapshot first; current margin only for legacy
           * orders that were created before snapshots existed. */
          const snapshot = Number(row.reseller_margin_pct);
          const marginPct = Number.isFinite(snapshot)
            ? snapshot
            : (margins.get(rid) ?? 0);
          const entry = agg[rid] ?? { orders: 0, earned: 0 };
          entry.orders += 1;
          entry.earned += (marginPct / 100) * productAmount;
          agg[rid] = entry;
        }
        setAttributed(agg);
        setAttributionError(false);
      } catch {
        /* reseller_id column missing (pre-0008) or query failed — show
         * honest 0s with a note instead of the stale stored counters. */
        if (cancelled) return;
        setAttributed({});
        setAttributionError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [d.vendor, d.resellers]);

  const resellers = useMemo<ResellerStat[]>(
    () =>
      d.resellers
        .map((r) => {
          const code = codes[r.id] ?? null;
          const stats = attributed?.[r.id];
          return {
            ...r,
            computedOrders: attributed === null ? null : (stats?.orders ?? 0),
            computedEarned: attributed === null ? null : (stats?.earned ?? 0),
            code,
            inviteLink: code ? `${d.storeUrl}?ref=${code}` : null,
          };
        })
        .sort((a, b) => (b.computedOrders ?? 0) - (a.computedOrders ?? 0)),
    [attributed, codes, d.resellers, d.storeUrl]
  );
  /* "Active Coupons" must exclude paused coupons, not just expired ones. */
  const activeCoupons = useMemo(
    () => d.coupons.filter((c) => c.active && !isExpired(c)),
    [d.coupons]
  );
  const pausedCoupons = useMemo(
    () => d.coupons.filter((c) => !c.active && !isExpired(c)),
    [d.coupons]
  );
  const expiredCoupons = useMemo(
    () => d.coupons.filter((c) => isExpired(c)),
    [d.coupons]
  );
  const totalEarned = useMemo(
    () => resellers.reduce((s, r) => s + (r.computedEarned ?? 0), 0),
    [resellers]
  );
  const totalResellerOrders = useMemo(
    () => resellers.reduce((s, r) => s + (r.computedOrders ?? 0), 0),
    [resellers]
  );
  const activeResellers = d.resellers.filter((r) => r.active).length;

  /* ---- Reseller registration form ---- */
  const [regName, setRegName] = useState("");
  const [regShop, setRegShop] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regError, setRegError] = useState<string | null>(null);
  const [regBusy, setRegBusy] = useState(false);
  const [phoneNotSaved, setPhoneNotSaved] = useState(false);

  async function handleRegisterReseller(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    setPhoneNotSaved(false);
    const name = regName.trim();
    const shop = regShop.trim();
    const phone = regPhone.trim();
    if (!d.vendor) {
      setRegError("Store not loaded yet.");
      return;
    }
    if (!name) {
      setRegError("Enter the reseller's name.");
      return;
    }
    if (!BD_MOBILE_RE.test(phone)) {
      setRegError("Enter a valid 11-digit mobile number (01XXXXXXXXX).");
      return;
    }
    if (!d.tablesReady.resellers) {
      setRegError("Resellers are not saving permanently yet — please contact Love Bazar support to finish the setup.");
      return;
    }
    const vendorId = d.vendor.id;
    setRegBusy(true);
    try {
      const supabase = getDashboardSupabase();
      // Duplicate check: the same phone (normalized) or the same name
      // for this vendor refuses with a clear error instead of a
      // second reseller row.
      const { data: existingResellers, error: dupError } = await supabase
        .from("resellers")
        .select("id, name, phone")
        .eq("vendor_id", vendorId);
      let existingRows: Array<Record<string, unknown>> = [];
      if (dupError && /phone/i.test(dupError.message ?? "")) {
        // No `phone` column on resellers yet (pre-0008) — name check only.
        const retry = await supabase
          .from("resellers")
          .select("id, name")
          .eq("vendor_id", vendorId);
        if (retry.error) throw retry.error;
        existingRows = (retry.data ?? []) as Array<Record<string, unknown>>;
      } else if (dupError) {
        throw dupError;
      } else {
        existingRows = (existingResellers ?? []) as Array<Record<string, unknown>>;
      }
      const newPhoneNorm = normalizeResellerPhone(phone);
      if (
        existingRows.some(
          (r) =>
            typeof r.phone === "string" && normalizeResellerPhone(r.phone) === newPhoneNorm
        )
      ) {
        setRegError("This phone number is already registered as a reseller.");
        return;
      }
      if (
        existingRows.some(
          (r) =>
            typeof r.name === "string" && r.name.trim().toLowerCase() === name.toLowerCase()
        )
      ) {
        setRegError("A reseller with this name is already registered.");
        return;
      }
      let code = "";
      let insertedId: string | null = null;
      let phoneSaved = true;
      for (let attempt = 0; attempt < 5 && !insertedId; attempt++) {
        code = makeResellerCode(name);
        const { data: clash, error: clashError } = await supabase
          .from("resellers")
          .select("id")
          .eq("vendor_id", vendorId)
          .eq("code", code)
          .limit(1);
        if (clashError) throw clashError;
        if (clash && clash.length > 0) continue;
        const payload = {
          vendor_id: vendorId,
          name,
          shop,
          code,
          margin_pct: 10,
          active: true,
          orders: 0,
          earned: 0,
        };
        let { data, error } = await supabase
          .from("resellers")
          .insert({ ...payload, phone })
          .select("id")
          .single();
        if (error && /phone/i.test(error.message ?? "")) {
          /* No `phone` column on resellers yet (pre-0008) — register
           * without it rather than failing the whole signup. */
          phoneSaved = false;
          ({ data, error } = await supabase
            .from("resellers")
            .insert(payload)
            .select("id")
            .single());
        }
        if (error) {
          /* Unique-code race — regenerate and try again. */
          if ((error as { code?: string }).code === "23505") continue;
          throw error;
        }
        insertedId = String((data as { id?: string } | null)?.id ?? "");
      }
      if (!insertedId) {
        throw new Error("Could not generate a unique reseller code — please try again.");
      }
      setCodes((prev) => ({ ...prev, [insertedId as string]: code }));
      if (!phoneSaved) setPhoneNotSaved(true);
      await d.refresh();
      setRegName("");
      setRegShop("");
      setRegPhone("");
      d.showToast(`Reseller ${name} registered — invite code ${code}.`);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : "Could not register the reseller.");
    } finally {
      setRegBusy(false);
    }
  }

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
          Coupons and resellers are not saving permanently yet — anything
          you add now works on this device only and may disappear on
          reload. Please contact Love Bazar support to finish the setup.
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
          value={attributed === null ? "Loading…" : totalResellerOrders}
          sub="Orders brought by resellers"
        />
        <StatCard
          icon={<Gift size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Total margin earned"
          value={attributed === null ? "Loading…" : formatBdt(totalEarned)}
          sub="Earned on attributed orders — nothing is paid out automatically; payouts are arranged manually"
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

      {/* ---- Register a reseller ---- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <Users size={17} className="text-[#F85606]" /> Register a Reseller
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Add a reseller and they get a unique invite code. Share their
          invite link — any order placed through it is attributed to them
          (the product page reads ?ref=) and they earn their margin on it.
        </p>
        <form onSubmit={(e) => void handleRegisterReseller(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Reseller Name">
              <input
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="e.g. Rifan Ahmed"
                className={inputCls}
              />
            </Field>
            <Field label="Shop / Page Name">
              <input
                value={regShop}
                onChange={(e) => setRegShop(e.target.value)}
                placeholder="e.g. Rifan Fashion"
                className={inputCls}
              />
            </Field>
            <Field label="Phone">
              <input
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 11))}
                placeholder="01XXXXXXXXX"
                inputMode="numeric"
                className={inputCls}
              />
            </Field>
          </div>
          <p className="text-[11.5px] leading-relaxed text-gray-400">
            The phone number is used to contact the reseller.
          </p>
          {phoneNotSaved && (
            <p className="text-[12.5px] font-semibold leading-relaxed text-amber-700">
              Registered, but the phone number wasn&apos;t saved — phone
              saving is not set up yet. Keep the number somewhere safe and
              contact Love Bazar support to finish the setup.
            </p>
          )}
          {regError && (
            <p className="text-[12.5px] font-bold text-red-600">{regError}</p>
          )}
          <BtnPrimary type="submit" disabled={regBusy} className="w-full sm:w-auto">
            <Plus size={15} />
            {regBusy ? "Registering…" : "Register Reseller (Free)"}
          </BtnPrimary>
        </form>
      </Card>

      {/* ---- Reseller leaderboard ---- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <Users size={17} className="text-[#F85606]" /> Reseller Leaderboard
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Resellers promote your products on their own Facebook pages and
          bring you orders. Each reseller earns the margin % you set for
          them (the Margin column below) on every order they bring —
          changing it only affects future orders, never past earnings. The
          wholesale price on a product is only your own costing reference;
          it does not set what a reseller earns.
        </p>
        {attributionError && (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-700">
            Reseller order tracking isn&apos;t available yet, so orders
            and earnings below show 0 for now. Your resellers and their
            invite links still work — please contact Love Bazar support
            to finish the setup.
          </p>
        )}

        {resellers.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Users size={26} />}
              title="No resellers yet"
              body="When a reseller starts selling your products, they will appear here with their orders, earnings and margin. Turn on “Allow Resellers” on a product to get started, then set each reseller's margin % below — that is what they earn on every order they bring."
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
            so resellers can sell it. What they earn is the margin % you set
            for each reseller above — the wholesale price on the product is
            only your own costing reference.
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
                  onClick={() => {
                    /* A flat amount (e.g. 100) is not a percent —
                     * clear the value so the unit change is obvious
                     * and an invalid % can never be submitted. */
                    if (kind !== "flat") setValue("");
                    setKind("flat");
                  }}
                  className={`flex items-center justify-center gap-1 rounded-lg text-[13px] font-bold transition ${
                    kind === "flat" ? "bg-white text-[#F85606] shadow-sm" : "text-gray-500"
                  }`}
                >
                  <BadgePercent size={14} /> Flat ৳ OFF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (kind !== "percent") setValue("");
                    setKind("percent");
                  }}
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
            <Field
              label={
                kind === "flat"
                  ? "Discount Amount (Tk / ৳)"
                  : "Discount Percent (%)"
              }
            >
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={kind === "percent" ? 90 : undefined}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={kind === "flat" ? "100" : "10"}
                  aria-label={
                    kind === "flat"
                      ? "Discount amount in taka"
                      : "Discount percent"
                  }
                  className={`${inputCls} pr-10`}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] font-extrabold text-gray-400"
                >
                  {kind === "flat" ? "৳" : "%"}
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-gray-500">
                {kind === "flat"
                  ? "Flat taka amount off — applies up to the order total at checkout."
                  : "Percent off the order total at checkout (maximum 90%)."}
              </p>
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
            {pausedCoupons.length > 0 && (
              <>
                <p className="mt-5 text-[12px] font-extrabold uppercase tracking-wide text-gray-500">
                  Paused ({pausedCoupons.length})
                </p>
                <div className="mt-2 space-y-2 opacity-80">
                  {pausedCoupons.map((c) => (
                    <CouponRowView key={c.id} c={c} />
                  ))}
                </div>
              </>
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
  /* Draft while dragging/typing — the DB is updated only once, when the
   * vendor releases the slider or leaves the number field. */
  const [draft, setDraft] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const shown = draft ?? r.margin_pct;

  async function commit(value: number) {
    if (!Number.isFinite(value)) {
      setDraft(null);
      return;
    }
    const next = Math.max(0, Math.min(50, Math.round(value)));
    if (next === r.margin_pct) {
      setDraft(null);
      return;
    }
    setSaving(true);
    await d.setResellerMargin(r.id, next);
    setSaving(false);
    setDraft(null);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex items-center gap-1 text-[11px] font-bold text-gray-500">
        Margin
        <input
          type="number"
          min={0}
          max={50}
          value={shown}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10);
            setDraft(Number.isFinite(v) ? v : 0);
          }}
          onBlur={() => void commit(shown)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void commit(shown);
          }}
          className="w-14 rounded-lg border border-gray-200 px-1.5 py-1 text-center text-[12px] font-bold outline-none focus:border-[#F85606]"
          aria-label={`Margin percent for ${r.name}`}
        />
        %
        {saving && <span className="font-semibold text-gray-400">Saving…</span>}
      </label>
      <input
        type="range"
        min={0}
        max={50}
        step={1}
        value={shown}
        onChange={(e) => setDraft(parseInt(e.target.value, 10))}
        onPointerUp={() => void commit(shown)}
        onBlur={() => void commit(shown)}
        className="h-1.5 w-32 cursor-pointer accent-[#F85606]"
        aria-label={`Margin slider for ${r.name}`}
      />
    </div>
  );
}

/** Invite code + link line shown under a reseller's name. */
function InviteLinkLine({ r }: { r: ResellerStat }) {
  const d = useDashboard();
  if (!r.code || !r.inviteLink) {
    return <p className="text-[11px] text-gray-400">No invite code yet</p>;
  }
  const key = `invite-${r.id}`;
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-gray-500">
      <Link2 size={11} className="text-gray-400" />
      <span className="font-mono font-bold text-gray-700">{r.code}</span>
      <button
        type="button"
        onClick={() =>
          void d.handleCopy(key, r.inviteLink as string, "Invite link copied — share it with the reseller.")
        }
        className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10.5px] font-bold text-gray-600 transition hover:bg-gray-200"
      >
        {d.copiedKey === key ? (
          <>
            <Check size={11} /> Copied!
          </>
        ) : (
          <>
            <Copy size={11} /> Copy link
          </>
        )}
      </button>
    </p>
  );
}

function ResellerRowDesktop({ r, rank }: { r: ResellerStat; rank: number }) {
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
        <InviteLinkLine r={r} />
      </td>
      <td className="py-3 pr-2 font-bold text-gray-900">
        {r.computedOrders === null ? "Loading…" : r.computedOrders}
      </td>
      <td className="py-3 pr-2 font-bold text-gray-900">
        {r.computedEarned === null ? "Loading…" : formatBdt(r.computedEarned)}
      </td>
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

function ResellerCardMobile({ r, rank }: { r: ResellerStat; rank: number }) {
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
            {r.shop} • {r.computedOrders === null ? "Loading…" : r.computedOrders} orders • Earned{" "}
            {r.computedEarned === null ? "Loading…" : formatBdt(r.computedEarned)}
          </p>
          <InviteLinkLine r={r} />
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
      {/* Expired coupons can't be switched back on — the toggle is
       * replaced with an honest "Expired" label. */}
      {isExp ? (
        <span className="shrink-0 rounded-full bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-600">
          Expired
        </span>
      ) : (
        <Toggle
          checked={c.active}
          onChange={() => void d.toggleCoupon(c.id)}
          label={c.active ? `Deactivate ${c.code}` : `Activate ${c.code}`}
        />
      )}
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
