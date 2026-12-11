/**
 * Love Bazar SaaS — Product page SEO layout (Module 6).
 *
 * Server component wrapping the client product page
 * (app/[store_slug]/[product_slug]/page.tsx). The page itself is a
 * client component and cannot export generateMetadata, so this layout
 * does it: title / description / canonical / Open Graph / Twitter
 * from the published landing page's SEO fields when one exists, with
 * a product fallback — plus a Product JSON-LD script.
 *
 * Reads are small and explicit-column (never buying_cost) via the anon
 * key. Any miss or error returns minimal generic metadata / children
 * only — this layout never throws and never changes the page's
 * behaviour; it only wraps children.
 */

import type { Metadata } from "next";
import type { ReactNode } from "react";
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
};
type SeoLp = {
  seo_title: string | null;
  seo_description: string | null;
  og_image: string | null;
};

type SeoData = { vendor: SeoVendor; product: SeoProduct; lp: SeoLp | null };

/** Vendor + product + (when it exists) the published primary landing
 * page's SEO fields. Null on any miss/error. */
async function fetchSeoData(params: RouteParams): Promise<SeoData | null> {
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
      .single();
    if (vErr || !v) return null;

    const { data: p, error: pErr } = await sb
      .from("products")
      .select(
        "id, title, regular_price, offer_price, stock_quantity, images, description"
      )
      .eq("vendor_id", (v as SeoVendor).id)
      .eq("slug", params.product_slug)
      .eq("is_active", true)
      .single();
    if (pErr || !p) return null;

    let lp: SeoLp | null = null;
    try {
      const { data: lpData, error: lpErr } = await sb
        .from("product_landing_pages")
        .select("seo_title, seo_description, og_image")
        .eq("product_id", (p as SeoProduct).id)
        .eq("status", "published")
        .eq("is_primary", true)
        .maybeSingle();
      if (!lpErr && lpData) lp = lpData as SeoLp;
    } catch {
      /* Landing-page table missing (migration 0013 not run yet) —
         SEO falls back to the product. */
    }

    return { vendor: v as SeoVendor, product: p as SeoProduct, lp };
  } catch {
    return null;
  }
}

function seoTitle(data: SeoData): string {
  return (
    data.lp?.seo_title?.trim() ||
    `${data.product.title} | ${data.vendor.store_name}`
  );
}

function seoDescription(data: SeoData): string {
  const fromProduct = (data.product.description ?? "").trim();
  return (
    data.lp?.seo_description?.trim() ||
    (fromProduct ? fromProduct.slice(0, 160) : "") ||
    `${data.product.title} — order now with cash on delivery.`
  );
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
  const canonical = `${SITE_URL}/${params.store_slug}/${params.product_slug}`;
  const image = seoImage(data);
  return {
    title,
    description,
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
    const image = (data.product.images ?? []).filter(Boolean)[0];
    const description = (data.product.description ?? "").trim();
    jsonLd = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: data.product.title,
      ...(image ? { image } : {}),
      ...(description ? { description } : {}),
      brand: { "@type": "Brand", name: data.vendor.store_name },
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
