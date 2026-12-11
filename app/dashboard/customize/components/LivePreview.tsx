"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Live Preview.
 * Route: app/dashboard/customize/components/LivePreview.tsx
 *
 * The live preview of the vendor's store design, moved here from the old
 * customize page (app/dashboard/customize/page.tsx). It renders the DRAFT
 * design (c.settings) exactly the way the live storefront renders it:
 *
 * - Featured: pinned products (all products if none are pinned), in
 *   load order (newest first). The Default Sort Order applies only to
 *   the store's main product list, not to homepage sections — but each
 *   section's own sort (M7: newest / price-low / price-high) DOES
 *   apply inside that section, in the preview exactly as live.
 * - Best Sellers: newest first. No sold_count exists anywhere, so
 *   "most ordered" ranking is impossible on the live store — the
 *   preview must not rank by orders either.
 * - New Arrivals: newest first (d.products already arrives newest-first).
 * - Flash Deals: offer price below the regular price, in load order
 *   (the live store does NOT sort by biggest discount).
 * - Reviews: the dashboard provider does not load reviews, so the
 *   preview shows neutral copy that claims nothing about review counts;
 *   the live store shows the real approved reviews.
 * - Hero banner: the live storefront shows the FIRST banner WITH an
 *   image, so the preview does exactly the same (never just banners[0],
 *   and no carousel dots: the live store has no carousel).
 *
 * Real data only — when the vendor has no products, the preview shows
 * an honest EmptyState instead of sample products.
 */

import { useMemo, useState } from "react";
import {
  Eye,
  ImagePlus,
  LayoutGrid,
  Monitor,
  Search,
  ShieldCheck,
  Smartphone,
  Star,
  Tablet,
  Truck,
  Undo2,
} from "lucide-react";
import { useDashboard } from "../../_lib/data";
import { Card, EmptyState } from "../../_lib/ui";
import { formatBdt } from "../../_lib/helpers";
import { sanitizeHtml } from "../../_lib/sanitize";
import {
  FONT_OPTIONS,
  RETURN_POLICY_DAYS,
  layoutGridClasses,
  resolveCardImageClass,
  resolveHeaderVariant,
  resolveNavMenuItems,
  resolveStoreLayout,
  sortSectionProducts,
  type StoreLayoutDefinition,
  type StoreSectionConfig,
  type StoreSettings,
} from "../../_lib/types";

/**
 * A banner button link is only rendered as a real link when it is a safe
 * URL (absolute http(s) or site-relative). Anything else — including a
 * javascript: URL — renders as a plain span, never as a link.
 */
function safeBannerLink(link: string | undefined | null): string | null {
  const l = (link ?? "").trim();
  if (l.startsWith("http://") || l.startsWith("https://") || l.startsWith("/")) {
    return l;
  }
  return null;
}

/** Corner radius class for a call-to-action button from the buttonStyle. */
function buttonRadiusCls(style: StoreSettings["buttonStyle"]): string {
  if (style === "pill") return "rounded-full";
  if (style === "square") return "rounded-none";
  return "rounded-full";
}

/** Vertical padding class for a section from its spacing config. */
function spacingCls(spacing: StoreSectionConfig["spacing"]): string {
  if (spacing === "compact") return "py-2";
  if (spacing === "roomy") return "py-5";
  return "py-3";
}

export default function LivePreview({ s }: { s: StoreSettings }) {
  const d = useDashboard();
  const c = d.customize;
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "tablet" | "desktop">("mobile");

  /* ---- Per-section preview lists (real products only) ----
   * Full lists, NOT sliced here: each section render applies its own
   * per-section sort (M7) first, then its own limit — exactly like the
   * live storefront. */
  const sectionLists = useMemo(() => {
    const all = d.products;
    const pinned = all.filter((p) => p.pinned);
    const deals = all.filter(
      (p) => p.offer_price !== null && p.offer_price < p.regular_price
    );
    return {
      featured: pinned.length > 0 ? pinned : all,
      best: all,
      newArrivals: all,
      deals,
      trending: all,
    };
  }, [d.products]);

  const fontStack =
    FONT_OPTIONS.find((f) => f.id === s.fontFamily)?.stack ??
    FONT_OPTIONS[0].stack;

  /* Hero banner — the live storefront shows the FIRST banner WITH an
   * image, so the preview does exactly the same. */
  const previewBanner = s.banners.find((b) => b?.image);

  /* M4 (Store Builder V2): the draft's layout family — resolved the
   * same way the live storefront resolves it (saved `layout`
   * override first, else the themeId slug map; "custom"/unknown =
   * marketplace). The preview mirrors the storefront's header, hero,
   * grid and card branches so the draft preview matches the live
   * store. */
  const layout: StoreLayoutDefinition = useMemo(
    () => resolveStoreLayout(s.themeId, s.layout),
    [s.themeId, s.layout]
  );
  // M7: card image ratio — the vendor's explicit imageRatio choice
  // wins over the layout family's cardImageRatio; with no explicit
  // choice the family's ratio applies (see resolveCardImageClass).
  const cardImageCls = resolveCardImageClass(s.imageRatio, layout);

  /* M6 (Store Builder V2): the draft's header — the family's header
   * refined by the seller's headerLayout/logoPosition, resolved the
   * same way as the live storefront. The nav menu is the seller's
   * custom menu when set, else the auto menu (Home, All Products,
   * top categories); preview links are plain text, never clickable,
   * so a tap here never navigates the dashboard away. */
  const effectiveHeader = resolveHeaderVariant(s.headerLayout, layout.header);
  const previewLogoCentered =
    s.logoPosition === "center" && effectiveHeader !== "centered";
  const previewNavItems = useMemo(
    () =>
      resolveNavMenuItems(s.navMenu, d.vendor?.store_slug ?? "store", d.categories),
    [s.navMenu, d.vendor?.store_slug, d.categories]
  );

  /* Grid columns — the same classes as the live storefront (see
   * layoutGridClasses): only the marketplace family honours the
   * vendor's gridCols setting; the other families have fixed column
   * counts by design. */
  const previewGridCls = layoutGridClasses(layout, s.gridCols);

  const previewWidthCls =
    previewDevice === "mobile"
      ? "max-w-[390px]"
      : previewDevice === "tablet"
        ? "max-w-[768px]"
        : "max-w-full";

  /* M10: a DB draft loaded from a previous session has no
   * in-memory save time (draftSavedAt is null after refresh) — but
   * the draft still exists, so hasDbDraft keeps the badge honest
   * instead of wrongly saying "Published design". */
  const isDraft = c.dirty || c.draftSavedAt !== null || c.hasDbDraft;

  return (
    <div>
      <Card className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
            <Eye size={17} className="text-[#F85606]" /> Live Preview
          </p>
          <span className="flex overflow-hidden rounded-full border border-gray-200">
            <button
              type="button"
              onClick={() => setPreviewDevice("mobile")}
              className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${
                previewDevice === "mobile" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"
              }`}
            >
              <Smartphone size={13} /> Mobile 390px
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice("tablet")}
              className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${
                previewDevice === "tablet" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"
              }`}
            >
              <Tablet size={13} /> Tablet 768px
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice("desktop")}
              className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${
                previewDevice === "desktop" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"
              }`}
            >
              <Monitor size={13} /> Desktop
            </button>
          </span>
        </div>

        {/* Draft / published badge — the preview always shows the DRAFT
            design, so it says so plainly until the draft is published. */}
        <p
          className={`mt-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
            isDraft ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-[#008B74]"
          }`}
        >
          {isDraft ? "Draft preview — not published yet" : "Published design"}
        </p>

        <p className="mt-2 text-[12px] text-gray-500">
          Preview — most settings apply to your live store. Edit anything
          on the left — the preview updates instantly.
        </p>
        <p className="mt-0.5 text-[11px] text-gray-400">
          Live on your store now: section order and titles, product
          badges, grid columns, font, announcement, banner, social
          links, policies, payment badges — and the template layout
          (header, hero, product grid and card style) plus the header
          settings (header layout, logo position, nav menu, search
          visibility, sticky header, account link) plus the product
          display settings (image ratio, per-section sort; products
          per page applies to the main All Products grid, which this
          preview does not show).
        </p>
        <p className="mt-0.5 text-[11px] text-gray-400">
          Preview-only differences: Rocket / Visa payment badges (the
          live store shows only bKash, Nagad, COD); the Default Sort
          Order applies to the store&apos;s main product list, which this
          preview does not show; reviews and per-product ratings on the
          live store use your real approved reviews, while this preview
          shows neutral placeholders because it cannot load them; the
          store title / description update in the browser only and are
          not live SEO for search engines; accent colour is used on the
          live store for the promotional-banner background and the
          image-with-text button; newsletter signup is not live yet; the
          sticky header is not demonstrated here (the preview frame
          clips it) — it works on the live store; preview menu links and
          the search box are not clickable.
        </p>

        <div
          className={`mx-auto mt-3 overflow-hidden shadow-md ${previewWidthCls}`}
          style={{
            border: "1px solid #EAEAEA",
            borderRadius: `${s.borderRadius}px`,
            fontFamily: fontStack,
            backgroundColor: s.backgroundColor || "#FFFFFF",
            color: s.textColor || "#111827",
          }}
        >
          {s.announcementEnabled && s.announcementText.trim() !== "" && (
            <p
              className="px-3 py-2 text-center text-[11px] font-bold text-white"
              style={{ backgroundColor: s.primaryColor }}
            >
              {s.announcementText}
            </p>
          )}
          {/* M4 + M6: header variant — the family's header refined by
              the seller's headerLayout ("classic" follows the family)
              and logoPosition ("center" stacks the brand centred on
              the row/compact variants). */}
          <div
            className={
              effectiveHeader === "centered"
                ? "flex flex-col items-center gap-1.5 border-b border-gray-100 px-3 py-3 text-center"
                : previewLogoCentered
                  ? "flex flex-col items-center gap-1 border-b border-gray-100 px-3 py-3 text-center"
                  : effectiveHeader === "compact"
                    ? "flex items-center gap-2 border-b border-gray-100 px-3 py-2"
                    : "flex items-center gap-2.5 border-b border-gray-100 px-3 py-3"
            }
          >
            {s.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={s.logoUrl}
                alt="Store logo"
                className={
                  effectiveHeader === "centered"
                    ? "h-14 w-14 shrink-0 rounded-xl object-cover"
                    : effectiveHeader === "compact"
                      ? "h-8 w-8 shrink-0 rounded-xl object-cover"
                      : "h-10 w-10 shrink-0 rounded-xl object-cover"
                }
              />
            ) : (
              <span
                className={
                  effectiveHeader === "centered"
                    ? "flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-[20px] font-extrabold text-white"
                    : effectiveHeader === "compact"
                      ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[14px] font-extrabold text-white"
                      : "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[16px] font-extrabold text-white"
                }
                style={{ backgroundColor: s.primaryColor }}
              >
                {(s.storeName || d.vendor?.store_name || "S").trim().charAt(0).toUpperCase()}
              </span>
            )}
            <div className={effectiveHeader === "centered" || previewLogoCentered ? "w-full min-w-0" : "min-w-0 flex-1"}>
              <p className="truncate text-[14px] font-extrabold text-gray-900">
                {s.storeName || d.vendor?.store_name || "Your Store"}
              </p>
              <p className="truncate text-[11px] text-gray-500">{s.slogan}</p>
            </div>
          </div>

          {/* M6: nav menu + search, mirrored from the live storefront.
              Menu links are plain text here (never clickable); the
              search box is a disabled mock; the account link is text. */}
          <div className="border-b border-gray-100 px-3 py-2">
            <p className="flex flex-wrap items-center gap-1">
              {previewNavItems.map((item) => (
                <span
                  key={`${item.label}:${item.href}`}
                  className="rounded-full px-2 py-1 text-[11px] font-bold text-gray-700"
                >
                  {item.label}
                </span>
              ))}
              {s.accountLinkVisible && (
                <span className="ml-auto rounded-full px-2 py-1 text-[11px] font-bold text-gray-700">
                  My Account
                </span>
              )}
            </p>
            {s.searchVisible && (
              <p className="mt-1.5 flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[11px] text-gray-400">
                <Search size={12} /> Search in {s.storeName || d.vendor?.store_name || "your store"}…
              </p>
            )}
          </div>

          {/* M4: hero variant from the layout family — same five
              variants as the live storefront, at preview scale:
              overlay (marketplace), below (editorial), card
              (boutique), strip (dense-catalog), panel (showcase). */}
          {previewBanner ? (
            layout.hero === "below" ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBanner.image}
                  alt={previewBanner.headline || "Store banner"}
                  className="aspect-[16/9] w-full rounded-b-xl object-cover"
                />
                <div className="px-3 py-2.5">
                  <p className="text-[14px] font-extrabold leading-tight text-gray-900">
                    {previewBanner.headline}
                  </p>
                  {previewBanner.subtext && (
                    <p className="mt-0.5 text-[11px] text-gray-500">{previewBanner.subtext}</p>
                  )}
                  {previewBanner.buttonText && (
                    <span
                      className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                      style={{ backgroundColor: s.primaryColor }}
                    >
                      {previewBanner.buttonText}
                    </span>
                  )}
                </div>
              </div>
            ) : layout.hero === "card" ? (
              <div className="relative mx-3 mt-3 overflow-hidden rounded-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBanner.image}
                  alt={previewBanner.headline || "Store banner"}
                  className="aspect-[16/9] w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                <div className="absolute inset-x-3 bottom-3 text-center">
                  <p className="text-[14px] font-extrabold leading-tight text-white">
                    {previewBanner.headline}
                  </p>
                  {previewBanner.subtext && (
                    <p className="mt-0.5 text-[11px] text-white/85">{previewBanner.subtext}</p>
                  )}
                  {previewBanner.buttonText && (
                    <span
                      className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                      style={{ backgroundColor: s.primaryColor }}
                    >
                      {previewBanner.buttonText}
                    </span>
                  )}
                </div>
              </div>
            ) : layout.hero === "strip" ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBanner.image}
                  alt={previewBanner.headline || "Store banner"}
                  className="aspect-[16/4] w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute inset-x-3 bottom-2">
                  <p className="text-[12px] font-extrabold leading-tight text-white">
                    {previewBanner.headline}
                  </p>
                  {previewBanner.subtext && (
                    <p className="mt-0.5 text-[10px] text-white/85">{previewBanner.subtext}</p>
                  )}
                  {previewBanner.buttonText && (
                    <span
                      className={`mt-1.5 inline-block px-3 py-1 text-[10px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                      style={{ backgroundColor: s.primaryColor }}
                    >
                      {previewBanner.buttonText}
                    </span>
                  )}
                </div>
              </div>
            ) : layout.hero === "panel" ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBanner.image}
                  alt={previewBanner.headline || "Store banner"}
                  className="aspect-[16/8] w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                <div className="absolute inset-x-3 bottom-3 text-center">
                  <p className="text-[15px] font-extrabold leading-tight text-white">
                    {previewBanner.headline}
                  </p>
                  {previewBanner.subtext && (
                    <p className="mx-auto mt-0.5 max-w-[280px] text-[11px] text-white/85">{previewBanner.subtext}</p>
                  )}
                  {previewBanner.buttonText && (
                    <span
                      className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                      style={{ backgroundColor: s.primaryColor }}
                    >
                      {previewBanner.buttonText}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBanner.image}
                  alt={previewBanner.headline || "Store banner"}
                  className="aspect-[16/8] w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute inset-x-3 bottom-3">
                  <p className="text-[14px] font-extrabold leading-tight text-white">
                    {previewBanner.headline}
                  </p>
                  {previewBanner.subtext && (
                    <p className="mt-0.5 text-[11px] text-white/85">{previewBanner.subtext}</p>
                  )}
                  {previewBanner.buttonText &&
                    (safeBannerLink(previewBanner.buttonLink) ? (
                      <a
                        href={safeBannerLink(previewBanner.buttonLink) as string}
                        className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                        style={{ backgroundColor: s.primaryColor }}
                      >
                        {previewBanner.buttonText}
                      </a>
                    ) : (
                      <span
                        className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                        style={{ backgroundColor: s.primaryColor }}
                      >
                        {previewBanner.buttonText}
                      </span>
                    ))}
                </div>
              </div>
            )
          ) : (
            <div className="flex h-24 items-center justify-center gap-2 border-b border-gray-100 bg-gray-50 px-3 text-[12px] font-bold text-gray-400">
              <ImagePlus size={15} /> Add a banner image to show your hero banner here
            </div>
          )}

          {s.sections
            .filter((sec) => sec.enabled)
            .map((sec) => {
              const cfg = sec.config ?? {};
              const limit = cfg.limit ?? 6;
              // Each product section shows its own list (see sectionLists above).
              // M7: the section's own sort applies ONLY inside this section,
              // before its limit — exactly like the live storefront. The
              // global Default Sort Order governs the main product list,
              // which this preview does not show.
              const rawList =
                sec.id === "featured"
                  ? sectionLists.featured
                  : sec.id === "best"
                    ? sectionLists.best
                    : sec.id === "new"
                      ? sectionLists.newArrivals
                      : sec.id === "deals"
                        ? sectionLists.deals
                        : sec.id === "trending" || sec.id === "collections"
                          ? sectionLists.trending
                          : [];
              const list = sortSectionProducts(rawList, cfg?.sort).slice(0, limit);
              // The "Newest first" notes only hold while the section is
              // actually in its natural/newest order — a price sort
              // makes them false, so they are hidden then.
              const sectionIsNewestOrder =
                !cfg?.sort || cfg.sort === "default" || cfg.sort === "newest";
              const alignCls = cfg.align === "center" ? "text-center" : "";
              return (
              <div
                key={sec.id}
                className={`border-b border-gray-50 px-3 ${spacingCls(cfg.spacing)} ${alignCls}${layout.sectionHeadingAlign === "center" ? " text-center" : ""}`}
                style={cfg.background ? { backgroundColor: cfg.background } : undefined}
              >
                <p className="text-[13px] font-extrabold text-gray-900">{sec.title}</p>
                {cfg.subheading && (
                  <p className="mt-0.5 text-[11px] text-gray-500">{cfg.subheading}</p>
                )}
                {sec.id === "best" && sectionIsNewestOrder && (
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    Newest first — sold counts aren&apos;t tracked on this store yet.
                  </p>
                )}
                {sec.id === "trending" && sectionIsNewestOrder && (
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    Newest first — real trending data isn&apos;t tracked yet.
                  </p>
                )}
                {sec.id === "story" ? (
                  <p className="mt-1 text-[12px] leading-relaxed text-gray-600">
                    {s.about || s.brandDescription || "Tell customers why your store is special."}
                  </p>
                ) : sec.id === "video" ? (
                  s.storeVideoUrl.trim() ? (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <video
                      src={s.storeVideoUrl.trim()}
                      controls
                      className="mt-2 aspect-video w-full rounded-xl bg-black"
                    />
                  ) : (
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      No store video added yet — add a video URL to show it here.
                    </p>
                  )
                ) : sec.id === "reviews" || sec.id === "testimonials" ? (
                  <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                    Customer reviews appear here on your live store once
                    customers review your products.
                  </p>
                ) : sec.id === "categories" ? (
                  d.categories.length === 0 ? (
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      No categories yet — add categories from the Products page and they will appear here.
                    </p>
                  ) : (
                    <p className="mt-2 flex flex-wrap gap-1.5">
                      {d.categories.map((cat) => (
                        <span
                          key={cat.id}
                          className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-700"
                        >
                          {cat.name}
                        </span>
                      ))}
                    </p>
                  )
                ) : sec.id === "image-banner" ? (
                  cfg.image ? (
                    <span className="relative mt-2 block overflow-hidden rounded-xl">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={cfg.image} alt={sec.title} className="aspect-[16/7] w-full object-cover" />
                      <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                      <span className="absolute inset-x-3 bottom-3 block">
                        <span className="block text-[13px] font-extrabold text-white">{sec.title}</span>
                        {cfg.buttonText && (
                          safeBannerLink(cfg.buttonLink) ? (
                            <a
                              href={safeBannerLink(cfg.buttonLink) as string}
                              className={`mt-1.5 inline-block px-3 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                              style={{ backgroundColor: s.primaryColor }}
                            >
                              {cfg.buttonText}
                            </a>
                          ) : (
                            <span
                              className={`mt-1.5 inline-block px-3 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                              style={{ backgroundColor: s.primaryColor }}
                            >
                              {cfg.buttonText}
                            </span>
                          )
                        )}
                      </span>
                    </span>
                  ) : (
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      Add an image to show this banner here.
                    </p>
                  )
                ) : sec.id === "promo-banner" ? (
                  <div
                    className={`mt-2 rounded-xl px-3 py-4 ${alignCls}`}
                    style={{ backgroundColor: s.accentColor }}
                  >
                    <p className="text-[13px] font-extrabold text-white">{sec.title}</p>
                    {cfg.subheading && (
                      <p className="mt-0.5 text-[11px] text-white/85">{cfg.subheading}</p>
                    )}
                    {cfg.buttonText && (
                      safeBannerLink(cfg.buttonLink) ? (
                        <a
                          href={safeBannerLink(cfg.buttonLink) as string}
                          className={`mt-2 inline-block bg-white px-3.5 py-1.5 text-[11px] font-bold ${buttonRadiusCls(s.buttonStyle)}`}
                          style={{ color: s.accentColor }}
                        >
                          {cfg.buttonText}
                        </a>
                      ) : (
                        <span
                          className={`mt-2 inline-block bg-white px-3.5 py-1.5 text-[11px] font-bold ${buttonRadiusCls(s.buttonStyle)}`}
                          style={{ color: s.accentColor }}
                        >
                          {cfg.buttonText}
                        </span>
                      )
                    )}
                  </div>
                ) : sec.id === "newsletter" ? (
                  <div className="mt-2">
                    <p className="text-[12px] leading-relaxed text-gray-600">
                      {cfg.subheading || "Get our latest offers and new products in your inbox."}
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      Newsletter signup will be available soon.
                    </p>
                  </div>
                ) : sec.id === "image-text" ? (
                  <div className="mt-2">
                    {cfg.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cfg.image} alt={sec.title} className="aspect-[16/9] w-full rounded-xl object-cover" />
                    ) : (
                      <p className="text-[12px] leading-relaxed text-gray-500">
                        Add an image to show it here.
                      </p>
                    )}
                    {cfg.subheading && (
                      <p className="mt-2 text-[12px] leading-relaxed text-gray-600">{cfg.subheading}</p>
                    )}
                    {cfg.buttonText && (
                      safeBannerLink(cfg.buttonLink) ? (
                        <a
                          href={safeBannerLink(cfg.buttonLink) as string}
                          className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                          style={{ backgroundColor: s.accentColor }}
                        >
                          {cfg.buttonText}
                        </a>
                      ) : (
                        <span
                          className={`mt-2 inline-block px-3.5 py-1.5 text-[11px] font-bold text-white ${buttonRadiusCls(s.buttonStyle)}`}
                          style={{ backgroundColor: s.accentColor }}
                        >
                          {cfg.buttonText}
                        </span>
                      )
                    )}
                  </div>
                ) : sec.id === "custom-html" ? (
                  cfg.customHtml ? (
                    <div
                      className="mt-2 text-[12px] leading-relaxed text-gray-600"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(cfg.customHtml) }}
                    />
                  ) : (
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      Add your own HTML to show it here.
                    </p>
                  )
                ) : sec.id === "promo-grid" ? (
                  (() => {
                    // Same tiles as the live store: the 2nd and 3rd
                    // image-bearing banners (the hero uses the 1st).
                    const promoBanners = s.banners.filter((b) => b?.image).slice(1, 3);
                    if (promoBanners.length === 0) {
                      return (
                        <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                          Add banner slides 2 and 3 to show promo tiles here.
                        </p>
                      );
                    }
                    return (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {promoBanners.map((b, bi) => (
                          <span
                            key={bi}
                            className="relative block overflow-hidden rounded-xl"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={b.image}
                              alt={b.headline || `Promo ${bi + 1}`}
                              className="aspect-[4/3] w-full object-cover"
                            />
                            <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                            <span className="absolute inset-x-2 bottom-2 block text-[11px] font-extrabold leading-tight text-white">
                              {b.headline}
                            </span>
                          </span>
                        ))}
                      </div>
                    );
                  })()
                ) : list.length === 0 ? (
                  <div className="mt-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-center text-[12px] leading-relaxed text-gray-500">
                    {sec.id === "deals"
                      ? "No flash deals yet — set an offer price below the regular price on a product and it will appear here."
                      : "No products yet — add products from the Products page and they will appear here."}
                  </div>
                ) : (
                  <div
                    className={`mt-2 ${previewGridCls}`}
                  >
                    {list.map((p) => {
                      const price = p.offer_price ?? p.regular_price;
                      const discount =
                        p.offer_price !== null && p.offer_price < p.regular_price
                          ? Math.max(1, Math.round((1 - p.offer_price / p.regular_price) * 100))
                          : 0;
                      return (
                        <div
                          key={p.id}
                          className={
                            layout.cardStyle === "borderless"
                              ? "overflow-hidden bg-transparent"
                              : "overflow-hidden border border-gray-200 bg-white"
                          }
                          style={{ borderRadius: `${s.borderRadius}px` }}
                        >
                          {p.images?.[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.images[0]} alt={p.title} className={`${cardImageCls} w-full object-cover`} />
                          ) : (
                            <span className={`flex ${cardImageCls} w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400`}>
                              No image
                            </span>
                          )}
                          <div className="p-2">
                            <p className="line-clamp-2 min-h-[2rem] text-[11px] font-semibold leading-snug text-gray-900">
                              {p.title}
                            </p>
                            <p
                              className="mt-1 text-[13px] font-extrabold"
                              style={{ color: s.primaryColor }}
                            >
                              {formatBdt(price)}
                            </p>
                            {discount > 0 && s.showDiscountBadge && (
                              <span className="mt-0.5 inline-block rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-extrabold text-red-600">
                                -{discount}%
                              </span>
                            )}
                            {s.showRating && (
                              <p className="mt-0.5 flex items-center gap-0.5 text-[10px] font-bold text-gray-400">
                                <Star size={10} className="text-amber-500" /> Ratings appear once customers review
                              </p>
                            )}
                            {s.showSold && p.sold_count > 0 && (
                              <p className="text-[10px] text-gray-400">{p.sold_count} sold</p>
                            )}
                            {s.showFreeDeliveryBadge && p.free_delivery_above !== null && (
                              <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[#008B74]">
                                <Truck size={10} /> FREE DELIVERY
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              );
            })}

          <div className="px-3 py-3">
            <p className="text-[11px] font-bold text-gray-500">Follow us</p>
            <p className="mt-1 flex flex-wrap gap-1.5">
              {s.facebookUrl && (
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700">
                  Facebook
                </span>
              )}
              {s.tiktokUrl && (
                <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-700">
                  TikTok
                </span>
              )}
              {s.youtubeUrl && (
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">
                  YouTube
                </span>
              )}
              {!s.facebookUrl && !s.tiktokUrl && !s.youtubeUrl && (
                <span className="text-[11px] text-gray-400">No social links set yet</span>
              )}
            </p>
            {(s.showReturnPolicy || s.showDeliveryPolicy || s.showWarranty) && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {s.showReturnPolicy && (
                  <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">
                    <Undo2 size={11} /> {RETURN_POLICY_DAYS}-Day Return
                  </span>
                )}
                {s.showDeliveryPolicy && (
                  <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">
                    <Truck size={11} /> Fast Delivery
                  </span>
                )}
                {s.showWarranty && (
                  <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">
                    <ShieldCheck size={11} /> Warranty
                  </span>
                )}
              </p>
            )}
            {s.showPaymentBadges && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {["bKash", "Nagad", "Rocket", "COD", "Visa"].map((m) => (
                  <span
                    key={m}
                    className="rounded-md border border-gray-200 px-2 py-0.5 text-[10px] font-extrabold text-gray-500"
                  >
                    {m}
                  </span>
                ))}
              </p>
            )}
            <p className="mt-3 text-center text-[10px] text-gray-400">
              {s.footerCopyright.trim() !== ""
                ? s.footerCopyright
                : "Powered by Love Bazar • Cash on Delivery available"}
            </p>
          </div>
        </div>
      </Card>

      {d.products.length === 0 && (
        <div className="mt-4">
          <EmptyState
            icon={<LayoutGrid size={26} />}
            title="Preview with your real products"
            body="Your preview above uses your real products. Add your first product and it will appear in the preview instantly — no sample products are shown."
          />
        </div>
      )}
    </div>
  );
}
