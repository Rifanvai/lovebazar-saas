/**
 * Love Bazar SaaS — Store page SEO layout (Module M9, Store Builder V2).
 *
 * Server component wrapping the client storefront
 * (app/[store_slug]/page.tsx). The page itself is a client component
 * and cannot export generateMetadata, so this layout does it: title /
 * description / canonical / Open Graph / Twitter from the store's
 * theme_settings SEO fields (seoTitle, seoDescription, shareImage,
 * brandDescription) with a store-name fallback — plus a Store
 * JSON-LD script.
 *
 * Follows the EXACT pattern of
 * app/[store_slug]/[product_slug]/layout.tsx (Module 6): the same
 * inline anon-key Supabase client, the same explicit-column reads,
 * the same never-throw behaviour — any miss or error returns {}
 * (no metadata) and renders children only.
 *
 * M8 two-flag rule: only a published AND active store gets metadata
 * or JSON-LD. An unpublished / paused / missing store gets {} — no
 * metadata leak, and the same generic "Store not available" the
 * storefront shows. (The public_stores view in migration 0015
 * already filters both flags; the explicit .eq() calls below are
 * defence in depth, matching the product layout.)
 *
 * The storefront's existing JS meta useEffect in page.tsx stays as
 * a FALLBACK ONLY — it is not removed, and it is not the mechanism.
 * No WhatsApp anywhere. Server-only change; mobile-first layout
 * is unaffected.
 */

import type { Metadata, Viewport } from "next";
import { cache, type ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";

/** Store top white like reference (Md 2026-12-12): no orange browser bar. */
export const viewport: Viewport = { themeColor: "#ffffff" };

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

type RouteParams = { store_slug: string };

type SeoStore = {
  id: string;
  store_name: string;
  store_slug: string;
  logo_url: string | null;
  /** theme_settings JSONB — carries seoTitle, seoDescription,
   * shareImage and brandDescription (no description column exists
   * on vendors / public_stores). */
  theme_settings: unknown;
};

/** Published + active store for this slug, or null on any
 * miss/error. Never throws. */
async function fetchSeoStoreUncached(params: RouteParams): Promise<SeoStore | null> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const sb = createClient(url, key);

    const { data, error } = await sb
      .from("public_stores")
      .select("id, store_name, store_slug, logo_url, theme_settings")
      .eq("store_slug", params.store_slug)
      .eq("is_active", true)
      // M8 (Store Builder V2): no SEO metadata for an unpublished
      // store — same two-flag rule as the storefront itself.
      .eq("is_published", true)
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return data as SeoStore;
  } catch {
    return null;
  }
}

/** One store fetch per request — generateMetadata and the layout
 * both need it, and this layout also wraps every product page, so
 * the duplicate query sat on the product-tap path too
 * (Md, 2026-12-14). */
const fetchSeoStoreCached = cache(
  (storeSlug: string): Promise<SeoStore | null> =>
    fetchSeoStoreUncached({ store_slug: storeSlug })
);

function fetchSeoStore(params: RouteParams): Promise<SeoStore | null> {
  return fetchSeoStoreCached(params.store_slug);
}

/** One trimmed string field out of theme_settings, "" when absent
 * or not a string. Never throws on malformed JSONB. */
function themeString(raw: unknown, key: string): string {
  if (!raw || typeof raw !== "object") return "";
  const value = (raw as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : "";
}

function seoTitle(store: SeoStore): string {
  return (
    themeString(store.theme_settings, "seoTitle") ||
    `${store.store_name} | Love Bazar`
  );
}

function seoDescription(store: SeoStore): string {
  const fromSettings = themeString(store.theme_settings, "seoDescription");
  if (fromSettings) return fromSettings;
  const brand = themeString(store.theme_settings, "brandDescription");
  if (brand) return brand.slice(0, 160);
  return `${store.store_name} — shop online with cash on delivery on Love Bazar.`;
}

function seoImage(store: SeoStore): string | undefined {
  return (
    themeString(store.theme_settings, "shareImage") ||
    (store.logo_url ?? "").trim() ||
    undefined
  );
}

export async function generateMetadata({
  params,
}: {
  params: RouteParams;
}): Promise<Metadata> {
  const store = await fetchSeoStore(params);
  if (!store) return {};
  const title = seoTitle(store);
  const description = seoDescription(store);
  const canonical = `${SITE_URL}/${params.store_slug}`;
  const image = seoImage(store);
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
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: RouteParams;
}) {
  const store = await fetchSeoStore(params);
  let jsonLd: Record<string, unknown> | null = null;
  if (store) {
    const canonical = `${SITE_URL}/${params.store_slug}`;
    const image = seoImage(store);
    const description = seoDescription(store);
    jsonLd = {
      "@context": "https://schema.org",
      "@type": "Store",
      name: store.store_name,
      url: canonical,
      ...(image ? { logo: image } : {}),
      ...(description ? { description } : {}),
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
