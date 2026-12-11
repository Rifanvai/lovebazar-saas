/**
 * Love Bazar SaaS — Robots (Module M9, Store Builder V2).
 *
 * Next.js convention route → /robots.txt. Allows all crawlers and
 * points them at the sitemap. The sitemap itself lists real
 * published stores and products only, so allowing all crawlers
 * cannot leak unpublished stores, drafts, dashboard or admin
 * routes (those are simply never listed).
 */

import type { MetadataRoute } from "next";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
