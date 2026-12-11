"use client";

/**
 * Love Bazar Seller Dashboard — Shipping & Courier
 * Route: app/dashboard/shipping/page.tsx
 *
 * Courier connections, delivery charges, delivery history, returns and
 * COD collection — all from REAL data only. Parcels are shipped from
 * the Orders page (Courier modal, with the real tracking ID); a shipped
 * order is cancelled from the Orders status dropdown too. This page
 * keeps the operational lists — it never duplicates the Orders flows
 * and never totals money (money totals live on Payments only).
 *
 * Honesty rules (hard):
 * - A courier shows "Credentials saved" ONLY when a row exists in the
 *   courier_accounts table for this vendor + provider. Before the table
 *   exists, every provider shows "Not connected" and any connection is
 *   kept in component state only, labelled "Saved on this device only".
 * - Saving credentials is NOT an API integration. Shipping is manual —
 *   the vendor creates parcels in the courier's own app and pastes the
 *   tracking ID on the Orders page. Never claim any API integration.
 * - Tracking IDs are NEVER generated — the vendor types the real ID
 *   from the courier's own app/website.
 * - No courier, shipment, tracking ID or delivery is ever invented.
 * - No banned share channels anywhere.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Banknote,
  Check,
  CheckCircle2,
  KeyRound,
  PackageCheck,
  RotateCcw,
  ShieldCheck,
  Truck,
  Undo2,
  XCircle,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import { COURIERS, type CourierId } from "../_lib/types";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  PageHeader,
  SetupNote,
  StatCard,
  StatusPill,
  inputCls,
} from "../_lib/ui";
import { codAmount, formatBdt, formatDate, productAmount, timeAgo } from "../_lib/helpers";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/** One row of courier_accounts (migration 0007). */
type CourierAccountRow = {
  id?: string;
  provider: CourierId;
  api_key: string;
  api_secret: string;
  store_id: string;
  is_active: boolean;
  /** True when the connection lives only in this browser (table missing). */
  deviceOnly: boolean;
};

type ConnectForm = { apiKey: string; apiSecret: string; storeId: string };

const EMPTY_FORM: ConnectForm = { apiKey: "", apiSecret: "", storeId: "" };

function isCourierId(v: string): v is CourierId {
  return COURIERS.some((c) => c.id === v);
}

function courierLabel(id: string | null): string {
  if (!id) return "Not recorded";
  return COURIERS.find((c) => c.id === id)?.label ?? id;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ShippingPage() {
  const d = useDashboard();

  /* Courier accounts: null = still checking, false = table missing. */
  const [tableReady, setTableReady] = useState<boolean | null>(null);
  const [accounts, setAccounts] = useState<Partial<Record<CourierId, CourierAccountRow>>>({});
  const [openForm, setOpenForm] = useState<CourierId | null>(null);
  const [form, setForm] = useState<ConnectForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  /* Preferred courier comes from the provider (courier_accounts.is_preferred).
   * The provider's d.setPreferredCourier persists it; this page never
   * writes vendors.preferred_courier (dead column) or keeps local state. */

  /* ---------------- Load courier accounts (real rows only) ---------------- */
  useEffect(() => {
    if (!d.vendor?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("courier_accounts")
          .select("*")
          .eq("vendor_id", d.vendor!.id);
        if (cancelled) return;
        if (error || !data) {
          // Table missing (migration 0007 not run) or unreadable — no
          // courier can honestly show as connected.
          setTableReady(false);
          setAccounts({});
          return;
        }
        setTableReady(true);
        const next: Partial<Record<CourierId, CourierAccountRow>> = {};
        (data as Array<Record<string, unknown>>).forEach((r) => {
          const provider = String(r.provider ?? "");
          if (!isCourierId(provider)) return;
          next[provider] = {
            id: typeof r.id === "string" ? r.id : undefined,
            provider,
            api_key: String(r.api_key ?? ""),
            api_secret: String(r.api_secret ?? ""),
            store_id: String(r.store_id ?? ""),
            is_active: r.is_active !== false,
            deviceOnly: false,
          };
        });
        setAccounts(next);
      } catch {
        if (!cancelled) {
          setTableReady(false);
          setAccounts({});
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.vendor?.id]);

  /* ---------------- Derived (real orders only) ---------------- */
  const shippedOrders = useMemo(
    () => d.realOrders.filter((o) => o.order_status === "shipped"),
    [d.realOrders]
  );
  const historyOrders = useMemo(
    () =>
      d.realOrders.filter(
        (o) => o.courier_tracking_id && o.courier_tracking_id.trim() !== ""
      ),
    [d.realOrders]
  );
  /* Returns: RETURNED orders only. A cancelled-before-shipment order
   * had no money collected and nothing returned, so it must not
   * inflate "Total returned value". Cancelled orders are counted
   * separately below. */
  const returnOrders = useMemo(
    () => d.realOrders.filter((o) => o.order_status === "returned"),
    [d.realOrders]
  );
  const cancelledOrders = useMemo(
    () => d.realOrders.filter((o) => o.order_status === "cancelled"),
    [d.realOrders]
  );
  const codOrders = useMemo(
    () =>
      d.realOrders.filter(
        (o) =>
          o.payment_method === "COD" &&
          (o.order_status === "shipped" || o.order_status === "delivered")
      ),
    [d.realOrders]
  );
  const connectedCount = useMemo(
    () => COURIERS.filter((c) => accounts[c.id]?.is_active).length,
    [accounts]
  );

  /* ---------------- Connect / disconnect ---------------- */
  const openConnectForm = (provider: CourierId) => {
    const existing = accounts[provider];
    setForm(
      existing
        ? {
            apiKey: existing.api_key,
            apiSecret: existing.api_secret,
            storeId: existing.store_id,
          }
        : EMPTY_FORM
    );
    setFormError(null);
    setOpenForm(provider);
  };

  const saveConnection = async (provider: CourierId) => {
    if (!d.vendor) return;
    if (tableReady === null) {
      setFormError("Still checking whether courier accounts can be saved — please wait a moment and try again.");
      return;
    }
    if (!form.apiKey.trim()) {
      setFormError("Enter the API key from the courier's own dashboard.");
      return;
    }
    setFormError(null);
    setFormBusy(true);
    const payload = {
      api_key: form.apiKey.trim(),
      api_secret: form.apiSecret.trim(),
      store_id: form.storeId.trim(),
    };
    if (tableReady) {
      try {
        const supabase = getDashboardSupabase();
        const existing = accounts[provider];
        if (existing?.id) {
          const { error } = await supabase
            .from("courier_accounts")
            .update({ ...payload, is_active: true })
            .eq("id", existing.id);
          if (error) throw error;
          setAccounts((prev) => ({
            ...prev,
            [provider]: { ...existing, ...payload, is_active: true, deviceOnly: false },
          }));
        } else {
          const { data, error } = await supabase
            .from("courier_accounts")
            .insert({
              vendor_id: d.vendor.id,
              provider,
              ...payload,
              is_active: true,
            })
            .select("id")
            .single();
          if (error) throw error;
          setAccounts((prev) => ({
            ...prev,
            [provider]: {
              id: (data as { id?: string } | null)?.id,
              provider,
              ...payload,
              is_active: true,
              deviceOnly: false,
            },
          }));
        }
        d.showToast(`${courierLabel(provider)} credentials saved.`);
      } catch (err) {
        // The table may have vanished mid-flight or RLS blocked the write.
        // Never claim a saved connection we do not have.
        d.showToast(
          err instanceof Error
            ? `Could not save the connection: ${err.message}`
            : "Could not save the connection. Please try again."
        );
        setFormBusy(false);
        return;
      }
    } else {
      // Migration 0007 not run: keep it in this browser only, labelled so.
      setAccounts((prev) => ({
        ...prev,
        [provider]: {
          provider,
          ...payload,
          is_active: true,
          deviceOnly: true,
        },
      }));
      d.showToast(
        `${courierLabel(provider)} saved on this device only — it will save permanently once migration 0007 is run.`
      );
    }
    setFormBusy(false);
    setOpenForm(null);
  };

  const disconnect = async (provider: CourierId) => {
    const existing = accounts[provider];
    if (tableReady && existing?.id) {
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("courier_accounts")
          .delete()
          .eq("id", existing.id);
        if (error) throw error;
      } catch (err) {
        // Delete failed — keep the row and show the real error.
        d.showToast(
          err instanceof Error
            ? `Could not disconnect: ${err.message}`
            : "Could not remove the saved connection. Please try again."
        );
        return;
      }
    } else if (tableReady && existing) {
      /* The row has no id (e.g. it was saved before ids were recorded)
       * — deleting by id is impossible, so delete by vendor + provider
       * instead. Never silently pretend the DB row is gone when it
       * would reappear on reload. */
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("courier_accounts")
          .delete()
          .eq("vendor_id", d.vendor!.id)
          .eq("provider", provider);
        if (error) throw error;
      } catch (err) {
        d.showToast(
          err instanceof Error
            ? `Could not disconnect: ${err.message}`
            : "Could not remove the saved connection. Please try again."
        );
        return;
      }
    }
    // tableReady === false means device-only: there is no DB row to
    // delete, so removing it locally is the honest complete action.
    setAccounts((prev) => {
      const next = { ...prev };
      delete next[provider];
      return next;
    });
    d.showToast(`${courierLabel(provider)} disconnected.`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Shipping & Courier"
        subtitle="Connect your courier accounts and keep track of every delivery, return and COD collection. Parcels are shipped from the Orders page, with the real tracking ID."
      />

      {tableReady === false && (
        <SetupNote>
          Courier accounts save permanently once migration 0007 is run in
          Supabase — until then connections work on this device only.
        </SetupNote>
      )}

      {/* ---------- Summary ---------- */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          icon={<Truck size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Couriers with credentials"
          value={`${connectedCount} / ${COURIERS.length}`}
          sub={
            tableReady
              ? "Saved in your account"
              : "Saved on this device only"
          }
        />
        <StatCard
          icon={<PackageCheck size={16} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Shipments in transit"
          value={shippedOrders.length}
          sub="Orders marked shipped"
        />
        <StatCard
          icon={<RotateCcw size={16} />}
          iconBg="#FEF2F2"
          iconColor="#DC2626"
          label="Returns"
          value={returnOrders.length}
          sub={
            cancelledOrders.length > 0
              ? `${cancelledOrders.length} cancelled (no money collected)`
              : "Returned orders"
          }
        />
      </div>

      {/* ---------- Courier providers ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Courier Providers
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Save a courier&apos;s API key, API secret and store / merchant
            ID from that courier&apos;s own dashboard. Saving credentials is
            not an API integration — shipping is manual: create parcels in
            the courier&apos;s own app and paste the tracking ID on the
            Orders page when you ship the order.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {COURIERS.map((c) => {
            const acc = accounts[c.id];
            const connected = !!acc?.is_active;
            const isPreferred = d.preferredCourier === c.id;
            const formOpen = openForm === c.id;
            return (
              <Card key={c.id} className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0A1B3D] text-white">
                      <Truck size={20} />
                    </span>
                    <div>
                      <p className="text-[14.5px] font-extrabold text-gray-900">
                        {c.label}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-gray-400">
                        {c.label} courier service
                      </p>
                    </div>
                  </div>
                  {connected ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-[#008B74]">
                      <CheckCircle2 size={12} /> Credentials saved
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-extrabold text-gray-500">
                      <XCircle size={12} /> Not connected
                    </span>
                  )}
                </div>

                {connected && acc && (
                  <div className="mt-3 space-y-1.5 rounded-xl bg-gray-50 px-3 py-2.5 text-[12px] leading-relaxed text-gray-600">
                    {acc.store_id && (
                      <p>
                        <span className="font-bold text-gray-700">Store / Merchant ID:</span>{" "}
                        {acc.store_id}
                      </p>
                    )}
                    <p className="flex items-center gap-1.5">
                      <ShieldCheck size={13} className="text-[#008B74]" />
                      {acc.deviceOnly
                        ? "Saved on this device only — not in your account yet."
                        : "Saved in your account."}
                    </p>
                    {isPreferred && (
                      <p className="flex items-center gap-1.5 font-bold text-[#008B74]">
                        <Check size={13} /> Preferred courier
                      </p>
                    )}
                    <p className="flex items-center gap-1.5 text-gray-500">
                      Shipping is manual — create parcels in the courier&apos;s
                      own app.
                    </p>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {connected ? (
                    <>
                      <BtnOutline onClick={() => openConnectForm(c.id)}>
                        <KeyRound size={14} /> Update Credentials
                      </BtnOutline>
                      <BtnOutline onClick={() => void disconnect(c.id)}>
                        Disconnect
                      </BtnOutline>
                      {!isPreferred && (
                        <BtnPrimary onClick={() => void d.setPreferredCourier(c.id)}>
                          Set as Preferred
                        </BtnPrimary>
                      )}
                    </>
                  ) : (
                    <BtnPrimary onClick={() => openConnectForm(c.id)}>
                      <KeyRound size={14} /> Connect {c.label}
                    </BtnPrimary>
                  )}
                </div>

                {formOpen && (
                  <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                    <p className="text-[12px] font-bold text-gray-700">
                      Connect {c.label} — credentials from the courier&apos;s own
                      dashboard
                    </p>
                    <Field label="API Key">
                      <input
                        value={form.apiKey}
                        onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                        placeholder="Paste your API key"
                        autoComplete="off"
                        className={inputCls}
                      />
                    </Field>
                    <Field
                      label="API Secret"
                      hint="Keep this private — it is stored with your courier account."
                    >
                      <input
                        value={form.apiSecret}
                        onChange={(e) => setForm({ ...form, apiSecret: e.target.value })}
                        placeholder="Paste your API secret"
                        type="password"
                        autoComplete="off"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Store / Merchant ID">
                      <input
                        value={form.storeId}
                        onChange={(e) => setForm({ ...form, storeId: e.target.value })}
                        placeholder="e.g. your merchant ID"
                        autoComplete="off"
                        className={inputCls}
                      />
                    </Field>
                    {formError && (
                      <p className="text-[12px] font-bold text-red-600">{formError}</p>
                    )}
                    {!tableReady && (
                      <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-800">
                        Saved on this device only — migration 0007 has not been
                        run yet, so this connection is not stored in your account.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <BtnPrimary
                        disabled={formBusy || tableReady === null}
                        onClick={() => void saveConnection(c.id)}
                      >
                        {formBusy ? "Saving…" : tableReady === null ? "Checking…" : "Save Connection"}
                      </BtnPrimary>
                      <BtnOutline onClick={() => setOpenForm(null)}>Cancel</BtnOutline>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {/* ---------- Delivery charges ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Delivery Charges
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Reference rates. The actual charge on an order comes from that
            product&apos;s own delivery settings.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="p-4 sm:p-5">
            <p className="text-[12px] font-bold text-gray-500">Inside Dhaka</p>
            <p className="mt-1.5 text-[24px] font-extrabold tracking-tight text-gray-900">
              {formatBdt(60)}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
              Default rate for deliveries inside Dhaka.
            </p>
          </Card>
          <Card className="p-4 sm:p-5">
            <p className="text-[12px] font-bold text-gray-500">Outside Dhaka</p>
            <p className="mt-1.5 text-[24px] font-extrabold tracking-tight text-gray-900">
              {formatBdt(130)}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
              Default rate for deliveries outside Dhaka.
            </p>
          </Card>
        </div>
        {d.products.length > 0 && (
          <Card className="mt-3 divide-y divide-gray-100">
            <p className="px-4 py-3 text-[12px] font-bold text-gray-500 sm:px-5">
              Per-product delivery charges (from each product&apos;s settings)
            </p>
            {d.products.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5"
              >
                <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-gray-900">
                  {p.title}
                </p>
                <p className="shrink-0 text-[12.5px] text-gray-600">
                  Inside {formatBdt(p.delivery_inside_dhaka)} · Outside{" "}
                  {formatBdt(p.delivery_outside_dhaka)}
                  {p.free_delivery_above !== null && (
                    <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#008B74]">
                      Free above {formatBdt(p.free_delivery_above)}
                    </span>
                  )}
                </p>
              </div>
            ))}
          </Card>
        )}
      </section>

      {/* ---------- Delivery History ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Delivery History
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Every order with a tracking ID, newest first.
          </p>
        </div>
        {historyOrders.length === 0 ? (
          <EmptyState
            icon={<Truck size={26} />}
            title="No shipments yet"
            body="Orders you ship with a tracking ID will appear here with their courier, status and date."
          />
        ) : (
          <Card className="divide-y divide-gray-100">
            {historyOrders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Truck size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold text-gray-900">
                    #LB-{o.order_number} — {o.product_title}
                  </p>
                  <p className="mt-0.5 text-[12px] text-gray-500">
                    Tracking:{" "}
                    <button
                      type="button"
                      className="font-bold text-gray-800 underline decoration-dotted underline-offset-2"
                      onClick={() =>
                        void d.handleCopy(
                          `tracking-${o.id}`,
                          o.courier_tracking_id ?? "",
                          "Tracking ID copied!"
                        )
                      }
                    >
                      {o.courier_tracking_id}
                    </button>
                    {" · "}
                    {courierLabel(o.courier_name)}
                    {" · "}
                    {formatDate(o.created_at)} ({timeAgo(o.minutes_ago)})
                  </p>
                </div>
                <StatusPill status={o.order_status} />
              </div>
            ))}
          </Card>
        )}
      </section>

      {/* ---------- Return Management ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Return Management
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Returned orders, with the amounts involved. Cancelled orders
            are not counted here — no money was collected on a cancelled
            order, so there is nothing to return.
            {cancelledOrders.length > 0 && (
              <span className="block">
                {cancelledOrders.length} cancelled {cancelledOrders.length === 1 ? "order" : "orders"} — no money collected, not counted in the returned value below.
              </span>
            )}
          </p>
        </div>
        {returnOrders.length === 0 ? (
          <EmptyState
            icon={<RotateCcw size={26} />}
            title={cancelledOrders.length > 0 ? "No returns yet" : "No returns or cancellations"}
            body={
              cancelledOrders.length > 0
                ? `You have ${cancelledOrders.length} cancelled ${cancelledOrders.length === 1 ? "order" : "orders"} (no money was collected on ${cancelledOrders.length === 1 ? "it" : "them"}), but no returned orders yet. Returned orders will be listed here with their amounts.`
                : "Returned and cancelled orders will be listed here with their amounts."
            }
          />
        ) : (
          <Card className="divide-y divide-gray-100">
            {returnOrders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold text-gray-900">
                    #LB-{o.order_number} — {o.product_title}
                  </p>
                  <p className="mt-0.5 text-[12px] text-gray-500">
                    {o.customer_name} · {formatDate(o.created_at)} ·{" "}
                    {o.payment_method}
                  </p>
                </div>
                <p className="shrink-0 text-[13.5px] font-extrabold text-gray-900">
                  {formatBdt(codAmount(o))}
                </p>
                <StatusPill status={o.order_status} />
              </div>
            ))}
          </Card>
        )}
      </section>

      {/* ---------- COD record ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            COD Collection Record
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Cash on delivery to collect from the courier for shipped and
            delivered COD orders — product amount plus delivery charge.
          </p>
        </div>
        {codOrders.length === 0 ? (
          <EmptyState
            icon={<Banknote size={26} />}
            title="No COD to collect yet"
            body="Shipped and delivered COD orders will be listed here with the exact amount the courier should hand over."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="divide-y divide-gray-100">
              {codOrders.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-bold text-gray-900">
                      #LB-{o.order_number} — {o.customer_name}
                    </p>
                    <p className="mt-0.5 text-[12px] text-gray-500">
                      {o.product_title} · {formatDate(o.created_at)}
                      {o.courier_tracking_id ? ` · ${o.courier_tracking_id}` : ""}
                    </p>
                  </div>
                  <p className="shrink-0 text-right text-[12.5px] leading-relaxed text-gray-600">
                    Product {formatBdt(productAmount(o))}
                    <br />
                    Delivery {formatBdt(o.delivery_charge)}
                  </p>
                  <p className="w-24 shrink-0 text-right text-[13.5px] font-extrabold text-gray-900">
                    {formatBdt(codAmount(o))}
                  </p>
                  <StatusPill status={o.order_status} />
                </div>
              ))}
            </div>
          </Card>
        )}
      </section>

    </div>
  );
}
