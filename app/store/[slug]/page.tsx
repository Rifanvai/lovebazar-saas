import { notFound } from "next/navigation";

/**
 * The fake demo store ("Gadget Zone BD" — invented rating,
 * followers and sample products) was removed on Md's order
 * (2026-12-12), together with the homepage demo samples and their
 * demo product pages. Real stores live at /[store_slug]; only real
 * seller products are visible on Love Bazar.
 *
 * The file stays because snapshot push cannot delete files; it
 * renders 404 for every slug.
 */
export default function DemoStorePage() {
  notFound();
}
