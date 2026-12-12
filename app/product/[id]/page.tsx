import { notFound } from "next/navigation";

/**
 * Demo/sample product pages were removed on Md's order (2026-12-12):
 * the 12 hard-coded samples are gone from the homepage, and their
 * demo pages — fake ratings, fake sold counts, a fake cart and
 * checkout, and a placeholder seller number — must not remain
 * reachable. Only real seller products are visible on Love Bazar.
 *
 * The file stays because snapshot push cannot delete files; it
 * renders 404 for every id.
 */
export default function DemoProductPage() {
  notFound();
}
