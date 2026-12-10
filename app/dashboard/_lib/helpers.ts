/**
 * Love Bazar Seller Dashboard — small pure helpers shared by all route pages.
 * No React, no Supabase here — safe to import anywhere.
 */

export function formatBdt(n: number): string {
  return `৳${Math.round(n).toLocaleString("en-IN")}`;
}

export function timeAgo(minutes: number): string {
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

/** "2026-12-10T08:15:00Z" -> "10 Dec, 2026". Falls back to the raw string. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Minutes between now and an ISO timestamp (0 for future/invalid dates). */
export function minutesSince(iso: string): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.round((Date.now() - t) / 60000));
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

/** Pleasant cash-register chime, synthesized with Web Audio (no audio file needed). */
export function playChime(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const notes: Array<[number, number]> = [
      [1318.5, 0],
      [1568, 0.09],
      [2093, 0.18],
    ];
    notes.forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.5);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* audio not available — ignore */
  }
}

export function qrUrl(data: string, size = 220): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(data)}`;
}

/* ------------------------------------------------------------------ */
/* Money — COD / product amounts (single source of truth).             */
/*                                                                     */
/* The order API stores total_amount = unitPrice × quantity +          */
/* deliveryCharge, i.e. total_amount ALREADY INCLUDES the delivery     */
/* charge (see app/api/orders/create/route.ts). So the amount the      */
/* courier collects (COD) is total_amount itself — NEVER               */
/* total_amount + delivery_charge, which would overcharge the          */
/* customer by ৳60/৳120. Every page must use codAmount() here.        */
/* ------------------------------------------------------------------ */

/** Minimal shape any order-like row satisfies (avoids a types import). */
export type OrderMoney = { total_amount: number; delivery_charge: number };

/** Cash on delivery to collect = total_amount (delivery already included). */
export function codAmount(order: OrderMoney): number {
  return Number(order.total_amount ?? 0);
}

/** Product-only amount (excl. delivery) = total_amount − delivery_charge. */
export function productAmount(order: OrderMoney): number {
  return Math.max(0, Number(order.total_amount ?? 0) - Number(order.delivery_charge ?? 0));
}

/** Sum of product-only amounts over the given orders (excl. delivery). */
export function productRevenue(orders: OrderMoney[]): number {
  return orders.reduce((s, o) => s + productAmount(o), 0);
}

/* ------------------------------------------------------------------ */
/* Phones — normalize before comparing. A customer typed as           */
/* "01712-345678", "+8801712345678" or "01712 345678" is the same      */
/* person; comparing raw strings splits one buyer into several.        */
/* ------------------------------------------------------------------ */

/** Digits only, e.g. "01712-345678" -> "01712345678".
 *  A Bangladeshi number written with the country code ("+8801712…")
 *  normalises to the same local form ("01712…") so one buyer is never
 *  split into two by how they typed the number. */
export function normalizePhone(phone: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.replace(/^880(\d{10})$/, "0$1");
}

/**
 * Phones (normalized digits) with 2+ orders that count as repeat buying.
 * Cancelled/returned orders do NOT count — a customer whose orders were
 * all cancelled is not a repeat buyer. Test orders never count either.
 */
export function deriveVipPhones(
  orders: Array<{ customer_phone: string; order_status: string; is_test?: boolean }>
): Set<string> {
  const counts = new Map<string, number>();
  for (const o of orders) {
    if (o.is_test) continue;
    if (o.order_status === "cancelled" || o.order_status === "returned") continue;
    const digits = normalizePhone(o.customer_phone);
    if (!digits) continue;
    counts.set(digits, (counts.get(digits) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([phone]) => phone));
}

/* ------------------------------------------------------------------ */
/* Code 39 barcode — a REAL scannable barcode, not decorative bars.    */
/* Shared by the Orders page and the provider's printInvoice so both   */
/* print the same barcode. Each character is 9 elements (5 bars, 4     */
/* spaces, alternating, starting and ending with a bar); exactly 3 of  */
/* the 9 are wide. Only digits 0–9 plus the start/stop '*' are needed  */
/* here because order_number is numeric (see _lib/types.ts). If the    */
/* data ever contains a character Code 39 cannot encode, code39Svg     */
/* returns null and the caller must show the number in large type      */
/* instead — never a fake barcode.                                     */
/* ------------------------------------------------------------------ */

const CODE39_PATTERNS: Record<string, string> = {
  "0": "nnnwwnwnn",
  "1": "wnnwnnnnw",
  "2": "nnwwnnnnw",
  "3": "wnwwnnnnn",
  "4": "nnnwwnnnw",
  "5": "wnnwwnnnn",
  "6": "nnwwwnnnn",
  "7": "nnnwnnwnw",
  "8": "wnnwnnwnn",
  "9": "nnwwnnwnn",
  "*": "nwnnwnwnn",
};

/** Scannable Code 39 SVG (with start/stop '*' and human-readable text
 * below the bars), or null when the data cannot be encoded. */
export function code39Svg(data: string): string | null {
  if (!/^[0-9]+$/.test(data)) return null;
  const narrow = 2;
  const wide = 5;
  const gap = 2; // narrow inter-character gap
  const barHeight = 48;
  const textHeight = 18;
  const encoded = `*${data}*`;
  let x = 0;
  const rects: string[] = [];
  for (const ch of encoded) {
    const pattern = CODE39_PATTERNS[ch];
    for (let i = 0; i < 9; i++) {
      const w = pattern[i] === "w" ? wide : narrow;
      if (i % 2 === 0) {
        // Even positions are bars; odd positions are spaces.
        rects.push(
          `<rect x="${x}" y="0" width="${w}" height="${barHeight}" fill="#111"/>`
        );
      }
      x += w;
    }
    x += gap;
  }
  const width = x - gap;
  const height = barHeight + textHeight;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" role="img" aria-label="Barcode for order ${data}">` +
    rects.join("") +
    `<text x="${width / 2}" y="${barHeight + 14}" text-anchor="middle" ` +
    `font-family="Arial,sans-serif" font-size="13">#LB-${data}</text></svg>`
  );
}
