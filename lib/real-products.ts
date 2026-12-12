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
 *    store_slug are selected — never phone, address, pixels or
 *    whatsapp_number.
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

    const [storesRes, catsRes, revRes, soldRes] = await Promise.all([
      // The view itself only contains live stores (is_active AND
      // is_published); only the public name/slug columns are read.
      client.from("public_stores").select("id,store_name,store_slug").limit(500),
      client.from("categories").select("id,name").limit(500),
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
    for (const p of rows) {
      // Defensive: the products policy already enforces live stores,
      // but never render a product whose store cannot be resolved to
      // a public name/slug (its card link would be broken).
      const store = storeMap.get(p.vendor_id);
      if (!store) continue;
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
    return out;
  } catch {
    return [];
  }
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
