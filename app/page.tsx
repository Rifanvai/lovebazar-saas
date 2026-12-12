"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  PINK,
  ORANGE,
  CANVAS,
  GOLD,
  PLACEHOLDERS,
  formatTaka,
} from "@/lib/daraz-products";
/* Real store products (Daraz model): same homepage card, real data.
 * The 12 hard-coded demo samples were removed on Md's order
 * (2026-12-12): the homepage shows real seller products only, with
 * an honest empty state until sellers add products. */
import {
  fetchRealProducts,
  matchesRealProduct,
  type RealProduct,
} from "@/lib/real-products";
import { createBrowserClient } from "@/lib/supabase/client";

export default function DarazCloneHomepage() {
  // Desktop visitors see the full-width layout by default; narrow screens
  // (phones) use the 480px app view. The toggle button still lets desktop
  // users switch to the mobile preview.
  const [view, setView] = useState<"mobile" | "desktop">("desktop");
  useEffect(() => {
    if (window.innerWidth < 1024) setView("mobile");
  }, []);
  const [query, setQuery] = useState("");
  const [phIdx, setPhIdx] = useState(0);
  /* Real store products for the Daraz-model feed. Loaded once on
   * mount through the public read path (lib/real-products.ts); an
   * empty array on any failure. realLoaded separates "still
   * loading" from "genuinely no products yet" so the empty state
   * never flashes before the fetch lands. */
  const [realProducts, setRealProducts] = useState<RealProduct[]>([]);
  const [realLoaded, setRealLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await fetchRealProducts(createBrowserClient());
        if (!cancelled) setRealProducts(rows);
      } catch {
        if (!cancelled) setRealProducts([]);
      } finally {
        if (!cancelled) setRealLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [toast, setToast] = useState("");
  const [loginBar, setLoginBar] = useState(true);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rotating placeholder
  useEffect(() => {
    const t = setInterval(() => setPhIdx((i) => (i + 1) % PLACEHOLDERS.length), 2500);
    return () => clearInterval(t);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  };

  const q = query.trim().toLowerCase();

  /** Real store products, newest first. Search finds them by title,
   * brand, category or store name — products cannot live only
   * inside stores. */
  const realFiltered = useMemo(() => {
    if (!q) return realProducts;
    return realProducts.filter((r) => matchesRealProduct(r, q));
  }, [q, realProducts]);

  const totalFound = realFiltered.length;

  const isSearching = query.trim().length > 0;

  /** One card in the homepage feed: a real store product rendered
   * through the SAME homepage card design (same tokens, same
   * layout, same price style) — never the storefront's card. The
   * card links to the product's store page
   * (/[store_slug]/[product_slug]) and shows Order Now / Out of
   * Stock. A rating is never invented: no approved reviews and no
   * sales yet shows "New" instead. */
  type FeedCard = {
    key: string;
    href: string;
    img: string | null;
    title: string;
    price: number;
    /** 0 = no discount line (only when a real offer exists). */
    discount: number;
    /** Rating/sold line after the star, e.g. "4.8 (118) · 524 Sold".
     * Null = no real reviews/sales yet: the card shows "New". */
    metaText: string | null;
    /** False when metaText is a plain label ("5 Sold", "New") with no star. */
    metaStar: boolean;
    /** Which store sells it. */
    storeLine: string;
    outOfStock: boolean;
  };

  const realToFeed = (r: RealProduct): FeedCard => ({
    key: `real-${r.id}`,
    href: `/${r.storeSlug}/${r.slug}`,
    img: r.img,
    title: r.title,
    price: r.price,
    discount: r.discount,
    metaText: r.rating
      ? `${r.rating.avg.toFixed(1)} (${r.rating.count})${
          r.sold > 0 ? `\u00A0\u00B7\u00A0${r.sold} Sold` : ""
        }`
      : r.sold > 0
        ? `${r.sold} Sold`
        : null,
    metaStar: r.rating !== null,
    storeLine: `Sold by ${r.storeName}`,
    outOfStock: r.stock <= 0,
  });

  const feedCard = (f: FeedCard, idx = 0) => (
    <article key={f.key} className="mb-2 break-inside-avoid overflow-hidden rounded-lg bg-white shadow-sm">
      <Link href={f.href} className="block">
        <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {/* Above-the-fold images load eagerly so the grid is not blank on first paint; the rest stay lazy. */}
          {f.img ? (
            <img src={f.img} alt={f.title} className="h-full w-full object-cover" loading={idx < 6 ? "eager" : "lazy"} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[12px] font-bold text-gray-400">
              No image
            </span>
          )}
        </div>
        <div className="rounded-b-lg bg-white p-2">
          <h3 className="text-[12px] leading-snug text-[#212121] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
            {f.title}
          </h3>
          <p className="mt-0.5 text-[10px] text-[#757575]">{f.storeLine}</p>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[15px] font-bold" style={{ color: ORANGE }}>
              {formatTaka(f.price)}
            </span>
            {f.discount > 0 && (
              <span className="text-[11px] text-[#757575]">-{f.discount}%</span>
            )}
          </p>
          <p className="mt-1 flex items-center text-[10px] text-[#757575]">
            {f.metaText === null ? (
              "New"
            ) : (
              <>
                {f.metaStar && (
                  <>
                    <span style={{ color: GOLD }}>★</span>&nbsp;
                  </>
                )}
                {f.metaText}
              </>
            )}
          </p>
        </div>
      </Link>
      <div className="bg-white px-2 pb-2">
        {f.outOfStock ? (
          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-full bg-gray-400 py-1.5 text-[12px] font-bold text-white"
          >
            Out of Stock
          </button>
        ) : (
          <Link
            href={f.href}
            className="block w-full rounded-full py-1.5 text-center text-[12px] font-bold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            Order Now
          </Link>
        )}
      </div>
    </article>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      {/* Desktop view toggle — desktop only, never overlaps the mobile header */}
      <div className="fixed right-3 top-3 z-[60] hidden lg:flex">
        <button
          onClick={() => setView(view === "mobile" ? "desktop" : "mobile")}
          className="rounded-full bg-white px-3 py-1.5 text-[12px] font-bold shadow-lg"
          style={{ color: PINK }}
        >
          {view === "mobile" ? "Full Desktop View (1200px)" : "Mobile App View (480px)"}
        </button>
      </div>

      <div
        className="mx-auto min-h-screen bg-white"
        style={
          view === "mobile"
            ? { maxWidth: 480, boxShadow: "0 0 40px rgba(0,0,0,0.12)" }
            : { maxWidth: 1200 }
        }
      >
        {/* ===== Section A: Sticky Search Header ===== */}
        <header className="sticky top-0 z-50 bg-white px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="flex h-[38px] flex-1 items-center overflow-hidden rounded-lg bg-white" style={{ border: `1.5px solid ${PINK}` }}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={PLACEHOLDERS[phIdx]}
                className="min-w-0 flex-1 px-3 text-[13px] outline-none placeholder:text-gray-400"
              />
              <button
                aria-label="Search by image"
                onClick={() => showToast("Visual Search: Upload an image to find matching products")}
                className="shrink-0 px-2 text-lg leading-none text-gray-400"
              >
                📷
              </button>
              <button
                className="m-[2px] shrink-0 rounded-md px-[14px] py-[7px] text-[13px] font-bold text-white"
                style={{ backgroundColor: PINK }}
              >
                Search
              </button>
            </div>
            <div className="flex h-[38px] w-[38px] shrink-0 flex-col items-center justify-center rounded-lg text-[8px] font-extrabold leading-tight text-white" style={{ backgroundColor: ORANGE }}>
              <span>DIGITAL</span>
              <span>GOODS</span>
            </div>
          </div>
        </header>

        {/* ===== Section B: Trust Strip ===== */}
        <div className="flex h-[28px] items-center justify-evenly text-[11px] text-white" style={{ backgroundColor: "#2E2E2E" }}>
          <span>🛡️ Safe Payment</span>
          <span className="opacity-40">|</span>
          <span>🚚 Fast Delivery</span>
          <span className="opacity-40">|</span>
          <span>↩️ Free Return</span>
        </div>

        {/* Search Results header — shown instantly at the top while typing */}
        {isSearching && (
          <div className="mx-[10px] mt-2 flex items-center justify-between rounded-[10px] bg-white p-3" style={{ border: "1px solid #EAEAEA" }}>
            <p className="text-[14px] font-extrabold text-gray-900">
              Search Results for “{query.trim()}”
            </p>
            <span className="rounded-full px-2.5 py-1 text-[11px] font-bold text-white" style={{ backgroundColor: ORANGE }}>
              {totalFound} found
            </span>
          </div>
        )}

        {/* ===== Masonry Feed: real seller products only ===== */}
        <main className="columns-2 gap-2 px-[10px] pb-[110px] pt-2" style={{ backgroundColor: CANVAS }}>
          {!realLoaded && (
            <p className="mb-2 rounded-lg bg-white p-4 text-center text-[13px] text-gray-500 [column-span:all]">
              Loading products…
            </p>
          )}
          {realLoaded && totalFound === 0 && isSearching && (
            <p className="mb-2 rounded-lg bg-white p-4 text-center text-[13px] text-gray-500 [column-span:all]">
              No products match “{query}”. Try another search.
            </p>
          )}
          {realLoaded && totalFound === 0 && !isSearching && (
            <div className="mb-2 rounded-lg bg-white p-6 text-center shadow-sm [column-span:all]">
              <p className="text-[15px] font-extrabold text-gray-900">No products yet</p>
              <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                Sellers are setting up their shops on Love Bazar. New products will appear here soon.
              </p>
              <Link
                href="/account"
                className="mt-3 inline-block rounded-full px-4 py-2 text-[12px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                Open your free shop
              </Link>
            </div>
          )}
          {realFiltered.map((r, i) => feedCard(realToFeed(r), i))}
        </main>

        {/* ===== Become a Seller Banner (above footer) ===== */}
        <section className="mx-[10px] mb-3 overflow-hidden rounded-[14px] p-5 text-white" style={{ background: "linear-gradient(120deg, #F85606 0%, #F51957 100%)" }}>
          <p className="text-[17px] font-extrabold leading-snug">
            আমাদের সাথে যোগ দিন — আপনার অনলাইন ব্যবসা শুরু করুন একদম ফ্রিতে!
          </p>
          <p className="mt-1 text-[12px] font-semibold text-white/90">
            Join Love Bazar Seller Community • 0% Sales Commission
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold">✓ ২৫টি ফ্রি ক্রেডিট</span>
            <span className="rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold">✓ সরাসরি বিকাশ/নগদ পেমেন্ট</span>
            <span className="rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold">✓ নিজস্ব শপ লিংক</span>
          </div>
          <Link
            href="/account"
            className="mt-4 inline-block rounded-full bg-white px-5 py-2.5 text-[13px] font-extrabold"
            style={{ color: ORANGE }}
          >
            ফ্রি দোকান খুলুন (Join Now) →
          </Link>
        </section>

        {/* ===== Enterprise Trust Footer ===== */}
        {/* pb grows while the floating login bar is shown, so the bar never covers the footer. */}
        <footer className={loginBar ? "bg-white pb-[118px] pt-5" : "bg-white pb-[75px] pt-5"} style={{ borderTop: "1px solid #EAEAEA" }}>
          <div className="px-4">
            <p className="flex items-center gap-2 text-[16px] font-extrabold text-gray-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[13px] font-extrabold text-white" style={{ backgroundColor: ORANGE }}>
                LB
              </span>
              Love Bazar
            </p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              বাংলাদেশের বিশ্বস্ত মাল্টি-ভেন্ডর অনলাইন মার্কেটপ্লেস
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <p className="text-[13px] font-extrabold text-gray-900">Customer Care</p>
                <ul className="mt-2 space-y-1.5 text-[12px] text-gray-600">
                  <li><Link href="/account" className="hover:text-[#F85606]">Track My Order</Link></li>
                  <li><span>7-Day Easy Return</span></li>
                  <li><span>Open Box Delivery Policy</span></li>
                  <li><span>Help Center</span></li>
                </ul>
              </div>
              <div>
                <p className="text-[13px] font-extrabold text-gray-900">Earn With Love Bazar</p>
                <ul className="mt-2 space-y-1.5 text-[12px] text-gray-600">
                  <li><Link href="/account" className="hover:text-[#F85606]">Become a Seller (0% Commission)</Link></li>
                  <li><span>Reseller Program</span></li>
                  <li><span>Seller Guidelines</span></li>
                </ul>
              </div>
            </div>
            <p className="mt-4 text-[12px] font-bold text-gray-700">We accept</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["bKash", "Nagad", "Rocket", "Cash on Delivery", "Visa / Mastercard"].map((pay) => (
                <span key={pay} className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-bold text-gray-700">
                  {pay}
                </span>
              ))}
            </div>
          </div>
          <p className="mt-5 border-t border-gray-100 px-4 pt-3 text-center text-[11px] text-gray-400">
            © 2026 Love Bazar Bangladesh. All Rights Reserved.
          </p>
        </footer>

        {/* ===== Section J: Floating Login Bar ===== */}
        {loginBar && (
          <div className="fixed bottom-[56px] left-1/2 z-45 flex w-[min(460px,calc(100%-16px))] -translate-x-1/2 items-center justify-between gap-2 rounded-full px-3 py-2" style={{ backgroundColor: "rgba(28,28,28,0.94)" }}>
            <span className="text-[12px] text-white">Easy login with Facebook / Google.</span>
            <span className="flex shrink-0 items-center gap-1">
              <a
                href="/account"
                className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                LOG IN NOW
              </a>
              <button onClick={() => setLoginBar(false)} className="px-1 text-[16px] leading-none text-white" aria-label="Dismiss">
                ×
              </button>
            </span>
          </div>
        )}

        {/* ===== Fixed Bottom Navigation ===== */}
        <nav className="fixed bottom-0 left-1/2 z-50 flex h-[54px] w-[min(480px,100%)] -translate-x-1/2 items-center justify-around border-t border-gray-200 bg-white">
          <a href="/" className="flex flex-col items-center text-[10px] font-bold" style={{ color: ORANGE }}>
            <span className="text-lg leading-none">🏠</span>Home
          </a>
          <button
            onClick={() => showToast("Messages isn't available yet.")}
            className="flex flex-col items-center text-[10px] text-gray-500"
          >
            <span className="text-lg leading-none">💬</span>Messages
          </button>
          <a href="/account" className="flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">👤</span>Account
          </a>
        </nav>

        {/* ===== Toast ===== */}
        {toast && (
          <div className="fixed bottom-[120px] left-1/2 z-[80] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2.5 text-center text-[12px] text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
