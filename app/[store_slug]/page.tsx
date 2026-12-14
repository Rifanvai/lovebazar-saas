"use client";
import { ProductGridSkeleton, Skeleton } from "@/components/skeleton";

/**
 * Love Bazar SaaS — Universal Storefront (Module M1).
 * Route: app/[store_slug]/page.tsx
 *
 * ONE fixed universal layout for every seller store. Colours are
 * hardcoded pink #FF005A + navy #0A1B3D (Md's decision D1) and the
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
 * Whole store same-to-same as Md's RelaxPro reference (2026-12-12):
 * header (store name bold left, globe EN + cart right), search bar
 * "Search your desired product" blue button, category tiles (All
 * products blue-border selected), "All Products" + Sort by bar,
 * product grid (image, centered Tk price, centered title, outlined
 * Order Now), footer (store name, address/email/phone real only,
 * Shop, Policies, "© Powered by <Store> | year" only). NO banner/
 * thumbnail, NO COD bar/count/My Account/Follow/Chat/Share, NO
 * Featured/New/Best sections — Md: "সবকিছু বাদ চলে যায় যাক".
 * In-store search + category tiles filter the grid; Sort by works
 * (Default/Newest, Price low-high, high-low).
 *
 * No fake products / ratings / reviews / sales statistics anywhere.
 * Product links stay /[store_slug]/[product_slug].
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */


/** Fixed brand colours (D1): Love Bazar pink + dashboard navy. */
const PRIMARY = "#2563EB";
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
  /** Seller email for footer — defensive query like banner_url;
   * hidden when view does not expose it. */
  email: string | null;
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

const STR = {
  en: { search: "Search your desired product", allProducts: "All products", allProductsTitle: "All Products", sortBy: "Sort by:", def: "Default", lowHigh: "Price: Low to High", highLow: "Price: High to Low", newest: "Newest", addCart: "Add to Cart", outStock: "Out of Stock", shop: "Shop", policies: "Policies", poweredBy: "Powered by", noProducts: "No products found", clearSearch: "Clear Search", showAll: "Show All Products", policyNames: ["About Us", "Privacy Policy", "Terms And Conditions", "Return And Cancellation Policy"] },
  bn: { search: "আপনার পছন্দের প্রোডাক্ট খুঁজুন", allProducts: "সব প্রোডাক্ট", allProductsTitle: "সব প্রোডাক্ট", sortBy: "সাজান:", def: "ডিফল্ট", lowHigh: "দাম: কম থেকে বেশি", highLow: "দাম: বেশি থেকে কম", newest: "নতুন আগে", addCart: "কার্টে যোগ করুন", outStock: "স্টক শেষ", shop: "শপ", policies: "নীতিমালা", poweredBy: "পরিচালনায়", noProducts: "কোনো প্রোডাক্ট পাওয়া যায়নি", clearSearch: "খোঁজা মুছুন", showAll: "সব প্রোডাক্ট দেখুন", policyNames: ["আমাদের সম্পর্কে", "গোপনীয়তা নীতি", "শর্তাবলি", "রিটার্ন ও বাতিল নীতি"] },
} as const;
type Lang = keyof typeof STR;
const POLICY_KEYS = ["About Us", "Privacy Policy", "Terms And Conditions", "Return And Cancellation Policy"];

function ProductCard({ p, storeSlug, lang }: { p: ProductRow; storeSlug: string; lang: Lang }) {
  /* Relative next/link (not an absolute <a>): a plain anchor forced
   * a full page reload on every product tap (2-3s, Md 2026-12-14);
   * Link prefetches the product route so the tap opens instantly. */
  const productLink = `/${encodeURIComponent(storeSlug)}/${encodeURIComponent(p.slug)}`;
  const img = p.images?.[0];
  const outOfStock = p.stock_quantity <= 0;
  const price = effectivePrice(p);
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white">
      <Link href={productLink} className="relative block">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={p.title} loading="lazy" className="aspect-square w-full object-cover" />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-sm font-bold text-gray-400">
            No image
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col px-2 pb-2.5 pt-2 text-center">
        <p className="text-[19px] font-semibold leading-tight text-[#111827]">Tk {price.toLocaleString("en-IN")}</p>
        <Link href={productLink}>
          <h3 className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-[15px] font-normal leading-snug text-[#111827]">{p.title}</h3>
        </Link>
        {outOfStock ? (
          <button type="button" disabled className="mx-auto mt-2 cursor-not-allowed rounded-lg border border-gray-300 px-3.5 py-1.5 text-center text-[13px] font-semibold text-[#9ca3af]">
            {STR[lang].outStock}
          </button>
        ) : (
          <Link href={productLink} className="mx-auto mt-2 rounded-md border border-blue-600 px-3.5 py-1.5 text-center text-[13px] font-semibold text-blue-600 transition hover:bg-blue-600 hover:text-white">
            {STR[lang].addCart}
          </Link>
        )}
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
  const [sort, setSort] = useState<"default" | "price-asc" | "price-desc" | "newest">("default");
  const [policy, setPolicy] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    try { if (window.localStorage.getItem("lb-lang") === "bn") setLang("bn"); } catch { /* ignore */ }
  }, []);
  const toggleLang = () => {
    const next: Lang = lang === "en" ? "bn" : "en";
    setLang(next);
    try { window.localStorage.setItem("lb-lang", next); } catch { /* ignore */ }
  };
  const t = STR[lang];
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
        const vendorRow = { ...(v as Omit<Vendor, "banner_url" | "email">), banner_url: null, email: null };
        setVendor(vendorRow);
        const [pRes, cRes, rRes, sRes, bRes, eRes] = await Promise.all([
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
          supabase
            .from("public_stores")
            .select("email")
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
        const sellerEmail =
          !eRes.error && eRes.data
            ? String((eRes.data as { email?: unknown }).email ?? "").trim()
            : "";
        if (sellerEmail) {
          setVendor((prev) => (prev ? { ...prev, email: sellerEmail } : prev));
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

  /* ---------- Main product list: newest first (search already applied) ---------- */
  const filtered = useMemo(() => {
    const list = [...searchPool];
    if (sort === "price-asc") list.sort((a, b) => effectivePrice(a) - effectivePrice(b));
    else if (sort === "price-desc") list.sort((a, b) => effectivePrice(b) - effectivePrice(a));
    else list.sort(byNewest); // Default + Newest: newest first
    return list;
  }, [searchPool, sort]);

  // Pagination for the main "All Products" grid only — homepage
  // sections keep their own limits and never paginate. The page
  // resets to 1 whenever the category or search filter changes, so
  // a filter can never land the customer on an empty page.
  useEffect(() => {
    setPage(1);
  }, [categorySlug, query, sort]);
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

  const gridCls = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4";

  return (
    <main className="min-h-screen bg-[#f9fafb]">
      {/* ---------- 2. Header (RelaxPro-style, Md 2026-12-12) ----------
          White bar: store name bold left, globe EN + cart right;
          big rounded search bar with blue button below. Middle
          (categories/sections/products) unchanged. Cart: no real
          cart exists (COD-only) — honest toast, never invented. */}
      <header className="border-b border-[#e5e7eb] bg-white">
        <div className="mx-auto flex h-[52px] max-w-6xl items-center gap-2.5 px-4">
          {displayLogo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={displayLogo} alt={displayName} className="h-8 w-8 shrink-0 rounded-lg object-cover" />
          )}
          <h1 className="min-w-0 flex-1 truncate text-[19px] font-semibold tracking-tight text-[#111827]">
            {displayName}
          </h1>
          <button type="button" onClick={toggleLang} className="flex shrink-0 items-center gap-1 rounded-full px-1 py-1 text-[13px] font-semibold text-[#111827] hover:bg-gray-100" aria-label={lang === "en" ? "বাংলায় দেখুন" : "View in English"}>
            <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z" />
            </svg>
            {lang === "en" ? "EN" : "বাং"}
          </button>
          <button
            type="button"
            aria-label="Cart"
            onClick={() => showToast("Order directly from any product — Cash on Delivery, no cart needed.")}
            className="shrink-0 rounded-full p-1.5 text-gray-900 transition hover:bg-gray-100"
          >
            <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M3 3h2l2.4 12.4a1.5 1.5 0 0 0 1.5 1.1h8.9a1.5 1.5 0 0 0 1.5-1.2L21 7H6" /><circle cx="9.5" cy="20.5" r="1.4" /><circle cx="17.5" cy="20.5" r="1.4" />
            </svg>
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-8 pt-4">
        {/* Search — same live in-store filter, reference styling. */}
        <label className="flex h-[52px] items-center gap-2 rounded-2xl border border-[#e5e7eb] bg-white p-1 pl-4 shadow-sm focus-within:border-blue-500">
          <span className="sr-only">Search products in this store</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-gray-900 outline-none placeholder:text-[15px] placeholder:text-[#9ca3af]"
          />
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white" aria-hidden="true">
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" /></svg>
          </span>
        </label>

      {/* Category tiles (reference, Md 2026-12-12): All products tile
          first, blue border when selected; then category tiles with
          a real product image. No banner/thumbnail anywhere. */}
      <div className="mt-4 flex gap-2.5 overflow-x-auto pb-1" role="navigation" aria-label="Product categories">
        <a href={`/${vendor.store_slug}`} aria-current={!activeCategory ? "true" : undefined}
          className={`relative h-[110px] w-[110px] shrink-0 overflow-hidden rounded-2xl bg-gradient-to-b from-gray-200 via-gray-300 to-gray-400 ${!activeCategory ? "ring-4 ring-blue-600" : "ring-1 ring-gray-200"}`}>
          <span className="absolute inset-0 flex items-center justify-center pb-5 text-gray-500" aria-hidden="true">
            <svg className="h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m5 19 5-5 3 3 3-3 3 3" /></svg>
          </span>
          <span className="absolute inset-x-0 bottom-0 px-2 pb-1.5 text-left text-[13px] font-semibold text-white">{t.allProducts}</span>
        </a>
        {categoriesWithProducts.map(({ c }) => {
          const isActive = activeCategory?.id === c.id;
          const tileImg = products.find((pr) => pr.category_id === c.id && pr.images?.[0])?.images?.[0];
          return (
            <a key={c.id} href={`/${vendor.store_slug}?category=${c.slug}`} aria-current={isActive ? "true" : undefined}
              className={`relative h-[110px] w-[110px] shrink-0 overflow-hidden rounded-2xl bg-gradient-to-b from-gray-200 via-gray-300 to-gray-400 ${isActive ? "ring-4 ring-blue-600" : "ring-1 ring-gray-200"}`}>
              {tileImg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={tileImg} alt={c.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center pb-5 text-gray-500" aria-hidden="true">
                  <svg className="h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m5 19 5-5 3 3 3-3 3 3" /></svg>
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/45 to-transparent px-2 pb-1.5 pt-6 text-left text-[13px] font-semibold text-white">{c.name}</span>
            </a>
          );
        })}
      </div>

      {/* ---------- 9. All Products grid ----------
          Real DB products with image, name, price, sale price (when a
          real discount exists) and stock/availability from the
          record. "Order Now" links to the product page's COD form —
          no Add to Cart (D2). Pagination: 12 per page. ---------- */}
      <div id="products" className="mt-4 flex h-[60px] items-center gap-2 rounded-2xl border border-[#e5e7eb] bg-white px-4 shadow-sm sm:gap-3">
        <h2 className="shrink-0 whitespace-nowrap text-[15px] font-semibold text-[#111827] sm:text-base">
          {activeCategory ? activeCategory.name : t.allProductsTitle}
        </h2>
        <label className="ml-auto flex shrink-0 items-center gap-1.5 text-[15px] text-[#374151]">
          {t.sortBy}
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}
            className="w-[112px] rounded-lg border border-[#d1d5db] bg-white px-2.5 py-1.5 text-[15px] font-normal text-gray-900 outline-none focus:border-blue-500 sm:w-auto sm:px-3">
            <option value="default">{t.def}</option>
            <option value="price-asc">{t.lowHigh}</option>
            <option value="price-desc">{t.highLow}</option>
            <option value="newest">{t.newest}</option>
          </select>
        </label>
      </div>
      {unknownCategory && (
        <p className="mt-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          We couldn&apos;t find the category &ldquo;{categorySlug}&rdquo; — showing all products instead.
        </p>
      )}
      {filtered.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
          <p className="font-bold text-gray-900">{t.noProducts}</p>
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
              {t.clearSearch}
            </button>
          )}
          {products.length > 0 && activeCategory && (
            <a
              href={`/${vendor.store_slug}`}
              className="ml-2 mt-4 inline-block rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
              style={{ backgroundColor: NAVY }}
            >
              {t.showAll}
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
                lang={lang}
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

      {/* ---------- Footer (RelaxPro-style, Md 2026-12-12) ----------
          Real data only: address/email/phone shown only when the
          seller set them. Policy items open honest in-page text —
          no dead links. ---------- */}
      </div>
      <footer className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 pb-6 pt-8">
        <p className="text-[19px] font-semibold text-[#111827]">{displayName}</p>
        <div className="mt-3.5 space-y-2 text-[15px] text-[#6b7280]">
          {(vendor.business_address ?? "").trim() && (
            <p className="flex items-start gap-2.5">
              <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.6" /></svg>
              <span>{vendor.business_address}</span>
            </p>
          )}
          {(vendor.email ?? "").trim() && (
            <p className="flex items-center gap-2.5">
              <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
              <a href={`mailto:${vendor.email}`} className="break-all hover:text-gray-900">{vendor.email}</a>
            </p>
          )}
          {(vendor.phone ?? "").trim() && (
            <p className="flex items-center gap-2.5">
              <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>
              <a href={`tel:${vendor.phone}`} className="hover:text-gray-900">{vendor.phone}</a>
            </p>
          )}
        </div>
        <h3 className="mt-7 text-[15px] font-semibold text-[#111827]">{t.shop}</h3>
        <a href={`/${vendor.store_slug}#products`} className="mt-2.5 block text-[15px] text-[#6b7280] hover:text-gray-900">{t.allProducts}</a>
        <h3 className="mt-7 text-[15px] font-semibold text-[#111827]">{t.policies}</h3>
        <div className="mt-3 space-y-3">
          {POLICY_KEYS.map((name, i) => (
            <button key={name} type="button" onClick={() => setPolicy(name)} className="block text-left text-[15px] text-[#6b7280] hover:text-gray-900">{t.policyNames[i]}</button>
          ))}
        </div>
        <div className="mt-8 border-t border-gray-200 pt-5">
          <p className="text-[13px] text-[#6b7280]">© {t.poweredBy} {displayName} | {new Date().getFullYear()}</p>
        </div>
        </div>
      </footer>

      {policy && (
        <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={policy}>
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-extrabold text-gray-900">{policy}</h3>
              <button type="button" onClick={() => setPolicy(null)} aria-label="Close" className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-700">✕</button>
            </div>
            <div className="mt-3 space-y-3 text-sm leading-6 text-gray-600">
              {policy === "About Us" && <p>{displayName} is a store on Love Bazar. Order any product with Cash on Delivery anywhere in Bangladesh — pay when you receive your product.</p>}
              {policy === "Privacy Policy" && <p>Your name, mobile number and delivery address are used only to deliver your order and to let the seller contact you about it. They are not sold to anyone.</p>}
              {policy === "Terms And Conditions" && <p>Orders are Cash on Delivery unless another payment method is shown at checkout. Please check your product in front of the delivery person. Prices and delivery charges are shown before you confirm your order.</p>}
              {policy === "Return And Cancellation Policy" && <p>You can return a product within 7 days if it is damaged, defective, or different from what you ordered. Contact the store through Chat to arrange a return. You may cancel an order before it is shipped by messaging the store.</p>}
            </div>
          </div>
        </div>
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
