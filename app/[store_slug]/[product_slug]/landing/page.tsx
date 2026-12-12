/**
 * Landing-page URL for a product: /[store_slug]/[product_slug]/landing
 *
 * Defect fix (2026-12-12): the landing page is a separate shareable
 * link for ads; it must not replace the standard product page at
 * /[store_slug]/[product_slug]. Same component — it renders LP mode
 * only on this route (see isLandingRoute in ../page.tsx). When no
 * published landing page exists, this falls back to the standard
 * product page rendering.
 */
export { default } from "../page";
