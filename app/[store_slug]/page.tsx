"use client";

/**
 * Love Bazar SaaS — Part 4: Vendor Mini-Storefront
 * Route: app/[store_slug]/page.tsx
 *
 * Public catalog page for one vendor: store header, live search, category
 * filtering (?category=<slug>) and a product grid. Every card links to the
 * product landing page built in Part 3: /[store_slug]/[product_slug].
 *
 * Wired to the Store Customize settings (vendors.theme_settings,
 * migration 0006) — the settings the dashboard preview shows are applied
 * here: section order/titles, grid columns, badge toggles, sort order,
 * font, social links, policies, payment badges and SEO. See the notes
 * inline for the settings that CANNOT be wired honestly and why:
 *  - Sold counts: no sold_count column exists anywhere (the dashboard
 *    hardcodes sold_count: 0), so Best Sellers falls back to newest-first
 *    and says so. No sold count is ever shown.
 *  - In-App Chat: the chat feature does not exist behind the toggle, so
 *    no chat button is rendered on the storefront.
 *  - Store Video: settings.storeVideoUrl (a video file URL set in
 *    Store Customize) is rendered with a <video> element when set;
 *    otherwise the section shows an honest "no video yet" note.
 *  - Payment badges: only bKash / Nagad / COD are shown — those are the
 *    real checkout methods. Rocket / Visa appear in the dashboard preview
 *    but checkout does not accept them, so they are not shown here.
 *  - Accent colour: used for the newsletter subscribe button, the
 *    promo-banner bar/button and the image-text button.
 *  - Phase 1 (Advanced Store Builder): background/text colours,
 *    heading font, button style, card radius/shadow, mobile logo,
 *    favicon and footer copyright are wired from the settings, and
 *    the 10 new section kinds (categories, trending, collections,
 *    promo-grid, image-banner, promo-banner, newsletter, image-text,
 *    custom-html, testimonials) render from real data only. Custom
 *    HTML is rendered only through sanitizeHtml (see
 *    app/dashboard/_lib/sanitize.ts). Newsletter signup has NO real
 *    endpoint yet (POST /api/leads is an abandoned-checkout lead
 *    requiring name + BD phone, with no email field), so the section
 *    shows an honest "will be available soon" note and no button
 *    that pretends to work.
 *  - Banners: only the first banner with an image is shown, same as the
 *    dashboard preview (no carousel exists on the storefront).
 *  - M7 (Store Builder V2): product image ratio (the vendor's explicit
 *    imageRatio wins over the template family's card ratio), products
 *    per page with prev/next + page numbers on the main All Products
 *    grid only (page resets to 1 when the category/search filter
 *    changes), and a per-section sort that applies only inside its own
 *    homepage section — the global Default Sort Order still governs
 *    the main grid alone.
 *  - M8 (Store Builder V2): the storefront requires BOTH
 *    is_active AND is_published on the vendor row (migration 0014
 *    column, migration 0015 view + products policy). Either flag
 *    off shows "Store not available" — the same message for a
 *    missing, unpublished or paused store, so no one can probe
 *    which one it is.
 *  - "Verified" badge: REMOVED — no verification process exists, so no
 *    store may show it.
 *  - Business address: read from the vendors.business_address column
 *    (migration 0008 exposes it on the public_stores view), with
 *    theme_settings.businessAddress only as a fallback for older saves
 *    that stored the address there.
 *
 * SEO LIMITATION: this is a client component, so it cannot export
 * metadata. document.title and the meta description (plus Open Graph
 * tags) are set from the settings via useEffect instead. That works for
 * browsers and JS-capable sharers, but crawlers that do not execute
 * JavaScript will not see them. Real server-rendered SEO would need this
 * page (or a server wrapper around it) converted to a server component.
 */

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  FONT_OPTIONS,
  RETURN_POLICY_DAYS,
  isSafeNavHref,
  layoutGridClasses,
  parseStoreSettings,
  resolveCardImageClass,
  resolveHeaderVariant,
  resolveNavMenuItems,
  resolveStoreLayout,
  sortSectionProducts,
  type StoreLayoutDefinition,
  type StoreSettings,
} from "../dashboard/_lib/types";
import { sanitizeHtml } from "../dashboard/_lib/sanitize";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

// Base URL used for product links. Set NEXT_PUBLIC_SITE_URL to the real
// domain in production.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

/** How many products a homepage section shows at most. */
const SECTION_LIMIT = 6;
/** How many approved reviews the reviews section shows at most. */
const REVIEWS_LIMIT = 6;

/* ------------------------------------------------------------------ */
/* Types (match the schema exactly)                                    */
/* ------------------------------------------------------------------ */

type Vendor = {
  id: string;
  store_name: string | null;
  store_slug: string;
  logo_url: string | null;
  theme_settings: unknown;
  business_address: string | null;
  is_active: boolean;
  /** M8 (Store Builder V2): the vendor's own publish switch
   * (migration 0014). The query below requires it to be true, so
   * an unpublished store never renders here. */
  is_published: boolean;
};

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[];
  pinned: boolean;
  free_delivery_above: number | null;
  category_id: string | null;
  created_at: string;
};

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
};

type ReviewRow = {
  id: string;
  product_id: string | null;
  product_title: string;
  customer_name: string;
  rating: number;
  comment: string;
  created_at: string;
};

type RatingInfo = { avg: number; count: number };

/* ------------------------------------------------------------------ */
/* Supabase client (lazy, robust against missing env vars)            */
/* ------------------------------------------------------------------ */

let supabaseClient: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  supabaseClient = createClient(url, key);
  return supabaseClient;
}

function formatBdt(n: number): string {
  return `৳${n.toLocaleString("en-IN")}`;
}

function effectivePrice(p: ProductRow): number {
  return p.offer_price ?? p.regular_price;
}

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

/** 6-digit hex colour or null (invalid / blank). Used for every
 *  vendor-supplied colour so a bad value can never break the page. */
function validHex(value: string | undefined | null): string | null {
  const v = (value ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
}

/**
 * Resolve a section's kind: parseStoreSettings preserves duplicates
 * with suffixed ids ("featured-2"), so strip a trailing "-<digits>"
 * before looking the kind up.
 */
function sectionBaseKind(id: string): string {
  return id.replace(/-\d+$/, "");
}

/** Products shown cap from a section config (default 6, clamp 1..12). */
function clampSectionLimit(v: number | undefined): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return SECTION_LIMIT;
  return Math.min(12, Math.max(1, Math.round(v)));
}

/** Button corner radius from the vendor's buttonStyle setting. */
function buttonRadiusClass(style: string): string {
  return style === "pill" ? "rounded-full" : style === "square" ? "rounded-none" : "rounded-xl";
}

/** Card shadow from the vendor's shadowStyle setting. */
function cardShadowClass(style: string): string {
  return style === "none" ? "shadow-none" : style === "strong" ? "shadow-lg" : "shadow-sm";
}

/** Newest first (created_at desc). Used for New Arrivals and as the honest
 *  fallback for Best Sellers / "featured" — see the sold-data note above. */
function byNewest(a: ProductRow, b: ProductRow): number {
  return b.created_at.localeCompare(a.created_at);
}

/** Apply the vendor's saved Default Sort Order to a product list. */
function sortProducts(list: ProductRow[], sortOrder: string): ProductRow[] {
  const copy = [...list];
  switch (sortOrder) {
    case "price-low":
      return copy.sort((a, b) => effectivePrice(a) - effectivePrice(b));
    case "price-high":
      return copy.sort((a, b) => effectivePrice(b) - effectivePrice(a));
    case "best":
      // No sold data exists (no sold_count column; orders are not readable
      // by the public storefront), so Best Sellers cannot be ranked by
      // sales. Newest first, labelled honestly where it is shown.
      return copy.sort(byNewest);
    case "newest":
    case "featured":
    default:
      // "featured" = as listed (products load newest first).
      return copy.sort(byNewest);
  }
}

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      className={`h-3.5 w-3.5 ${filled ? "text-amber-500" : "text-gray-300"}`}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
    </svg>
  );
}

function ProductCard({
  p,
  storeSlug,
  primary,
  settings,
  rating,
  imageRatioClass,
  cardStyle,
}: {
  p: ProductRow;
  storeSlug: string;
  primary: string;
  settings: StoreSettings;
  rating?: RatingInfo;
  /** M4: Tailwind aspect class for the card image (family's image
   * ratio). Defaults to the current square image. */
  imageRatioClass?: string;
  /** M4: the family's card style. Defaults to the current bordered
   * card. "borderless" drops border + shadow; "compact" tightens
   * the padding and title. */
  cardStyle?: "bordered" | "borderless" | "compact";
}) {
  const productLink = `${SITE_URL}/${storeSlug}/${p.slug}`;
  const img = p.images?.[0];
  const outOfStock = p.stock_quantity <= 0;
  const discount =
    p.offer_price !== null && p.offer_price < p.regular_price
      ? Math.max(1, Math.round((1 - p.offer_price / p.regular_price) * 100))
      : 0;
  const ratioCls = imageRatioClass ?? "aspect-square";
  const style = cardStyle ?? "bordered";
  const articleCls =
    style === "borderless"
      ? "flex flex-col overflow-hidden bg-transparent"
      : `flex flex-col overflow-hidden border border-gray-200 bg-white ${cardShadowClass(settings.shadowStyle)}`;
  const bodyCls = style === "compact" ? "flex flex-1 flex-col p-2" : "flex flex-1 flex-col p-3";
  const titleCls =
    style === "compact"
      ? "line-clamp-2 min-h-[2.25rem] text-xs font-semibold text-gray-900"
      : "line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-gray-900";
  return (
    <article
      className={articleCls}
      style={{ borderRadius: settings.borderRadius }}
    >
      <a href={productLink} className="relative block">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img}
            alt={p.title}
            loading="lazy"
            className={`${ratioCls} w-full object-cover`}
          />
        ) : (
          <span className={`flex ${ratioCls} w-full items-center justify-center bg-gray-100 text-sm font-bold text-gray-400`}>
            No image
          </span>
        )}
        {settings.showDiscountBadge && discount > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
            -{discount}%
          </span>
        )}
      </a>
      <div className={bodyCls}>
        <a href={productLink}>
          <h3 className={titleCls}>
            {p.title}
          </h3>
        </a>
        <p className="mt-1.5 text-sm">
          {p.offer_price !== null && p.offer_price < p.regular_price ? (
            <>
              <span className="font-extrabold" style={{ color: primary }}>
                {formatBdt(p.offer_price)}
              </span>{" "}
              <s className="text-xs text-gray-400">{formatBdt(p.regular_price)}</s>
            </>
          ) : (
            <span className="font-extrabold text-gray-900">
              {formatBdt(p.regular_price)}
            </span>
          )}
        </p>
        {settings.showRating && rating && (
          <p className="mt-1 flex items-center gap-1 text-xs font-bold text-gray-500">
            <StarIcon filled />
            {rating.avg.toFixed(1)}
            <span className="font-normal text-gray-400">
              ({rating.count} review{rating.count === 1 ? "" : "s"})
            </span>
          </p>
        )}
        {/* No sold count is ever shown: no sold data exists for this store
            (see the header note). The showSold toggle therefore has nothing
            honest to display. */}
        {settings.showFreeDeliveryBadge && p.free_delivery_above !== null && (
          <p className="mt-1 text-[11px] font-extrabold text-[#008B74]">
            FREE DELIVERY on orders over {formatBdt(p.free_delivery_above)}
          </p>
        )}
        <a
          href={productLink}
          className={`mt-3 ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2.5 text-center text-sm font-bold text-white ${
            outOfStock ? "cursor-not-allowed bg-gray-400" : ""
          }`}
          style={outOfStock ? undefined : { backgroundColor: primary }}
          aria-disabled={outOfStock}
          onClick={outOfStock ? (e) => e.preventDefault() : undefined}
        >
          {outOfStock ? "Out of Stock" : "Order Now"}
        </a>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

function VendorStorefrontPageInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const storeSlug = typeof params?.store_slug === "string" ? params.store_slug : "";
  // ?category=<slug> — deep-linkable: the grid filters from the URL alone.
  const categorySlug = searchParams.get("category");

  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // M7: current page of the main "All Products" grid. Reset to 1
  // whenever the category or search filter changes (see the effect
  // next to the `filtered` memo below).
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!storeSlug) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setNotFound(false);
      setLoadError(null);
      try {
        const supabase = getSupabase();
        const { data: v, error: vErr } = await supabase
          .from("public_stores")
          .select("id,store_name,store_slug,logo_url,theme_settings,business_address,is_active,is_published")
          .eq("store_slug", storeSlug)
          .eq("is_active", true)
          // M8 (Store Builder V2): the vendor's own publish switch.
          // BOTH flags must be on for the public storefront —
          // is_active (admin suspend / vendor pause in My Store) and
          // is_published (vendor publish control in Store Customize).
          // Either one off hides the store and its products; the
          // vendor's own dashboard still works (it reads the vendors
          // row directly, not this view).
          .eq("is_published", true)
          .single();
        if (cancelled) return;
        if (vErr || !v) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const vendorRow = v as Vendor;
        setVendor(vendorRow);
        const [pRes, cRes, rRes] = await Promise.all([
          supabase
            .from("products")
            .select(
              "id,title,slug,regular_price,offer_price,stock_quantity,images,pinned,free_delivery_above,category_id,created_at"
            )
            .eq("vendor_id", vendorRow.id)
            .eq("is_active", true)
            .order("created_at", { ascending: false }),
          // Categories are publicly readable (migration 0007 policy).
          // A failure here must not break the store — fall back to no chips.
          supabase
            .from("categories")
            .select("id,name,slug")
            .eq("vendor_id", vendorRow.id)
            .order("name"),
          // Approved reviews only (migration 0007 public policy) — real
          // data for the reviews section and the per-product ratings.
          supabase
            .from("reviews")
            .select("id,product_id,product_title,customer_name,rating,comment,created_at")
            .eq("vendor_id", vendorRow.id)
            .eq("status", "approved")
            .order("created_at", { ascending: false })
            .limit(50),
        ]);
        if (cancelled) return;
        if (pRes.error) throw pRes.error;
        setProducts((pRes.data ?? []) as ProductRow[]);
        if (!cRes.error) setCategories((cRes.data ?? []) as CategoryRow[]);
        if (!rRes.error) setReviews((rRes.data ?? []) as ReviewRow[]);
      } catch (e) {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Failed to load this store.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeSlug]);

  // Store Customize theme (vendors.theme_settings, migration 0006).
  // Anything missing falls back to the defaults in parseStoreSettings.
  const settings: StoreSettings = useMemo(() => {
    const parsed = parseStoreSettings(vendor?.theme_settings ?? null);
    // parseStoreSettings now preserves the vendor's saved section order;
    // re-apply it from the raw JSON as well so the storefront honours
    // the order the vendor arranged even if the saved JSON predates
    // the fix (the re-sort is a no-op once the order already matches).
    const raw = (vendor?.theme_settings ?? {}) as { sections?: unknown };
    if (Array.isArray(raw.sections)) {
      const order = new Map<string, number>();
      raw.sections.forEach((s, i) => {
        const id = (s as { id?: unknown } | null)?.id;
        if (typeof id === "string" && !order.has(id)) order.set(id, i);
      });
      parsed.sections = [...parsed.sections].sort(
        (a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999)
      );
    }
    return parsed;
  }, [vendor]);

  // M4 (Store Builder V2): the store's layout family. Resolved from
  // the saved `layout` override first, else from the themeId slug
  // map. "custom" and any unknown id resolve to "marketplace" — the
  // current default layout, exactly as today — so no existing store
  // changes appearance unless its owner applies a named template.
  // The storefront NEVER reads themeId for anything else.
  const layout: StoreLayoutDefinition = useMemo(
    () => resolveStoreLayout(settings.themeId, settings.layout),
    [settings.themeId, settings.layout]
  );

  // M7: card image ratio — the vendor's explicit imageRatio choice
  // wins over the layout family's cardImageRatio; with no explicit
  // choice the family's ratio applies (see resolveCardImageClass).
  const cardImageCls = resolveCardImageClass(settings.imageRatio, layout);

  const fontStack =
    FONT_OPTIONS.find((f) => f.id === settings.fontFamily)?.stack ??
    FONT_OPTIONS[0].stack;

  // Heading font: its own FONT_OPTIONS stack for h1/h2 headings.
  const headingStack =
    FONT_OPTIONS.find((f) => f.id === settings.headingFont)?.stack ??
    FONT_OPTIONS[0].stack;

  const primary =
    typeof settings.primaryColor === "string" && /^#[0-9a-fA-F]{6}$/.test(settings.primaryColor)
      ? settings.primaryColor
      : "#F85606";

  // Brand colours (validated hex; invalid values fall back honestly).
  const pageBg = validHex(settings.backgroundColor) ?? "#FFFFFF";
  const pageText = validHex(settings.textColor);
  const accent = validHex(settings.accentColor) ?? "#FF6A00";
  // Secondary colour: only used when it is a valid hex, otherwise the
  // buttons keep their current gray-900.
  const secondary = validHex(settings.secondaryColor);

  // Store identity overrides from Customize (fall back to the vendor row).
  const displayName = settings.storeName.trim() || vendor?.store_name || vendor?.store_slug || "Store";
  const displayLogo = settings.logoUrl.trim() || vendor?.logo_url || null;
  // Mobile-only logo override (empty = reuse the desktop logo).
  const displayMobileLogo = settings.mobileLogoUrl.trim() || null;
  const heroBanner = (settings.banners ?? []).find((b) => b?.image);

  // Business address: the vendors.business_address column first
  // (migration 0008 exposes it on the public_stores view), with
  // theme_settings.businessAddress only as a fallback for older saves.
  // Never show a placeholder address.
  const rawTheme = (vendor?.theme_settings ?? {}) as Record<string, unknown>;
  const themeAddress =
    typeof rawTheme.businessAddress === "string" ? rawTheme.businessAddress.trim() : "";
  const businessAddress =
    (vendor?.business_address ?? "").trim() || themeAddress;

  // Link-visit analytics: count this customer visit once per browser
  // session (POST /api/link-click, kind 'store'). The vendor's own
  // dashboard clicks are never counted — the Links page does not fire.
  useEffect(() => {
    if (!vendor) return;
    try {
      const key = `lb-link-store-${vendor.id}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
      void fetch("/api/link-click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendor_id: vendor.id, kind: "store", ref_id: vendor.id }),
        keepalive: true,
      }).catch(() => {
        /* Link tracking must never disturb the storefront. */
      });
    } catch {
      /* sessionStorage unavailable — skip tracking silently. */
    }
  }, [vendor]);

  // SEO: client component, so document.title / meta are set via useEffect
  // (see the SEO LIMITATION note at the top of this file).
  useEffect(() => {
    const title = settings.seoTitle.trim() || displayName;
    document.title = title;
    const setMeta = (attr: "name" | "property", key: string, content: string) => {
      if (!content) return;
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };
    setMeta("name", "description", settings.seoDescription.trim());
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", settings.seoDescription.trim());
    setMeta("property", "og:image", settings.shareImage.trim());
    // Favicon: only when the vendor set a non-blank http(s) URL.
    const fav = settings.faviconUrl.trim();
    if (fav.startsWith("http://") || fav.startsWith("https://")) {
      let link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.setAttribute("rel", "icon");
        document.head.appendChild(link);
      }
      link.setAttribute("href", fav);
    }
  }, [settings.seoTitle, settings.seoDescription, settings.shareImage, settings.faviconUrl, displayName]);

  /* ---------- Category filtering (?category=<slug>) ---------- */
  const activeCategory = categories.find((c) => c.slug === categorySlug) ?? null;
  const unknownCategory = categorySlug !== null && categorySlug !== "" && !activeCategory;
  // Unknown slug: show all products, with an honest note (below).
  const categoryPool = useMemo(() => {
    if (!activeCategory) return products;
    return products.filter((p) => p.category_id === activeCategory.id);
  }, [products, activeCategory]);

  /* ---------- Per-product ratings from real approved reviews ---------- */
  const ratingsByProduct = useMemo(() => {
    const map = new Map<string, RatingInfo>();
    const sums = new Map<string, { total: number; count: number }>();
    for (const r of reviews) {
      if (!r.product_id) continue;
      const cur = sums.get(r.product_id) ?? { total: 0, count: 0 };
      cur.total += r.rating;
      cur.count += 1;
      sums.set(r.product_id, cur);
    }
    sums.forEach((s, id) => {
      map.set(id, { avg: s.total / s.count, count: s.count });
    });
    return map;
  }, [reviews]);

  /* ---------- Homepage sections (saved order, enabled only) ---------- */
  const sectionProducts = useMemo(() => {
    const featuredPinned = categoryPool.filter((p) => p.pinned);
    // Featured: pinned products; fall back to all products if none pinned.
    // Lists are NOT sliced here: each section render caps them with its
    // own config limit (default 6, up to 12).
    const featured = featuredPinned.length > 0 ? featuredPinned : categoryPool;
    // Best Sellers: no sold data exists, so newest first (labelled honestly
    // in the section heading below — never invent a sold count).
    const best = [...categoryPool].sort(byNewest);
    // New Arrivals: newest first.
    const newest = [...categoryPool].sort(byNewest);
    // Flash Deals: offer price below the regular price.
    const deals = categoryPool.filter(
      (p) => p.offer_price !== null && p.offer_price < p.regular_price
    );
    // Trending: no trending data exists (no views/sales tracking on the
    // storefront), so newest first, labelled honestly where it is shown.
    const trending = [...categoryPool].sort(byNewest);
    return { featured, best, new: newest, deals, trending };
  }, [categoryPool]);

  /* ---------- Main product list: sort order + search ---------- */
  const filtered = useMemo(() => {
    const sorted = sortProducts(categoryPool, settings.sortOrder);
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((p) => p.title.toLowerCase().includes(q));
  }, [categoryPool, settings.sortOrder, query]);

  // M7: pagination for the main "All Products" grid only — homepage
  // sections keep their own per-section limits and never paginate.
  // productsPerPage 0 = show all (the current behaviour, no pager).
  // The page resets to 1 whenever the category or search filter
  // changes, so a filter can never land the customer on an empty page.
  useEffect(() => {
    setPage(1);
  }, [categorySlug, query]);
  const pageSize = settings.productsPerPage > 0 ? settings.productsPerPage : 0;
  const totalPages =
    pageSize > 0 ? Math.max(1, Math.ceil(filtered.length / pageSize)) : 1;
  // Clamp in render (never trust stale state): if the list shrank
  // below the current page, show the last page instead of an empty grid.
  const safePage = Math.min(page, totalPages);
  const paged =
    pageSize > 0
      ? filtered.slice((safePage - 1) * pageSize, safePage * pageSize)
      : filtered;
  // Page-number window: at most 5 numbered buttons around the current
  // page, so the pager never overflows a ~390px mobile screen.
  const pageWindow = useMemo(() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const start = Math.min(
      Math.max(1, safePage - 2),
      totalPages - 4
    );
    return [start, start + 1, start + 2, start + 3, start + 4];
  }, [totalPages, safePage]);

  // M4: grid classes come from the layout family. Only the
  // marketplace family honours the vendor's saved gridCols (2 or 3);
  // the other families have fixed column counts by design.
  const gridCls = layoutGridClasses(layout, settings.gridCols);

  const hasSocial = Boolean(
    settings.facebookUrl.trim() || settings.tiktokUrl.trim() || settings.youtubeUrl.trim()
  );
  const hasPolicies =
    settings.showReturnPolicy || settings.showDeliveryPolicy || settings.showWarranty;

  /* ---------- M4 + M6: header variant ---------- */
  // M4: "row" (marketplace) = the current header exactly. "centered"
  // (editorial / boutique / showcase) stacks the logo above a
  // centred name + slogan. "compact" (dense-catalog) is the same row
  // with tighter padding and a smaller logo.
  // M6: the seller's headerLayout refines the family — "classic"
  // follows the family, "centered"/"compact" override it. logoPosition
  // "center" centres the brand row on the row/compact variants (the
  // centred variant is centred already).
  const effectiveHeader = resolveHeaderVariant(settings.headerLayout, layout.header);
  const headerIsCentered = effectiveHeader === "centered";
  const headerLogoCentered =
    settings.logoPosition === "center" && effectiveHeader !== "centered";
  const headerWrapCls =
    effectiveHeader === "centered"
      ? "flex flex-col items-center gap-3 rounded-2xl border border-gray-200 bg-white p-5 text-center shadow-sm"
      : headerLogoCentered
        ? effectiveHeader === "compact"
          ? "flex flex-col items-center gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-center shadow-sm"
          : "flex flex-col items-center gap-2 rounded-2xl border border-gray-200 bg-white p-5 text-center shadow-sm"
        : effectiveHeader === "compact"
          ? "flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm"
          : "flex flex-wrap items-center gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm";
  const headerLogoCls =
    effectiveHeader === "centered"
      ? "h-20 w-20 rounded-2xl object-cover"
      : effectiveHeader === "compact"
        ? "h-12 w-12 rounded-2xl object-cover"
        : "h-16 w-16 rounded-2xl object-cover";
  const headerLogoInitialCls =
    effectiveHeader === "centered"
      ? "flex h-20 w-20 items-center justify-center rounded-2xl text-2xl font-extrabold text-white"
      : effectiveHeader === "compact"
        ? "flex h-12 w-12 items-center justify-center rounded-2xl text-xl font-extrabold text-white"
        : "flex h-16 w-16 items-center justify-center rounded-2xl text-2xl font-extrabold text-white";
  const headerInfoCls =
    headerIsCentered || headerLogoCentered ? "w-full min-w-0 text-center" : "min-w-0 flex-1";

  /* M6: navigation menu — the seller's custom menu when set, else the
   * auto menu (Home, All Products, top categories). Rendered under
   * the header; links stack vertically on mobile, row on desktop. */
  const navItems = useMemo(
    () => resolveNavMenuItems(settings.navMenu, vendor?.store_slug ?? "", categories),
    [settings.navMenu, vendor?.store_slug, categories]
  );
  // Boutique / showcase centre their section headings too.
  const sectionCenterCls =
    layout.sectionHeadingAlign === "center" ? " text-center" : "";

  /* ---------- States ---------- */
  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <p className="text-center text-sm text-gray-500">Loading store…</p>
      </main>
    );
  }

  if (notFound || !vendor) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-gray-900">Store not available</h1>
          <p className="mt-2 text-sm text-gray-600">
            This store does not exist, is unpublished, or is no longer active. Check the link and try again.
          </p>
          <a
            href="/"
            className="mt-5 inline-block rounded-full bg-[#F85606] px-6 py-3 text-sm font-semibold text-white"
          >
            Back to Home
          </a>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <p className="text-sm font-medium text-red-700">{loadError}</p>
        </div>
      </main>
    );
  }

  /* ---------- Category chips (?category=<slug>) — extracted so the
   * dense-catalog family can render them under the header instead of
   * after the search box. One definition, rendered in exactly one
   * place (see the two conditional spots below). ---------- */
  const categoryChips =
    categories.length > 0 ? (
      <div className="mt-4 flex flex-wrap gap-2" role="navigation" aria-label="Product categories">
        <a
          href={`/${vendor.store_slug}`}
          className={`${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold ${
            !activeCategory ? "text-white" : "bg-white text-gray-700 ring-1 ring-gray-300"
          }`}
          style={!activeCategory ? { backgroundColor: primary } : undefined}
          aria-current={!activeCategory ? "true" : undefined}
        >
          All
        </a>
        {categories.map((c) => {
          const isActive = activeCategory?.id === c.id;
          return (
            <a
              key={c.id}
              href={`/${vendor.store_slug}?category=${c.slug}`}
              className={`${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold ${
                isActive ? "text-white" : "bg-white text-gray-700 ring-1 ring-gray-300"
              }`}
              style={isActive ? { backgroundColor: primary } : undefined}
              aria-current={isActive ? "true" : undefined}
            >
              {c.name}
            </a>
          );
        })}
      </div>
    ) : null;

  return (
    <main
      className="mx-auto max-w-6xl px-4 py-6 sm:py-8"
      style={{
        fontFamily: fontStack,
        backgroundColor: pageBg,
        ...(pageText ? { color: pageText } : {}),
      }}
    >
      {/* ---------- Announcement bar (from Store Customize) ---------- */}
      {settings.announcementEnabled && settings.announcementText.trim() !== "" && (
        <p className="mb-4 rounded-full px-4 py-2 text-center text-[13px] font-bold text-white" style={{ backgroundColor: primary }}>
          {settings.announcementText}
        </p>
      )}

      {/* ---------- Store Header (M4 family + M6 seller settings) ----------
          M6: the header + nav sit in a sticky band when stickyHeader is
          on; the announcement bar above scrolls away. ---------- */}
      <div
        className={settings.stickyHeader ? "sticky top-0 z-20 -mx-4 px-4 pb-2 pt-2" : undefined}
        style={settings.stickyHeader ? { backgroundColor: pageBg } : undefined}
      >
        <header className={headerWrapCls}>
        {displayLogo ? (
          displayMobileLogo ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayMobileLogo}
                alt={displayName}
                className={`block ${headerLogoCls} sm:hidden`}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayLogo}
                alt={displayName}
                className={`hidden ${headerLogoCls} sm:block`}
              />
            </>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayLogo}
              alt={displayName}
              className={headerLogoCls}
            />
          )
        ) : (
          <span className={headerLogoInitialCls} style={{ backgroundColor: primary }}>
            {displayName.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <div className={headerInfoCls}>
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-gray-900" style={{ fontFamily: headingStack }}>
            {displayName}
          </h1>
          {settings.slogan && <p className="mt-0.5 truncate text-sm text-gray-500">{settings.slogan}</p>}
          <p className="mt-1 text-sm text-gray-600">
            <span>{`${products.length} product${products.length === 1 ? "" : "s"}`}</span>
          </p>
        </div>
        </header>

        {/* ---------- M6: navigation menu ----------
            The seller's custom menu when set, else the auto menu (Home,
            All Products, top categories). Links stack vertically on
            mobile so nothing overflows; row on desktop. The My Account
            link goes to the customer Account Hub (/account). No cart
            icon — there is no cart (D2: COD-only). ---------- */}
        <nav
          className="mt-2 flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-1"
          aria-label="Store navigation"
        >
          {navItems.map((item) =>
            isSafeNavHref(item.href) ? (
              <a
                key={`${item.label}:${item.href}`}
                href={item.href}
                className="rounded-full px-3 py-2 text-[13px] font-bold text-gray-700 transition hover:bg-white hover:text-gray-900 sm:py-1.5"
              >
                {item.label}
              </a>
            ) : (
              <span
                key={`${item.label}:${item.href}`}
                className="rounded-full px-3 py-2 text-[13px] font-bold text-gray-500 sm:py-1.5"
              >
                {item.label}
              </span>
            )
          )}
          {settings.accountLinkVisible && (
            <a
              href="/account"
              className="rounded-full px-3 py-2 text-[13px] font-bold text-gray-700 transition hover:bg-white hover:text-gray-900 sm:ml-auto sm:py-1.5"
            >
              My Account
            </a>
          )}
        </nav>
      </div>

      {/* ---------- Category chips under the header (dense-catalog only) ---------- */}
      {layout.categoriesPosition === "under-header" && categoryChips}

      {/* ---------- Hero banner (M4: variant from the layout family) ----------
          overlay (marketplace) = the current hero exactly. below
          (editorial) puts the headline, subtext and button UNDER the
          image in page colours. card (boutique) is a tall rounded
          hero with centred overlay text. strip (dense-catalog) is a
          short hero with smaller text. panel (showcase) is a tall
          hero with centred overlay text. Every variant keeps the
          safe-link rule for the banner button. ---------- */}
      {heroBanner && layout.hero === "overlay" && (
        <div className="relative mt-5 overflow-hidden rounded-2xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroBanner.image} alt={heroBanner.headline ?? "Store banner"} className="aspect-[16/6] w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute inset-x-4 bottom-4">
            {heroBanner.headline && <p className="text-lg font-extrabold text-white sm:text-2xl">{heroBanner.headline}</p>}
            {heroBanner.subtext && <p className="mt-1 text-sm text-white/85">{heroBanner.subtext}</p>}
            {heroBanner.buttonText &&
              (safeBannerLink(heroBanner.buttonLink) ? (
                <a
                  href={safeBannerLink(heroBanner.buttonLink) as string}
                  className={`mt-2 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold text-white`}
                  style={{ backgroundColor: primary }}
                >
                  {heroBanner.buttonText}
                </a>
              ) : (
                <span className={`mt-2 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold text-white`} style={{ backgroundColor: primary }}>
                  {heroBanner.buttonText}
                </span>
              ))}
          </div>
        </div>
      )}

      {heroBanner && layout.hero === "below" && (
        <div className="mt-5 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroBanner.image} alt={heroBanner.headline ?? "Store banner"} className="aspect-[16/9] w-full rounded-2xl object-cover" />
          <div className="mt-3">
            {heroBanner.headline && <p className="text-xl font-extrabold text-gray-900 sm:text-2xl" style={{ fontFamily: headingStack }}>{heroBanner.headline}</p>}
            {heroBanner.subtext && <p className="mt-1 text-sm text-gray-600">{heroBanner.subtext}</p>}
            {heroBanner.buttonText &&
              (safeBannerLink(heroBanner.buttonLink) ? (
                <a
                  href={safeBannerLink(heroBanner.buttonLink) as string}
                  className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white`}
                  style={{ backgroundColor: primary }}
                >
                  {heroBanner.buttonText}
                </a>
              ) : (
                <span className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white`} style={{ backgroundColor: primary }}>
                  {heroBanner.buttonText}
                </span>
              ))}
          </div>
        </div>
      )}

      {heroBanner && layout.hero === "card" && (
        <div className="relative mt-5 overflow-hidden rounded-[2rem]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroBanner.image} alt={heroBanner.headline ?? "Store banner"} className="aspect-[16/9] w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
          <div className="absolute inset-x-4 bottom-5 text-center">
            {heroBanner.headline && <p className="text-lg font-extrabold text-white sm:text-2xl" style={{ fontFamily: headingStack }}>{heroBanner.headline}</p>}
            {heroBanner.subtext && <p className="mt-1 text-sm text-white/85">{heroBanner.subtext}</p>}
            {heroBanner.buttonText &&
              (safeBannerLink(heroBanner.buttonLink) ? (
                <a
                  href={safeBannerLink(heroBanner.buttonLink) as string}
                  className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white`}
                  style={{ backgroundColor: primary }}
                >
                  {heroBanner.buttonText}
                </a>
              ) : (
                <span className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white`} style={{ backgroundColor: primary }}>
                  {heroBanner.buttonText}
                </span>
              ))}
          </div>
        </div>
      )}

      {heroBanner && layout.hero === "strip" && (
        <div className="relative mt-4 overflow-hidden rounded-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroBanner.image} alt={heroBanner.headline ?? "Store banner"} className="aspect-[16/4] w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute inset-x-3 bottom-3">
            {heroBanner.headline && <p className="text-base font-extrabold text-white sm:text-lg">{heroBanner.headline}</p>}
            {heroBanner.subtext && <p className="mt-0.5 text-xs text-white/85">{heroBanner.subtext}</p>}
            {heroBanner.buttonText &&
              (safeBannerLink(heroBanner.buttonLink) ? (
                <a
                  href={safeBannerLink(heroBanner.buttonLink) as string}
                  className={`mt-2 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-3 py-1.5 text-xs font-bold text-white`}
                  style={{ backgroundColor: primary }}
                >
                  {heroBanner.buttonText}
                </a>
              ) : (
                <span className={`mt-2 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-3 py-1.5 text-xs font-bold text-white`} style={{ backgroundColor: primary }}>
                  {heroBanner.buttonText}
                </span>
              ))}
          </div>
        </div>
      )}

      {heroBanner && layout.hero === "panel" && (
        <div className="relative mt-5 overflow-hidden rounded-2xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroBanner.image} alt={heroBanner.headline ?? "Store banner"} className="aspect-[16/8] w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          <div className="absolute inset-x-4 bottom-6 text-center">
            {heroBanner.headline && <p className="text-xl font-extrabold text-white sm:text-3xl" style={{ fontFamily: headingStack }}>{heroBanner.headline}</p>}
            {heroBanner.subtext && <p className="mx-auto mt-2 max-w-md text-sm text-white/85">{heroBanner.subtext}</p>}
            {heroBanner.buttonText &&
              (safeBannerLink(heroBanner.buttonLink) ? (
                <a
                  href={safeBannerLink(heroBanner.buttonLink) as string}
                  className={`mt-4 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-6 py-2.5 text-sm font-bold text-white`}
                  style={{ backgroundColor: primary }}
                >
                  {heroBanner.buttonText}
                </a>
              ) : (
                <span className={`mt-4 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-6 py-2.5 text-sm font-bold text-white`} style={{ backgroundColor: primary }}>
                  {heroBanner.buttonText}
                </span>
              ))}
          </div>
        </div>
      )}

      {/* ---------- Homepage sections (saved order, enabled only) ---------- */}
      {settings.sections
        .filter((sec) => sec.enabled)
        .map((sec) => {
          // Resolve the section kind (duplicates carry suffixed ids
          // like "featured-2" — see sectionBaseKind). Every section
          // render below applies the saved config the same way.
          const kind = sectionBaseKind(sec.id);
          const cfg = sec.config;
          const limit = clampSectionLimit(cfg?.limit);
          const spacingCls =
            cfg?.spacing === "compact" ? "mt-4" : cfg?.spacing === "roomy" ? "mt-12" : "mt-8";
          const sectionBg = validHex(cfg?.background);
          const alignCls = cfg?.align === "center" ? "text-center" : "text-left";
          const sectionCls = `${spacingCls}${sectionBg ? " rounded-2xl p-4" : ""}${sectionCenterCls}`;
          const sectionStyle = sectionBg ? { backgroundColor: sectionBg } : undefined;
          const subheading =
            cfg?.subheading && cfg.subheading.trim() !== "" ? cfg.subheading : null;
          const headingStyle = { fontFamily: headingStack };
          if (kind === "story") {
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                <p className={`mt-2 text-sm leading-relaxed text-gray-600 ${alignCls}`}>
                  {settings.about.trim() !== ""
                    ? settings.about
                    : settings.brandDescription.trim() !== ""
                      ? settings.brandDescription
                      : "The vendor hasn't shared their story yet."}
                </p>
              </section>
            );
          }
          if (kind === "video") {
            const videoUrl = settings.storeVideoUrl.trim();
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                {videoUrl ? (
                  // eslint-disable-next-line jsx-a11y/media-has-caption
                  <video
                    src={videoUrl}
                    controls
                    className="mt-3 aspect-video w-full rounded-2xl bg-black"
                  />
                ) : (
                  <p className="mt-2 text-sm text-gray-500">
                    No store video added yet.
                  </p>
                )}
              </section>
            );
          }
          if (kind === "reviews") {
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                {reviews.length === 0 ? (
                  <p className="mt-2 text-sm text-gray-500">
                    No customer reviews yet — reviews will appear here when customers review products from this store.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {reviews.slice(0, REVIEWS_LIMIT).map((r) => (
                      <figure key={r.id} className={`border border-gray-200 bg-white p-4 ${cardShadowClass(settings.shadowStyle)}`} style={{ borderRadius: settings.borderRadius }}>
                        <span className="flex gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <StarIcon key={n} filled={n <= r.rating} />
                          ))}
                        </span>
                        {r.comment && (
                          <blockquote className="mt-2 text-sm leading-relaxed text-gray-700">
                            {r.comment}
                          </blockquote>
                        )}
                        <figcaption className="mt-2 text-xs text-gray-500">
                          {r.customer_name}
                          {r.product_title ? ` · ${r.product_title}` : ""}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </section>
            );
          }
          if (kind === "categories") {
            // Lists ALL of the vendor's categories regardless of the
            // active category filter — it is a navigation section.
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                {categories.length === 0 ? (
                  <p className="mt-2 text-sm text-gray-500">No categories yet.</p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {categories.map((c) => {
                      const count = products.filter((p) => p.category_id === c.id).length;
                      return (
                        <a
                          key={c.id}
                          href={`/${vendor.store_slug}?category=${c.slug}`}
                          className={`flex items-center justify-between gap-2 border border-gray-200 bg-white p-4 ${cardShadowClass(settings.shadowStyle)}`}
                          style={{ borderRadius: settings.borderRadius }}
                        >
                          <span className="text-sm font-bold text-gray-900">{c.name}</span>
                          <span className="shrink-0 text-xs text-gray-500">
                            {count} product{count === 1 ? "" : "s"}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          }
          if (kind === "collections") {
            const catId = cfg?.categoryId?.trim() ?? "";
            // One chosen category: that category's products (up to limit).
            if (catId !== "") {
              const cat = categories.find((c) => c.id === catId);
              // M7: the section's own sort applies here too, before the limit.
              const list = cat
                ? sortSectionProducts(
                    categoryPool.filter((p) => p.category_id === cat.id),
                    cfg?.sort
                  ).slice(0, limit)
                : [];
              return (
                <section key={sec.id} className={sectionCls} style={sectionStyle}>
                  <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                  {subheading && (
                    <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                  )}
                  {list.length === 0 ? (
                    <p className="mt-2 text-sm text-gray-500">
                      {cat ? `No products in ${cat.name} yet.` : "This collection is not available."}
                    </p>
                  ) : (
                    <div className={`${gridCls} mt-3`}>
                      {list.map((p) => (
                        <ProductCard
                          key={p.id}
                          p={p}
                          storeSlug={vendor.store_slug}
                          primary={primary}
                          settings={settings}
                          rating={ratingsByProduct.get(p.id)}
                          imageRatioClass={cardImageCls}
                          cardStyle={layout.cardStyle}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            }
            // No category chosen: up to 3 categories, each with its name
            // + up to 4 products. Categories with no products are skipped.
            // M7: the section's own sort applies inside each group.
            const groups = categories
              .map((c) => ({
                c,
                items: sortSectionProducts(
                  categoryPool.filter((p) => p.category_id === c.id),
                  cfg?.sort
                ).slice(0, 4),
              }))
              .filter((g) => g.items.length > 0)
              .slice(0, 3);
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                {groups.length === 0 ? (
                  <p className="mt-2 text-sm text-gray-500">
                    {categories.length === 0
                      ? "No collections yet — the vendor hasn't added any categories."
                      : "No products in any collection yet."}
                  </p>
                ) : (
                  groups.map((g) => (
                    <div key={g.c.id} className="mt-4">
                      <a
                        href={`/${vendor.store_slug}?category=${g.c.slug}`}
                        className="text-base font-extrabold text-gray-900 hover:underline"
                        style={{ fontFamily: headingStack }}
                      >
                        {g.c.name}
                      </a>
                      <div className={`${gridCls} mt-2`}>
                        {g.items.map((p) => (
                          <ProductCard
                            key={p.id}
                            p={p}
                            storeSlug={vendor.store_slug}
                            primary={primary}
                            settings={settings}
                            rating={ratingsByProduct.get(p.id)}
                            imageRatioClass={cardImageCls}
                            cardStyle={layout.cardStyle}
                          />
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </section>
            );
          }
          if (kind === "promo-grid") {
            // 2nd and 3rd slides that have images (the hero uses the 1st).
            const tiles = settings.banners.filter((b) => b?.image).slice(1, 3);
            // A promo area with nothing to promote renders nothing at all.
            if (tiles.length === 0) return null;
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {tiles.map((b, i) => (
                    <div key={i} className="relative overflow-hidden" style={{ borderRadius: settings.borderRadius }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={b.image} alt={b.headline ?? "Promotion"} className="aspect-[16/9] w-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                      <div className="absolute inset-x-4 bottom-4">
                        {b.headline && <p className="text-base font-extrabold text-white">{b.headline}</p>}
                        {b.subtext && <p className="mt-1 text-sm text-white/85">{b.subtext}</p>}
                        {b.buttonText &&
                          (safeBannerLink(b.buttonLink) ? (
                            <a
                              href={safeBannerLink(b.buttonLink) as string}
                              className={`mt-2 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold text-white`}
                              style={{ backgroundColor: primary }}
                            >
                              {b.buttonText}
                            </a>
                          ) : (
                            <span className={`mt-2 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold text-white`} style={{ backgroundColor: primary }}>
                              {b.buttonText}
                            </span>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }
          if (kind === "image-banner") {
            const img = cfg?.image?.trim() ?? "";
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                {img === "" ? (
                  <p className="mt-2 text-sm text-gray-500">No banner image set yet.</p>
                ) : (
                  <div className="relative mt-3 overflow-hidden" style={{ borderRadius: settings.borderRadius }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img} alt={sec.title} className="aspect-[16/6] w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                    {cfg?.buttonText && (
                      <div className="absolute inset-x-4 bottom-4">
                        {safeBannerLink(cfg.buttonLink) ? (
                          <a
                            href={safeBannerLink(cfg.buttonLink) as string}
                            className={`inline-block ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold text-white`}
                            style={{ backgroundColor: primary }}
                          >
                            {cfg.buttonText}
                          </a>
                        ) : (
                          <span className={`inline-block ${buttonRadiusClass(settings.buttonStyle)} px-4 py-2 text-sm font-bold text-white`} style={{ backgroundColor: primary }}>
                            {cfg.buttonText}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          }
          if (kind === "promo-banner") {
            // Coloured bar: config background when it is a valid hex,
            // otherwise the accent colour. The button is white text on
            // the accent colour, with a white ring so it stays visible
            // when the bar itself is the accent colour.
            const barBg = sectionBg ?? accent;
            return (
              <section key={sec.id} className={spacingCls}>
                <div className="rounded-2xl p-5 text-center" style={{ backgroundColor: barBg }}>
                  <h2 className="text-lg font-extrabold text-white" style={headingStyle}>{sec.title}</h2>
                  {subheading && <p className="mt-1 text-sm text-white/85">{subheading}</p>}
                  {cfg?.buttonText &&
                    (safeBannerLink(cfg.buttonLink) ? (
                      <a
                        href={safeBannerLink(cfg.buttonLink) as string}
                        className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white ring-1 ring-white/60`}
                        style={{ backgroundColor: accent }}
                      >
                        {cfg.buttonText}
                      </a>
                    ) : (
                      <span className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white ring-1 ring-white/60`} style={{ backgroundColor: accent }}>
                        {cfg.buttonText}
                      </span>
                    ))}
                </div>
              </section>
            );
          }
          if (kind === "newsletter") {
            // NO real newsletter endpoint exists: POST /api/leads only
            // records abandoned-checkout leads (it requires a customer
            // name + a valid Bangladesh mobile number and has no email
            // field), and no other leads/newsletter route exists. Do NOT
            // fake a working form — honest note, no submit button.
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                <p className={`mt-2 text-sm text-gray-500 ${alignCls}`}>
                  Newsletter signup will be available soon.
                </p>
              </section>
            );
          }
          if (kind === "image-text") {
            const img = cfg?.image?.trim() ?? "";
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <div className="grid gap-4 md:grid-cols-2 md:items-center">
                  {img !== "" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt={sec.title} className="w-full object-cover" style={{ borderRadius: settings.borderRadius }} />
                  )}
                  <div className={alignCls}>
                    <h2 className="text-lg font-extrabold text-gray-900" style={headingStyle}>{sec.title}</h2>
                    {subheading && <p className="mt-1 text-sm text-gray-600">{subheading}</p>}
                    {cfg?.buttonText &&
                      (safeBannerLink(cfg.buttonLink) ? (
                        <a
                          href={safeBannerLink(cfg.buttonLink) as string}
                          className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white`}
                          style={{ backgroundColor: accent }}
                        >
                          {cfg.buttonText}
                        </a>
                      ) : (
                        <span className={`mt-3 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-bold text-white`} style={{ backgroundColor: accent }}>
                          {cfg.buttonText}
                        </span>
                      ))}
                  </div>
                </div>
              </section>
            );
          }
          if (kind === "custom-html") {
            // ONLY the sanitized output is ever rendered. Empty HTML
            // hides the section entirely.
            const html = cfg?.customHtml ?? "";
            if (html.trim() === "") return null;
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
              </section>
            );
          }
          if (kind === "testimonials") {
            // Same approved-reviews data as the reviews section, as
            // quote cards. Same honest empty text when there are none.
            return (
              <section key={sec.id} className={sectionCls} style={sectionStyle}>
                <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
                {subheading && (
                  <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
                )}
                {reviews.length === 0 ? (
                  <p className="mt-2 text-sm text-gray-500">
                    No customer reviews yet — reviews will appear here when customers review products from this store.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {reviews.slice(0, REVIEWS_LIMIT).map((r) => (
                      <figure key={r.id} className={`border border-gray-200 bg-white p-4 ${cardShadowClass(settings.shadowStyle)}`} style={{ borderRadius: settings.borderRadius }}>
                        <span className="flex gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <StarIcon key={n} filled={n <= r.rating} />
                          ))}
                        </span>
                        {r.comment && (
                          <blockquote className="mt-2 text-sm italic leading-relaxed text-gray-700">
                            &ldquo;{r.comment}&rdquo;
                          </blockquote>
                        )}
                        <figcaption className="mt-2 text-xs text-gray-500">
                          {r.customer_name}
                          {r.product_title ? ` · ${r.product_title}` : ""}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </section>
            );
          }
          // Product sections: featured / best / new / deals / trending.
          // M7: the section's own sort (Homepage Builder) applies ONLY
          // inside this section, before its limit is cut. The global
          // sortOrder never reaches a homepage section.
          const list = sortSectionProducts(
            kind === "featured"
              ? sectionProducts.featured
              : kind === "best"
                ? sectionProducts.best
                : kind === "new"
                  ? sectionProducts.new
                  : kind === "deals"
                    ? sectionProducts.deals
                    : kind === "trending"
                      ? sectionProducts.trending
                      : [],
            cfg?.sort
          );
          // The "Newest first" honesty notes only hold while the
          // section is actually in its natural/newest order — a price
          // sort makes them false, so they are hidden then.
          const sectionIsNewestOrder =
            !cfg?.sort || cfg.sort === "default" || cfg.sort === "newest";
          return (
            <section key={sec.id} className={sectionCls} style={sectionStyle}>
              <h2 className={`text-lg font-extrabold text-gray-900 ${alignCls}`} style={headingStyle}>{sec.title}</h2>
              {subheading && (
                <p className={`mt-1 text-sm text-gray-600 ${alignCls}`}>{subheading}</p>
              )}
              {kind === "best" && sectionIsNewestOrder && (
                <p className={`mt-0.5 text-xs text-gray-500 ${alignCls}`}>
                  Newest first — sold counts aren&apos;t tracked on this store yet.
                </p>
              )}
              {kind === "trending" && sectionIsNewestOrder && (
                <p className={`mt-0.5 text-xs text-gray-500 ${alignCls}`}>
                  Newest first — trending data isn&apos;t tracked on this store yet.
                </p>
              )}
              {list.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">
                  {kind === "deals"
                    ? "No flash deals right now — check back soon."
                    : products.length === 0
                      ? "This store has no products listed yet."
                      : "No products in this section right now."}
                </p>
              ) : (
                <div className={`${gridCls} mt-3`}>
                  {list.slice(0, limit).map((p) => (
                    <ProductCard
                      key={p.id}
                      p={p}
                      storeSlug={vendor.store_slug}
                      primary={primary}
                      settings={settings}
                      rating={ratingsByProduct.get(p.id)}
                      imageRatioClass={cardImageCls}
                      cardStyle={layout.cardStyle}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}

      {/* ---------- Live Search (M6: hidden when searchVisible is off) ---------- */}
      {settings.searchVisible && (
      <div className="mt-8">
        <label className="relative block">
          <span className="sr-only">Search products in this store</span>
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400">
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z"
                clipRule="evenodd"
              />
            </svg>
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search in ${displayName}…`}
            className={`w-full ${buttonRadiusClass(settings.buttonStyle)} border border-gray-300 bg-white py-3 pl-11 pr-4 text-sm shadow-sm outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100`}
          />
        </label>
      </div>
      )}

      {/* ---------- Category chips (?category=<slug>) ----------
          Rendered here for every family except dense-catalog, which
          shows them under the header instead (see above). ---------- */}
      {layout.categoriesPosition !== "under-header" && categoryChips}

      {/* ---------- Main product grid ---------- */}
      <h2 id="products" className={`mt-6 text-lg font-extrabold text-gray-900${layout.sectionHeadingAlign === "center" ? " text-center" : ""}`} style={{ fontFamily: headingStack }}>
        {activeCategory ? activeCategory.name : "All Products"}
      </h2>
      {unknownCategory && (
        <p className="mt-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          We couldn&apos;t find the category &ldquo;{categorySlug}&rdquo; — showing all products instead.
        </p>
      )}
      {filtered.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
          <p className="font-bold text-gray-900">No products found</p>
          <p className="mt-1 text-sm text-gray-600">
            {products.length === 0
              ? "This store has no products listed yet."
              : activeCategory
                ? `No products in ${activeCategory.name} yet.`
                : `Nothing matches "${query}". Try a different search.`}
          </p>
          {products.length > 0 && query.trim() !== "" && (
            <button
              onClick={() => setQuery("")}
              className={`mt-4 ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-semibold text-white ${secondary ? "" : "bg-gray-900"}`}
              style={secondary ? { backgroundColor: secondary } : undefined}
            >
              Clear Search
            </button>
          )}
          {products.length > 0 && activeCategory && (
            <a
              href={`/${vendor.store_slug}`}
              className={`ml-2 mt-4 inline-block ${buttonRadiusClass(settings.buttonStyle)} px-5 py-2.5 text-sm font-semibold text-white ${secondary ? "" : "bg-gray-900"}`}
              style={secondary ? { backgroundColor: secondary } : undefined}
            >
              Show All Products
            </a>
          )}
        </div>
      ) : (
        <>
          <div className={`${gridCls} mt-4`}>
            {paged.map((p) => (
              <ProductCard
                key={p.id}
                p={p}
                storeSlug={vendor.store_slug}
                primary={primary}
                settings={settings}
                rating={ratingsByProduct.get(p.id)}
                imageRatioClass={cardImageCls}
                cardStyle={layout.cardStyle}
              />
            ))}
          </div>
          {/* M7: pagination for the main grid only (productsPerPage 0 =
              show-all renders no pager). Compact, wrapping buttons so
              it never overflows a ~390px mobile screen. */}
          {pageSize > 0 && totalPages > 1 && (
            <nav
              className="mt-6 flex flex-col items-center gap-2"
              aria-label="Product pages"
            >
              <p className="text-xs text-gray-500">
                Showing {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filtered.length)} of{" "}
                {filtered.length} products
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage(safePage - 1)}
                  disabled={safePage <= 1}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    safePage <= 1
                      ? "cursor-not-allowed border-gray-200 bg-gray-50 text-gray-400"
                      : "border-gray-300 bg-white text-gray-700"
                  }`}
                >
                  ← Previous
                </button>
                {pageWindow[0] > 1 && (
                  <span className="px-1 text-xs text-gray-400">…</span>
                )}
                {pageWindow.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    aria-current={n === safePage ? "page" : undefined}
                    className={`min-w-[2rem] rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                      n === safePage
                        ? "border-gray-900 bg-gray-900 text-white"
                        : "border-gray-300 bg-white text-gray-700"
                    }`}
                  >
                    {n}
                  </button>
                ))}
                {pageWindow[pageWindow.length - 1] < totalPages && (
                  <span className="px-1 text-xs text-gray-400">…</span>
                )}
                <button
                  type="button"
                  onClick={() => setPage(safePage + 1)}
                  disabled={safePage >= totalPages}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    safePage >= totalPages
                      ? "cursor-not-allowed border-gray-200 bg-gray-50 text-gray-400"
                      : "border-gray-300 bg-white text-gray-700"
                  }`}
                >
                  Next →
                </button>
              </div>
            </nav>
          )}
        </>
      )}

      {/* ---------- Footer: address, social, policies, payment badges ---------- */}
      <footer className="mt-10 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-extrabold text-gray-900">{displayName}</p>
        {businessAddress && (
          <p className="mt-1 text-sm text-gray-600">{businessAddress}</p>
        )}
        {hasSocial && (
          <p className="mt-3 flex flex-wrap gap-1.5">
            {settings.facebookUrl.trim() !== "" && (
              <a
                href={settings.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700"
              >
                Facebook
              </a>
            )}
            {settings.tiktokUrl.trim() !== "" && (
              <a
                href={settings.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-700"
              >
                TikTok
              </a>
            )}
            {settings.youtubeUrl.trim() !== "" && (
              <a
                href={settings.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600"
              >
                YouTube
              </a>
            )}
          </p>
        )}
        {hasPolicies && (
          <div className="mt-3 space-y-1 text-sm text-gray-600">
            {settings.showReturnPolicy && (
              <p>
                <span className="font-bold text-gray-900">Return Policy:</span>{" "}
                {`${RETURN_POLICY_DAYS}-day easy return — return products within ${RETURN_POLICY_DAYS} days of delivery.`}
              </p>
            )}
            {settings.showDeliveryPolicy && (
              <p>
                <span className="font-bold text-gray-900">Delivery:</span>{" "}
                Delivery across Bangladesh — Cash on Delivery available.
              </p>
            )}
            {settings.showWarranty && (
              <p>
                <span className="font-bold text-gray-900">Warranty:</span>{" "}
                Check the product page for warranty details before ordering.
              </p>
            )}
          </div>
        )}
        {settings.showPaymentBadges && (
          <p className="mt-3 flex flex-wrap gap-1.5">
            {["bKash", "Nagad", "COD"].map((m) => (
              <span
                key={m}
                className="rounded-md border border-gray-200 px-2 py-0.5 text-[11px] font-extrabold text-gray-500"
              >
                {m}
              </span>
            ))}
          </p>
        )}
        <p className="mt-4 text-center text-xs text-gray-400">
          {settings.footerCopyright.trim() !== ""
            ? settings.footerCopyright
            : "Powered by Love Bazar · Cash on Delivery available"}
        </p>
      </footer>
    </main>
  );
}

/**
 * useSearchParams() needs a Suspense boundary (Next.js App Router rule for
 * client components that read search params during prerendering).
 */
export default function VendorStorefrontPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-10">
          <p className="text-center text-sm text-gray-500">Loading store…</p>
        </main>
      }
    >
      <VendorStorefrontPageInner />
    </Suspense>
  );
}
