/**
 * Format a BDT amount with the ৳ sign and en-IN digit grouping
 * (the grouping Bangladeshi users expect, e.g. ৳1,25,000).
 * Accepts numbers or numeric strings; falls back to ৳0 on bad input.
 */
export function formatTaka(amount: number | string | null | undefined): string {
  const n = typeof amount === "string" ? Number(amount) : amount ?? 0;
  if (!Number.isFinite(n)) return "৳0";
  return `৳${Math.round(n).toLocaleString("en-IN")}`;
}
