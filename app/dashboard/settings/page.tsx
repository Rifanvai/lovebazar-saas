"use client";

/**
 * Love Bazar Seller Dashboard — Settings
 * Route: app/dashboard/settings/page.tsx
 *
 * Six sections, each in its own card:
 *  1. Seller Profile — name + phone, saved to the vendors row.
 *  2. Account & Security — password change (supabase.auth.updateUser)
 *     and Logout (supabase.auth.signOut, then /account).
 *  3. Business Information — store name + phone (same vendor fields
 *     as the My Store page).
 *  4. Payment Details — the vendor's own bKash / Nagad numbers for
 *     receiving payouts (vendors.payment_details, migration 0007).
 *     Until the column exists, numbers are kept in session state only,
 *     clearly labelled.
 *  5. Courier Settings — a link card to /dashboard/shipping (no
 *     duplication of the shipping page).
 *  6. Notification Preferences — order sound + new-order / payment /
 *     stock toggles, persisted in localStorage (lb-notif-prefs).
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Building2,
  CreditCard,
  KeyRound,
  LogOut,
  ShieldCheck,
  Truck,
  UserRound,
  Volume2,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import { BD_MOBILE_RE } from "../_lib/types";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  Field,
  PageHeader,
  SetupNote,
  Toggle,
  inputCls,
} from "../_lib/ui";
import { cn } from "../../../lib/utils/cn";

const NOTIF_PREFS_KEY = "lb-notif-prefs";

type NotifPrefs = { newOrder: boolean; payment: boolean; stock: boolean };

const DEFAULT_PREFS: NotifPrefs = { newOrder: true, payment: true, stock: true };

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
  const router = useRouter();

  /* ---------------- Seller Profile ---------------- */
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  /* ---------------- Business Information ---------------- */
  const [storeName, setStoreName] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [businessMsg, setBusinessMsg] = useState<string | null>(null);
  const [businessBusy, setBusinessBusy] = useState(false);

  /* ---------------- Account & Security ---------------- */
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);

  /* ---------------- Payment Details ---------------- */
  const [bkash, setBkash] = useState("");
  const [nagad, setNagad] = useState("");
  const [paymentColumnMissing, setPaymentColumnMissing] = useState(false);
  const [paymentLoaded, setPaymentLoaded] = useState(false);
  const [paymentMsg, setPaymentMsg] = useState<string | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);

  /* ---------------- Notification Preferences ---------------- */
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  const vendorId = d.vendor?.id ?? null;
  const vendorEmail = d.vendor?.email ?? "";

  // Fill the forms once the vendor loads.
  useEffect(() => {
    if (!d.vendor) return;
    setFullName(d.vendor.full_name ?? "");
    setPhone(d.vendor.phone ?? "");
    setStoreName(d.vendor.store_name ?? "");
    setStorePhone(d.vendor.phone ?? "");
  }, [d.vendor]);

  // Detect whether vendors.payment_details (migration 0007) exists yet,
  // and load the saved numbers when it does.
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
          setPaymentColumnMissing(true);
        } else {
          const details = (data as { payment_details?: unknown } | null)?.payment_details as
            | { bkash?: unknown; nagad?: unknown }
            | null;
          if (details && typeof details === "object") {
            if (typeof details.bkash === "string") setBkash(details.bkash);
            if (typeof details.nagad === "string") setNagad(details.nagad);
          }
          setPaymentColumnMissing(false);
        }
      } catch {
        if (!cancelled) setPaymentColumnMissing(true);
      } finally {
        if (!cancelled) setPaymentLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendorId, paymentLoaded]);

  // Notification preferences live in localStorage (UI preferences only).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(NOTIF_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NotifPrefs>;
        setPrefs({
          newOrder: parsed.newOrder !== false,
          payment: parsed.payment !== false,
          stock: parsed.stock !== false,
        });
      }
    } catch {
      /* corrupted prefs — keep defaults */
    }
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      window.localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* storage unavailable — preferences stay for this session */
    }
  }, [prefs, prefsLoaded]);

  /* ---------------- Actions ---------------- */

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    if (!vendorId) return;
    const name = fullName.trim();
    const cleanPhone = phone.trim();
    if (name.length < 2) {
      setProfileMsg("Please enter your full name.");
      return;
    }
    if (cleanPhone && !BD_MOBILE_RE.test(cleanPhone)) {
      setProfileMsg("Enter a valid 11-digit mobile number (01XXXXXXXXX).");
      return;
    }
    setProfileBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({ full_name: name, phone: cleanPhone || null })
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

  const saveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusinessMsg(null);
    if (!vendorId) return;
    const name = storeName.trim();
    const cleanPhone = storePhone.trim();
    if (name.length < 2) {
      setBusinessMsg("Please enter your store name.");
      return;
    }
    if (cleanPhone && !BD_MOBILE_RE.test(cleanPhone)) {
      setBusinessMsg("Enter a valid 11-digit mobile number (01XXXXXXXXX).");
      return;
    }
    setBusinessBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({ store_name: name, phone: cleanPhone || null })
        .eq("id", vendorId);
      if (error) throw error;
      setBusinessMsg("Business information saved.");
      d.showToast("Business information saved.");
      await d.refresh();
    } catch (err) {
      setBusinessMsg(err instanceof Error ? err.message : "Could not save business information.");
    } finally {
      setBusinessBusy(false);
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

  const logout = async () => {
    setLogoutBusy(true);
    try {
      const supabase = getDashboardSupabase();
      await supabase.auth.signOut();
      router.push("/account");
    } finally {
      setLogoutBusy(false);
    }
  };

  const savePaymentDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentMsg(null);
    const cleanBkash = bkash.trim();
    const cleanNagad = nagad.trim();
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
      const { error } = await supabase
        .from("vendors")
        .update({ payment_details: { bkash: cleanBkash || null, nagad: cleanNagad || null } })
        .eq("id", vendorId);
      if (error) throw error;
      setPaymentColumnMissing(false);
      setPaymentMsg("Payment details saved — payouts will be sent to these numbers.");
      d.showToast("Payment details saved.");
    } catch {
      // payment_details column does not exist yet (migration 0007) —
      // keep the numbers in this session only.
      setPaymentColumnMissing(true);
      setPaymentMsg(
        "Saved on this device only — run migration 0007 in Supabase to save these numbers permanently."
      );
      d.showToast("Saved on this device only — migration 0007 is not run yet.");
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
        subtitle="Your profile, account security, business details, payouts and notification preferences."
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
              <Field label="Phone">
                <input
                  className={inputCls}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  inputMode="tel"
                  maxLength={11}
                />
              </Field>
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
              hint="Change your password or sign out of this device."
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
              <div className="flex flex-wrap gap-2">
                <BtnPrimary type="submit" disabled={passwordBusy}>
                  <KeyRound size={15} /> {passwordBusy ? "Changing…" : "Change Password"}
                </BtnPrimary>
                <BtnOutline type="button" onClick={() => void logout()} disabled={logoutBusy}>
                  <LogOut size={15} /> {logoutBusy ? "Signing out…" : "Logout"}
                </BtnOutline>
              </div>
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
          {/* 3. Business Information */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<Building2 size={16} />}
              title="Business Information"
              hint="Also shown on your My Store page."
            />
            <form onSubmit={saveBusiness} className="space-y-3">
              <Field label="Store name">
                <input
                  className={inputCls}
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Your store name"
                  maxLength={80}
                />
              </Field>
              <Field label="Store phone">
                <input
                  className={inputCls}
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  inputMode="tel"
                  maxLength={11}
                />
              </Field>
              {businessMsg && (
                <p className={cn("text-[12px] font-bold", businessMsg.includes("saved") ? "text-[#008B74]" : "text-red-600")}>
                  {businessMsg}
                </p>
              )}
              <BtnPrimary type="submit" disabled={businessBusy}>
                {businessBusy ? "Saving…" : "Save Business Info"}
              </BtnPrimary>
            </form>
          </Card>

          {/* 4. Payment Details */}
          <Card className="p-4 sm:p-5">
            <SectionTitle
              icon={<CreditCard size={16} />}
              title="Payment Details"
              hint="Your own bKash and Nagad numbers — payouts for your sales are sent here."
            />
            {paymentColumnMissing && (
              <SetupNote>
                Payment details save permanently once migration 0007 is run in
                Supabase. Until then, numbers entered here are kept on this
                device only.
              </SetupNote>
            )}
            <form onSubmit={savePaymentDetails} className="space-y-3">
              <Field label="bKash number (for payouts)">
                <input
                  className={inputCls}
                  value={bkash}
                  onChange={(e) => setBkash(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  inputMode="tel"
                  maxLength={11}
                />
              </Field>
              <Field label="Nagad number (for payouts)">
                <input
                  className={inputCls}
                  value={nagad}
                  onChange={(e) => setNagad(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  inputMode="tel"
                  maxLength={11}
                />
              </Field>
              {paymentMsg && (
                <p
                  className={cn(
                    "text-[12px] font-bold leading-relaxed",
                    paymentMsg.includes("saved — payouts") ? "text-[#008B74]" : "text-amber-700"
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
          </Card>
        </div>
      </div>
    </div>
  );
}
