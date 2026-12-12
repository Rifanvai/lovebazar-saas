"use client";
import { ProductGridSkeleton, Skeleton } from "@/components/skeleton";

/**
 * Love Bazar SaaS — Universal Storefront (Module M1).
 * Route: app/[store_slug]/page.tsx
 *
 * ONE fixed universal layout for every seller store. Colours are
 * hardcoded orange #F85606 + navy #0A1B3D (Md's decision D1) and the
 * page reads NO theme_settings for rendering — the old Store
 * Customize theme machinery (themeId, colours, fonts, section
 * config, banners[], social links, SEO fields) is orphaned by
 * design (D11/D12) and was deleted in M5–M6.
 *
 * Data sources, and ONLY these:
 *  - vendor row via public_stores: logo_url, phone,
 *    business_address, store_name, store_slug (both-flags gating:
 *    is_active AND is_published, enforced by the view + the .eq()
 *    calls below — either flag off shows "Store not available").
 *  - vendors.banner_url: the column exists (migration 0007) but
 *    migration 0016 has NOT exposed it in public_stores yet, so it
 *    is read with a separate defensive query — if that query errors
 *    (column not in the view yet) or the value is null, the hero
 *    falls back to the default placeholder. Never crashes.
 *  - real products (vendor-scoped, is_active) + real categories
 *    (vendor-scoped) + real approved reviews (per-product ratings).
 *  - product_sold_counts view (migration 0016, D6): real sold
 *    counts, sold = order status NOT IN (cancelled, returned,
 *    refunded, failed_delivery, return_requested) — the Dashboard
 *    D12 definition. If the view does not exist yet the query
 *    errors and Best Sellers is hidden — never fake, never crash.
 *
 * Fixed sections, in prompt §3 order: announcement bar, header
 * (logo / name / product count / Follow / Chat / Share / search /
 * My Account — NO cart, D2 COD-only), nav + category chips, hero
 * banner (or placeholder), Featured (discounted and/or really sold
 * products only — hidden when none qualify), New Arrivals
 * (newest-first, excluding anything already shown in Featured so
 * the two sections are never the same list dressed twice), Best
 * Sellers (real counts only, hidden at 0 sales, D6), All Products
 * grid with pagination (Order Now links to the product page's COD
 * form — no Add to Cart), then a minimal footer (store name,
 * Love Bazar, COD / 7-day return line, copyright). Md ordered the
 * trust cards and footer info card removed 2026-12-12 — those stay
 * removed; the footer here is deliberately plain text only.
 * In-store search filters EVERY section (Featured, New Arrivals,
 * Best Sellers and All Products), not just the main grid.
 * Follow has no backing table (no schema change): it is honest
 * device-local state in localStorage, with no follower count ever
 * shown. Chat reuses the product page's customer chat panel with
 * no product attached.
 *
 * No fake products / ratings / reviews / sales statistics anywhere.
 * Product links stay /[store_slug]/[product_slug].
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ProductChatPanel } from "@/components/customer-chat";
import { useParams, useSearchParams } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

// Base URL used for product links. Set NEXT_PUBLIC_SITE_URL to the real
// domain in production.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

/** Fixed brand colours (D1): Daraz orange + dashboard navy. */
const PRIMARY = "#F85606";
const NAVY = "#0A1B3D";

/** How many products a homepage section shows at most. */
const SECTION_LIMIT = 6;
/** How many Best Sellers are shown at most. */
const BEST_SELLERS_LIMIT = 8;
/** How many products per page the All Products grid shows. */
const PAGE_SIZE = 12;

/* ------------------------------------------------------------------ */
/* Types (match the schema exactly)                                    */
/* ------------------------------------------------------------------ */

type Vendor = {
  id: string;
  store_name: string | null;
  store_slug: string;
  logo_url: string | null;
  /** Canonical banner source (migration 0007 column). Read via a
   * separate defensive query — NOT in the main public_stores select,
   * because migration 0016 has not exposed it in the view yet. */
  banner_url: string | null;
  phone: string | null;
  business_address: string | null;
  is_active: boolean;
  /** The vendor's own publish switch (migration 0014). The query
   * below requires it to be true, so an unpublished store never
   * renders here. */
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

/** One row of the public product_sold_counts view (migration 0016). */
type SoldCountRow = {
  product_id: string;
  sold_quantity: number;
};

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

/** Real discount % (0 when there is no genuine offer price). */
function discountPct(p: ProductRow): number {
  return p.offer_price !== null && p.offer_price < p.regular_price
    ? Math.max(1, Math.round((1 - p.offer_price / p.regular_price) * 100))
    : 0;
}

/** Newest first (created_at desc). Used for New Arrivals. */
function byNewest(a: ProductRow, b: ProductRow): number {
  return b.created_at.localeCompare(a.created_at);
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
  rating,
  soldCount,
}: {
  p: ProductRow;
  storeSlug: string;
  rating?: RatingInfo;
  /** Real sold count from product_sold_counts — shown only on Best
   * Sellers cards. Never shown when undefined: no sold data is ever
   * invented. */
  soldCount?: number;
}) {
  const productLink = `${SITE_URL}/${storeSlug}/${p.slug}`;
  const img = p.images?.[0];
  const outOfStock = p.stock_quantity <= 0;
  const discount =
    p.offer_price !== null && p.offer_price < p.regular_price
      ? Math.max(1, Math.round((1 - p.offer_price / p.regular_price) * 100))
      : 0;
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <a href={productLink} className="relative block">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img}
            alt={p.title}
            loading="lazy"
            className="aspect-square w-full object-cover"
          />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-sm font-bold text-gray-400">
            No image
          </span>
        )}
        {discount > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
            -{discount}%
          </span>
        )}
      </a>
      <div className="flex flex-1 flex-col p-3">
        <a href={productLink}>
          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-gray-900">
            {p.title}
          </h3>
        </a>
        <p className="mt-1.5 text-sm">
          {p.offer_price !== null && p.offer_price < p.regular_price ? (
            <>
              <span className="font-extrabold" style={{ color: PRIMARY }}>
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
        {rating && rating.count > 0 ? (
          <p className="mt-1 flex items-center gap-1 text-xs font-bold text-gray-500">
            <StarIcon filled />
            {rating.avg.toFixed(1)}
            <span className="font-normal text-gray-400">
              ({rating.count} review{rating.count === 1 ? "" : "s"})
            </span>
          </p>
        ) : (
          /* Real data only: no approved reviews yet = "New",
             never an invented rating. */
          <p className="mt-1 text-xs font-bold text-gray-400">New</p>
        )}
        {typeof soldCount === "number" && soldCount > 0 && (
          <p className="mt-1 text-xs font-bold text-gray-500">
            {soldCount} sold
          </p>
        )}
        {p.free_delivery_above !== null && (
          <p className="mt-1 text-[11px] font-extrabold text-[#008B74]">
            FREE DELIVERY on orders over {formatBdt(p.free_delivery_above)}
          </p>
        )}
        {outOfStock ? (
          /* M7: a real disabled button, not an <a> with aria-disabled —
             middle-click / keyboard activation can no longer follow the
             link from the card button. (The image/title links still open
             the product page, which is intentional — the page itself
             enforces stock at order time, server-side, so this is not
             an order-creation hole.) */
          <button
            type="button"
            disabled
            className="mt-3 cursor-not-allowed rounded-xl bg-gray-400 px-4 py-2.5 text-center text-sm font-bold text-white"
          >
            Out of Stock
          </button>
        ) : (
          <a
            href={productLink}
            className="mt-3 rounded-xl px-4 py-2.5 text-center text-sm font-bold text-white"
            style={{ backgroundColor: PRIMARY }}
          >
            Order Now
          </a>
        )}
      </div>
    </article>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-extrabold text-gray-900">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-gray-600">{subtitle}</p>}
    </div>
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
  /** Real sold counts, keyed by product id. Empty when the view
   * does not exist yet or the store has no sales — Best Sellers
   * hides in both cases (D6). */
  const [soldCounts, setSoldCounts] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // Current page of the main "All Products" grid. Reset to 1
  // whenever the category or search filter changes (see the effect
  // next to the `filtered` memo below).
  const [page, setPage] = useState(1);
  // Header actions: Follow (device-local, no followers table exists),
  // Chat (existing customer chat panel), Share (native share / copy).
  const [following, setFollowing] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  };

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
          // NOTE: banner_url is deliberately NOT selected here —
          // the live public_stores view (migration 0015) does not
          // expose it yet. It is read with a separate defensive
          // query below (migration 0016 exposes it).
          .select("id,store_name,store_slug,logo_url,phone,business_address,is_active,is_published")
          .eq("store_slug", storeSlug)
          .eq("is_active", true)
          // Both flags must be on for the public storefront —
          // is_active (admin suspend / vendor pause in My Store) and
          // is_published (vendor publish control). Either one off
          // hides the store and its products; the vendor's own
          // dashboard still works (it reads the vendors row
          // directly, not this view).
          .eq("is_published", true)
          .single();
        if (cancelled) return;
        if (vErr || !v) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const vendorRow = { ...(v as Omit<Vendor, "banner_url">), banner_url: null };
        setVendor(vendorRow);
        const [pRes, cRes, rRes, sRes, bRes] = await Promise.all([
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
          // data for the per-product ratings on cards.
          supabase
            .from("reviews")
            .select("id,product_id,product_title,customer_name,rating,comment,created_at")
            .eq("vendor_id", vendorRow.id)
            .eq("status", "approved")
            .order("created_at", { ascending: false })
            /* M7: 500, not 50 — card ratings are computed from this set,
               so a store past 50 approved reviews would otherwise lose
               older products' ratings. Still a cap (a store past 500
               approved reviews needs a paginated/aggregate fix), but
               far past any realistic store today. */
            .limit(500),
          // Best Sellers (D6): real sold counts from the public
          // product_sold_counts view (migration 0016). If the view
          // does not exist yet this errors — handled below by
          // treating it as zero sales (section hidden), never a crash.
          supabase
            .from("product_sold_counts")
            .select("product_id,sold_quantity")
            .eq("vendor_id", vendorRow.id)
            .order("sold_quantity", { ascending: false })
            /* M7: 500, not 50 — Best Sellers ranks from this set, so a
               store with 50+ selling products would otherwise lose its
               lower sellers. Same residual cap note as the reviews
               query above; 500 is far past any realistic store today. */
            .limit(500),
          // Banner (D4): vendors.banner_url via public_stores. The
          // live view does not expose it yet (migration 0016 does),
          // so an error here is expected pre-migration and means
          // "no banner" — the placeholder hero renders instead.
          supabase
            .from("public_stores")
            .select("banner_url")
            .eq("store_slug", storeSlug)
            .eq("is_active", true)
            .eq("is_published", true)
            .single(),
        ]);
        if (cancelled) return;
        if (pRes.error) throw pRes.error;
        setProducts((pRes.data ?? []) as ProductRow[]);
        if (!cRes.error) setCategories((cRes.data ?? []) as CategoryRow[]);
        if (!rRes.error) setReviews((rRes.data ?? []) as ReviewRow[]);
        if (!sRes.error) {
          const map = new Map<string, number>();
          for (const row of (sRes.data ?? []) as SoldCountRow[]) {
            if (row.sold_quantity > 0) map.set(row.product_id, row.sold_quantity);
          }
          setSoldCounts(map);
        } else {
          // View not live yet (or any other read failure): zero sales.
          setSoldCounts(new Map());
        }
        const banner =
          !bRes.error && bRes.data
            ? String((bRes.data as { banner_url?: unknown }).banner_url ?? "").trim()
            : "";
        if (banner) {
          setVendor((prev) => (prev ? { ...prev, banner_url: banner } : prev));
        }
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

  const displayName =
    (vendor?.store_name ?? "").trim() || vendor?.store_slug || "Store";
  const displayLogo = (vendor?.logo_url ?? "").trim() || null;
  const bannerUrl = (vendor?.banner_url ?? "").trim() || null;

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

  // SEO fallback: the server layout (app/[store_slug]/layout.tsx)
  // renders the real metadata; this client-side title is only a
  // fallback for browsers. No theme_settings SEO fields are read.
  useEffect(() => {
    document.title = `${displayName} | Love Bazar`;
  }, [displayName]);

  // Follow state lives on this device only (localStorage) — there is
  // no followers table and no schema change, so no follower count is
  // ever shown. Keyed by vendor id so a slug rename keeps the state.
  useEffect(() => {
    if (!vendor) return;
    try {
      setFollowing(window.localStorage.getItem(`lb-follow-${vendor.id}`) === "1");
    } catch {
      setFollowing(false);
    }
  }, [vendor]);

  const toggleFollow = () => {
    if (!vendor) return;
    const next = !following;
    try {
      if (next) window.localStorage.setItem(`lb-follow-${vendor.id}`, "1");
      else window.localStorage.removeItem(`lb-follow-${vendor.id}`);
    } catch {
      /* Storage unavailable — still reflect the tap for this visit. */
    }
    setFollowing(next);
    showToast(
      next
        ? `Following ${displayName} on this device.`
        : `Unfollowed ${displayName}.`
    );
  };

  const shareStore = async () => {
    if (!vendor) return;
    const url = `${window.location.origin}/${vendor.store_slug}`;
    const shareData = { title: `${displayName} | Love Bazar`, text: `Shop at ${displayName} on Love Bazar`, url };
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share(shareData);
        return;
      } catch (e) {
        // User cancelled the share sheet — not an error, stay silent.
        if (e instanceof DOMException && e.name === "AbortError") return;
        // Any other share failure falls through to copying the link.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast("Store link copied.");
    } catch {
      showToast(`Copy this store link: ${url}`);
    }
  };

  /* ---------- Category filtering (?category=<slug>) ---------- */
  const activeCategory = categories.find((c) => c.slug === categorySlug) ?? null;
  const unknownCategory = categorySlug !== null && categorySlug !== "" && !activeCategory;
  // Unknown slug: show all products, with an honest note (below).
  const categoryPool = useMemo(() => {
    if (!activeCategory) return products;
    return products.filter((p) => p.category_id === activeCategory.id);
  }, [products, activeCategory]);

  /** Categories that actually have products (D8) — used by the nav
   * chips. Zero-product categories are hidden everywhere: a chip
   * leading to an empty grid is a dead end. */
  const categoriesWithProducts = useMemo(
    () =>
      categories
        .map((c) => ({
          c,
          count: products.filter((p) => p.category_id === c.id).length,
        }))
        .filter((g) => g.count > 0),
    [categories, products]
  );

  /* ---------- Per-product ratings from real approved reviews ---------- */
  const ratingsByProduct = useMemo(() => {
    const map = new Map<string, RatingInfo>();
    const sums = new Map<string, { total: number; count: number }>();
    for (const r of reviews) {
      if (!r.product_id) continue;
      if (!Number.isFinite(r.rating) || r.rating < 1 || r.rating > 5) continue;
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

  /* ---------- Search pool: search filters EVERY section ---------- */
  // Category filter first, then the in-store search — Featured, New
  // Arrivals, Best Sellers and All Products all read from this pool,
  // so a search can never leave unfiltered products in a section
  // above the grid.
  const searchPool = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categoryPool;
    return categoryPool.filter((p) => p.title.toLowerCase().includes(q));
  }, [categoryPool, query]);

  /* ---------- Homepage sections (fixed order, real data only) ---------- */
  // Featured: only products that genuinely qualify — a real discount
  // and/or real sold orders. Ranked most-sold first, then biggest
  // discount, then newest. Hidden entirely when none qualify; never
  // padded with ordinary products.
  const featured = useMemo(
    () =>
      searchPool
        .filter((p) => discountPct(p) > 0 || (soldCounts.get(p.id) ?? 0) > 0)
        .sort(
          (a, b) =>
            (soldCounts.get(b.id) ?? 0) - (soldCounts.get(a.id) ?? 0) ||
            discountPct(b) - discountPct(a) ||
            byNewest(a, b)
        )
        .slice(0, SECTION_LIMIT),
    [searchPool, soldCounts]
  );

  // New Arrivals: newest first, excluding anything already shown in
  // Featured — the two sections must never be the same list. Hidden
  // when nothing new remains outside Featured.
  const newest = useMemo(() => {
    const featuredIds = new Set(featured.map((p) => p.id));
    return [...searchPool]
      .sort(byNewest)
      .filter((p) => !featuredIds.has(p.id))
      .slice(0, SECTION_LIMIT);
  }, [searchPool, featured]);

  // Best Sellers (D6): real sold counts only, most-sold first.
  // Hidden entirely when the store has 0 sold orders (or the view
  // is not live yet) — totalSold === 0 below.
  const bestSellers = useMemo(() => {
    const list = searchPool
      .filter((p) => (soldCounts.get(p.id) ?? 0) > 0)
      .sort((a, b) => (soldCounts.get(b.id) ?? 0) - (soldCounts.get(a.id) ?? 0))
      .slice(0, BEST_SELLERS_LIMIT);
    const totalSold = searchPool.reduce(
      (sum, p) => sum + (soldCounts.get(p.id) ?? 0),
      0
    );
    return { list, totalSold };
  }, [searchPool, soldCounts]);

  /* ---------- Main product list: newest first (search already applied) ---------- */
  const filtered = useMemo(
    () => [...searchPool].sort(byNewest),
    [searchPool]
  );

  // Pagination for the main "All Products" grid only — homepage
  // sections keep their own limits and never paginate. The page
  // resets to 1 whenever the category or search filter changes, so
  // a filter can never land the customer on an empty page.
  useEffect(() => {
    setPage(1);
  }, [categorySlug, query]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  // Clamp in render (never trust stale state): if the list shrank
  // below the current page, show the last page instead of an empty grid.
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  // Page-number window: at most 5 numbered buttons around the current
  // page, so the pager never overflows a ~390px mobile screen.
  const pageWindow = useMemo(() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const start = Math.min(Math.max(1, safePage - 2), totalPages - 4);
    return [start, start + 1, start + 2, start + 3, start + 4];
  }, [totalPages, safePage]);

  /* ---------- States ---------- */
  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-6">
        <div aria-hidden="true" className="mb-5 flex items-center gap-3">
          <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-44 max-w-full rounded" />
            <Skeleton className="h-3.5 w-64 max-w-full rounded" />
          </div>
        </div>
        <Skeleton className="mb-5 h-36 w-full rounded-2xl sm:h-44" />
        <ProductGridSkeleton count={8} />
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
            className="mt-5 inline-block rounded-full px-6 py-3 text-sm font-semibold text-white"
            style={{ backgroundColor: PRIMARY }}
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

  const gridCls = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4";

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      {/* ---------- 1. Announcement / shipping bar (fixed, always shown) ----------
          Honest generic line: COD is the only payment method and
          delivery is across Bangladesh. No theme_settings.announcement*
          is read (orphaned). ---------- */}
      <p
        className="mb-4 rounded-full px-4 py-2 text-center text-[13px] font-bold text-white"
        style={{ backgroundColor: PRIMARY }}
      >
        Cash on Delivery available across Bangladesh
      </p>

      {/* ---------- 2. Header: logo, store name, product count, search, account ----------
          No cart icon anywhere — there is no cart (D2: COD-only). ---------- */}
      <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        {displayLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displayLogo}
            alt={displayName}
            className="h-16 w-16 shrink-0 rounded-2xl object-cover"
          />
        ) : (
          <span
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-extrabold text-white"
            style={{ backgroundColor: PRIMARY }}
          >
            {displayName.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-gray-900">
            {displayName}
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            {`${products.length} product${products.length === 1 ? "" : "s"}`}
          </p>
        </div>
        <a
          href="/account"
          className="shrink-0 rounded-full px-3 py-2 text-[13px] font-bold text-gray-700 transition hover:bg-gray-100 hover:text-gray-900"
        >
          My Account
        </a>
        {/* Follow / Chat / Share — full-width row so all three stay
            comfortably tappable on mobile. Follow is device-local
            (no followers table, no count shown); Chat opens the same
            customer chat as the product page; Share uses the native
            share sheet when available, else copies the store link. */}
        <div className="flex w-full gap-2">
          <button
            type="button"
            onClick={toggleFollow}
            aria-pressed={following}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-bold ${
              following
                ? "bg-gray-100 text-gray-800 ring-1 ring-gray-300"
                : "text-white"
            }`}
            style={following ? undefined : { backgroundColor: PRIMARY }}
          >
            {following ? "Following" : "Follow"}
          </button>
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="flex-1 rounded-xl px-4 py-2.5 text-sm font-bold text-white"
            style={{ backgroundColor: NAVY }}
          >
            Chat
          </button>
          <button
            type="button"
            onClick={() => void shareStore()}
            className="flex-1 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-gray-800 ring-1 ring-gray-300"
          >
            Share
          </button>
        </div>
      </header>

      {/* Search — real, live title filter over the vendor's products. */}
      <div className="mt-4">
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
            className="w-full rounded-xl border border-gray-300 bg-white py-3 pl-11 pr-4 text-sm shadow-sm outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
          />
        </label>
      </div>

      {/* ---------- 3. Nav + category chips ----------
          Simple nav (Home, All Products, top categories) + chips from
          the real categories table, vendor-scoped, zero-product
          categories hidden (D8). The whole row hides when the store
          has no categories with products. ---------- */}
      {categoriesWithProducts.length > 0 && (
        <div className="mt-4">
          <nav
            className="flex flex-wrap items-center gap-1"
            aria-label="Store navigation"
          >
            <a
              href={`/${vendor.store_slug}`}
              className="rounded-full px-3 py-1.5 text-[13px] font-bold text-gray-700 transition hover:bg-white hover:text-gray-900"
            >
              Home
            </a>
            <a
              href={`/${vendor.store_slug}#products`}
              className="rounded-full px-3 py-1.5 text-[13px] font-bold text-gray-700 transition hover:bg-white hover:text-gray-900"
            >
              All Products
            </a>
            {categoriesWithProducts.slice(0, 6).map(({ c }) => (
              <a
                key={c.id}
                href={`/${vendor.store_slug}?category=${c.slug}`}
                className="rounded-full px-3 py-1.5 text-[13px] font-bold text-gray-700 transition hover:bg-white hover:text-gray-900"
              >
                {c.name}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex flex-wrap gap-2" role="navigation" aria-label="Product categories">
            <a
              href={`/${vendor.store_slug}`}
              className={`rounded-xl px-4 py-2 text-sm font-bold ${
                !activeCategory ? "text-white" : "bg-white text-gray-700 ring-1 ring-gray-300"
              }`}
              style={!activeCategory ? { backgroundColor: PRIMARY } : undefined}
              aria-current={!activeCategory ? "true" : undefined}
            >
              All
            </a>
            {categoriesWithProducts.map(({ c }) => {
              const isActive = activeCategory?.id === c.id;
              return (
                <a
                  key={c.id}
                  href={`/${vendor.store_slug}?category=${c.slug}`}
                  className={`rounded-xl px-4 py-2 text-sm font-bold ${
                    isActive ? "text-white" : "bg-white text-gray-700 ring-1 ring-gray-300"
                  }`}
                  style={isActive ? { backgroundColor: PRIMARY } : undefined}
                  aria-current={isActive ? "true" : undefined}
                >
                  {c.name}
                </a>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------- 4. Hero banner ----------
          Seller's banner_url when set; otherwise a clean professional
          default placeholder (orange→navy gradient with the store
          name + a "Shop Now" anchor) — never a missing section. ---------- */}
      {bannerUrl ? (
        <div className="relative mt-5 overflow-hidden rounded-2xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerUrl}
            alt={`${displayName} — store banner`}
            className="aspect-[16/6] w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute inset-x-4 bottom-4">
            <p className="text-lg font-extrabold text-white sm:text-2xl">{displayName}</p>
            <a
              href="#products"
              className="mt-2 inline-block rounded-xl px-4 py-2 text-sm font-bold text-white"
              style={{ backgroundColor: PRIMARY }}
            >
              Shop Now
            </a>
          </div>
        </div>
      ) : (
        <div
          className="mt-5 overflow-hidden rounded-2xl px-6 py-10 text-center sm:py-14"
          style={{ background: `linear-gradient(135deg, ${PRIMARY} 0%, ${NAVY} 100%)` }}
        >
          <p className="text-xl font-extrabold text-white sm:text-3xl">{displayName}</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/85">
            Shop quality products with cash on delivery across Bangladesh.
          </p>
          <a
            href="#products"
            className="mt-4 inline-block rounded-xl bg-white px-6 py-2.5 text-sm font-bold"
            style={{ color: NAVY }}
          >
            Shop Now
          </a>
        </div>
      )}

      {/* ---------- 6. Featured Products ----------
          Discounted and/or really sold products only; hidden when
          none qualify. Search-filtered like every section. ---------- */}
      {featured.length > 0 && (
        <section className="mt-8">
          <SectionHeading title="Featured Products" />
          <div className={gridCls}>
            {featured.map((p) => (
              <ProductCard
                key={p.id}
                p={p}
                storeSlug={vendor.store_slug}
                rating={ratingsByProduct.get(p.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* ---------- 7. New Arrivals ----------
          Newest first by products.created_at, excluding Featured. ---------- */}
      {newest.length > 0 && (
        <section className="mt-8">
          <SectionHeading title="New Arrivals" />
          <div className={gridCls}>
            {newest.map((p) => (
              <ProductCard
                key={p.id}
                p={p}
                storeSlug={vendor.store_slug}
                rating={ratingsByProduct.get(p.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* ---------- 8. Best Sellers (D6) ----------
          Real counts ONLY from product_sold_counts, most-sold first,
          with the honest sold count on each card. HIDDEN entirely
          when total sold = 0 (no sales yet, or the view is not live
          yet) — never newest-first, never fake. ---------- */}
      {bestSellers.totalSold > 0 && (
        <section className="mt-8">
          <SectionHeading title="Best Sellers" />
          <div className={gridCls}>
            {bestSellers.list.map((p) => (
              <ProductCard
                key={p.id}
                p={p}
                storeSlug={vendor.store_slug}
                rating={ratingsByProduct.get(p.id)}
                soldCount={soldCounts.get(p.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* ---------- 9. All Products grid ----------
          Real DB products with image, name, price, sale price (when a
          real discount exists) and stock/availability from the
          record. "Order Now" links to the product page's COD form —
          no Add to Cart (D2). Pagination: 12 per page. ---------- */}
      <h2 id="products" className="mt-8 text-lg font-extrabold text-gray-900">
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
              className="mt-4 rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
              style={{ backgroundColor: NAVY }}
            >
              Clear Search
            </button>
          )}
          {products.length > 0 && activeCategory && (
            <a
              href={`/${vendor.store_slug}`}
              className="ml-2 mt-4 inline-block rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
              style={{ backgroundColor: NAVY }}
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
                rating={ratingsByProduct.get(p.id)}
              />
            ))}
          </div>
          {totalPages > 1 && (
            <nav
              className="mt-6 flex flex-col items-center gap-2"
              aria-label="Product pages"
            >
              <p className="text-xs text-gray-500">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} of{" "}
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

      {/* ---------- Minimal footer ----------
          Plain text only: store name, Love Bazar, COD / 7-day return
          line, copyright. The trust cards and footer info card Md
          ordered removed 2026-12-12 stay removed. ---------- */}
      <footer className="mt-12 border-t border-gray-200 pb-2 pt-6 text-center">
        <p className="text-sm font-extrabold text-gray-900">{displayName}</p>
        <p className="mt-1 text-[13px] text-gray-600">
          on <a href="/" className="font-bold text-gray-800">Love Bazar</a>
        </p>
        <p className="mt-2 text-[13px] text-gray-600">
          Cash on Delivery across Bangladesh · 7-day return policy
        </p>
        <p className="mt-3 text-xs text-gray-500">
          © {new Date().getFullYear()} {displayName} · Love Bazar. All rights reserved.
        </p>
      </footer>

      {/* Customer chat — same panel as the product page, with no
          product attached (store-level conversation). */}
      {chatOpen && (
        <ProductChatPanel
          context={{
            storeSlug: vendor.store_slug,
            storeName: displayName,
            productId: null,
            productTitle: "",
            productSlug: null,
            productImage: null,
          }}
          onClose={() => setChatOpen(false)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[90] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-3 text-center text-[13px] font-semibold text-white shadow-xl"
        >
          {toast}
        </div>
      )}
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
        <main className="mx-auto max-w-6xl px-4 py-6">
          <div aria-hidden="true" className="mb-5 flex items-center gap-3">
            <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-44 max-w-full rounded" />
              <Skeleton className="h-3.5 w-64 max-w-full rounded" />
            </div>
          </div>
          <Skeleton className="mb-5 h-36 w-full rounded-2xl sm:h-44" />
          <ProductGridSkeleton count={8} />
        </main>
      }
    >
      <VendorStorefrontPageInner />
    </Suspense>
  );
}
