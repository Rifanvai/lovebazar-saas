/**
 * Love Bazar SaaS — Sitemap (Module M9, Store Builder V2).
 *
 * Next.js convention route → /sitemap.xml. Lists REAL URLs only:
 *   - the homepage,
 *   - every published + active store (/{store_slug}),
 *   - every active product of those stores
 *     (/{store_slug}/{product_slug}).
 *
 * Deliberately EXCLUDED: the Daraz-clone sample/demo pages, any
 * dashboard / admin / account / auth route, landing-page builder
 * routes, and products of unpublished or inactive stores (a product
 * is listed only when its vendor_id maps to a store in the
 * published+active list — the anon RLS policy in migration 0015
 * already hides those products, this is defence in depth).
 *
 * Never throws: on any miss/error (Supabase unconfigured, query
 * failure) it returns at least the homepage entry.
 *
 * force-dynamic: store and product lists change as sellers publish,
 * so the sitemap is rendered fresh per request instead of frozen
 * at build time. Safe for the current small store count (Supabase
 * caps each query at 1,000 rows by default).
 */

import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

type StoreRow = {
  id: string;
  store_slug: string;
  created_at: string | null;
};

type ProductRow = {
  vendor_id: string;
  slug: string;
  updated_at: string | null;
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
  ];

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return entries;
    const sb = createClient(url, key);

    const { data: stores, error: storesError } = await sb
      .from("public_stores")
      .select("id, store_slug, created_at")
      .eq("is_active", true)
      .eq("is_published", true);
    if (storesError || !stores) return entries;

    const storeList = stores as StoreRow[];
    const storeById = new Map(storeList.map((s) => [s.id, s]));
    for (const store of storeList) {
      entries.push({
        url: `${SITE_URL}/${store.store_slug}`,
        lastModified: store.created_at
          ? new Date(store.created_at)
          : undefined,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }

    const { data: products, error: productsError } = await sb
      .from("products")
      .select("vendor_id, slug, updated_at")
      .eq("is_active", true);
    if (productsError || !products) return entries;

    for (const product of products as ProductRow[]) {
      // Only products whose store is published + active — a product
      // of an unpublished/inactive store is never listed.
      const store = storeById.get(product.vendor_id);
      if (!store) continue;
      entries.push({
        url: `${SITE_URL}/${store.store_slug}/${product.slug}`,
        lastModified: product.updated_at
          ? new Date(product.updated_at)
          : undefined,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  } catch {
    /* Never throw — return whatever was collected (homepage at
       minimum). */
  }

  return entries;
}
