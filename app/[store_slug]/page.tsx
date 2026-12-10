"use client";

/**
 * Love Bazar SaaS — Part 4: Vendor Mini-Storefront
 * Route: app/[store_slug]/page.tsx
 *
 * Public catalog page for one vendor: store header, live search and a
 * product grid. Every card links to the product landing page built in
 * Part 3: /[store_slug]/[product_slug].
 */

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

// Base URL used for product links. Set NEXT_PUBLIC_SITE_URL to the real
// domain in production.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://platform.com";

/* ------------------------------------------------------------------ */
/* Types (match the Part 1 schema exactly)                             */
/* ------------------------------------------------------------------ */

type Vendor = {
  id: string;
  store_name: string | null;
  store_slug: string;
  logo_url: string | null;
  theme_settings: unknown;
  is_active: boolean;
};

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[];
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

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function VendorStorefrontPage() {
  const params = useParams();
  const storeSlug = typeof params?.store_slug === "string" ? params.store_slug : "";

  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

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
          .select("id,store_name,store_slug,logo_url,theme_settings,is_active")
          .eq("store_slug", storeSlug)
          .eq("is_active", true)
          .single();
        if (cancelled) return;
        if (vErr || !v) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const vendorRow = v as Vendor;
        setVendor(vendorRow);
        const { data: p, error: pErr } = await supabase
          .from("products")
          .select("id,title,slug,regular_price,offer_price,stock_quantity,images")
          .eq("vendor_id", vendorRow.id)
          .eq("is_active", true)
          .order("created_at", { ascending: false });
        if (cancelled) return;
        if (pErr) throw pErr;
        setProducts((p ?? []) as ProductRow[]);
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

  // Live search: filter this vendor's products by title as the customer types.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.title.toLowerCase().includes(q));
  }, [products, query]);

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
          <h1 className="text-xl font-bold text-gray-900">Store not found</h1>
          <p className="mt-2 text-sm text-gray-600">
            This store does not exist or is no longer active. Check the link and try again.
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

  // Store Customize theme (vendors.theme_settings, migration 0006).
  // Anything missing falls back to the Daraz-orange defaults.
  const theme = (vendor.theme_settings ?? {}) as {
    primaryColor?: string;
    slogan?: string;
    about?: string;
    announcementEnabled?: boolean;
    announcementText?: string;
    banners?: Array<{ image?: string; headline?: string; subtext?: string; buttonText?: string }>;
  };
  const primary =
    typeof theme.primaryColor === "string" && /^#[0-9a-fA-F]{6}$/.test(theme.primaryColor)
      ? theme.primaryColor
      : "#F85606";
  const heroBanner = (theme.banners ?? []).find((b) => b?.image);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      {/* ---------- Announcement bar (from Store Customize) ---------- */}
      {theme.announcementEnabled && theme.announcementText && (
        <p className="mb-4 rounded-full px-4 py-2 text-center text-[13px] font-bold text-white" style={{ backgroundColor: primary }}>
          {theme.announcementText}
        </p>
      )}

      {/* ---------- Store Header ---------- */}
      <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        {vendor.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={vendor.logo_url}
            alt={vendor.store_name ?? "Store logo"}
            className="h-16 w-16 rounded-2xl object-cover"
          />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl text-2xl font-extrabold text-white" style={{ backgroundColor: primary }}>
            {(vendor.store_name ?? "S").trim().charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-gray-900">
            {vendor.store_name ?? vendor.store_slug}
          </h1>
          {theme.slogan && <p className="mt-0.5 truncate text-sm text-gray-500">{theme.slogan}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              Verified Store
            </span>
            <span>{products.length} products</span>
          </p>
        </div>
      </header>

      {/* ---------- Hero banner (from Store Customize) ---------- */}
      {heroBanner && (
        <div className="relative mt-5 overflow-hidden rounded-2xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroBanner.image} alt={heroBanner.headline ?? "Store banner"} className="aspect-[16/6] w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute inset-x-4 bottom-4">
            {heroBanner.headline && <p className="text-lg font-extrabold text-white sm:text-2xl">{heroBanner.headline}</p>}
            {heroBanner.subtext && <p className="mt-1 text-sm text-white/85">{heroBanner.subtext}</p>}
            {heroBanner.buttonText && (
              <span className="mt-2 inline-block rounded-full px-4 py-2 text-sm font-bold text-white" style={{ backgroundColor: primary }}>
                {heroBanner.buttonText}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ---------- Live Search ---------- */}
      <div className="mt-5">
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
            placeholder={`Search in ${vendor.store_name ?? "this store"}…`}
            className="w-full rounded-full border border-gray-300 bg-white py-3 pl-11 pr-4 text-sm shadow-sm outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
          />
        </label>
      </div>

      {/* ---------- Product Grid ---------- */}
      {filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
          <p className="font-bold text-gray-900">No products found</p>
          <p className="mt-1 text-sm text-gray-600">
            {products.length === 0
              ? "This store has no products listed yet."
              : `Nothing matches "${query}". Try a different search.`}
          </p>
          {products.length > 0 && query.trim() !== "" && (
            <button
              onClick={() => setQuery("")}
              className="mt-4 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {filtered.map((p) => {
            const productLink = `${SITE_URL}/${vendor.store_slug}/${p.slug}`;
            const img = p.images?.[0];
            const outOfStock = p.stock_quantity <= 0;
            return (
              <article
                key={p.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm"
              >
                <a href={productLink} className="block">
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
                </a>
                <div className="flex flex-1 flex-col p-3">
                  <a href={productLink}>
                    <h2 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-gray-900">
                      {p.title}
                    </h2>
                  </a>
                  <p className="mt-1.5 text-sm">
                    {p.offer_price ? (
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
                  <a
                    href={productLink}
                    className={`mt-3 rounded-full px-4 py-2.5 text-center text-sm font-bold text-white ${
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
          })}
        </div>
      )}

      <p className="mt-8 text-center text-xs text-gray-400">
        Powered by Love Bazar · Cash on Delivery available
      </p>
    </main>
  );
}
