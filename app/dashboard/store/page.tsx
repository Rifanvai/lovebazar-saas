"use client";

/**
 * Love Bazar Seller Dashboard — My Store
 * Route: app/dashboard/store/page.tsx
 *
 * The vendor's store profile: name, logo, contact, address, social links,
 * store link (slug) and status, plus a live preview card.
 *
 * Saving is split exactly as the schema requires today:
 * - Vendor-row fields (store_name, phone, logo_url, store_slug) update the
 *   vendors row directly.
 * - Theme fields (slogan, about, social URLs, first banner image, logo)
 *   go through d.customize.update(...) then d.customize.save().
 * - business_address has no vendors column yet (it arrives with migration
 *   0007), so it is stored inside theme_settings for now — the same place
 *   the customize module keeps extra store text.
 *
 * REAL DATA ONLY — every field starts from the vendor's real saved values.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BadgeCheck,
  ExternalLink,
  Globe,
  Link2,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  Store,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnPrimary,
  Card,
  Field,
  PageHeader,
  inputCls,
} from "../_lib/ui";
import { BD_MOBILE_RE, SITE_URL, type StoreSettings } from "../_lib/types";

/** Extra theme_settings keys that have no column yet (migration 0007). */
type ExtendedSettings = StoreSettings & { businessAddress?: string };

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
  const [slogan, setSlogan] = useState("");
  const [about, setAbout] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [tiktokUrl, setTiktokUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [bannerImage, setBannerImage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const initializedRef = useRef(false);
  const saveThemeRef = useRef(false);

  /* ---- Fill the form once from the real saved values ---- */
  useEffect(() => {
    if (initializedRef.current || !vendor) return;
    initializedRef.current = true;
    setStoreName(vendor.store_name ?? "");
    setLogoUrl(vendor.logo_url ?? settings.logoUrl ?? "");
    setPhone(vendor.phone ?? "");
    setAddress(settings.businessAddress ?? "");
    setSlug(vendor.store_slug ?? "");
    setSlogan(settings.slogan ?? "");
    setAbout(settings.about ?? "");
    setFacebookUrl(settings.facebookUrl ?? "");
    setTiktokUrl(settings.tiktokUrl ?? "");
    setYoutubeUrl(settings.youtubeUrl ?? "");
    setBannerImage(settings.banners?.[0]?.image ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor]);

  /* ---- Theme save must run AFTER the update re-render, otherwise
   * d.customize.save() would persist the previous settings (stale
   * closure). The flag is set only by the save handler below. ---- */
  useEffect(() => {
    if (!saveThemeRef.current) return;
    saveThemeRef.current = false;
    void d.customize.save().finally(() => setSaving(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.customize.settings]);

  const slugChanged = vendor ? slug.trim() !== vendor.store_slug : false;
  const isActive = vendor?.is_active !== false;
  const previewUrl = `${SITE_URL}/${slug.trim() || vendor?.store_slug || "your-store"}`;
  const firstBanner = bannerImage.trim();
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
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    if (!vendor || !validate()) return;
    setSaving(true);

    const cleanSlug = slug.trim().toLowerCase();
    const cleanPhone = phone.replace(/[\s-]/g, "");
    const cleanLogo = logoUrl.trim();

    /* 1. Vendor-row fields */
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({
          store_name: storeName.trim(),
          phone: cleanPhone,
          logo_url: cleanLogo || null,
          store_slug: cleanSlug,
        })
        .eq("id", vendor.id);
      if (error) throw error;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      const message = err instanceof Error ? err.message : "";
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

    /* 2. Theme fields — update local settings, then publish via the
     * effect above once the new settings have rendered. */
    const banners = [...settings.banners];
    if (banners.length === 0) {
      banners.push({
        image: firstBanner,
        headline: "Welcome to My Store",
        subtext: "",
        buttonText: "Shop Now",
        buttonLink: "",
      });
    } else {
      banners[0] = { ...banners[0], image: firstBanner };
    }
    saveThemeRef.current = true;
    c.update({
      logoUrl: cleanLogo,
      storeName: storeName.trim(),
      slogan: slogan.trim(),
      about: about.trim(),
      facebookUrl: facebookUrl.trim(),
      tiktokUrl: tiktokUrl.trim(),
      youtubeUrl: youtubeUrl.trim(),
      banners,
      businessAddress: address.trim(),
    } as Partial<StoreSettings>);
    await d.refresh();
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
              <p className="text-[11px] leading-relaxed text-gray-400">
                Your address is saved with your store design for now — the
                dedicated address column arrives with migration 0007.
              </p>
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

          {/* Store story + social */}
          <Card className="p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
              <Globe size={17} className="text-[#F85606]" /> About &amp; Social
            </p>
            <div className="mt-3 space-y-3">
              <Field label="Slogan / Tagline">
                <input
                  value={slogan}
                  onChange={(e) => setSlogan(e.target.value)}
                  placeholder="e.g. Quality products at the best price in Bangladesh"
                  className={inputCls}
                />
              </Field>
              <Field label="About Your Store">
                <textarea
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                  rows={3}
                  placeholder="Tell customers what makes your store special…"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
                />
              </Field>
              <Field label="Facebook Page URL">
                <input
                  value={facebookUrl}
                  onChange={(e) => setFacebookUrl(e.target.value)}
                  placeholder="https://facebook.com/yourstore"
                  className={inputCls}
                />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="TikTok URL">
                  <input
                    value={tiktokUrl}
                    onChange={(e) => setTiktokUrl(e.target.value)}
                    placeholder="https://tiktok.com/@yourstore"
                    className={inputCls}
                  />
                </Field>
                <Field label="YouTube URL">
                  <input
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://youtube.com/@yourstore"
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="First Banner Image URL">
                <span className="mt-1 flex items-center gap-2">
                  {firstBanner ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={firstBanner} alt="First banner preview" className="h-11 w-16 shrink-0 rounded-xl object-cover" />
                  ) : null}
                  <input
                    value={bannerImage}
                    onChange={(e) => setBannerImage(e.target.value)}
                    placeholder="https://…/banner.jpg"
                    className={`${inputCls} min-w-0 flex-1`}
                  />
                </span>
              </Field>
            </div>
          </Card>

          {saveError && (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-[13px] font-bold text-red-600">
              {saveError}
            </p>
          )}
          {c.msg && (
            <p
              className={`rounded-xl px-4 py-3 text-[13px] font-bold ${
                c.msg.startsWith("Could")
                  ? "bg-red-50 text-red-600"
                  : "bg-emerald-50 text-[#008B74]"
              }`}
            >
              {c.msg}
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
                <p className="truncate text-[11px] text-gray-500">
                  {slogan.trim() || c.settings.slogan}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">
                <ShieldCheck size={10} /> Verified
              </span>
            </div>
            {firstBanner ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={firstBanner} alt="Store banner" className="aspect-[16/8] w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                <div className="absolute inset-x-3 bottom-3">
                  <p className="text-[13px] font-extrabold leading-tight text-white">
                    {settings.banners?.[0]?.headline || "Welcome to My Store"}
                  </p>
                  {settings.banners?.[0]?.subtext && (
                    <p className="mt-0.5 text-[11px] text-white/85">
                      {settings.banners[0].subtext}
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
