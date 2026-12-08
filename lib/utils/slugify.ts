/**
 * Turn a title into a URL slug: lowercase, spaces to hyphens,
 * strip anything that is not a letter, digit or hyphen, collapse
 * repeated hyphens, trim leading/trailing hyphens.
 * "Premium Cotton Panjabi" -> "premium-cotton-panjabi"
 */
export function slugify(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Validate a store/product slug (same rule as the DB CHECK constraint). */
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}
