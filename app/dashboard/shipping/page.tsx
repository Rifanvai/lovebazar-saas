"use client";

/**
 * Love Bazar Seller Dashboard — Shipping & Courier
 * Route: app/dashboard/shipping/page.tsx
 *
 * Courier connections, parcel creation, delivery charges, delivery
 * history, shipment cancellation, returns and COD collection — all from
 * REAL data only.
 *
 * Honesty rules (hard):
 * - A courier shows "Connected" ONLY when a row exists in the
 *   courier_accounts table (migration 0007) for this vendor + provider.
 *   Before migration 0007 runs, the table does not exist, so every
 *   provider shows "Not connected" and any connection is kept in
 *   component state only, labelled "Saved on this device only".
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
  Package,
  PackageCheck,
  RotateCcw,
  ShieldCheck,
  Truck,
  Undo2,
  XCircle,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import { COURIERS, type CourierId, type OrderRow } from "../_lib/types";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SetupNote,
  StatCard,
  StatusPill,
  Toggle,
  inputCls,
} from "../_lib/ui";
import { formatBdt, formatDate, timeAgo } from "../_lib/helpers";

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

  /* Preferred courier: session state until migration 0007 persists it. */
  const [preferred, setPreferred] = useState<CourierId | null>(null);
  const [preferredSaved, setPreferredSaved] = useState(false);

  /* Create Parcel */
  const [parcelOrderId, setParcelOrderId] = useState("");
  const [parcelCourier, setParcelCourier] = useState<CourierId>("steadfast");
  const [trackingId, setTrackingId] = useState("");
  const [parcelBusy, setParcelBusy] = useState(false);

  /* Cancel shipment confirm dialog */
  const [cancelTarget, setCancelTarget] = useState<OrderRow | null>(null);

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
        const pref = (data as Array<Record<string, unknown>>).find(
          (r) => r.is_preferred === true
        );
        if (pref && isCourierId(String(pref.provider ?? ""))) {
          setPreferred(String(pref.provider) as CourierId);
          setPreferredSaved(true);
        }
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
  const returnOrders = useMemo(
    () =>
      d.realOrders.filter(
        (o) => o.order_status === "returned" || o.order_status === "cancelled"
      ),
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
  const codTotal = useMemo(
    () => codOrders.reduce((s, o) => s + o.total_amount + o.delivery_charge, 0),
    [codOrders]
  );
  const returnsTotal = useMemo(
    () => returnOrders.reduce((s, o) => s + o.total_amount + o.delivery_charge, 0),
    [returnOrders]
  );
  const connectedCount = useMemo(
    () => COURIERS.filter((c) => accounts[c.id]?.is_active).length,
    [accounts]
  );
  const shippableOrders = useMemo(
    () =>
      d.realOrders.filter((o) => o.is_unlocked && o.order_status === "confirmed"),
    [d.realOrders]
  );
  const parcelOrder = shippableOrders.find((o) => o.id === parcelOrderId) ?? null;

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
        d.showToast(`${courierLabel(provider)} connected and saved.`);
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
        await supabase.from("courier_accounts").delete().eq("id", existing.id);
      } catch {
        d.showToast("Could not remove the saved connection. Please try again.");
        return;
      }
    }
    setAccounts((prev) => {
      const next = { ...prev };
      delete next[provider];
      return next;
    });
    if (preferred === provider) {
      setPreferred(null);
      setPreferredSaved(false);
    }
    d.showToast(`${courierLabel(provider)} disconnected.`);
  };

  const setPreferredCourier = async (provider: CourierId) => {
    setPreferred(provider);
    if (tableReady && d.vendor) {
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({ preferred_courier: provider })
          .eq("id", d.vendor.id);
        if (error) throw error;
        setPreferredSaved(true);
        d.showToast(`${courierLabel(provider)} set as your preferred courier.`);
      } catch {
        setPreferredSaved(false);
        d.showToast(
          "Preferred courier saved for this session — it will save permanently once migration 0007 is run."
        );
      }
    } else {
      setPreferredSaved(false);
      d.showToast(
        "Preferred courier saved for this session — it will save permanently once migration 0007 is run."
      );
    }
  };

  /* ---------------- Create Parcel ---------------- */
  const submitParcel = async () => {
    if (!parcelOrder) {
      d.showToast("Choose an order to ship first.");
      return;
    }
    const tracking = trackingId.trim();
    if (!tracking) {
      d.showToast("Enter the real tracking ID from the courier's own app or website.");
      return;
    }
    setParcelBusy(true);
    await d.shipOrder(parcelOrder, parcelCourier, tracking);
    setParcelBusy(false);
    setParcelOrderId("");
    setTrackingId("");
  };

  /* ---------------- Cancel shipment ---------------- */
  const confirmCancel = async () => {
    if (!cancelTarget) return;
    const order = cancelTarget;
    setCancelTarget(null);
    await d.changeOrderStatus(order, "cancelled");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Shipping & Courier"
        subtitle="Connect your courier accounts, create parcels with real tracking IDs, and keep track of every delivery, return and COD collection."
      />

      {!tableReady && (
        <SetupNote>
          Courier accounts save permanently once migration 0007 is run in
          Supabase — until then connections work on this device only.
        </SetupNote>
      )}

      {/* ---------- Summary ---------- */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={<Truck size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Couriers connected"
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
          icon={<Banknote size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="COD to collect"
          value={formatBdt(codTotal)}
          sub={`${codOrders.length} shipped / delivered COD order${codOrders.length === 1 ? "" : "s"}`}
        />
        <StatCard
          icon={<RotateCcw size={16} />}
          iconBg="#FEF2F2"
          iconColor="#DC2626"
          label="Returns & cancelled"
          value={returnOrders.length}
          sub={`${formatBdt(returnsTotal)} in returned value`}
        />
      </div>

      {/* ---------- Courier providers ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Courier Providers
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Connect a courier with the API key, API secret and store / merchant
            ID from that courier&apos;s own dashboard. Only a saved account
            counts as connected.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {COURIERS.map((c) => {
            const acc = accounts[c.id];
            const connected = !!acc?.is_active;
            const isPreferred = preferred === c.id;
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
                      <CheckCircle2 size={12} /> Connected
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
                        {preferredSaved ? "" : " (this session only)"}
                      </p>
                    )}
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
                        <BtnPrimary onClick={() => void setPreferredCourier(c.id)}>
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
                        disabled={formBusy}
                        onClick={() => void saveConnection(c.id)}
                      >
                        {formBusy ? "Saving…" : "Save Connection"}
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

      {/* ---------- Create Parcel ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Create Parcel
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Pick an unlocked, confirmed order, choose the courier, and enter
            the real tracking ID from the courier&apos;s own app or website.
            Tracking IDs are never generated here.
          </p>
        </div>
        {shippableOrders.length === 0 ? (
          <EmptyState
            icon={<Package size={26} />}
            title="No orders ready to ship"
            body="Unlocked and confirmed orders appear here. Unlock an order from the Orders page first, then come back to create its parcel."
            action={
              <a
                href="/dashboard/orders"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#D94804] active:scale-[0.98]"
              >
                <Package size={15} /> Go to Orders
              </a>
            }
          />
        ) : (
          <Card className="p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Order">
                <select
                  value={parcelOrderId}
                  onChange={(e) => setParcelOrderId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Choose an order…</option>
                  {shippableOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      #LB-{o.order_number} — {o.product_title} ({o.customer_name})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Courier">
                <select
                  value={parcelCourier}
                  onChange={(e) =>
                    setParcelCourier(e.target.value as CourierId)
                  }
                  className={inputCls}
                >
                  {COURIERS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                      {preferred === c.id ? " (Preferred)" : ""}
                      {accounts[c.id]?.is_active ? "" : " — not connected"}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mt-3">
              <Field
                label="Tracking ID (from the courier's own app / website)"
                hint="Copy the tracking ID the courier gave you when you booked the parcel. Never type a made-up ID — customers track this number."
              >
                <input
                  value={trackingId}
                  onChange={(e) => setTrackingId(e.target.value)}
                  placeholder="e.g. the tracking ID from Pathao / Steadfast / RedX / eCourier"
                  autoComplete="off"
                  className={inputCls}
                />
              </Field>
            </div>
            {parcelOrder && (
              <div className="mt-3 rounded-xl bg-gray-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-gray-600">
                <span className="font-bold text-gray-800">
                  #LB-{parcelOrder.order_number}
                </span>{" "}
                — {parcelOrder.customer_name} · {parcelOrder.customer_address} ·{" "}
                {parcelOrder.delivery_zone} · COD {formatBdt(parcelOrder.total_amount + parcelOrder.delivery_charge)}
              </div>
            )}
            <div className="mt-4">
              <BtnPrimary
                disabled={!parcelOrderId || !trackingId.trim() || parcelBusy}
                onClick={() => void submitParcel()}
              >
                <Truck size={15} />
                {parcelBusy ? "Creating parcel…" : "Create Parcel & Mark Shipped"}
              </BtnPrimary>
            </div>
          </Card>
        )}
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
              {formatBdt(120)}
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

      {/* ---------- Cancel Shipment ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Cancel Shipment
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Cancel a shipment that is already on its way. Remember to cancel
            the shipment in the courier&apos;s own app as well.
          </p>
        </div>
        {shippedOrders.length === 0 ? (
          <EmptyState
            icon={<Undo2 size={26} />}
            title="No shipments to cancel"
            body="Shipped orders appear here. When you cancel one, also cancel it in the courier's own app so the rider does not deliver it."
          />
        ) : (
          <Card className="divide-y divide-gray-100">
            {shippedOrders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold text-gray-900">
                    #LB-{o.order_number} — {o.product_title}
                  </p>
                  <p className="mt-0.5 text-[12px] text-gray-500">
                    {courierLabel(o.courier_name)}
                    {o.courier_tracking_id ? ` · ${o.courier_tracking_id}` : ""}
                    {" · "}
                    {formatDate(o.created_at)}
                  </p>
                </div>
                <BtnOutline
                  className="border-red-200 text-red-600 hover:bg-red-50"
                  onClick={() => setCancelTarget(o)}
                >
                  <XCircle size={14} /> Cancel Shipment
                </BtnOutline>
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
            Returned and cancelled orders, with the amounts involved.
          </p>
        </div>
        {returnOrders.length === 0 ? (
          <EmptyState
            icon={<RotateCcw size={26} />}
            title="No returns or cancellations"
            body="Returned and cancelled orders will be listed here with their amounts."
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
                  {formatBdt(o.total_amount + o.delivery_charge)}
                </p>
                <StatusPill status={o.order_status} />
              </div>
            ))}
            <div className="flex items-center justify-between bg-gray-50 px-4 py-3 sm:px-5">
              <p className="text-[12.5px] font-bold text-gray-600">
                Total returned value
              </p>
              <p className="text-[14px] font-extrabold text-gray-900">
                {formatBdt(returnsTotal)}
              </p>
            </div>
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
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0A1B3D] px-4 py-4 sm:px-5">
              <p className="text-[12px] font-bold uppercase tracking-wide text-white/60">
                Total COD to collect
              </p>
              <p className="text-[22px] font-extrabold leading-none text-white">
                {formatBdt(codTotal)}
              </p>
            </div>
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
                    Product {formatBdt(o.total_amount)}
                    <br />
                    Delivery {formatBdt(o.delivery_charge)}
                  </p>
                  <p className="w-24 shrink-0 text-right text-[13.5px] font-extrabold text-gray-900">
                    {formatBdt(o.total_amount + o.delivery_charge)}
                  </p>
                  <StatusPill status={o.order_status} />
                </div>
              ))}
            </div>
          </Card>
        )}
      </section>

      {/* ---------- Cancel confirm dialog ---------- */}
      {cancelTarget && (
        <Modal
          title="Cancel this shipment?"
          subtitle="The order will be marked cancelled. Cancel the shipment in the courier's own app as well, so the rider does not deliver it."
          onClose={() => setCancelTarget(null)}
        >
          <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-[13px] leading-relaxed text-gray-700">
            <span className="font-bold">#LB-{cancelTarget.order_number}</span> —{" "}
            {cancelTarget.product_title}
            <br />
            {courierLabel(cancelTarget.courier_name)}
            {cancelTarget.courier_tracking_id
              ? ` · ${cancelTarget.courier_tracking_id}`
              : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <BtnPrimary
              className="bg-red-600 hover:bg-red-700"
              onClick={() => void confirmCancel()}
            >
              <XCircle size={15} /> Yes, Cancel Shipment
            </BtnPrimary>
            <BtnOutline onClick={() => setCancelTarget(null)}>
              Keep Shipment
            </BtnOutline>
          </div>
        </Modal>
      )}

      {/* Preferred-courier persistence note */}
      {!preferredSaved && preferred && (
        <p className="text-[12px] leading-relaxed text-gray-400">
          Your preferred courier ({courierLabel(preferred)}) is saved for this
          session only — it will save permanently once migration 0007 is run.
        </p>
      )}
    </div>
  );
}
