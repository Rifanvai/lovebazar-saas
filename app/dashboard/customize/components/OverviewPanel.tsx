"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Overview panel.
 * Route: app/dashboard/customize/components/OverviewPanel.tsx
 *
 * The first screen of the Advanced Store Builder: design status, a
 * snapshot of the store, and the design version history. Real data
 * only — nothing is invented (store visits have no tracking yet, so
 * the panel says so instead of showing a number).
 */

import { useEffect, useState } from "react";
import {
  Baby,
  BookOpen,
  Car,
  Check,
  Copy,
  Dumbbell,
  ExternalLink,
  Eye,
  EyeOff,
  Footprints,
  Gem,
  Gift,
  Globe,
  HeartPulse,
  History,
  LayoutGrid,
  Package,
  Palette,
  PawPrint,
  RotateCcw,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sofa,
  Sparkles,
  Store,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useDashboard } from "../../_lib/data";
import { BtnOutline, BtnPrimary, Card } from "../../_lib/ui";
import { BUSINESS_CATEGORIES, THEME_PRESETS } from "../../_lib/types";

/** Icon + one-line description for each of the 15 business
 * categories (master prompt §03) — lucide icons only, no emoji.
 * Rendered from BUSINESS_CATEGORIES (with a Store fallback) so all
 * 15 always appear even if an entry is missing here. */
const CATEGORY_META: Record<string, { icon: LucideIcon; description: string }> = {
  "Fashion & Clothing": { icon: Shirt, description: "Clothes, saree, hijab & menswear" },
  "Electronics & Gadgets": { icon: Smartphone, description: "Phones, gadgets & tech accessories" },
  "Beauty & Cosmetics": { icon: Sparkles, description: "Skincare, makeup & beauty products" },
  "Health & Personal Care": { icon: HeartPulse, description: "Medicine, supplements & personal care" },
  "Grocery & Food": { icon: ShoppingBasket, description: "Daily groceries, food & kitchen items" },
  "Home & Furniture": { icon: Sofa, description: "Furniture, decor & home essentials" },
  "Shoes & Footwear": { icon: Footprints, description: "Shoes, sandals, sneakers & footwear" },
  "Jewelry & Accessories": { icon: Gem, description: "Jewellery, watches & accessories" },
  "Baby & Kids": { icon: Baby, description: "Baby care, toys & kids products" },
  "Sports & Fitness": { icon: Dumbbell, description: "Sports gear, gym & fitness items" },
  "Books & Stationery": { icon: BookOpen, description: "Books, stationery & study materials" },
  "Automotive Accessories": { icon: Car, description: "Bike & car parts and accessories" },
  "Pet Supplies": { icon: PawPrint, description: "Pet food, toys & pet care" },
  "Gifts & Lifestyle": { icon: Gift, description: "Gifts, lifestyle & home gifts" },
  "Other Businesses": { icon: Store, description: "General store — a bit of everything" },
};

/** Short date + time, e.g. "10 Dec 2026, 6:32 PM". */
function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return t.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function OverviewPanel({
  onNavigate,
}: {
  onNavigate: (sectionId: string) => void;
}) {
  const d = useDashboard();
  const c = d.customize;
  const s = c.settings;
  const [copied, setCopied] = useState(false);

  /* Version history loads once when the panel mounts. */
  useEffect(() => {
    void c.loadVersions();
    // Only on mount — loadVersions is stable enough to run once here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* M3: the parsed themeId is "custom" for a template that exists in
   * the DB but not in the static preset list — on a clean load the
   * raw saved id still names it, so look the name up from that
   * instead of mislabelling it "Custom colours". While dirty,
   * "custom" is real (the seller just tuned colours), so the raw id
   * is not used then. */
  const themeIdForName =
    !c.dirty && s.themeId === "custom" && c.savedThemeId && c.savedThemeId !== "custom"
      ? c.savedThemeId
      : s.themeId;
  const themeName =
    themeIdForName === "custom"
      ? "Custom colours"
      : THEME_PRESETS.find((t) => t.id === themeIdForName)?.name ?? themeIdForName;

  /* M10: a DB draft loaded from a previous session has no
   * in-memory save time (draftSavedAt is null after refresh) — the
   * draft still exists, so say so without inventing a time.
   * theme_settings_updated_at is the PUBLISH time, never the draft
   * time, so it is never shown as a draft time. */
  const draftStatus = c.dirty
    ? "Unsaved changes"
    : c.draftSavedAt
      ? `Draft saved ${fmtTime(c.draftSavedAt)} — not published yet`
      : c.hasDbDraft
        ? "Draft saved — not published yet"
        : "No unsaved changes";
  const publishedStatus = c.publishedAt
    ? `Last published ${fmtTime(c.publishedAt)}`
    : "Never published";

  /* Test orders are simulations, never real sales — they don't count. */
  const realOrderCount = d.orders.filter((o) => !o.is_test).length;

  const versions = [...c.versions].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  async function copyStoreUrl() {
    try {
      await navigator.clipboard.writeText(d.storeUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (e.g. insecure context) — the URL is
      // still shown in full and selectable.
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* (a) Design status */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <Palette size={17} />
          </span>
          Design status
        </p>
        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Theme in use</dt>
            <dd className="font-extrabold text-gray-900">{themeName}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Draft</dt>
            <dd className={`font-extrabold ${c.dirty || c.draftSavedAt || c.hasDbDraft ? "text-amber-600" : "text-gray-900"}`}>
              {draftStatus}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Published</dt>
            <dd className="font-extrabold text-gray-900">{publishedStatus}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <BtnPrimary onClick={() => onNavigate("themes")} className="!px-4 !py-2 !text-[13px]">
            <Palette size={14} /> Edit Themes
          </BtnPrimary>
          <BtnOutline onClick={() => onNavigate("homepage")} className="!px-4 !py-2 !text-[13px]">
            <LayoutGrid size={14} /> Edit Homepage
          </BtnOutline>
          <a
            href={d.storeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-bold text-gray-700 transition hover:border-[#F85606] hover:text-[#F85606]"
          >
            <ExternalLink size={14} /> View live store
          </a>
        </div>
        {/* M8: the link above still opens while the store is
          * unpublished, but visitors see "Store not available" until
          * it is published again (see Store visibility below). */}
        {!c.isPublished && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-800">
            Your store is unpublished — this link still opens for you,
            but customers see “Store not available” until you publish
            it again below.
          </p>
        )}
      </Card>

      {/* (a2) Store visibility — M8 (Store Builder V2). The vendor's
       * own publish switch (vendors.is_published, migration 0014).
       * Precedence, stated plainly: the public storefront shows
       * only when BOTH "Store Active" (My Store; an admin can also
       * pause the store) AND "Published" (this switch) are on. If
       * either one is off, the store and all its products are hidden
       * from customers. Unpublishing deletes nothing — the design,
       * products, orders and store link stay exactly as they are,
       * and publishing again brings the store back unchanged. */}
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

      {/* (b) Store snapshot */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <Globe size={17} />
          </span>
          Your store
        </p>
        <div className="mt-3 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] font-bold text-gray-700">
            {d.storeUrl}
          </p>
          <BtnOutline onClick={() => void copyStoreUrl()} className="!px-3 !py-2 !text-[12px]">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : "Copy"}
          </BtnOutline>
        </div>
        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 font-bold text-gray-500">
              <Package size={14} /> Products
            </dt>
            <dd className="font-extrabold text-gray-900">{d.products.length}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 font-bold text-gray-500">
              <ShoppingBag size={14} /> Orders
            </dt>
            <dd className="font-extrabold text-gray-900">{realOrderCount}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Store visits</dt>
            <dd className="text-right font-bold text-gray-500">
              Store visits are not tracked yet — visit counts will appear
              here once tracking is enabled.
            </dd>
          </div>
        </dl>
      </Card>

      {/* (b2) Business category — M3 (Store Builder V2). One primary
       * category per store; it only changes which templates the
       * gallery suggests first. Products, orders and the store link
       * are never touched. Grid is 2 columns at ~390px so the cards
       * never overflow horizontally. */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <Store size={17} />
          </span>
          Your business category
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
          {c.businessCategory
            ? `Your store is listed as ${c.businessCategory}. You can change this anytime — it only changes which templates we suggest first.`
            : "Pick the category that fits your store best — the template gallery will show matching templates first."}
        </p>
        <div
          className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
          role="group"
          aria-label="Choose your business category"
        >
          {BUSINESS_CATEGORIES.map((name) => {
            const meta = CATEGORY_META[name] ?? { icon: Store, description: "" };
            const Icon = meta.icon;
            const selected = c.businessCategory === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => void c.setBusinessCategory(name)}
                disabled={c.businessCategoryBusy || selected}
                aria-pressed={selected}
                className={`min-w-0 rounded-2xl border-2 p-3 text-left transition ${
                  selected
                    ? "border-[#F85606] bg-orange-50"
                    : "border-gray-200 bg-white hover:border-gray-300"
                } ${c.businessCategoryBusy ? "opacity-60" : ""}`}
              >
                <span className="flex items-center justify-between gap-1">
                  <span className={selected ? "text-[#F85606]" : "text-gray-500"}>
                    <Icon size={18} />
                  </span>
                  {selected && <Check size={15} className="shrink-0 text-[#F85606]" />}
                </span>
                <span className="mt-2 block text-[12px] font-extrabold leading-snug text-gray-900">
                  {name}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-gray-500">
                  {meta.description}
                </span>
              </button>
            );
          })}
        </div>
        {c.businessCategoryBusy && (
          <p className="mt-2 text-[12px] font-bold text-gray-500">Saving category…</p>
        )}
        {c.businessCategoryMsg && (
          <p className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] leading-relaxed text-red-700">
            {c.businessCategoryMsg}
          </p>
        )}
        <p className="mt-2 text-[12px] leading-relaxed text-gray-500">
          Changing your category never changes your products, orders or
          store link.
        </p>
        {c.businessCategory && (
          <div className="mt-3">
            <BtnOutline onClick={() => onNavigate("themes")} className="!px-4 !py-2 !text-[13px]">
              <Palette size={14} /> Browse templates for {c.businessCategory}
            </BtnOutline>
          </div>
        )}
      </Card>

      {/* (c) Version history */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <History size={17} />
          </span>
          Version history
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
          Every publish saves a version. Restoring one puts it back in
          your draft — it never goes live until you publish again.
        </p>
        {c.versionsBusy ? (
          <p className="mt-3 text-[13px] font-bold text-gray-500">Loading versions…</p>
        ) : c.versionsMsg ? (
          <p className="mt-3 text-[13px] font-bold text-red-600">{c.versionsMsg}</p>
        ) : versions.length === 0 ? (
          <p className="mt-3 text-[13px] leading-relaxed text-gray-500">
            No published versions yet — publish your design to create the
            first version.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {versions.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-extrabold text-gray-900">
                    Version {v.version_no}
                    {v.label ? ` — ${v.label}` : ""}
                  </p>
                  <p className="text-[11px] text-gray-500">{fmtTime(v.created_at)}</p>
                </div>
                <BtnOutline
                  onClick={() => {
                    if (
                      window.confirm(
                        `Restore version ${v.version_no} to your draft? Your current draft will be replaced, and nothing goes live until you publish.`
                      )
                    ) {
                      c.restoreVersion(v);
                    }
                  }}
                  className="!px-3 !py-1.5 !text-[12px]"
                >
                  <RotateCcw size={13} /> Restore to draft
                </BtnOutline>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
