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
/* customer by ৳60/৳130. Every page must use codAmount() here.        */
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

/* ------------------------------------------------------------------ */
/* M0 (Dashboard upgrade) — "sold" revenue set (Md decision D12).      */
/*                                                                     */
/* ONE shared definition used by the Dashboard overview AND the        */
/* Analytics page, so the two pages can never disagree on revenue     */
/* again. RULE: an order counts as "sold" when it can still become     */
/* delivered — i.e. its status is NOT one of the five below.           */
/* Cancelled / returned / refunded / failed-delivery /                 */
/* return-requested orders never count, and test orders never count    */
/* either (defensive: realOrders already excludes them, but a caller   */
/* passing raw rows must not leak test revenue into a KPI).            */
/* Revenue is PRODUCT revenue only: total_amount − delivery_charge     */
/* (see productAmount above) — the courier's delivery charge is not    */
/* the seller's revenue.                                               */
/* ------------------------------------------------------------------ */

/** Order statuses that are NOT sold (D12). Every other status counts. */
export const SOLD_EXCLUDED_STATUSES = [
  "pending",
  "cancelled",
  "returned",
  "refunded",
  "failed_delivery",
  "return_requested",
] as const;

/** Minimal shape a "sold" check needs (status + test flag). */
export type SoldOrderLike = {
  order_status: string;
  is_test?: boolean;
};

/** True when the order can still become delivered (see D12 above). */
export function isSoldOrder(order: SoldOrderLike): boolean {
  if (order.is_test) return false;
  return !(SOLD_EXCLUDED_STATUSES as readonly string[]).includes(order.order_status);
}

/** Only the sold orders, in the same order. Returns a new array. */
export function soldOrders<T extends SoldOrderLike>(orders: readonly T[]): T[] {
  return orders.filter(isSoldOrder);
}

/** Product revenue (total_amount − delivery_charge) from sold orders
 * only. Test orders and the five excluded statuses contribute ৳0. */
export function soldRevenue(
  orders: readonly (OrderMoney & SoldOrderLike)[]
): number {
  return soldOrders(orders).reduce((s, o) => s + productAmount(o), 0);
}

/* ------------------------------------------------------------------ */
/* M6 (§10) — "Products with no recent sales": the ONE insight the     */
/* audit named as missing and cheap. Active products only; a product   */
/* counts as having recent sales when it has a SOLD order (D12 set)   */
/* in the last `windowDays` days. Two honest groups, never merged:     */
/*  - "no-sales": listed 30+ days ago (or with an old last sale) and   */
/*    nothing sold in the window — needs attention.                    */
/*  - "new": never sold AND listed less than 30 days ago — it has not  */
/*    had time to sell yet, so it is NOT a problem.                    */
/* Draft (inactive) products are excluded — they cannot sell. An      */
/* order is attributed to a product by product_id, falling back to     */
/* the product title only when the order has no product_id (the same   */
/* fallback the Top Sellers ranking on the Dashboard uses).            */
/* Returns the full sorted list (no-sales first: never-sold, then      */
/* oldest last sale; then new: listed longest ago first) — the page    */
/* slices the first 5.                                                 */
/* ------------------------------------------------------------------ */

/** Minimal shape the no-recent-sales check needs from a product. */
export type NoRecentSalesProductLike = {
  id: string;
  title: string;
  images?: string[];
  is_active: boolean;
  created_at: string;
};

/** Minimal shape the check needs from a sold order. */
export type NoRecentSalesOrderLike = SoldOrderLike & {
  product_id?: string | null;
  product_title: string;
  created_at: string;
};

export type NoRecentSalesRow = {
  productId: string;
  title: string;
  img: string;
  kind: "no-sales" | "new";
  /** ISO of the product's last SOLD order, or null when never sold. */
  lastSoldAt: string | null;
  /** Whole days since the product was listed, or null when its
   *  created_at is missing/invalid. */
  daysListed: number | null;
};

export function noRecentSalesProducts(
  products: readonly NoRecentSalesProductLike[],
  sold: readonly NoRecentSalesOrderLike[],
  now: Date = new Date(),
  windowDays = 30
): NoRecentSalesRow[] {
  const cutoff = now.getTime() - windowDays * 24 * 60 * 60 * 1000;
  /* Last sold order per product, keyed by product id; orders with no
   * product_id fall back to the title key (same as Top Sellers). */
  const lastSoldById = new Map<string, number>();
  const lastSoldByTitle = new Map<string, number>();
  for (const o of sold) {
    const t = new Date(o.created_at).getTime();
    if (Number.isNaN(t)) continue;
    if (o.product_id) {
      const prev = lastSoldById.get(o.product_id);
      if (prev === undefined || t > prev) lastSoldById.set(o.product_id, t);
    } else {
      const prev = lastSoldByTitle.get(o.product_title);
      if (prev === undefined || t > prev) lastSoldByTitle.set(o.product_title, t);
    }
  }
  const rows: NoRecentSalesRow[] = [];
  for (const p of products) {
    if (!p.is_active) continue;
    const lastSoldMs =
      lastSoldById.get(p.id) ?? lastSoldByTitle.get(p.title);
    if (lastSoldMs !== undefined && lastSoldMs >= cutoff) continue; // sold recently — fine
    const createdMs = new Date(p.created_at).getTime();
    const daysListed = Number.isNaN(createdMs)
      ? null
      : Math.max(0, Math.floor((now.getTime() - createdMs) / (24 * 60 * 60 * 1000)));
    const neverSold = lastSoldMs === undefined;
    /* "New" only when never sold AND listed less than the window —
     * a product with an old sale is "no-sales" whatever its age. */
    const kind: NoRecentSalesRow["kind"] =
      neverSold && (daysListed === null || daysListed < windowDays) ? "new" : "no-sales";
    rows.push({
      productId: p.id,
      title: p.title,
      img: p.images?.[0] ?? "",
      kind,
      lastSoldAt: neverSold ? null : new Date(lastSoldMs as number).toISOString(),
      daysListed,
    });
  }
  rows.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "no-sales" ? -1 : 1;
    if (a.kind === "no-sales") {
      /* Never sold first, then oldest last sale first. */
      if (a.lastSoldAt === null && b.lastSoldAt !== null) return -1;
      if (a.lastSoldAt !== null && b.lastSoldAt === null) return 1;
      if (a.lastSoldAt === null && b.lastSoldAt === null) return 0;
      return (a.lastSoldAt as string).localeCompare(b.lastSoldAt as string);
    }
    /* New: listed longest ago first (closest to leaving "new"). */
    return (b.daysListed ?? 0) - (a.daysListed ?? 0);
  });
  return rows;
}

/* ------------------------------------------------------------------ */
/* M0 (Dashboard upgrade) — order-status summary cards (Md decision    */
/* D6: 6 cards, not the prompt's 4 — the 4-card scheme leaves          */
/* failed_delivery, return_requested, returned and refunded homeless,  */
/* see audit C6). The platform has exactly 11 statuses                */
/* (types.ts OrderStatus); every one lands in exactly one card below.  */
/*                                                                     */
/* `ordersFilter` is the EXACT existing Orders-page `?filter=` value   */
/* the card's link must use (orders/page.tsx TABS + parseFilterParam).  */
/* It is null where NO exact tab exists — do NOT invent one:           */
/* - Pending: no tab shows pending orders alone. 'pending' maps to     */
/*   'locked' in parseFilterParam, but the locked tab shows EVERY      */
/*   locked order (any status), not only pending ones.                 */
/* - Processing: no single tab covers confirmed + processing +         */
/*   ready_to_ship + shipped; each has its own tab. M4 must decide    */
/*   the link (e.g. link to 'all', or to the most representative tab). */
/* The other four cards map exactly: Completed -> 'delivered',         */
/* Cancelled -> 'cancelled', Return / Refund -> 'returns' (matchesTab  */
/* covers return_requested + returned + refunded), Failed Delivery ->  */
/* 'failed_delivery'.                                                   */
/* ------------------------------------------------------------------ */

export type OrderStatusCardId =
  | "pending"
  | "processing"
  | "completed"
  | "cancelled"
  | "returns"
  | "failed_delivery";

export type OrderStatusCard = {
  id: OrderStatusCardId;
  label: string;
  /** The order statuses counted in this card (exactly one card per status). */
  statuses: string[];
  /** Exact Orders-page ?filter= value, or null when no exact tab exists. */
  ordersFilter: string | null;
  /** Why ordersFilter is what it is (read before changing a link). */
  filterNote: string;
};

export const ORDER_STATUS_CARDS: OrderStatusCard[] = [
  {
    id: "pending",
    label: "Pending",
    statuses: ["pending"],
    ordersFilter: null,
    filterNote:
      "No exact tab: 'pending' maps to 'locked' (parseFilterParam) and the locked tab shows every locked order, not only pending ones.",
  },
  {
    id: "processing",
    label: "Processing",
    statuses: ["confirmed", "processing", "ready_to_ship", "shipped"],
    ordersFilter: null,
    filterNote:
      "No single tab covers all four statuses; per-status tabs are 'confirmed', 'processing', 'ready_to_ship', 'shipped'.",
  },
  {
    id: "completed",
    label: "Completed",
    statuses: ["delivered"],
    ordersFilter: "delivered",
    filterNote: "Exact tab: 'delivered'.",
  },
  {
    id: "cancelled",
    label: "Cancelled",
    statuses: ["cancelled"],
    ordersFilter: "cancelled",
    filterNote: "Exact tab: 'cancelled'.",
  },
  {
    id: "returns",
    label: "Return / Refund",
    statuses: ["return_requested", "returned", "refunded"],
    ordersFilter: "returns",
    filterNote:
      "Exact tab: 'returns' (matchesTab covers all three statuses).",
  },
  {
    id: "failed_delivery",
    label: "Failed Delivery",
    statuses: ["failed_delivery"],
    ordersFilter: "failed_delivery",
    filterNote: "Exact tab: 'failed_delivery'.",
  },
];

/** The summary card an order status belongs to, or null for an unknown status. */
export function orderStatusCard(status: string): OrderStatusCard | null {
  return ORDER_STATUS_CARDS.find((c) => c.statuses.includes(status)) ?? null;
}

/* ------------------------------------------------------------------ */
/* M0 (Dashboard upgrade) — customer buckets (Md decision D4,          */
/* option b: unlocked-known separately + an "unknown" bucket).          */
/*                                                                     */
/* Mirrors the Customers page's groupCustomers                         */
/* (app/dashboard/customers/page.tsx) EXACTLY, except for the          */
/* no-phone overcount it fixes: groupCustomers keys a locked order     */
/* (empty phone) as `no-phone-${order.id}`, so one buyer with 2 locked */
/* orders counts as 2 customers and 1 locked + 1 unlocked order counts */
/* as 2 rows. Here, orders with an empty phone are NOT customers at    */
/* all — they go into unknownOrderCount, one per ORDER (a locked buyer */
/* is unknowable until unlock, so 2 locked orders = 2 unknown orders, */
/* never 2 known customers).                                           */
/*                                                                     */
/* Status filtering matches groupCustomers: grouping itself excludes   */
/* NO status — a buyer whose only order was cancelled still appears    */
/* as a customer there (only the VIP / spend math excludes             */
/* cancelled/returned/test). Callers must pass realOrders (test-free), */
/* exactly as the Customers page does.                                 */
/*                                                                     */
/* FIRST-ORDER GROWTH: a known customer is "acquired" in a period      */
/* when their FIRST order (earliest created_at among their orders)     */
/* falls inside it. A repeat buyer is never acquired twice, and a      */
/* locked (unknown) buyer is never acquired — their first order is     */
/* invisible until unlock, so counting them would fabricate growth.    */
/* ------------------------------------------------------------------ */

export type CustomerBuckets = {
  /** Unique known customers (distinct normalized phones, non-empty). */
  knownCount: number;
  /** The normalized phones themselves (sorted, for display / debugging). */
  knownPhones: string[];
  /** Orders with an empty phone (locked orders) — unknown buyers. */
  unknownOrderCount: number;
};

/** Minimal shape a customer-bucket check needs. */
export type CustomerOrderLike = {
  customer_phone: string;
  created_at: string;
  is_test?: boolean;
};

/** Split orders into known customers vs unknown (locked) orders. */
export function splitCustomers(
  orders: readonly CustomerOrderLike[]
): CustomerBuckets {
  const phones = new Set<string>();
  let unknownOrderCount = 0;
  for (const o of orders) {
    if (o.is_test) continue;
    const digits = normalizePhone(o.customer_phone);
    if (!digits) {
      unknownOrderCount += 1;
    } else {
      phones.add(digits);
    }
  }
  return {
    knownCount: phones.size,
    knownPhones: [...phones].sort(),
    unknownOrderCount,
  };
}

/** Earliest created_at per known phone (normalized). Test orders and
 * empty-phone orders are skipped; a phone's first order is the
 * earliest non-test order carrying that phone. */
export function firstOrderAtByPhone(
  orders: readonly CustomerOrderLike[]
): Map<string, string> {
  const first = new Map<string, string>();
  for (const o of orders) {
    if (o.is_test) continue;
    const digits = normalizePhone(o.customer_phone);
    if (!digits) continue;
    const prev = first.get(digits);
    if (!prev || o.created_at < prev) first.set(digits, o.created_at);
  }
  return first;
}

/** Known customers whose FIRST order falls in [start, end).
 * `start`/`end` are Dates or ISO strings; the range is half-open, so
 * a customer acquired exactly at `end` belongs to the next period. */
export function customersAcquiredInPeriod(
  orders: readonly CustomerOrderLike[],
  start: Date | string,
  end: Date | string
): number {
  const startIso = start instanceof Date ? start.toISOString() : start;
  const endIso = end instanceof Date ? end.toISOString() : end;
  let n = 0;
  for (const [, firstAt] of firstOrderAtByPhone(orders)) {
    if (firstAt >= startIso && firstAt < endIso) n += 1;
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* M0 (Dashboard upgrade) — previous-period math (Md decision D5).     */
/*                                                                     */
/* KPIs compare THIS month vs LAST month; the chart compares the        */
/* selected range vs the immediately prior EQUAL-LENGTH range. All     */
/* ranges are half-open [start, end): an order at exactly `end`        */
/* belongs to the next period, so no order is ever counted twice.      */
/* Dates are LOCAL calendar dates (the dashboard runs in the vendor's  */
/* browser) — "today" is the vendor's local calendar day, and a month  */
/* is the local calendar month.                                        */
/*                                                                     */
/* growthPct NEVER fabricates a percentage: when the previous period   */
/* is 0 it returns null and the caller shows "—" (both 0) or "New"    */
/* (current > 0). Otherwise the change is rounded to 1 decimal place,  */
/* sign included (negative = decline).                                 */
/* ------------------------------------------------------------------ */

/** Percentage change from `previous` to `current`, 1 decimal place.
 * Null when previous is 0 — never divide by zero, never invent a %. */
export function growthPct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export type DateRange = { start: Date; end: Date };

/** This calendar month vs last calendar month, ending at `now`.
 * current = [1st of this month 00:00, now); previous = [1st of last
 * month 00:00, 1st of this month 00:00). Works across year boundaries
 * (January's previous month is December of the prior year). */
export function monthRanges(now: Date = new Date()): {
  current: DateRange;
  previous: DateRange;
} {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return {
    current: { start: monthStart, end: now },
    previous: { start: prevMonthStart, end: monthStart },
  };
}

/** Today (Asia/Dhaka) vs the same elapsed stretch of yesterday.
 * Dhaka is UTC+6 year-round (no DST), so Dhaka midnight for the
 * Dhaka calendar date containing `now` is Date.UTC(y, m-1, d) - 6h.
 * The Dhaka Y/M/D come from Intl so a seller in any timezone still
 * sees the Bangladesh day. today = [Dhaka midnight, now);
 * yesterday = [yesterday Dhaka midnight, +same elapsed time) — a
 * fair partial-day comparison, never partial vs full day. */
export function dhakaDayRanges(now: Date = new Date()): {
  today: DateRange;
  yesterday: DateRange;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? 0);
  const start = new Date(Date.UTC(get("year"), get("month") - 1, get("day")) - 6 * 60 * 60 * 1000);
  const elapsed = now.getTime() - start.getTime();
  const yStart = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  return {
    today: { start, end: now },
    yesterday: { start: yStart, end: new Date(yStart.getTime() + elapsed) },
  };
}

export type ChartFilter = "today" | "7d" | "30d" | "90d" | "year" | "custom";

/** The selected range plus the immediately prior EQUAL-LENGTH range.
 * - today: [00:00 today, now); previous = the same elapsed length yesterday.
 * - 7d / 30d / 90d: that many LOCAL calendar days ending today —
 *   start is 00:00 six / 29 / 89 days ago, end is now.
 * - year: [Jan 1 00:00, now); previous = the equal-length stretch
 *   just before Jan 1.
 * - custom: two INCLUSIVE dates — start is 00:00 on customStart, end
 *   is 23:59:59.999 on customEnd. Missing/invalid custom dates fall
 *   back to the 30d range rather than crashing or showing nothing. */
export function rangeForFilter(
  filter: ChartFilter,
  now: Date = new Date(),
  customStart?: Date | string,
  customEnd?: Date | string
): { start: Date; end: Date; prevStart: Date; prevEnd: Date } {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const endOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  let start: Date;
  let end: Date = now;
  switch (filter) {
    case "today":
      start = startOfDay(now);
      break;
    case "7d":
      start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
      break;
    case "30d":
      start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
      break;
    case "90d":
      start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89));
      break;
    case "year":
      start = new Date(now.getFullYear(), 0, 1);
      break;
    case "custom": {
      const s = customStart ? new Date(customStart) : new Date(NaN);
      const e = customEnd ? new Date(customEnd) : new Date(NaN);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
        // Invalid custom range — fall back to 30d (documented above).
        return rangeForFilter("30d", now);
      }
      start = startOfDay(s);
      end = endOfDay(e);
      break;
    }
  }
  const lengthMs = end.getTime() - start.getTime();
  return {
    start,
    end,
    prevEnd: start,
    prevStart: new Date(start.getTime() - lengthMs),
  };
}

/* ------------------------------------------------------------------ */
/* M3 (Dashboard upgrade) — sales-chart bucketing (§06, Md decision    */
/* D8: in-house SVG chart, no chart library).                          */
/*                                                                     */
/* Bucket choice (documented, so the chart never invents detail):      */
/* - Today -> hourly buckets (00:00 to the current hour, 24 max).      */
/*   A day has too few orders to split finer, and an hour is the       */
/*   finest grain the dashboard can honestly show.                     */
/* - 7d / 30d / custom <= 31 days -> daily buckets (<= ~31 points).    */
/* - 90d -> weekly buckets (13 points). Daily would be 90 bars —      */
/*   unreadable on a phone and mostly zeros.                           */
/* - This Year -> monthly buckets (12 points).                         */
/* - Custom 32–120 days -> weekly; custom > 120 days -> monthly,      */
/*   same readability rule as 90d / year.                              */
/*                                                                     */
/* bucketSeries counts SOLD orders only (D12, via isSoldOrder) and     */
/* only orders inside the HALF-OPEN range [start, end) — an order at   */
/* exactly `end` belongs to the next period, so no order is ever       */
/* counted twice. Revenue is PRODUCT revenue (total_amount minus       */
/* delivery_charge). A bucket with no sold orders is ৳0 / 0 orders —   */
/* never interpolated, never carried forward. Labels are local dates.  */
/* ------------------------------------------------------------------ */

export type ChartBucket = "hour" | "day" | "week" | "month";

export type BucketPoint = {
  /** X-axis label: "2 PM" (hour), "5 Dec" (day/week), "Dec 2026" (month). */
  label: string;
  /** Bucket start as an ISO string (local time). */
  start: string;
  /** Product revenue from SOLD orders only in this bucket. */
  revenue: number;
  /** Number of SOLD orders in this bucket. */
  orderCount: number;
};

/** Which bucket size a filter + range uses (see the rules above). */
export function chooseBucket(
  filter: ChartFilter,
  start: Date | string,
  end: Date | string
): ChartBucket {
  if (filter === "today") return "hour";
  if (filter === "90d") return "week";
  if (filter === "year") return "month";
  if (filter === "custom") {
    const s = start instanceof Date ? start : new Date(start);
    const e = end instanceof Date ? end : new Date(end);
    const days = Math.max(1, Math.ceil((e.getTime() - s.getTime()) / 86400000));
    if (days <= 31) return "day";
    if (days <= 120) return "week";
    return "month";
  }
  return "day"; // 7d / 30d
}

function bucketLabel(d: Date, bucket: ChartBucket): string {
  if (bucket === "hour") return d.toLocaleTimeString("en-US", { hour: "numeric" });
  if (bucket === "month")
    return d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Bucket the given orders into per-bucket { label, revenue, orderCount }.
 * Only SOLD orders inside [start, end) count; everything else is 0.
 * Returns [] for an invalid or reversed range instead of crashing. */
export function bucketSeries(
  orders: readonly (OrderMoney & SoldOrderLike & { created_at: string })[],
  start: Date | string,
  end: Date | string,
  bucket: ChartBucket
): BucketPoint[] {
  const s = start instanceof Date ? start : new Date(start);
  const e = end instanceof Date ? end : new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return [];

  // Bucket starts, in local time, covering [start, end).
  const starts: Date[] = [];
  if (bucket === "hour") {
    let t = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0);
    while (t.getTime() < e.getTime() && starts.length < 24) {
      starts.push(new Date(t));
      t = new Date(t.getTime() + 3600000);
    }
  } else if (bucket === "day") {
    let t = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    // Half-open range: a bucket starting exactly at `end` holds no
    // orders, so it is not created (e.g. [Dec 1, Dec 6) = Dec 1..5).
    while (t.getTime() < e.getTime()) {
      starts.push(new Date(t));
      t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
    }
  } else if (bucket === "week") {
    let t = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    while (t.getTime() < e.getTime()) {
      starts.push(new Date(t));
      t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 7);
    }
  } else {
    let t = new Date(s.getFullYear(), s.getMonth(), 1);
    while (t.getTime() < e.getTime()) {
      starts.push(new Date(t));
      t = new Date(t.getFullYear(), t.getMonth() + 1, 1);
    }
  }

  const points: BucketPoint[] = starts.map((d) => ({
    label: bucketLabel(d, bucket),
    start: d.toISOString(),
    revenue: 0,
    orderCount: 0,
  }));

  for (const o of orders) {
    if (!isSoldOrder(o)) continue;
    const t = new Date(o.created_at).getTime();
    if (Number.isNaN(t) || t < s.getTime() || t >= e.getTime()) continue;
    // Last bucket whose start is <= t (starts are ascending).
    let idx = -1;
    for (let i = 0; i < starts.length; i++) {
      if (starts[i].getTime() <= t) idx = i;
      else break;
    }
    if (idx < 0) continue;
    points[idx].revenue += productAmount(o);
    points[idx].orderCount += 1;
  }
  return points;
}
