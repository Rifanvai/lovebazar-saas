"use client";

/**
 * Love Bazar Seller Dashboard — Store Design (Store Customizer)
 * Route: app/dashboard/store-design/page.tsx
 *
 * Matches the live storefront design Md approved 2026-12-12
 * (white/grey/blue, same-to-same spirit): white header with logo +
 * store name, search bar, category tiles, All Products bar, footer
 * with address/email/phone. The live store shows NO banner or
 * thumbnail, so there is deliberately NO banner editor here — the
 * old banner card promised something customers never see and was
 * removed 2026-12-12. vendors.banner_url is left untouched in the
 * database; nothing reads it for rendering.
 *
 *   (A) Store Logo — upload / replace / preview, saved to
 *       vendors.logo_url (shown in the store header).
 *   (B) Live Preview — miniature of the real store header/footer
 *       (shared StorePreview), updating with the draft logo.
 *   (C) What customers see — honest guide to header/footer/category
 *       tiles, linking to My Store (name/contact/address) and
 *       Categories (tiles). No colour/font editors: the store
 *       design is fixed white/grey/blue for every seller.
 *   (D) Preview Store — opens the real public storefront.
 *   (E) Publish / unpublish switch — vendors.is_published.
 *
 * Saves go through updateVendorRow(), then refresh() ONCE. This
 * page never reads or writes theme_settings. Every button does
 * something real — no dead buttons.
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
import { STORE_BLUE, StorePreview } from "../_lib/store-preview";

/** Store blue, hardcoded — the same blue the storefront uses
 * (app/[store_slug]/page.tsx PRIMARY #2563EB). Never theme_settings. */
const BRAND = STORE_BLUE;

export default function StoreDesignPage() {
  const d = useDashboard();
  const vendor = d.vendor;
  const c = d.customize;

  const [logoUrl, setLogoUrl] = useState("");
  const [logoMsg, setLogoMsg] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [savingLogo, setSavingLogo] = useState(false);

  const initializedRef = useRef(false);

  /* ---- Fill the drafts once from the real saved values ---- */
  useEffect(() => {
    if (initializedRef.current || !vendor) return;
    initializedRef.current = true;
    setLogoUrl(vendor.logo_url ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor]);

  const savedLogo = (vendor?.logo_url ?? "").trim();
  const logoChanged = logoUrl.trim() !== savedLogo;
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

  /* ---- Loading state while the vendor row loads ---- */
  if (d.loading) {
    return (
      <div className="space-y-4 px-3 sm:px-0">
        <PageHeader
          title="Store Design"
          subtitle="Your store's logo and live preview — exactly what customers see."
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
          subtitle="Your store's logo and live preview — exactly what customers see."
        />
        <EmptyState
          icon={<Store size={26} />}
          title={d.loadError ? "Could not load your store" : "No store yet"}
          body={
            d.loadError ??
            "You don't have a store yet. Create your store first, then come back here to add its logo."
          }
          action={
            <Link href="/dashboard/store">
              <BtnPrimary style={{ backgroundColor: STORE_BLUE }}>Go to My Store</BtnPrimary>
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
        subtitle="Your store's logo and live preview — exactly what customers see."
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* (A) Store Logo */}
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <ImageIcon size={17} className="text-[#2563EB]" /> Store Logo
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
            className="mt-3 w-full hover:bg-[#1D4ED8] sm:w-auto"
            style={{ backgroundColor: STORE_BLUE }}
          >
            <Save size={15} />
            {savingLogo ? "Saving…" : "Save Logo"}
          </BtnPrimary>
        </Card>

        {/* (B) Live Preview — miniature of the real store header/footer,
            updating with the draft logo. No banner exists on the live
            store, so none is previewed or promised here. */}
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <Eye size={17} className="text-[#2563EB]" /> Live Preview
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
            Your store header and footer as customers see them. Upload a
            logo on the left and watch it appear here — save to keep it.
          </p>
          <div className="mt-3">
            <StorePreview
              name={storeName}
              logoUrl={logoUrl}
              phone={vendor.phone ?? ""}
              address={vendor.business_address ?? ""}
              email={vendor.email ?? ""}
              categories={d.categories.filter((cat) => !cat.parent_id).map((cat) => cat.name)}
            />
          </div>
        </Card>
      </div>

      {/* (C) What customers see — honest guide. The store design is
          fixed white/grey/blue for every seller; these are the parts
          a seller actually controls, and where to change each one. */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <Store size={17} className="text-[#2563EB]" /> What Customers See
        </p>
        <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-gray-600">
          <li>
            <strong className="text-gray-900">Header</strong> — your logo and store name on a
            clean white bar, with the search box below it. Change the name in{" "}
            <Link href="/dashboard/store" className="font-bold text-[#2563EB] hover:underline">
              My Store
            </Link>
            .
          </li>
          <li>
            <strong className="text-gray-900">Category tiles</strong> — “All products” first,
            then your categories. Manage them in{" "}
            <Link href="/dashboard/categories" className="font-bold text-[#2563EB] hover:underline">
              Categories
            </Link>
            .
          </li>
          <li>
            <strong className="text-gray-900">Footer</strong> — your address, email and phone,
            plus Shop and Policies. Contact details live in{" "}
            <Link href="/dashboard/store" className="font-bold text-[#2563EB] hover:underline">
              My Store
            </Link>
            .
          </li>
          <li>
            The design is the same clean white, grey and blue for every store — there is no
            banner, colour or font to set, so your store always looks professional.
          </li>
        </ul>
      </Card>

      {/* (D) Preview Store + (E) Publish / unpublish switch */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <Store size={17} className="text-[#2563EB]" /> Preview Store
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
            Open your real public storefront in a new tab — it shows the
            saved logo and products exactly as customers see them.
          </p>
          <Link
            href={`/${storeSlug}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-[#1D4ED8] active:scale-[0.98] sm:w-auto"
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

        {/* (E) Store visibility — relocated from Store Customize's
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
            <span className="text-[#2563EB]">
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
                  : "bg-[#2563EB] text-white hover:bg-[#1D4ED8] active:scale-[0.98]"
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
