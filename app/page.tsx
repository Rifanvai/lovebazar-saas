"use client";

import { useEffect, useMemo, useState } from "react";
import getSupabase from "@/lib/supabase/client";

/* ============================================================================
   Love Bazar — Marketplace homepage (/)
   Daraz-style: the WHOLE website is visible on entry, no login needed.
   Header + search, banner, categories, and a product grid with products
   from ALL active stores. Login / Sign up live in the header for sellers.
   ========================================================================== */

const ORANGE = "#F85606";

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[] | null;
  vendor_id: string;
};

type StoreRow = { id: string; store_name: string; store_slug: string };

const CATEGORIES = [
  "All Products",
  "Fashion",
  "Electronics",
  "Home & Living",
  "Beauty",
  "Sports",
];

function formatTaka(n: number) {
  return "৳" + n.toLocaleString("en-US");
}

export default function MarketplaceHome() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [stores, setStores] = useState<Record<string, StoreRow>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All Products");
  const [timeLeft, setTimeLeft] = useState({ h: 0, m: 0, s: 0 });
  const [slide, setSlide] = useState(0);

  // Banner carousel — 5 banners, seller first, auto-rotate every 5s.
  const BANNERS = [
    {
      title: "Sell on Love Bazar",
      sub: "Free Mini Store · Free Listing · Only 5 Credits Per Order",
      cta: "Become a Seller",
      href: "/signup",
    },
    {
      title: "Flash Sale — Up to 50% Off",
      sub: "Best deals on fashion, electronics & more. Limited time!",
      cta: "Shop Now",
      href: "#products",
    },
    {
      title: "New Customer Offer",
      sub: "৳50 Off Your First Order · Code: WELCOME50",
      cta: "Claim Offer",
      href: "/signup",
    },
    {
      title: "Free Delivery in Dhaka",
      sub: "On all orders over ৳500 · Fast & safe delivery",
      cta: "Shop Now",
      href: "#products",
    },
    {
      title: "Phones & Gadgets",
      sub: "Latest mobiles, smartwatches & accessories at best prices",
      cta: "Explore",
      href: "#products",
    },
  ];

  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % BANNERS.length), 5000);
    return () => clearInterval(t);
  }, []);

  // Flash Sale countdown — ends at midnight, like Daraz.
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const end = new Date(now);
      end.setHours(24, 0, 0, 0);
      const diff = Math.max(0, end.getTime() - now.getTime());
      setTimeLeft({
        h: Math.floor(diff / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  const pad = (n: number) => String(n).padStart(2, "0");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = getSupabase();
        const [pRes, sRes] = await Promise.all([
          supabase
            .from("products")
            .select("id,title,slug,regular_price,offer_price,stock_quantity,images,vendor_id")
            .eq("is_active", true)
            .order("created_at", { ascending: false }),
          supabase.from("public_stores").select("id,store_name,store_slug"),
        ]);
        if (cancelled) return;
        if (pRes.error) throw pRes.error;
        if (sRes.error) throw sRes.error;
        setProducts((pRes.data ?? []) as ProductRow[]);
        const map: Record<string, StoreRow> = {};
        ((sRes.data ?? []) as StoreRow[]).forEach((s) => {
          map[s.id] = s;
        });
        setStores(map);
      } catch (e) {
        if (!cancelled) {
          setLoadError("Products could not be loaded. Please try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) =>
      q ? p.title.toLowerCase().includes(q) : true
    );
  }, [products, query]);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ---------- Header ---------- */}
      <header className="sticky top-0 z-50 border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <a href="/" className="flex shrink-0 items-center gap-2">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-extrabold text-white"
              style={{ backgroundColor: ORANGE }}
            >
              LB
            </span>
            <span className="text-xl font-extrabold tracking-tight text-gray-900">
              Love <span style={{ color: ORANGE }}>Bazar</span>
            </span>
          </a>
          <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-lg border-2 bg-white" style={{ borderColor: "#f85606" }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products, stores…"
              className="min-w-0 flex-1 px-3 py-2.5 text-sm outline-none"
            />
            <button
              aria-label="Search by image"
              title="Search by image"
              className="shrink-0 px-2 py-2 text-lg leading-none text-gray-500"
            >
              📷
            </button>
            <button
              className="shrink-0 px-4 py-2.5 text-sm font-bold text-white"
              style={{ backgroundColor: "#f85606" }}
            >
              Search
            </button>
          </div>
          <a
            href="/signup"
            className="shrink-0 rounded-full px-4 py-2 text-sm font-bold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            Start Free
          </a>
        </div>
      </header>

      {/* ---------- Trust badges (Daraz-style, dark strip) ---------- */}
      <div className="bg-gray-900 shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-6 px-4 py-2.5 text-xs font-bold text-white sm:gap-10 sm:text-sm">
          <span>🛡️ Safe Payment</span>
          <span>🚚 Fast Delivery</span>
          <span>↩️ Free Return</span>
        </div>
      </div>

      {/* ---------- Promo icons row (Daraz-style) ---------- */}
      <section className="mx-auto max-w-7xl px-4 pt-3 sm:px-6 lg:px-8">
        <div className="flex gap-3 overflow-x-auto pb-1">
          {[
            { icon: "🪙", label: "Coins", sub: "99% Off" },
            { icon: "🎉", label: "12.12", sub: "Grand Sale" },
            { icon: "✅", label: "CHOICE", sub: "Low Price" },
            { icon: "📱", label: "Official", sub: "Mobile" },
            { icon: "👗", label: "DarazLook", sub: "Fashion" },
            { icon: "💄", label: "Beauty", sub: "Top Picks" },
          ].map((it) => (
            <a
              key={it.label}
              href="#products"
              className="flex min-w-[84px] shrink-0 flex-col items-center rounded-2xl border border-gray-200 bg-white px-2 py-3 text-center shadow-sm"
            >
              <span className="text-2xl leading-none">{it.icon}</span>
              <span className="mt-1.5 text-xs font-bold text-gray-900">{it.label}</span>
              <span className="text-[11px] text-gray-500">{it.sub}</span>
            </a>
          ))}
        </div>
      </section>

      {/* ---------- Banner carousel (5 banners, seller first) ---------- */}
      <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
        <div
          className="relative overflow-hidden rounded-2xl text-white shadow-sm"
          style={{ background: `linear-gradient(120deg, ${ORANGE}, #ff7a3d)` }}
        >
          <div className="px-6 py-8 sm:px-10">
            <h1 className="text-2xl font-extrabold sm:text-3xl">
              {BANNERS[slide].title}
            </h1>
            <p className="mt-2 text-sm text-white/90 sm:text-base">
              {BANNERS[slide].sub}
            </p>
            <a
              href={BANNERS[slide].href}
              className="mt-4 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold"
              style={{ color: ORANGE }}
            >
              {BANNERS[slide].cta}
            </a>
          </div>
          <button
            aria-label="Previous banner"
            onClick={() => setSlide((slide - 1 + BANNERS.length) % BANNERS.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/20 px-3 py-2 text-white"
          >
            ‹
          </button>
          <button
            aria-label="Next banner"
            onClick={() => setSlide((slide + 1) % BANNERS.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/20 px-3 py-2 text-white"
          >
            ›
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {BANNERS.map((_, i) => (
              <button
                key={i}
                aria-label={`Go to banner ${i + 1}`}
                onClick={() => setSlide(i)}
                className={`h-2 rounded-full transition-all ${i === slide ? "w-6 bg-white" : "w-2 bg-white/50"}`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Voucher strip (Daraz-style) ---------- */}
      <section className="mx-auto max-w-7xl px-4 pt-3 sm:px-6 lg:px-8">
        <div className="rounded-2xl border-2 border-pink-300 bg-white px-5 py-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base font-extrabold text-gray-900">
              Welcome: 15% OFF + Free Delivery
            </p>
            <span className="text-sm font-bold" style={{ color: ORANGE }}>More Voucher ›</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <div className="flex-1 border-r border-gray-200 pr-4">
              <p className="text-base font-extrabold text-pink-600">Up to ৳100</p>
              <p className="text-xs text-gray-500">New User Exclusive</p>
            </div>
            <div className="flex-1 pr-4">
              <p className="text-base font-extrabold text-pink-600">৳95</p>
              <p className="text-xs text-gray-500">Save on Delivery</p>
            </div>
            <a
              href="/signup"
              className="rounded-full px-5 py-2.5 text-sm font-bold text-white"
              style={{ backgroundColor: ORANGE }}
            >
              Collect All
            </a>
          </div>
        </div>
      </section>

      {/* ---------- Categories ---------- */}
      <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${
                category === c
                  ? "border-transparent text-white"
                  : "border-gray-200 bg-white text-gray-700"
              }`}
              style={category === c ? { backgroundColor: ORANGE } : undefined}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {/* ---------- Daily Deals (Daraz-style) ---------- */}
      <section className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-gray-900">Daily Deals</h2>
          <a href="#products" className="text-sm font-bold" style={{ color: ORANGE }}>
            Shop Now | Free Gift! ›
          </a>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          {filtered.slice(0, 3).map((p) => {
            const store = stores[p.vendor_id];
            const img = p.images?.[0];
            const price = p.offer_price ?? p.regular_price;
            const off = p.offer_price && p.regular_price > p.offer_price ? Math.round((1 - p.offer_price / p.regular_price) * 100) : 0;
            const href = store ? `/${store.store_slug}/${p.slug}` : "#";
            return (
              <a key={p.id} href={href} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                <div className="aspect-square w-full overflow-hidden bg-gray-100">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt={p.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-3xl text-gray-300">🛍️</div>
                  )}
                </div>
                <div className="flex items-center justify-between p-2">
                  <span className="text-sm font-extrabold text-gray-900">{formatTaka(price)}</span>
                  {off > 0 && (
                    <span className="rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-bold text-yellow-700">-{off}%</span>
                  )}
                </div>
              </a>
            );
          })}
        </div>
      </section>

      {/* ---------- Flash Sale + Products ---------- */}
      <main id="products" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xl font-extrabold text-gray-900">
            ⚡ Flash Sale
            <span className="flex items-center gap-1 text-base font-bold">
              <span className="rounded-md px-2 py-0.5 text-white" style={{ backgroundColor: ORANGE }}>{pad(timeLeft.h)}</span>
              <span>:</span>
              <span className="rounded-md px-2 py-0.5 text-white" style={{ backgroundColor: ORANGE }}>{pad(timeLeft.m)}</span>
              <span>:</span>
              <span className="rounded-md px-2 py-0.5 text-white" style={{ backgroundColor: ORANGE }}>{pad(timeLeft.s)}</span>
            </span>
          </h2>
          <span className="text-sm text-gray-500">
            {query ? `Results for "${query}"` : `${filtered.length} product${filtered.length === 1 ? "" : "s"}`}
          </span>
        </div>

        {loading && (
          <p className="py-10 text-center text-sm text-gray-500">Loading products…</p>
        )}
        {loadError && !loading && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm font-medium text-red-700">{loadError}</p>
          </div>
        )}
        {!loading && !loadError && filtered.length === 0 && (
          <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
            <p className="text-sm text-gray-600">No products found. Try another search.</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {filtered.map((p) => {
            const store = stores[p.vendor_id];
            const img = p.images?.[0];
            const price = p.offer_price ?? p.regular_price;
            const off =
              p.offer_price && p.regular_price > p.offer_price
                ? Math.round((1 - p.offer_price / p.regular_price) * 100)
                : 0;
            const href = store ? `/${store.store_slug}/${p.slug}` : "#";
            return (
              <a
                key={p.id}
                href={href}
                className="group overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:shadow-md"
              >
                <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={img}
                      alt={p.title}
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-4xl text-gray-300">
                      🛍️
                    </div>
                  )}
                  {off > 0 && (
                    <span
                      className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold text-white"
                      style={{ backgroundColor: ORANGE }}
                    >
                      -{off}%
                    </span>
                  )}
                  {/* Daraz-style badges on image bottom */}
                  <div className="absolute inset-x-0 bottom-0 flex">
                    <span className="bg-green-600 px-2 py-0.5 text-[10px] font-bold text-white">FREE DELIVERY</span>
                    <span className="bg-pink-600 px-2 py-0.5 text-[10px] font-bold text-white">VOUCHER MAX</span>
                  </div>
                </div>
                <div className="p-3">
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-gray-900">
                    {p.title}
                  </p>
                  <p className="mt-1 text-base font-extrabold" style={{ color: ORANGE }}>
                    {formatTaka(price)}
                    {p.offer_price && (
                      <span className="ml-2 text-xs font-normal text-gray-400 line-through">
                        {formatTaka(p.regular_price)}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 truncate text-xs text-gray-500">
                    {store ? store.store_name : "Love Bazar"} ·{" "}
                    {p.stock_quantity > 0 ? "In stock" : "Out of stock"}
                  </p>
                  <span
                    className="mt-2 block rounded-full py-2 text-center text-sm font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Order Now
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      </main>

      {/* ---------- Top Ranking (Daraz-style) ---------- */}
      <section className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-gray-900">
            Top <span style={{ color: ORANGE }}>Ranking</span>
          </h2>
          <a href="#products" className="text-sm font-bold" style={{ color: ORANGE }}>
            Discover More Rankings ›
          </a>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {["Sports", "Fashion", "Electronics", "Home"].map((c, i) => (
            <button
              key={c}
              onClick={() => setCategory("All Products")}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${i === 0 ? "border-transparent text-white" : "border-gray-200 bg-white text-gray-700"}`}
              style={i === 0 ? { backgroundColor: ORANGE } : undefined}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-3">
          {filtered.slice(0, 4).map((p, i) => {
            const store = stores[p.vendor_id];
            const img = p.images?.[0];
            const href = store ? `/${store.store_slug}/${p.slug}` : "#";
            return (
              <a key={p.id} href={href} className="relative overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                <span className="absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-yellow-400 text-sm font-extrabold text-yellow-900">
                  {i + 1}
                </span>
                <div className="aspect-square w-full overflow-hidden bg-gray-100">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt={p.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-3xl text-gray-300">🛍️</div>
                  )}
                </div>
                <p className="line-clamp-1 p-2 text-xs font-medium text-gray-900">{p.title}</p>
              </a>
            );
          })}
        </div>
      </section>

      {/* ---------- Live Shopping (demo, like Daraz Live) ---------- */}
      <section className="mx-auto max-w-7xl px-4 pb-2 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-extrabold text-gray-900">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-red-600" />
            </span>
            Live Shopping
          </h2>
          <span className="text-sm text-gray-500">Daily 8 PM · Next live soon</span>
        </div>
        <div className="mt-3 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-col sm:flex-row">
            <div className="flex aspect-video flex-1 items-center justify-center bg-gray-900 text-white sm:aspect-auto sm:min-h-[220px]">
              <div className="text-center">
                <p className="text-lg font-extrabold">🔴 LIVE — Demo Stream</p>
                <p className="mt-1 text-sm text-white/70">Live shopping coming soon. Watch sellers demo products live.</p>
                <button
                  onClick={() => alert("Live stream coming soon — a real Facebook/YouTube live link is needed to go live.")}
                  className="mt-3 rounded-full px-5 py-2 text-sm font-bold text-white"
                  style={{ backgroundColor: ORANGE }}
                >
                  ▶ Watch Live
                </button>
              </div>
            </div>
            <div className="flex-1 p-4">
              <p className="text-sm font-bold text-gray-900">Today&apos;s live picks</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {filtered.slice(0, 4).map((p) => {
                  const store = stores[p.vendor_id];
                  const price = p.offer_price ?? p.regular_price;
                  return (
                    <a key={p.id} href={store ? `/${store.store_slug}/${p.slug}` : "#"} className="rounded-xl border border-gray-200 p-2 hover:shadow-sm">
                      <p className="line-clamp-1 text-sm font-medium text-gray-900">{p.title}</p>
                      <p className="mt-0.5 text-sm font-extrabold" style={{ color: ORANGE }}>{formatTaka(price)}</p>
                      <span className="mt-1 inline-block rounded-full px-3 py-1 text-xs font-bold text-white" style={{ backgroundColor: ORANGE }}>Buy Now</span>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Trending Products ---------- */}
      <section className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <h2 className="mb-3 text-xl font-extrabold text-gray-900">🔥 Trending Products</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {filtered.slice(0, 4).map((p) => {
            const store = stores[p.vendor_id];
            const img = p.images?.[0];
            const price = p.offer_price ?? p.regular_price;
            const off = p.offer_price && p.regular_price > p.offer_price ? Math.round((1 - p.offer_price / p.regular_price) * 100) : 0;
            const href = store ? `/${store.store_slug}/${p.slug}` : "#";
            return (
              <a key={p.id} href={href} className="group overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:shadow-md">
                <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt={p.title} className="h-full w-full object-cover transition group-hover:scale-105" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-4xl text-gray-300">🛍️</div>
                  )}
                  {off > 0 && (
                    <span className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ backgroundColor: ORANGE }}>-{off}%</span>
                  )}
                </div>
                <div className="p-3">
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-gray-900">{p.title}</p>
                  <p className="mt-1 text-base font-extrabold" style={{ color: ORANGE }}>
                    {formatTaka(price)}
                    {p.offer_price && <span className="ml-2 text-xs font-normal text-gray-400 line-through">{formatTaka(p.regular_price)}</span>}
                  </p>
                  <p className="mt-1 truncate text-xs text-gray-500">{store ? store.store_name : "Love Bazar"} · {p.stock_quantity > 0 ? "In stock" : "Out of stock"}</p>
                </div>
              </a>
            );
          })}
        </div>
      </section>

      {/* ---------- Just For You ---------- */}
      <section className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <h2 className="mb-3 text-xl font-extrabold text-gray-900">✨ Just For You</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {filtered.map((p) => {
            const store = stores[p.vendor_id];
            const img = p.images?.[0];
            const price = p.offer_price ?? p.regular_price;
            const off = p.offer_price && p.regular_price > p.offer_price ? Math.round((1 - p.offer_price / p.regular_price) * 100) : 0;
            const href = store ? `/${store.store_slug}/${p.slug}` : "#";
            return (
              <a key={p.id} href={href} className="group overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:shadow-md">
                <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt={p.title} className="h-full w-full object-cover transition group-hover:scale-105" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-4xl text-gray-300">🛍️</div>
                  )}
                  {off > 0 && (
                    <span className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ backgroundColor: ORANGE }}>-{off}%</span>
                  )}
                </div>
                <div className="p-3">
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-gray-900">{p.title}</p>
                  <p className="mt-1 text-base font-extrabold" style={{ color: ORANGE }}>
                    {formatTaka(price)}
                    {p.offer_price && <span className="ml-2 text-xs font-normal text-gray-400 line-through">{formatTaka(p.regular_price)}</span>}
                  </p>
                  <p className="mt-1 truncate text-xs text-gray-500">{store ? store.store_name : "Love Bazar"} · {p.stock_quantity > 0 ? "In stock" : "Out of stock"}</p>
                  <span className="mt-2 block rounded-full py-2 text-center text-sm font-bold text-white" style={{ backgroundColor: ORANGE }}>Order Now</span>
                </div>
              </a>
            );
          })}
        </div>
      </section>

      {/* ---------- Footer ---------- */}
      <footer className="border-t border-gray-200 bg-white pb-20">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-gray-600 sm:px-6 lg:px-8">
          <span>
            <strong className="text-gray-900">Love Bazar</strong> — Sell online in minutes. Cash on Delivery available.
          </span>
          <span className="flex gap-4">
            <a href="/demo-store" className="font-semibold" style={{ color: ORANGE }}>
              View Demo Store
            </a>
            <a href="/signup" className="font-semibold" style={{ color: ORANGE }}>
              Create your own store
            </a>
            <a href="/login" className="font-semibold" style={{ color: ORANGE }}>
              Login
            </a>
          </span>
        </div>
      </footer>

      {/* ---------- Bottom nav (Daraz-style, mobile) ---------- */}
      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white shadow-[0_-2px_10px_rgba(0,0,0,0.06)]">
        <div className="mx-auto grid max-w-7xl grid-cols-4 text-center text-xs font-semibold text-gray-600">
          <a href="/" className="flex flex-col items-center gap-0.5 py-2.5" style={{ color: ORANGE }}>
            <span className="text-lg leading-none">🏠</span> Home
          </a>
          <a href="/account" className="flex flex-col items-center gap-0.5 py-2.5">
            <span className="text-lg leading-none">💬</span> Messages
          </a>
          <a href="/demo-store" className="flex flex-col items-center gap-0.5 py-2.5">
            <span className="text-lg leading-none">🛒</span> Cart
          </a>
          <a href="/account" className="flex flex-col items-center gap-0.5 py-2.5">
            <span className="text-lg leading-none">👤</span> Account
          </a>
        </div>
      </nav>
    </div>
  );
}
