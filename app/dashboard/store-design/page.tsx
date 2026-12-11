"use client";

/**
 * Love Bazar Seller Dashboard — Store Design
 * Route: app/dashboard/store-design/page.tsx
 *
 * The simple Store Design page (Universal Storefront master prompt §5,
 * decisions D4/D5). ONLY these four things, nothing more:
 *
 *   (A) Store Logo — upload / replace / preview, saved to
 *       vendors.logo_url.
 *   (B) Store Banner — upload / replace / preview, saved to
 *       vendors.banner_url (the adopted canonical banner source, D4;
 *       migration 0016 exposes it in public_stores).
 *   (C) Preview Store — opens the seller's real public storefront
 *       /{store_slug} in a new tab.
 *   (D) Publish / unpublish switch — vendors.is_published, relocated
 *       here from Store Customize's OverviewPanel (D5), reusing the
 *       same setPublished logic and the same honest labelling.
 *
 * No template gallery, no colour/font editors, no drag-and-drop, no
 * layout/section builders, no SEO editor, no version history, no
 * design draft/publish. This page never reads or writes
 * theme_settings.
 *
 * Saves go through the shared updateVendorRow() provider function
 * (own-row update, same as My Store), then refresh() ONCE after the
 * save succeeds. Every save shows a real success or error message.
 * Every button on this page does something real — no dead buttons.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Eye,
  EyeOff,
  ExternalLink,
  Image as ImageIcon,
  Save,
  Store,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  SkeletonCard,
} from "../_lib/ui";
import { SITE_URL } from "../_lib/types";
import { MediaUploadButton } from "../_lib/upload";

/** Orange/navy, hardcoded — the same brand orange the storefront uses
 * (app/[store_slug]/page.tsx PRIMARY). Never read from theme_settings. */
const BRAND = "#F85606";

export default function StoreDesignPage() {
  const d = useDashboard();
  const vendor = d.vendor;
  const c = d.customize;

  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [logoMsg, setLogoMsg] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [savingLogo, setSavingLogo] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);

  const initializedRef = useRef(false);

  /* ---- Fill the drafts once from the real saved values ---- */
  useEffect(() => {
    if (initializedRef.current || !vendor) return;
    initializedRef.current = true;
    setLogoUrl(vendor.logo_url ?? "");
    setBannerUrl(vendor.banner_url ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor]);

  const savedLogo = (vendor?.logo_url ?? "").trim();
  const savedBanner = (vendor?.banner_url ?? "").trim();
  const logoChanged = logoUrl.trim() !== savedLogo;
  const bannerChanged = bannerUrl.trim() !== savedBanner;
  const storeName = (vendor?.store_name ?? "").trim() || "Your Store";
  const storeSlug = (vendor?.store_slug ?? "").trim();
  const previewUrl = storeSlug ? `${SITE_URL}/${storeSlug}` : "";

  /* ---- (A) Save logo: updateVendorRow({ logo_url }) + one refresh() ---- */
  async function handleSaveLogo() {
    if (!vendor || savingLogo) return;
    setLogoMsg(null);
    setLogoError(null);
    setSavingLogo(true);
    const res = await d.updateVendorRow({ logo_url: logoUrl.trim() || null });
    if (!res.ok) {
      setSavingLogo(false);
      setLogoError(res.message || "Could not save your logo. Please try again.");
      return;
    }
    try {
      await d.refresh();
    } catch (err) {
      setSavingLogo(false);
      setLogoError(
        err instanceof Error
          ? err.message
          : "Logo saved, but the latest data could not be reloaded. Please refresh the page."
      );
      return;
    }
    setLogoMsg("Logo saved — your storefront now shows this logo.");
    setSavingLogo(false);
  }

  /* ---- (B) Save banner: updateVendorRow({ banner_url }) + one refresh() ---- */
  async function handleSaveBanner() {
    if (!vendor || savingBanner) return;
    setBannerMsg(null);
    setBannerError(null);
    setSavingBanner(true);
    const res = await d.updateVendorRow({ banner_url: bannerUrl.trim() || null });
    if (!res.ok) {
      setSavingBanner(false);
      setBannerError(res.message || "Could not save your banner. Please try again.");
      return;
    }
    try {
      await d.refresh();
    } catch (err) {
      setSavingBanner(false);
      setBannerError(
        err instanceof Error
          ? err.message
          : "Banner saved, but the latest data could not be reloaded. Please refresh the page."
      );
      return;
    }
    setBannerMsg("Banner saved — your storefront now shows this banner.");
    setSavingBanner(false);
  }

  /* ---- Loading state while the vendor row loads ---- */
  if (d.loading) {
    return (
      <div className="space-y-4 px-3 sm:px-0">
        <PageHeader
          title="Store Design"
          subtitle="Your store's logo and banner — what customers see at the top of your store."
        />
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <SkeletonCard />
      </div>
    );
  }

  /* ---- Honest empty / error states — never a dead button ---- */
  if (d.loadError || !vendor) {
    return (
      <div className="space-y-4 px-3 sm:px-0">
        <PageHeader
          title="Store Design"
          subtitle="Your store's logo and banner — what customers see at the top of your store."
        />
        <EmptyState
          icon={<Store size={26} />}
          title={d.loadError ? "Could not load your store" : "No store yet"}
          body={
            d.loadError ??
            "You don't have a store yet. Create your store first, then come back here to add its logo and banner."
          }
          action={
            <Link href="/dashboard/store">
              <BtnPrimary>Go to My Store</BtnPrimary>
            </Link>
          }
        />
        {d.loadError && (
          <div className="flex justify-center">
            <BtnOutline onClick={() => void d.refresh()}>Try again</BtnOutline>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Store Design"
        subtitle="Your store's logo and banner — what customers see at the top of your store."
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* (A) Store Logo */}
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <ImageIcon size={17} className="text-[#F85606]" /> Store Logo
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
            Upload a logo, or upload again to replace the current one. Save
            below to keep it.
          </p>

          {/* Preview: current logo, or the same initial-letter tile the
              storefront shows when there is no logo. */}
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-gray-50 px-3 py-3" style={{ border: "1px solid #EAEAEA" }}>
            {logoUrl.trim() ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl.trim()}
                alt="Store logo preview"
                className="h-16 w-16 shrink-0 rounded-2xl object-cover"
              />
            ) : (
              <span
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-extrabold text-white"
                style={{ backgroundColor: BRAND }}
              >
                {storeName.trim().charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[14px] font-extrabold text-gray-900">{storeName}</p>
              <p className="mt-0.5 text-[12px] text-gray-500">
                {logoUrl.trim()
                  ? "This is the logo customers see on your store."
                  : "No logo uploaded yet — your store shows this letter tile instead."}
              </p>
            </div>
          </div>

          <div className="mt-3">
            <MediaUploadButton
              kind="image"
              folder="store"
              vendorId={vendor.id}
              label={logoUrl.trim() ? "Upload a new logo (replaces the current one)" : "Upload logo"}
              onUploaded={(url) => {
                setLogoUrl(url);
                setLogoMsg(null);
                setLogoError(null);
              }}
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
              JPG, PNG or WebP, under 5 MB.
            </span>
          </div>

          {logoError && (
            <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-[13px] font-bold text-red-600">
              {logoError}
            </p>
          )}
          {logoMsg && (
            <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-[13px] font-bold text-[#008B74]">
              {logoMsg}
            </p>
          )}
          <BtnPrimary
            type="button"
            disabled={savingLogo || !logoChanged}
            title={logoChanged ? undefined : "Upload a new logo first — there is nothing new to save."}
            onClick={() => void handleSaveLogo()}
            className="mt-3 w-full sm:w-auto"
          >
            <Save size={15} />
            {savingLogo ? "Saving…" : "Save Logo"}
          </BtnPrimary>
        </Card>

        {/* (B) Store Banner */}
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <ImageIcon size={17} className="text-[#F85606]" /> Store Banner
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
            Upload a banner, or upload again to replace the current one. Save
            below to keep it.
          </p>

          {/* Preview: current banner, or an honest empty state. */}
          {bannerUrl.trim() ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bannerUrl.trim()}
              alt="Store banner preview"
              className="mt-3 aspect-[16/8] w-full rounded-2xl object-cover"
              style={{ border: "1px solid #EAEAEA" }}
            />
          ) : (
            <p className="mt-3 flex items-center justify-center gap-2 rounded-2xl bg-gray-50 px-3 py-8 text-center text-[12px] font-bold leading-relaxed text-gray-400" style={{ border: "1px solid #EAEAEA" }}>
              <ImageIcon size={14} /> No banner uploaded yet — the storefront
              shows a default placeholder.
            </p>
          )}

          <div className="mt-3">
            <MediaUploadButton
              kind="image"
              folder="store"
              vendorId={vendor.id}
              label={bannerUrl.trim() ? "Upload a new banner (replaces the current one)" : "Upload banner"}
              onUploaded={(url) => {
                setBannerUrl(url);
                setBannerMsg(null);
                setBannerError(null);
              }}
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
              JPG, PNG or WebP, under 5 MB. A wide image (about 16:8) looks best.
            </span>
          </div>

          {bannerError && (
            <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-[13px] font-bold text-red-600">
              {bannerError}
            </p>
          )}
          {bannerMsg && (
            <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-[13px] font-bold text-[#008B74]">
              {bannerMsg}
            </p>
          )}
          <BtnPrimary
            type="button"
            disabled={savingBanner || !bannerChanged}
            title={bannerChanged ? undefined : "Upload a new banner first — there is nothing new to save."}
            onClick={() => void handleSaveBanner()}
            className="mt-3 w-full sm:w-auto"
          >
            <Save size={15} />
            {savingBanner ? "Saving…" : "Save Banner"}
          </BtnPrimary>
        </Card>
      </div>

      {/* (C) Preview Store + (D) Publish / unpublish switch */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <Store size={17} className="text-[#F85606]" /> Preview Store
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
            Open your real public storefront in a new tab — it shows the
            saved logo, banner and products exactly as customers see them.
          </p>
          <Link
            href={`/${storeSlug}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98] sm:w-auto"
          >
            Preview Store <ExternalLink size={14} />
          </Link>
          {!c.isPublished && (
            <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] font-bold leading-relaxed text-amber-700">
              Your store is unpublished — this link still opens for you, but
              customers see “Store not available” until you publish it again
              below.
            </p>
          )}
          <button
            type="button"
            onClick={() => void d.handleCopy("store-design-link", previewUrl, "Store link copied!")}
            className="mt-2 w-full truncate rounded-full border border-gray-300 bg-white px-4 py-2.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
          >
            {d.copiedKey === "store-design-link" ? "Copied!" : previewUrl}
          </button>
        </Card>

        {/* (D) Store visibility — relocated from Store Customize's
            OverviewPanel (D5). Same setPublished logic, same honest
            labelling: the public storefront shows only when BOTH
            "Store Active" (My Store) AND "Published" (this switch)
            are on. If either one is off, the store and all its
            products are hidden from customers. Unpublishing deletes
            nothing — the design, products, orders and store link stay
            exactly as they are, and publishing again brings the store
            back unchanged. */}
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <span className="text-[#F85606]">
              {c.isPublished ? <Eye size={17} /> : <EyeOff size={17} />}
            </span>
            Store visibility
          </p>
          <p className="mt-2 text-[13px] leading-relaxed">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-extrabold ${
                c.isPublished
                  ? "bg-emerald-50 text-[#008B74]"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  c.isPublished ? "bg-[#008B74]" : "bg-amber-500"
                }`}
              />
              {c.isPublished ? "Published — customers can see your store" : "Unpublished — hidden from customers"}
            </span>
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-gray-600">
            <li>
              Your store is visible to the public only when <strong className="text-gray-900">both</strong> are
              on: <strong className="text-gray-900">Store Active</strong> (the switch in My Store — an admin
              can also pause your store) <strong className="text-gray-900">and Published</strong> (this switch).
            </li>
            <li>
              If either one is off, your store and all its products are hidden from customers.
            </li>
            <li>
              Unpublishing never deletes anything — your design, products, orders and store link stay
              exactly as they are. Publish again anytime to bring the store back.
            </li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Publish or unpublish your store">
            <button
              type="button"
              onClick={() => void c.setPublished(true)}
              disabled={c.isPublishedBusy || c.isPublished}
              aria-pressed={c.isPublished}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold transition ${
                c.isPublished
                  ? "cursor-default bg-emerald-600 text-white"
                  : "bg-[#F85606] text-white hover:bg-[#D94804] active:scale-[0.98]"
              } ${c.isPublishedBusy ? "opacity-60" : ""}`}
            >
              <Eye size={14} /> Publish store
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    "Unpublish your store? Customers will no longer see your store or products. Nothing is deleted — your design, products, orders and store link stay as they are, and you can publish again anytime."
                  )
                ) {
                  void c.setPublished(false);
                }
              }}
              disabled={c.isPublishedBusy || !c.isPublished}
              aria-pressed={!c.isPublished}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-bold transition ${
                !c.isPublished
                  ? "cursor-default border-gray-300 bg-gray-100 text-gray-500"
                  : "border-gray-300 bg-white text-gray-700 hover:border-red-400 hover:text-red-600 active:scale-[0.98]"
              } ${c.isPublishedBusy ? "opacity-60" : ""}`}
            >
              <EyeOff size={14} /> Unpublish store
            </button>
          </div>
          {c.isPublishedBusy && (
            <p className="mt-2 text-[12px] font-bold text-gray-500">Saving visibility…</p>
          )}
          {c.isPublishedMsg && (
            <p className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] leading-relaxed text-red-700">
              {c.isPublishedMsg}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
