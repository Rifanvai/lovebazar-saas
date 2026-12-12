"use client";

/**
 * Love Bazar Seller Dashboard — Settings
 * Route: app/dashboard/settings/page.tsx
 *
 * Five sections, each in its own card:
 *  1. Seller Profile — name only (phone lives on My Store only), saved
 *     to the vendors row.
 *  2. Account & Security — password change (supabase.auth.updateUser).
 *     Sign-out lives on the Account page only.
 *  3. Payment Details — the vendor's own bKash / Nagad numbers,
 *     each with an account type (Personal / Agent / Merchant) and
 *     optional instructions for customers (M5 checkout build).
 *     Customers pay the seller DIRECTLY on these numbers (COD cash
 *     comes via the courier); Love Bazar never holds seller money, so
 *     these are not a payout / withdrawal destination. Saved to
 *     vendors.payment_details in the database. Numbers are loaded back
 *     from the database — never kept only in this session. A load or
 *     save failure shows the real error and never claims success.
 *  4. Marketing & Pixels — Facebook Pixel ID, CAPI token, TikTok
 *     Pixel ID (moved here from the Products page, their only home).
 *  5. Courier Settings — a link card to /dashboard/shipping (no
 *     duplication of the shipping page).
 *  6. Notification Preferences — order sound + new-order / payment /
 *     stock toggles, persisted in localStorage (lb-notif-prefs). The
 *     toggles are read by the notifications page and the header bell
 *     (see ../_lib/notifications) — turning one off hides that type.
 *
 * Store name, phone, slug and address live on My Store only — there is
 * no Business Information section here. The vendor's phone is edited
 * in exactly one place (My Store → Contact Number).
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CreditCard,
  KeyRound,
  Megaphone,
  ShieldCheck,
  Truck,
  UserRound,
  Volume2,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import { BD_MOBILE_RE } from "../_lib/types";
import {
  BtnPrimary,
  Card,
  Field,
  PageHeader,
  Toggle,
  inputCls,
} from "../_lib/ui";
import {
  DEFAULT_NOTIF_PREFS,
  NOTIF_PREFS_KEY,
  readNotifPrefs,
  type NotifPrefs,
} from "../_lib/notifications";
import { cn } from "../../../lib/utils/cn";

function SectionTitle({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <div className="mb-4">
      <p className="flex items-center gap-2 text-[15px] font-extrabold text-gray-900">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]">
          {icon}
        </span>
        {title}
      </p>
      {hint && <p className="mt-1.5 pl-10 text-[12.5px] leading-relaxed text-gray-500">{hint}</p>}
    </div>
  );
}

export default function SettingsPage() {
  const d = useDashboard();

  /* ---------------- Seller Profile ---------------- */
  const [fullName, setFullName] = useState("");
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  /* ---------------- Account & Security ---------------- */
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  /* ---------------- Payment Details ---------------- */
  const [bkash, setBkash] = useState("");
  const [nagad, setNagad] = useState("");
  /* M5 (checkout build): per-method account type + instructions,
   * stored inside the same vendors.payment_details JSON — no schema
   * change needed. Account type is one of Personal / Agent /
   * Merchant (the three account kinds bKash and Nagad actually
   * offer); empty means "no type shown" — no default is forced, so
   * nothing is ever claimed about the seller's account that they
   * did not choose. Instructions are free text shown to the customer
   * under the number on the product page. */
  const ACCOUNT_TYPES = ["Personal", "Agent", "Merchant"] as const;
  const [bkashAccountType, setBkashAccountType] = useState("");
  const [nagadAccountType, setNagadAccountType] = useState("");
  const [bkashInstructions, setBkashInstructions] = useState("");
  const [nagadInstructions, setNagadInstructions] = useState("");
  /* Fake-order protection: advance delivery charge opt-in, stored
     in the same payment_details JSON. */
  const [advanceDelivery, setAdvanceDelivery] = useState(false);
  const [paymentLoadError, setPaymentLoadError] = useState<string | null>(null);
  const [paymentLoaded, setPaymentLoaded] = useState(false);
  /* Bumped on window focus after a failed load, so the payment
   * numbers get another chance without a full page reload. */
  const [paymentRetry, setPaymentRetry] = useState(0);
  const [paymentMsg, setPaymentMsg] = useState<string | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);

  /* ---------------- Notification Preferences ---------------- */
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_NOTIF_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  const vendorId = d.vendor?.id ?? null;
  const vendorEmail = d.vendor?.email ?? "";

  // Fill the form once the vendor loads.
  useEffect(() => {
    if (!d.vendor) return;
    setFullName(d.vendor.full_name ?? "");
  }, [d.vendor]);

  // Load the saved payment numbers from vendors.payment_details.
  // On a load failure, say so honestly — never fall back to keeping
  // numbers on this device only. The guard is only set on SUCCESS:
  // after a failure the load is retried when the page regains focus,
  // so one failed attempt never blocks the section forever.
  useEffect(() => {
    if (!vendorId || paymentLoaded) return;
    let cancelled = false;
    (async () => {
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("vendors")
          .select("payment_details")
          .eq("id", vendorId)
          .single();
        if (cancelled) return;
        if (error) {
          setPaymentLoadError("Could not load payment details — please try again.");
          return;
        }
        const details = (data as { payment_details?: unknown } | null)?.payment_details as
          | {
              bkash?: unknown;
              nagad?: unknown;
              bkash_account_type?: unknown;
              nagad_account_type?: unknown;
              bkash_instructions?: unknown;
              nagad_instructions?: unknown;
              advance_delivery_enabled?: unknown;
            }
          | null;
        if (details && typeof details === "object") {
          if (typeof details.bkash === "string") setBkash(details.bkash);
          if (typeof details.nagad === "string") setNagad(details.nagad);
          /* Only the three offered types are loaded back; anything
             else stored (e.g. by an older build) is treated as unset
             rather than shown as a value the seller cannot pick. */
          if (
            typeof details.bkash_account_type === "string" &&
            (ACCOUNT_TYPES as readonly string[]).includes(details.bkash_account_type)
          )
            setBkashAccountType(details.bkash_account_type);
          if (
            typeof details.nagad_account_type === "string" &&
            (ACCOUNT_TYPES as readonly string[]).includes(details.nagad_account_type)
          )
            setNagadAccountType(details.nagad_account_type);
          if (typeof details.bkash_instructions === "string")
            setBkashInstructions(details.bkash_instructions);
          if (typeof details.nagad_instructions === "string")
            setNagadInstructions(details.nagad_instructions);
          setAdvanceDelivery(details.advance_delivery_enabled === true);
        }
        setPaymentLoadError(null);
        setPaymentLoaded(true);
      } catch {
        if (!cancelled) setPaymentLoadError("Could not load payment details — please try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendorId, paymentLoaded, paymentRetry]);

  // Retry the payment-details load when the page regains focus after
  // a failure (paymentLoaded stays false until a load succeeds).
  useEffect(() => {
    if (!paymentLoadError) return;
    const onFocus = () => setPaymentRetry((n) => n + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [paymentLoadError]);

  // Notification preferences live in localStorage (UI preferences only).
  // They are read through the shared helper so Settings, the
  // notifications page and the header bell all use the same key/defaults.
  useEffect(() => {
    setPrefs(readNotifPrefs());
    setPrefsLoaded(true);
  }, []);

  /* The header bell only refreshes on mount/focus, so every change of
   * a notification toggle dispatches 'lb-notif-changed' for the
   * layout listener. The first run (initial load from storage) is
   * skipped — nothing changed yet. */
  const prefsFirstRun = useRef(true);
  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      window.localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* storage unavailable — preferences stay for this session */
    }
    if (prefsFirstRun.current) {
      prefsFirstRun.current = false;
      return;
    }
    window.dispatchEvent(new CustomEvent("lb-notif-changed"));
  }, [prefs, prefsLoaded]);

  /* ---------------- Actions ---------------- */

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    if (!vendorId) return;
    const name = fullName.trim();
    if (name.length < 2) {
      setProfileMsg("Please enter your full name.");
      return;
    }
    setProfileBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({ full_name: name })
        .eq("id", vendorId);
      if (error) throw error;
      setProfileMsg("Profile saved.");
      d.showToast("Profile saved.");
      await d.refresh();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setProfileBusy(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    if (newPassword.length < 6) {
      setPasswordMsg("Your new password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg("The two passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMsg("Password changed — you stay signed in on this device.");
      d.showToast("Password changed.");
    } catch (err) {
      setPasswordMsg(err instanceof Error ? err.message : "Could not change your password.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const savePaymentDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentMsg(null);
    const cleanBkash = bkash.trim().replace(/[\s-]/g, "");
    const cleanNagad = nagad.trim().replace(/[\s-]/g, "");
    if (cleanBkash && !BD_MOBILE_RE.test(cleanBkash)) {
      setPaymentMsg("Enter a valid 11-digit bKash number (01XXXXXXXXX).");
      return;
    }
    if (cleanNagad && !BD_MOBILE_RE.test(cleanNagad)) {
      setPaymentMsg("Enter a valid 11-digit Nagad number (01XXXXXXXXX).");
      return;
    }
    if (!vendorId) return;
    setPaymentBusy(true);
    try {
      const supabase = getDashboardSupabase();
      /* M5: account type / instructions ride in the same JSON —
       * empty type/instructions save as null (no forced default).
       * Number fields + BD-mobile validation are untouched. */
      const { error } = await supabase
        .from("vendors")
        .update({
          payment_details: {
            bkash: cleanBkash || null,
            nagad: cleanNagad || null,
            bkash_account_type: bkashAccountType.trim() || null,
            nagad_account_type: nagadAccountType.trim() || null,
            bkash_instructions: bkashInstructions.trim() || null,
            nagad_instructions: nagadInstructions.trim() || null,
            advance_delivery_enabled: advanceDelivery,
          },
        })
        .eq("id", vendorId);
      if (error) throw error;
      setPaymentLoadError(null);
      setPaymentMsg("Payment details saved — customers pay you directly on these numbers.");
      d.showToast("Payment details saved.");
    } catch (err) {
      // Save failed: show the REAL error and do NOT claim it saved.
      // The numbers stay in the form so the vendor can retry; they are
      // never silently kept "on this device only".
      setPaymentMsg(
        `Could not save payment details: ${err instanceof Error ? err.message : "Unknown error."} Please try again.`
      );
    } finally {
      setPaymentBusy(false);
    }
  };

  const prefRow = (
    key: keyof NotifPrefs,
    title: string,
    desc: string
  ) => (
    <div className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-[13.5px] font-bold text-gray-800">{title}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">{desc}</p>
      </div>
      <Toggle
        checked={prefs[key]}
        onChange={(v) => setPrefs((p) => ({ ...p, [key]: v }))}
        label={title}
      />
    </div>
  );

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Settings"
        subtitle="Your profile, account security, direct-payment numbers, marketing pixels and notification preferences."
      />

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          {/* 1. Seller Profile */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<UserRound size={16} />}
              title="Seller Profile"
              hint="This is how your name appears on your store and in order messages."
            />
            <form onSubmit={saveProfile} className="space-y-3">
              <Field label="Full name">
                <input
                  className={inputCls}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  maxLength={80}
                />
              </Field>
              <Field label="Email" hint="Your login email cannot be changed here.">
                <input className={cn(inputCls, "bg-gray-50 text-gray-500")} value={vendorEmail} readOnly />
              </Field>
              <p className="text-[12px] leading-relaxed text-gray-500">
                Your contact number is edited on the{" "}
                <Link href="/dashboard/store" className="font-bold text-[#F85606] underline">
                  My Store
                </Link>{" "}
                page.
              </p>
              {profileMsg && (
                <p className={cn("text-[12px] font-bold", profileMsg === "Profile saved." ? "text-[#008B74]" : "text-red-600")}>
                  {profileMsg}
                </p>
              )}
              <BtnPrimary type="submit" disabled={profileBusy}>
                {profileBusy ? "Saving…" : "Save Profile"}
              </BtnPrimary>
            </form>
          </Card>

          {/* 2. Account & Security */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<ShieldCheck size={16} />}
              title="Account & Security"
              hint="Change your password. To sign out, use Log Out on the Account page."
            />
            <form onSubmit={changePassword} className="space-y-3">
              <Field label="New password" hint="At least 6 characters.">
                <input
                  className={inputCls}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Confirm new password">
                <input
                  className={inputCls}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Type the new password again"
                  autoComplete="new-password"
                />
              </Field>
              {passwordMsg && (
                <p
                  className={cn(
                    "text-[12px] font-bold",
                    passwordMsg.startsWith("Password changed") ? "text-[#008B74]" : "text-red-600"
                  )}
                >
                  {passwordMsg}
                </p>
              )}
              <BtnPrimary type="submit" disabled={passwordBusy}>
                <KeyRound size={15} /> {passwordBusy ? "Changing…" : "Change Password"}
              </BtnPrimary>
            </form>
          </Card>

          {/* 5. Courier Settings (link card) */}
          <Link href="/dashboard/shipping" className="block">
            <Card className="flex items-center gap-3 p-4 transition hover:shadow-md sm:p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Truck size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-extrabold text-gray-900">Courier Settings</span>
                <span className="mt-0.5 block text-[12.5px] leading-relaxed text-gray-500">
                  Connect Steadfast, Pathao, RedX or eCourier with your real API credentials.
                </span>
              </span>
              <ArrowRight size={18} className="shrink-0 text-gray-400" />
            </Card>
          </Link>
        </div>

        <div className="space-y-4">
          {/* 4. Payment Details */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<CreditCard size={16} />}
              title="Payment Details"
              hint="Your own bKash and Nagad numbers — customers pay you directly on these numbers. Love Bazar never holds your money."
            />
            {paymentLoadError && (
              <p className="mb-3 text-[12px] font-bold leading-relaxed text-red-600">
                {paymentLoadError}
              </p>
            )}
            <form onSubmit={savePaymentDetails} className="space-y-4">
              {/* bKash — number + account type + instructions (M5). */}
              <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                <Field label="bKash number (customers pay you directly)">
                  <input
                    className={inputCls}
                    value={bkash}
                    onChange={(e) => setBkash(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    inputMode="tel"
                    maxLength={13}
                  />
                </Field>
                <Field label="bKash account type">
                  <select
                    className={inputCls}
                    value={bkashAccountType}
                    onChange={(e) => setBkashAccountType(e.target.value)}
                  >
                    <option value="">No type shown</option>
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="bKash instructions for customers (optional)"
                  hint="Shown under your number on the product page, e.g. “Send money to this number and enter the TrxID.”"
                >
                  <textarea
                    className={`${inputCls} h-auto min-h-[64px] py-2.5 leading-relaxed`}
                    value={bkashInstructions}
                    onChange={(e) => setBkashInstructions(e.target.value)}
                    placeholder="Send money to this number and enter the TrxID."
                    maxLength={200}
                  />
                </Field>
              </div>
              {/* Nagad — number + account type + instructions (M5). */}
              <div className="space-y-3 rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                <Field label="Nagad number (customers pay you directly)">
                  <input
                    className={inputCls}
                    value={nagad}
                    onChange={(e) => setNagad(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    inputMode="tel"
                    maxLength={13}
                  />
                </Field>
                <Field label="Nagad account type">
                  <select
                    className={inputCls}
                    value={nagadAccountType}
                    onChange={(e) => setNagadAccountType(e.target.value)}
                  >
                    <option value="">No type shown</option>
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Nagad instructions for customers (optional)"
                  hint="Shown under your number on the product page, e.g. “Send money to this number and enter the TrxID.”"
                >
                  <textarea
                    className={`${inputCls} h-auto min-h-[64px] py-2.5 leading-relaxed`}
                    value={nagadInstructions}
                    onChange={(e) => setNagadInstructions(e.target.value)}
                    placeholder="Send money to this number and enter the TrxID."
                    maxLength={200}
                  />
                </Field>
              </div>
              {/* Fake-order protection toggle. Enabling probes the
                  advance columns (migration 0025) first — without
                  them checkout could not store the advance TrxID,
                  so the toggle refuses with an honest message. */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-orange-100 bg-orange-50/60 p-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-gray-800">
                    Advance Delivery Charge (fake-order protection)
                  </p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">
                    COD customers must send the delivery charge first via
                    your bKash/Nagad number and enter the TrxID. Product
                    price is still paid on delivery. Needs a bKash or
                    Nagad number above.
                  </p>
                </div>
                <Toggle
                  checked={advanceDelivery}
                  onChange={(v) => {
                    if (!v) {
                      setAdvanceDelivery(false);
                      return;
                    }
                    void (async () => {
                      try {
                        const supabase = getDashboardSupabase();
                        const { error } = await supabase
                          .from("orders")
                          .select("advance_delivery_amount")
                          .limit(1);
                        if (error) {
                          setPaymentMsg(
                            "Advance delivery needs migration 0025 (fake-order protection) run in Supabase first. Please run it, then turn this on."
                          );
                          return;
                        }
                        setAdvanceDelivery(true);
                      } catch {
                        setPaymentMsg(
                          "Could not check the database. Please try again."
                        );
                      }
                    })();
                  }}
                  label="Advance Delivery Charge"
                />
              </div>
              {paymentMsg && (
                <p
                  className={cn(
                    "text-[12px] font-bold leading-relaxed",
                    paymentMsg.startsWith("Payment details saved") ? "text-[#008B74]" : "text-red-600"
                  )}
                >
                  {paymentMsg}
                </p>
              )}
              <BtnPrimary type="submit" disabled={paymentBusy}>
                {paymentBusy ? "Saving…" : "Save Payment Details"}
              </BtnPrimary>
            </form>
          </Card>

          {/* 4. Marketing & Pixels */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<Megaphone size={16} />}
              title="Marketing & Pixels"
              hint="Connect your ad pixels so Facebook and TikTok can track sales from your store and landing pages."
            />
            <form onSubmit={(e) => void d.pixels.save(e)} className="space-y-3">
              <Field label="Facebook Pixel ID">
                <input
                  value={d.pixels.pixel}
                  onChange={(e) => d.pixels.setPixel(e.target.value)}
                  placeholder="e.g. 123456789012345"
                  className={inputCls}
                />
              </Field>
              <Field label="Facebook CAPI Token">
                <input
                  value={d.pixels.capi}
                  onChange={(e) => d.pixels.setCapi(e.target.value)}
                  placeholder="Paste your CAPI access token"
                  type="password"
                  autoComplete="off"
                  className={inputCls}
                />
              </Field>
              <Field label="TikTok Pixel ID">
                <input
                  value={d.pixels.tiktok}
                  onChange={(e) => d.pixels.setTiktok(e.target.value)}
                  placeholder="e.g. C1234567890"
                  className={inputCls}
                />
              </Field>
              {d.pixels.msg && <p className="text-[12px] font-bold text-[#008B74]">{d.pixels.msg}</p>}
              <BtnPrimary type="submit" disabled={d.pixels.busy}>
                {d.pixels.busy ? "Saving…" : "Save Settings"}
              </BtnPrimary>
            </form>
          </Card>

          {/* 6. Notification Preferences */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<Bell size={16} />}
              title="Notification Preferences"
              hint="Saved on this device only — these control what you see and hear in the dashboard."
            />
            <div className="divide-y divide-gray-100">
              <div className="flex items-center justify-between gap-3 py-3 first:pt-0">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[13.5px] font-bold text-gray-800">
                    <Volume2 size={15} className="text-gray-400" /> New-order sound
                  </p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">
                    Play a chime when a new order arrives.
                  </p>
                </div>
                <Toggle
                  checked={d.soundOn}
                  onChange={(v) => d.setSoundOn(v)}
                  label="New-order sound"
                />
              </div>
              {prefRow("newOrder", "New-order notifications", "Show a notification when a new order arrives.")}
              {prefRow("payment", "Payment notifications", "Show a notification about credits and recharges.")}
              {prefRow("stock", "Low-stock notifications", "Show a notification when a product runs low on stock.")}
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
              These apply the next time notifications load.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
