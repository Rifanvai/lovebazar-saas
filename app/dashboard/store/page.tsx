"use client";

/**
 * Love Bazar Seller Dashboard — My Store
 * Route: app/dashboard/store/page.tsx
 *
 * The vendor's store profile: name, logo, contact, address, store link
 * (slug) and status, plus a live preview card.
 *
 * This page edits ONLY the vendor-row identity fields (store_name,
 * phone, logo_url, store_slug, business_address, is_active), saved to
 * the vendors row directly. Design/appearance fields (slogan, about,
 * social URLs, banners) are not editable on this page — this page never
 * writes theme_settings. The preview below reads the SAVED design
 * (slogan, first banner) from the saved theme_settings plus the contact
 * details edited here. (The Store Customize editor was removed in M5;
 * logo/banner are now edited in Store Design.)
 *
 * business_address lives in the vendors.business_address column
 * (migration 0007, already run). Older saves that stored the address
 * inside theme_settings are still read as a fallback.
 *
 * After the vendor row saves, the dashboard data is refreshed ONCE.
 *
 * REAL DATA ONLY — every field starts from the vendor's real saved values.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  MapPin,
  Phone,
  QrCode,
  Save,
  Share2,
  Store,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnPrimary,
  Card,
  Field,
  PageHeader,
  Toggle,
  inputCls,
} from "../_lib/ui";
import { BD_MOBILE_RE, RESERVED_SLUGS, SITE_URL, type StoreSettings, type Vendor } from "../_lib/types";
import { MediaUploadButton } from "../_lib/upload";

/** Extra theme_settings keys kept only as a fallback for older saves. */
type ExtendedSettings = StoreSettings & { businessAddress?: string };

/** vendors.business_address (migration 0007) is not yet on the shared Vendor type. */
type VendorWithAddress = Vendor & { business_address?: string | null };

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function MyStorePage() {
  const d = useDashboard();
  const vendor = d.vendor;
  const c = d.customize;
  const settings = c.settings as ExtendedSettings;

  const [storeName, setStoreName] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [slug, setSlug] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const initializedRef = useRef(false);

  /* ---- Fill the form once from the real saved values ---- */
  useEffect(() => {
    if (initializedRef.current || !vendor) return;
    initializedRef.current = true;
    setStoreName(vendor.store_name ?? "");
    setLogoUrl(vendor.logo_url ?? settings.logoUrl ?? "");
    setPhone(vendor.phone ?? "");
    // Business address: the vendors.business_address column first, with
    // theme_settings.businessAddress only as a fallback for older saves.
    setAddress(
      (vendor as VendorWithAddress).business_address ?? settings.businessAddress ?? ""
    );
    setSlug(vendor.store_slug ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor]);

  const slugChanged = vendor ? slug.trim() !== vendor.store_slug : false;
  const isActive = vendor?.is_active !== false;
  const previewUrl = `${SITE_URL}/${slug.trim() || vendor?.store_slug || "your-store"}`;
  /* Preview design comes from the SAVED theme settings (published
   * design) — this page no longer edits slogan / banners. */
  const firstBanner = (settings.banners?.[0]?.image ?? "").trim();
  const savedSlogan = (settings.slogan ?? "").trim();
  const savedBannerHeadline = (settings.banners?.[0]?.headline ?? "").trim();
  const savedBannerSubtext = (settings.banners?.[0]?.subtext ?? "").trim();
  const displayName = storeName.trim() || vendor?.store_name || "Your Store";

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!storeName.trim()) next.storeName = "Store name is required.";
    const cleanPhone = phone.replace(/[\s-]/g, "");
    if (!BD_MOBILE_RE.test(cleanPhone)) {
      next.phone = "Enter a valid 11-digit mobile number starting with 01 (e.g. 01712-345678).";
    }
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) next.slug = "Store link is required.";
    else if (!SLUG_RE.test(cleanSlug)) {
      next.slug = "Use only lowercase letters, numbers and single hyphens (e.g. bismillah-mart).";
    } else if ((RESERVED_SLUGS as readonly string[]).includes(cleanSlug)) {
      next.slug = "This store link is reserved — please choose another one.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /* Save (vendor row only — design fields are not editable here and
   * are never written here): update the row, then refresh ONCE after
   * the save succeeds. On any failure the real error is shown and no
   * success message appears. */
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveMsg(null);
    if (!vendor || !validate()) return;
    setSaving(true);

    const cleanSlug = slug.trim().toLowerCase();
    const cleanPhone = phone.replace(/[\s-]/g, "");
    const cleanLogo = logoUrl.trim();

    /* Vendor-row fields (incl. the business_address column) — saved
     * through the shared updateVendorRow() provider function, the same
     * one Brand Identity's Contact & Social card uses, so the vendor
     * row stays the single source of truth. Same payload and same
     * duplicate-slug handling as the old inline update. */
    const res = await d.updateVendorRow({
      store_name: storeName.trim(),
      phone: cleanPhone,
      logo_url: cleanLogo || null,
      store_slug: cleanSlug,
      business_address: address.trim() || null,
    });
    if (!res.ok) {
      const code = res.code;
      const message = res.message ?? "";
      setSaving(false);
      if (code === "23505" || /duplicate|already exists|unique/i.test(message)) {
        setErrors((prev) => ({
          ...prev,
          slug: "This store link is already taken — try another one.",
        }));
        setSaveError("That store link is already taken by another store.");
      } else {
        setSaveError(message || "Could not save your store profile. Please try again.");
      }
      return;
    }

    /* Refresh ONCE, only after the save succeeded. */
    try {
      await d.refresh();
    } catch (err) {
      setSaving(false);
      setSaveError(
        err instanceof Error
          ? err.message
          : "Saved, but the latest data could not be reloaded. Please refresh the page."
      );
      return;
    }
    setSaveMsg("Store profile saved.");
    setSaving(false);
  }

  /* Store Active / Paused — sets vendors.is_active, which the storefront
   * queries. Pausing hides the store from customers. */
  async function handleToggleActive(next: boolean) {
    if (!vendor || statusBusy) return;
    const ok = window.confirm(
      next
        ? "Activate your store? Customers will be able to see your store and order from it again."
        : "Pause your store? Your store will be hidden from customers until you activate it again."
    );
    if (!ok) return;
    setStatusBusy(true);
    setStatusError(null);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({ is_active: next })
        .eq("id", vendor.id);
      if (error) throw error;
      await d.refresh();
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : "Could not change store status. Please try again."
      );
    } finally {
      setStatusBusy(false);
    }
  }

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="My Store"
        subtitle="Your store profile — what customers see, and the link they use to reach your store."
        actions={
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-extrabold ${
              isActive ? "bg-emerald-50 text-[#008B74]" : "bg-gray-100 text-gray-500"
            }`}
          >
            <BadgeCheck size={13} />
            {isActive ? "Store Active" : "Store Paused"}
          </span>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <form onSubmit={(e) => void handleSave(e)} className="min-w-0 space-y-4">
          {/* Store basics */}
          <Card className="p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
              <Store size={17} className="text-[#F85606]" /> Store Details
            </p>
            <div className="mt-3 space-y-3">
              <Field label="Store Name *">
                <input
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="e.g. Bismillah Mart"
                  className={`${inputCls} font-bold`}
                />
                {errors.storeName && (
                  <p className="mt-1 text-[12px] font-bold text-red-600">{errors.storeName}</p>
                )}
              </Field>
              <Field label="Logo URL">
                <span className="mt-1 flex items-center gap-2">
                  {logoUrl.trim() ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl.trim()} alt="Store logo preview" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[18px] font-extrabold text-white"
                      style={{ backgroundColor: c.settings.primaryColor }}
                    >
                      {displayName.trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                  <input
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://…/logo.png"
                    className={`${inputCls} min-w-0 flex-1`}
                  />
                </span>
                <span className="mt-2 block">
                  <MediaUploadButton
                    kind="image"
                    folder="store"
                    vendorId={d.vendor?.id}
                    onUploaded={(url) => setLogoUrl(url)}
                  />
                  <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
                    Or upload a logo from your phone — JPG, PNG or WebP, under 5 MB. Save the
                    form below to keep it.
                  </span>
                </span>
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Contact Number *">
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    inputMode="tel"
                    className={inputCls}
                  />
                  {errors.phone && (
                    <p className="mt-1 text-[12px] font-bold text-red-600">{errors.phone}</p>
                  )}
                </Field>
                <Field label="Business Address">
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop address, area, city"
                    className={inputCls}
                  />
                </Field>
              </div>
            </div>
          </Card>

          {/* Store link / slug */}
          <Card className="p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
              <Link2 size={17} className="text-[#F85606]" /> Store Link
            </p>
            <div className="mt-3">
              <Field label="Store URL / Slug *">
                <span className="mt-1 flex items-center gap-0 overflow-hidden rounded-xl border border-gray-200 focus-within:border-[#F85606] focus-within:ring-2 focus-within:ring-[#F85606]/15">
                  <span className="shrink-0 bg-gray-50 px-3 text-[12px] font-bold text-gray-500">
                    lovebazar-saas.vercel.app/
                  </span>
                  <input
                    value={slug}
                    onChange={(e) =>
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))
                    }
                    placeholder="your-store"
                    className="h-11 min-w-0 flex-1 px-2 text-[13px] font-bold outline-none"
                  />
                </span>
                {errors.slug && (
                  <p className="mt-1 text-[12px] font-bold text-red-600">{errors.slug}</p>
                )}
              </Field>
              {slugChanged && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-800">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    <b>Changing your store link breaks old links.</b> Any
                    Facebook post, QR code or customer bookmark using the old
                    link will stop working. Only change it if you really need
                    to.
                  </span>
                </div>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                Lowercase letters, numbers and hyphens only — for example{" "}
                <span className="font-bold text-gray-500">bismillah-mart</span>.
              </p>
            </div>
          </Card>

          {/* Share Your Store — moved here from the dashboard overview
              (2026-12-11, per Md: link + QR must not stay on the
              dashboard). Uses the SAVED store URL (d.storeUrl) so the
              copied link and the QR code always point at the same live
              store, even while the slug above is being edited. */}
          <Card className="p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
              <Share2 size={17} className="text-[#F85606]" /> Share Your Store
            </p>
            <div className="mt-3 flex h-[42px] items-center rounded-xl border border-gray-200 bg-gray-50 px-3">
              <Globe size={14} className="mr-2 shrink-0 text-gray-400" />
              <span className="truncate text-[13px] font-semibold text-gray-700">{d.storeUrl}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void d.handleCopy("share-store", d.storeUrl, "Store link copied!")}
                className="flex h-[42px] items-center gap-1.5 rounded-xl bg-[#F85606] px-3.5 text-[12px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
              >
                {d.copiedKey === "share-store" ? <Check size={14} /> : <Copy size={14} />}
                {d.copiedKey === "share-store" ? "Copied!" : "Copy Store Link"}
              </button>
              <button
                type="button"
                onClick={() => d.setQrOpen(true)}
                className="flex h-[42px] items-center gap-1.5 rounded-xl border border-gray-300 px-3.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
              >
                <QrCode size={15} /> QR Code
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
              Share this link on Facebook &amp; TikTok — customers order directly from your
              mini-store. Print the QR code on your packaging and shop banner.
            </p>
          </Card>

          {/* Store status — Active / Paused */}
          <Card className="p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
              <Store size={17} className="text-[#F85606]" /> Store Status
            </p>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-gray-900">
                  {isActive ? "Store Active" : "Store Paused"}
                </p>
                <p className="text-[11px] leading-relaxed text-gray-500">
                  {isActive
                    ? "Customers can see your store and order from it."
                    : "Your store is hidden from customers until you activate it again."}
                </p>
              </div>
              <Toggle
                checked={isActive}
                onChange={(v) => void handleToggleActive(v)}
                label="Toggle store active or paused"
              />
            </div>
            {statusBusy && (
              <p className="mt-2 text-[12px] font-bold text-gray-500">Updating status…</p>
            )}
            {statusError && (
              <p className="mt-2 text-[12px] font-bold text-red-600">{statusError}</p>
            )}
          </Card>

          {saveError && (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-[13px] font-bold text-red-600">
              {saveError}
            </p>
          )}
          {saveMsg && (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-[13px] font-bold text-[#008B74]">
              {saveMsg}
            </p>
          )}
          <BtnPrimary type="submit" disabled={saving} className="w-full sm:w-auto">
            <Save size={15} />
            {saving ? "Saving…" : "Save Store Profile"}
          </BtnPrimary>
        </form>

        {/* Store preview */}
        <Card className="p-4 sm:p-5 xl:sticky xl:top-[76px]">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <Store size={17} className="text-[#F85606]" /> Store Preview
          </p>
          <p className="mt-1 text-[12.5px] text-gray-500">
            How the top of your live store looks with these settings.
          </p>

          <div
            className="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm"
            style={{ border: "1px solid #EAEAEA" }}
          >
            {c.settings.announcementEnabled && c.settings.announcementText.trim() !== "" && (
              <p
                className="px-3 py-2 text-center text-[11px] font-bold text-white"
                style={{ backgroundColor: c.settings.primaryColor }}
              >
                {c.settings.announcementText}
              </p>
            )}
            <div className="flex items-center gap-2.5 border-b border-gray-100 px-3 py-3">
              {logoUrl.trim() ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl.trim()} alt="Store logo" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
              ) : (
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[16px] font-extrabold text-white"
                  style={{ backgroundColor: c.settings.primaryColor }}
                >
                  {displayName.trim().charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-extrabold text-gray-900">{displayName}</p>
                {savedSlogan ? (
                  <p className="truncate text-[11px] text-gray-500">{savedSlogan}</p>
                ) : (
                  <p className="truncate text-[11px] text-gray-400">No slogan set</p>
                )}
              </div>
            </div>
            {firstBanner ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={firstBanner} alt="Store banner" className="aspect-[16/8] w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                <div className="absolute inset-x-3 bottom-3">
                  {savedBannerHeadline ? (
                    <p className="text-[13px] font-extrabold leading-tight text-white">
                      {savedBannerHeadline}
                    </p>
                  ) : (
                    <p className="text-[11px] font-bold text-white/70">No headline set</p>
                  )}
                  {savedBannerSubtext && (
                    <p className="mt-0.5 text-[11px] text-white/85">
                      {savedBannerSubtext}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="flex items-center justify-center gap-2 bg-gray-50 px-3 py-6 text-[12px] font-bold text-gray-400">
                <MapPin size={14} /> No banner image set yet
              </p>
            )}
            <div className="space-y-1.5 px-3 py-3 text-[12px] text-gray-600">
              <p className="flex items-center gap-1.5">
                <Phone size={13} className="shrink-0 text-gray-400" />
                {phone.trim() || vendor?.phone || "No contact number set"}
              </p>
              <p className="flex items-start gap-1.5">
                <MapPin size={13} className="mt-0.5 shrink-0 text-gray-400" />
                {address.trim() || "No business address set"}
              </p>
            </div>
          </div>

          <Link
            href={`/${slug.trim() || vendor?.store_slug || ""}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
          >
            View Live Store <ExternalLink size={14} />
          </Link>
          {/* M8: the link still opens while the store is unpublished,
            * but visitors see "Store not available" until it is
            * published again (Store Design → Store visibility). */}
          {!c.isPublished && (
            <p className="mt-2 text-center text-[12px] font-bold leading-relaxed text-amber-700">
              Your store is unpublished — visitors see “Store not available” until you publish it
              again in Store Design → Store visibility.
            </p>
          )}
          <button
            type="button"
            onClick={() => void d.handleCopy("store-link", previewUrl, "Store link copied!")}
            className="mt-2 w-full truncate rounded-full border border-gray-300 bg-white px-4 py-2.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
          >
            {d.copiedKey === "store-link" ? "Copied!" : previewUrl}
          </button>
        </Card>
      </div>
    </div>
  );
}
