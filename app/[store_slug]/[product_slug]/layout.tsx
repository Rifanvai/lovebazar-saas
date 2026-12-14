/**
 * Love Bazar SaaS — Product page SEO layout (Module 6, M8).
 *
 * Server component wrapping the client product page
 * (app/[store_slug]/[product_slug]/page.tsx). The page itself is a
 * client component and cannot export generateMetadata, so this layout
 * does it: title / description / canonical / Open Graph / Twitter
 * from the PRODUCT's own SEO fields first (M8, migration 0023),
 * then the published landing page's SEO fields when one exists, then
 * generated defaults — plus a Product JSON-LD script.
 *
 * Reads are small and explicit-column (never buying_cost) via the anon
 * key. The 0023 columns and the reviews aggregate are separate
 * best-effort queries: selecting a column that does not exist yet
 * fails the whole select, so until Md runs 0023 the layout falls
 * back exactly as before. Any miss or error returns minimal generic
 * metadata / children only — this layout never throws and never
 * changes the page's behaviour; it only wraps children.
 */

import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

type RouteParams = { store_slug: string; product_slug: string };

type SeoVendor = { id: string; store_name: string; store_slug: string };
type SeoProduct = {
  id: string;
  title: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[] | null;
  description: string | null;
  /** Seller's SKU (migration 0010, live). */
  sku: string | null;
};
/** M8: product-level SEO fields (migration 0023) — fetched
 * best-effort, never in the main select (see fetchSeoData). */
type SeoProductExtra = {
  brand: string | null;
  short_description: string | null;
  seo_title: string | null;
  meta_description: string | null;
  seo_keywords: string | null;
};
type SeoLp = {
  seo_title: string | null;
  seo_description: string | null;
  og_image: string | null;
};

type SeoData = {
  vendor: SeoVendor;
  product: SeoProduct;
  extra: SeoProductExtra | null;
  lp: SeoLp | null;
  /** Real approved reviews only (anon-readable, migration 0007
   * reviews_public_read) — null when unreadable or empty, so
   * aggregateRating is emitted only from real data, never
   * fabricated. */
  reviewAgg: { average: number; count: number } | null;
};

/** Vendor + product + (when it exists) the published primary landing
 * page's SEO fields. Null on any miss/error. */
async function fetchSeoDataUncached(params: RouteParams): Promise<SeoData | null> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const sb = createClient(url, key);

    const { data: v, error: vErr } = await sb
      .from("public_stores")
      .select("id, store_name, store_slug")
      .eq("store_slug", params.store_slug)
      .eq("is_active", true)
      // M8 (Store Builder V2): no SEO metadata for an unpublished
      // store's products — same two-flag rule as the pages.
      .eq("is_published", true)
      .limit(1)
      .maybeSingle();
    if (vErr || !v) return null;

    const { data: p, error: pErr } = await sb
      .from("products")
      .select(
        "id, title, regular_price, offer_price, stock_quantity, images, description, sku"
      )
      .eq("vendor_id", (v as SeoVendor).id)
      .eq("slug", params.product_slug)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pErr || !p) return null;

    /* M8: the three best-effort reads (product SEO fields, real
     * approved reviews for aggregateRating, landing-page SEO) run
     * in ONE parallel batch — they used to run one after another,
     * and generateMetadata + the layout each ran the whole chain,
     * so a product tap waited on ~10 sequential Supabase round
     * trips before the screen moved (Md, 2026-12-14). cache()
     * below dedupes the two callers into one fetch per request.
     * Each read keeps its old semantics: any failure means
     * "absent", never fabricated data, never a thrown layout. */
    const productId = (p as SeoProduct).id;
    const [extra, reviewAgg, lp] = await Promise.all([
      (async (): Promise<SeoProductExtra | null> => {
        try {
          const { data: extraData, error: extraErr } = await sb
            .from("products")
            .select(
              "brand, short_description, seo_title, meta_description, seo_keywords"
            )
            .eq("id", productId)
            .limit(1)
            .maybeSingle();
          if (!extraErr && extraData) return extraData as SeoProductExtra;
        } catch {
          /* 0023 not run yet — product SEO stays empty. */
        }
        return null;
      })(),
      (async (): Promise<SeoData["reviewAgg"]> => {
        try {
          const { data: rData, error: rErr } = await sb
            .from("reviews")
            .select("rating")
            .eq("product_id", productId)
            .eq("status", "approved")
            .limit(1000);
          if (!rErr && rData && rData.length > 0) {
            const rows = rData as { rating: number }[];
            const sum = rows.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
            return { average: sum / rows.length, count: rows.length };
          }
        } catch {
          /* Reviews unreadable — no aggregateRating. */
        }
        return null;
      })(),
      (async (): Promise<SeoLp | null> => {
        try {
          const { data: lpData, error: lpErr } = await sb
            .from("product_landing_pages")
            .select("seo_title, seo_description, og_image")
            .eq("product_id", productId)
            .eq("status", "published")
            .eq("is_primary", true)
            .maybeSingle();
          if (!lpErr && lpData) return lpData as SeoLp;
        } catch {
          /* Landing-page table missing — SEO falls back to product. */
        }
        return null;
      })(),
    ]);

    return {
      vendor: v as SeoVendor,
      product: p as SeoProduct,
      extra,
      lp,
      reviewAgg,
    };
  } catch {
    return null;
  }
}

/** One SEO fetch per request: generateMetadata and the layout
 * below both need it — without cache() each ran the full query
 * chain and the tap waited for both. Keyed on the two slugs
 * (primitive args, so both callers hit the same entry). */
const fetchSeoDataCached = cache(
  (storeSlug: string, productSlug: string): Promise<SeoData | null> =>
    fetchSeoDataUncached({ store_slug: storeSlug, product_slug: productSlug })
);

function fetchSeoData(params: RouteParams): Promise<SeoData | null> {
  return fetchSeoDataCached(params.store_slug, params.product_slug);
}

/* M8 precedence (documented): product SEO fields > landing-page
 * SEO (where it exists) > generated defaults. The LP fallback is
 * kept exactly as before — it only lost first place to the
 * product's own fields. */
function seoTitle(data: SeoData): string {
  return (
    data.extra?.seo_title?.trim() ||
    data.lp?.seo_title?.trim() ||
    `${data.product.title} | ${data.vendor.store_name}`
  );
}

function seoDescription(data: SeoData): string {
  const fromProduct = (data.product.description ?? "").trim();
  return (
    data.extra?.meta_description?.trim() ||
    data.lp?.seo_description?.trim() ||
    data.extra?.short_description?.trim() ||
    (fromProduct ? fromProduct.slice(0, 160) : "") ||
    `${data.product.title} — order now with cash on delivery.`
  );
}

/** M8: seo_keywords are metadata only — never rendered as visible
 * customer-facing text anywhere. */
function seoKeywords(data: SeoData): string[] | undefined {
  const raw = data.extra?.seo_keywords?.trim();
  if (!raw) return undefined;
  const list = raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function seoImage(data: SeoData): string | undefined {
  return (
    data.lp?.og_image?.trim() ||
    (data.product.images ?? []).filter(Boolean)[0] ||
    undefined
  );
}

export async function generateMetadata({
  params,
}: {
  params: RouteParams;
}): Promise<Metadata> {
  const data = await fetchSeoData(params);
  if (!data) return {};
  const title = seoTitle(data);
  const description = seoDescription(data);
  const keywords = seoKeywords(data);
  const canonical = `${SITE_URL}/${params.store_slug}/${params.product_slug}`;
  const image = seoImage(data);
  return {
    title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      ...(image ? { images: [{ url: image }] } : {}),
    },
    ...(image
      ? {
          twitter: {
            card: "summary_large_image",
            title,
            description,
            images: [image],
          },
        }
      : {}),
  };
}

export default async function ProductLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: RouteParams;
}) {
  const data = await fetchSeoData(params);
  let jsonLd: Record<string, unknown> | null = null;
  if (data) {
    const canonical = `${SITE_URL}/${params.store_slug}/${params.product_slug}`;
    const images = (data.product.images ?? []).filter(Boolean);
    /* M8: description follows the same precedence as the meta
     * description (product SEO > LP SEO > short description >
     * excerpt) — the JSON-LD description must match what search
     * engines see in the meta tags. */
    const description = seoDescription(data);
    /* M8: the product's own brand wins; the store name is the
     * fallback (it was the only brand before M8). */
    const brandName = data.extra?.brand?.trim() || data.vendor.store_name;
    jsonLd = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: data.product.title,
      url: canonical,
      ...(images.length > 0 ? { image: images } : {}),
      ...(description ? { description } : {}),
      ...(data.product.sku?.trim()
        ? { sku: data.product.sku.trim() }
        : {}),
      brand: { "@type": "Brand", name: brandName },
      offers: {
        "@type": "Offer",
        price: data.product.offer_price ?? data.product.regular_price,
        priceCurrency: "BDT",
        availability:
          data.product.stock_quantity > 0
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        url: canonical,
      },
      /* M8: aggregateRating ONLY when real approved reviews exist
       * (reviewAgg from fetchSeoData) — real average + count, never
       * fabricated, never shown for a product with no reviews. */
      ...(data.reviewAgg
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: Number(data.reviewAgg.average.toFixed(1)),
              reviewCount: data.reviewAgg.count,
            },
          }
        : {}),
    };
  }
  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      {children}
    </>
  );
}
