/**
 * Real store products for the homepage (Daraz model).
 *
 * The homepage grid shows REAL published products from live stores
 * first, then the 12 hard-coded samples from lib/daraz-products.ts
 * (which stay exactly as-is). Any seller uploading a product in their
 * store makes it appear on the homepage automatically, and the site
 * search finds it — products must not live only inside stores.
 *
 * READ PATH — no migration, no new grants, no widened policy:
 *  - products: the existing `products_public_read` policy (migration
 *    0021) already lets anon read active products of live stores
 *    (is_active = true AND is_store_public(vendor_id)). The select
 *    below lists ONLY public columns — never buying_cost, never
 *    payment_details (which lives on vendors and is never selected).
 *  - public_stores view (migrations 0015/0016): only id, store_name,
 *    store_slug and the two visibility flags are selected — never
 *    phone, address, pixels or whatsapp_number. The flags are
 *    filtered HERE (is_active AND is_published), exactly like the
 *    store/product pages, instead of trusting the view alone: an
 *    older view definition (0014) filters only is_active, and a
 *    signed-in seller's own products pass RLS via products_vendor_all
 *    even when their store is unpublished — that combination put
 *    cards on the homepage whose links opened "Store not available"
 *    (Md, 2026-12-13/14). Homepage cards must only ever link to a
 *    product page that can actually open.
 *  - categories / approved reviews / product_sold_counts: the same
 *    public reads the storefront already uses.
 *
 * HONESTY — nothing is invented for real products:
 *  - rating comes ONLY from approved reviews; null when there are
 *    none (the card shows "New" instead).
 *  - sold comes ONLY from product_sold_counts; 0 when there are none.
 *  - out-of-stock products are returned with stock 0 and the card
 *    renders a disabled "Out of Stock" button, exactly like the
 *    storefront.
 *
 * DEFENSIVE — every failure returns [] so the homepage never breaks:
 * the samples still render even if the live fetch fails.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type RealProduct = {
  id: string;
  title: string;
  slug: string;
  storeName: string;
  storeSlug: string;
  /** Effective price: offer_price when set below regular, else regular. */
  price: number;
  /** Regular price when a discount applies, else null. */
  oldPrice: number | null;
  /** Discount percent, 0 when there is no offer. */
  discount: number;
  /** First image, null when the product has none. */
  img: string | null;
  stock: number;
  /** Real units sold, 0 when there are none. */
  sold: number;
  /** Real average rating from approved reviews only; null = none. */
  rating: { avg: number; count: number } | null;
  brand: string | null;
  categoryName: string | null;
  /** Seller id — used only to ask the coupons API about vouchers. */
  vendorId: string;
  /** Real delivery charge inside Dhaka (Tk), null when unset. */
  deliveryInside: number | null;
  /** Free delivery when order reaches this amount, null when unset. */
  freeDeliveryAbove: number | null;
};

/** Newest first, capped so the homepage query stays cheap. */
export const REAL_PRODUCTS_LIMIT = 48;

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[] | null;
  brand: string | null;
  category_id: string | null;
  vendor_id: string;
  created_at: string;
  delivery_inside_dhaka: number | null;
  free_delivery_above: number | null;
};

type StoreRow = {
  id: string;
  store_name: string;
  store_slug: string;
  is_active: boolean;
  is_published: boolean;
};

type CategoryRow = {
  id: string;
  name: string;
};

type ReviewRow = {
  product_id: string | null;
  rating: number;
};

type SoldRow = {
  product_id: string;
  sold_quantity: number;
};

/**
 * A slug segment that can actually route to /{store}/{product}:
 * non-empty, trimmed, and free of path/query/fragment separators
 * or whitespace/control characters. Anything else would render a
 * homepage card whose link cannot open the product page.
 */
export function isRoutableSlug(slug: string | null | undefined): boolean {
  if (!slug || slug.trim() !== slug) return false;
  return !/[\s/?#\\]/.test(slug) && !/[\u0000-\u001f\u007f]/.test(slug);
}

/**
 * Fetch real published products from live stores, newest first.
 * Takes the client as an argument so the logic is unit-testable
 * (pass the browser anon client in the page, a fake in tests).
 */
export async function fetchRealProducts(
  client: SupabaseClient
): Promise<RealProduct[]> {
  try {
    const { data: products, error: pErr } = await client
      .from("products")
      .select(
        "id,title,slug,regular_price,offer_price,stock_quantity,images,brand,category_id,vendor_id,created_at,delivery_inside_dhaka,free_delivery_above"
      )
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(REAL_PRODUCTS_LIMIT);
    if (pErr || !products || products.length === 0) return [];

    const rows = products as ProductRow[];
    const ids = rows.map((p) => p.id);
    const vendorIds = [...new Set(rows.map((p) => p.vendor_id))];
    const categoryIds = [
      ...new Set(
        rows.map((p) => p.category_id).filter((id): id is string => !!id)
      ),
    ];

    const [storesRes, catsRes, revRes, soldRes] = await Promise.all([
      // Same visibility rule as the store/product pages: BOTH
      // is_active AND is_published, filtered here and not left to
      // the view definition alone (see header note). Only the
      // public name/slug/flag columns are read. Scoped to the
      // vendors of the products just fetched — an unscoped
      // limit(500) with no order could leave a NEW seller's store
      // outside the returned window once the platform grows, and
      // their product would silently vanish from the homepage
      // (Md, 2026-12-14: new seller uploaded, homepage empty).
      client
        .from("public_stores")
        .select("id,store_name,store_slug,is_active,is_published")
        .eq("is_active", true)
        .eq("is_published", true)
        .in("id", vendorIds),
      categoryIds.length
        ? client.from("categories").select("id,name").in("id", categoryIds)
        : Promise.resolve({ data: [], error: null }),
      // Approved reviews only, scoped to these products — a rating is
      // never computed from pending/rejected reviews.
      client
        .from("reviews")
        .select("product_id,rating")
        .eq("status", "approved")
        .in("product_id", ids)
        .limit(500),
      client
        .from("product_sold_counts")
        .select("product_id,sold_quantity")
        .in("product_id", ids)
        .limit(500),
    ]);

    const storeMap = new Map<string, StoreRow>();
    for (const s of (storesRes.data ?? []) as StoreRow[]) {
      storeMap.set(s.id, s);
    }
    const catMap = new Map<string, string>();
    for (const c of (catsRes.data ?? []) as CategoryRow[]) {
      catMap.set(c.id, c.name);
    }
    const ratingMap = new Map<string, { sum: number; count: number }>();
    if (!revRes.error) {
      for (const r of (revRes.data ?? []) as ReviewRow[]) {
        if (!r.product_id) continue;
        // Only a real 1-5 star value counts — a malformed row must
        // never create or skew a displayed rating.
        if (!Number.isFinite(r.rating) || r.rating < 1 || r.rating > 5) continue;
        const cur = ratingMap.get(r.product_id) ?? { sum: 0, count: 0 };
        cur.sum += r.rating;
        cur.count += 1;
        ratingMap.set(r.product_id, cur);
      }
    }
    const soldMap = new Map<string, number>();
    if (!soldRes.error) {
      for (const s of (soldRes.data ?? []) as SoldRow[]) {
        if (s.sold_quantity > 0) soldMap.set(s.product_id, s.sold_quantity);
      }
    }

    const out: RealProduct[] = [];
    const seenLinks = new Set<string>();
    for (const p of rows) {
      // Defensive: the products policy already enforces live stores,
      // but never render a product whose store cannot be resolved to
      // a public name/slug (its card link would be broken). The
      // store must ALSO pass the same is_active + is_published rule
      // the product page enforces, checked again on the row itself
      // in case the view ever returns a hidden store.
      const store = storeMap.get(p.vendor_id);
      if (!store || !store.is_active || !store.is_published) continue;
      // A card link is /{store_slug}/{slug}: both segments must be
      // present and routable. An empty slug, or one containing a
      // slash/query/fragment/whitespace, can never open the product
      // page — skip the card instead of linking to "Product not
      // found" (Md, 2026-12-13/14).
      if (!isRoutableSlug(store.store_slug) || !isRoutableSlug(p.slug)) {
        continue;
      }
      // One card per link: if duplicate rows ever share a
      // store/product slug, keep the first (newest) only.
      const linkKey = `${store.store_slug}/${p.slug}`;
      if (seenLinks.has(linkKey)) continue;
      seenLinks.add(linkKey);
      const offer =
        p.offer_price !== null && p.offer_price < p.regular_price
          ? p.offer_price
          : null;
      out.push({
        id: p.id,
        title: p.title,
        slug: p.slug,
        storeName: store.store_name,
        storeSlug: store.store_slug,
        price: offer ?? p.regular_price,
        oldPrice: offer !== null ? p.regular_price : null,
        discount:
          offer !== null
            ? Math.max(1, Math.round((1 - offer / p.regular_price) * 100))
            : 0,
        img: p.images?.[0] ?? null,
        stock: p.stock_quantity,
        sold: soldMap.get(p.id) ?? 0,
        rating: (() => {
          const r = ratingMap.get(p.id);
          if (!r || r.count === 0) return null;
          return { avg: Math.round((r.sum / r.count) * 10) / 10, count: r.count };
        })(),
        brand: p.brand,
        categoryName: p.category_id ? (catMap.get(p.category_id) ?? null) : null,
        vendorId: p.vendor_id,
        deliveryInside:
          p.delivery_inside_dhaka !== null && Number.isFinite(p.delivery_inside_dhaka)
            ? Number(p.delivery_inside_dhaka)
            : null,
        freeDeliveryAbove:
          p.free_delivery_above !== null && Number.isFinite(p.free_delivery_above)
            ? Number(p.free_delivery_above)
            : null,
      });
    }
    return dedupeRealProducts(out);
  } catch {
    return [];
  }
}

/**
 * Drop duplicate products by id, keeping the first occurrence.
 * The homepage must never show the same product twice (Md,
 * 2026-12-12: "হোমপেজে একই প্রোডাক্ট বারবার দেখা যাচ্ছে").
 */
export function dedupeRealProducts(products: RealProduct[]): RealProduct[] {
  const seen = new Set<string>();
  const out: RealProduct[] = [];
  for (const p of products) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

/** Small deterministic string hash (FNV-1a) for the visit seed. */
function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Shuffle a copy of the list deterministically from a seed string:
 * the same seed always gives the same order (stable on back
 * navigation within a visit), a new seed gives a different order
 * (variety on the next visit / next day). Md, 2026-12-12: "এক এক
 * সময় এক এক রকম আলাদা হতে হবে".
 */
export function seededShuffle(
  products: RealProduct[],
  seed: string
): RealProduct[] {
  const out = [...products];
  let state = hashSeed(seed) || 1;
  const rand = () => {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type HomepageSections = {
  /** Daily Shera Deals row (up to 3). */
  deals: RealProduct[];
  /** Flash Sale row (up to 3, never the deals products). */
  flash: RealProduct[];
  /** Top Ranking strip (up to 6, never deals/flash products). */
  ranking: RealProduct[];
  /** For You feed remainder (never any section product). */
  feed: RealProduct[];
  /** Ids shown in the sections above the feed. */
  sectionIds: Set<string>;
};

/**
 * Split the real products across the homepage sections and the
 * For You feed so every product appears exactly ONCE on the whole
 * homepage, keeping the first occurrence in section order
 * (Daily Shera Deals -> Flash Sale -> Top Ranking -> feed).
 *
 * Variety: the pool is shuffled from the visit seed first, so a
 * new visit/day rotates which products land in which section and
 * in what order, while relevance is kept inside each section —
 * deals/flash prefer real discounts, ranking prefers real units
 * sold (then rating, then discount), ties follow the shuffle.
 *
 * Small catalogues: section caps shrink (ranking first, then
 * flash, then deals) so the main feed keeps a fair share instead
 * of the sections swallowing every product.
 */
export function allocateHomepageSections(
  products: RealProduct[],
  seed: string
): HomepageSections {
  const unique = dedupeRealProducts(products);
  const n = unique.length;
  if (n === 0) {
    return { deals: [], flash: [], ranking: [], feed: [], sectionIds: new Set() };
  }
  const pool = seededShuffle(unique, seed);

  let dealsCap = 3;
  let flashCap = 3;
  let rankingCap = n >= 24 ? 6 : 3;
  // Reserve a fair share for the main feed.
  const feedReserve = Math.min(8, Math.max(2, Math.floor(n / 3)));
  while (dealsCap + flashCap + rankingCap > n - feedReserve) {
    if (rankingCap > 0) rankingCap -= 1;
    else if (flashCap > 0) flashCap -= 1;
    else if (dealsCap > 1) dealsCap -= 1;
    else break;
  }

  const used = new Set<string>();
  const take = (ordered: RealProduct[], cap: number): RealProduct[] => {
    const out: RealProduct[] = [];
    for (const p of ordered) {
      if (out.length >= cap) break;
      if (used.has(p.id)) continue;
      used.add(p.id);
      out.push(p);
    }
    return out;
  };

  // Deals/flash: real discounts first (in shuffled order), then
  // the rest of the shuffled pool — never a product already taken.
  const discountFirst = [
    ...pool.filter((p) => p.discount > 0),
    ...pool.filter((p) => p.discount <= 0),
  ];
  const deals = take(discountFirst, dealsCap);
  const flash = take(discountFirst, flashCap);
  // Ranking: real units sold first; the shuffled pool is the
  // stable tiebreak, so equal sellers rotate per visit.
  const rankingOrder = [...pool].sort(
    (a, b) =>
      b.sold - a.sold ||
      (b.rating?.avg ?? 0) - (a.rating?.avg ?? 0) ||
      b.discount - a.discount
  );
  const ranking = take(rankingOrder, rankingCap);
  const feed = pool.filter((p) => !used.has(p.id));

  return { deals, flash, ranking, feed, sectionIds: new Set(used) };
}

/**
 * Homepage search match for a real product: title, brand, category
 * or store name (case-insensitive). Samples keep their own
 * title-only match in the page.
 */
export function matchesRealProduct(r: RealProduct, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return (
    r.title.toLowerCase().includes(needle) ||
    (r.brand ?? "").toLowerCase().includes(needle) ||
    (r.categoryName ?? "").toLowerCase().includes(needle) ||
    r.storeName.toLowerCase().includes(needle)
  );
}
