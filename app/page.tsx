"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import {
  PINK,
  ORANGE,
  GREEN,
  YELLOW,
  CREAM,
  COIN_TEXT,
  CANVAS,
  GOLD,
  PLACEHOLDERS,
  QUICK_ACTIONS,
  TABS,
  formatTaka,
} from "@/lib/daraz-products";
import type { TabKey } from "@/lib/daraz-products";
/* Real store products (Daraz model): same homepage card, real data.
 * Md's order (2026-12-12): the full previous homepage design and
 * options stay exactly as they were; ONLY the demo/sample products
 * are gone — every product slot shows real seller products. */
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
  const [tab, setTab] = useState<TabKey>("foryou");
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
  const [cart, setCart] = useState<RealProduct[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [collected, setCollected] = useState(false);
  const [loginBar, setLoginBar] = useState(true);
  const [countdown, setCountdown] = useState(15 * 3600 + 21 * 60 + 43);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ from: "me" | "support"; text: string }[]>([
    { from: "support", text: "Assalamu Alaikum! Welcome to Love Bazar Support. How can we help you today?" },
  ]);
  const [chatInput, setChatInput] = useState("");
  const feedRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rotating placeholder
  useEffect(() => {
    const t = setInterval(() => setPhIdx((i) => (i + 1) % PLACEHOLDERS.length), 2500);
    return () => clearInterval(t);
  }, []);

  // Live countdown (to midnight)
  useEffect(() => {
    const t = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 15 * 3600 + 21 * 60 + 43)), 1000);
    return () => clearInterval(t);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  };

  const hh = String(Math.floor(countdown / 3600)).padStart(2, "0");
  const mm = String(Math.floor((countdown % 3600) / 60)).padStart(2, "0");
  const ss = String(countdown % 60).padStart(2, "0");

  const q = query.trim().toLowerCase();

  /** Real store products, newest first. The filter tabs filter this
   * real grid: For You and Fast Delivery show every real product;
   * Voucher Max and Daily Deals show real products with a real
   * discount. Search finds real products whatever tab is active,
   * because a search must find them (products cannot live only
   * inside stores). */
  const realFiltered = useMemo(() => {
    if (q) return realProducts.filter((r) => matchesRealProduct(r, q));
    if (tab === "voucher" || tab === "daily") {
      return realProducts.filter((r) => r.discount > 0);
    }
    return realProducts;
  }, [q, tab, realProducts]);

  const totalFound = realFiltered.length;

  /** Section items (Daily Shera Deals / Flash Sale): real products
   * with a real discount first, otherwise the newest real products,
   * in the same section card design. Empty until sellers add
   * products — the section design stays, no fake items. */
  const dealProducts = useMemo(() => {
    const discounted = realProducts.filter((r) => r.discount > 0);
    return (discounted.length > 0 ? discounted : realProducts).slice(0, 3);
  }, [realProducts]);

  /** Top Ranking items: real products by real units sold. */
  const rankingProducts = useMemo(
    () => [...realProducts].sort((a, b) => b.sold - a.sold).slice(0, 6),
    [realProducts]
  );

  const cartTotal = cart.reduce((s, p) => s + p.price, 0);

  const collectVouchers = () => {
    if (collected) return;
    setCollected(true);
    showToast("Vouchers collected! 15% OFF + Free Delivery applied.");
  };

  const isSearching = query.trim().length > 0;

  const sendChat = () => {
    const text = chatInput.trim();
    if (!text) return;
    setChatMessages((m) => [...m, { from: "me", text }]);
    setChatInput("");
    setTimeout(() => {
      setChatMessages((m) => [...m, { from: "support", text: "Thanks for your message! Our support team will reply within a few minutes." }]);
    }, 900);
  };

  const goToDeals = () => {
    setTab("daily");
    setQuery("");
    feedRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  /** One card in the homepage feed: a real store product rendered
   * through the SAME homepage card design — same tokens, same
   * layout, same badges and price style. The card links to the
   * product's store page (/[store_slug]/[product_slug]) and shows
   * Order Now / Out of Stock. Never the storefront's card or
   * sections: the homepage keeps its own design. */
  type FeedCard = {
    key: string;
    href: string;
    img: string | null;
    aspect: string;
    badges: ("FREE DELIVERY" | "VOUCHER MAX")[];
    title: string;
    coinTag: boolean;
    price: number;
    /** 0 = no discount line (only when a real offer exists). */
    discount: number;
    coinSave?: number;
    /** Rating/sold line after the star, e.g. "4.8 (118) · 524 Sold".
     * Null = no real reviews/sales yet: the card shows "New" instead
     * — a rating is never invented for a real product. */
    metaText: string | null;
    /** False when metaText is a plain label ("5 Sold", "New") with no star. */
    metaStar: boolean;
    /** Real products only: which store sells it. */
    storeLine?: string;
    outOfStock: boolean;
  };

  const realToFeed = (r: RealProduct): FeedCard => ({
    key: `real-${r.id}`,
    href: `/${r.storeSlug}/${r.slug}`,
    img: r.img,
    aspect: "aspect-square",
    badges: [],
    title: r.title,
    coinTag: false,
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
        <div className={`relative w-full overflow-hidden ${f.aspect} bg-gray-100`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {/* Above-the-fold images load eagerly so the grid is not blank on first paint; the rest stay lazy. */}
          {f.img ? (
            <img src={f.img} alt={f.title} className="h-full w-full object-cover" loading={idx < 6 ? "eager" : "lazy"} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[12px] font-bold text-gray-400">
              No image
            </span>
          )}
          <div className="absolute bottom-0 left-0 flex">
            {f.badges.includes("FREE DELIVERY") && (
              <span className="px-1.5 py-0.5 text-[9px] font-bold text-white" style={{ backgroundColor: GREEN }}>
                FREE DELIVERY
              </span>
            )}
            {f.badges.includes("VOUCHER MAX") && (
              <span className="border px-1.5 py-0.5 text-[9px] font-bold" style={{ backgroundColor: "#fff", color: PINK, borderColor: PINK }}>
                VOUCHER MAX
              </span>
            )}
          </div>
        </div>
        <div className="rounded-b-lg bg-white p-2">
          <h3 className="text-[12px] leading-snug text-[#212121] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
            {f.coinTag && (
              <span className="mr-1 rounded px-1 py-0.5 text-[9px] font-bold" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
                🪙 COINS
              </span>
            )}
            {" "}
            {f.title}
          </h3>
          {f.storeLine && (
            <p className="mt-0.5 text-[10px] text-[#757575]">{f.storeLine}</p>
          )}
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[15px] font-bold" style={{ color: ORANGE }}>
              {formatTaka(f.price)}
            </span>
            {f.discount > 0 && (
              <span className="text-[11px] text-[#757575]">-{f.discount}%</span>
            )}
          </p>
          {f.coinSave !== undefined && (
            <span className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px]" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
              Coins save {formatTaka(f.coinSave)}
            </span>
          )}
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

        {/* ===== Section C: Quick-Action Icon Strip ===== */}
        <div className="flex gap-1 overflow-x-auto bg-white px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {QUICK_ACTIONS.map((a) => (
            <button key={a.label} className="flex min-w-[72px] shrink-0 flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-center">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-extrabold"
                style={{
                  backgroundColor: a.label === "12.12" || a.label === "CHOICE" ? YELLOW : a.label === "Coins 99% Off" ? "#E6F7F3" : "#FFF0F3",
                  color: a.label === "12.12" || a.label === "CHOICE" ? "#111" : PINK,
                }}
              >
                {a.icon}
              </span>
              <span className="text-[11px] font-bold text-gray-800">{a.label}</span>
              <span className="text-[9px] text-gray-500">{a.sub}</span>
            </button>
          ))}
        </div>

        {/* ===== Sections D–H: hidden while searching (instant live search view) ===== */}
        {!isSearching && (
          <>
        {/* ===== Section D: New User Voucher Box ===== */}
        <section className="mx-[10px] my-2 rounded-[10px] bg-white p-[10px]" style={{ border: "1.5px solid #FF85A1" }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-bold text-gray-900">
              Welcome: 15% OFF + Free Delivery{" "}
              <span className="ml-1 rounded px-1 py-0.5 text-[10px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                12.12
              </span>
            </p>
            <button className="shrink-0 text-[11px] font-bold" style={{ color: PINK }}>
              More Voucher ›
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex flex-1 items-center">
              <div className="flex-1">
                <p className="text-[15px] font-bold" style={{ color: PINK }}>
                  Up to ৳ 100
                </p>
                <p className="text-[10px] text-gray-500">New User Exclusive</p>
              </div>
              <div className="mx-2 h-8 border-l border-dashed border-gray-300" />
              <div className="flex-1">
                <p className="text-[15px] font-bold" style={{ color: GREEN }}>
                  ৳95
                </p>
                <p className="text-[10px] text-gray-500">Save on Delivery</p>
              </div>
            </div>
            <button
              onClick={collectVouchers}
              className="shrink-0 rounded-full px-4 py-2 text-[12px] font-bold text-white"
              style={{
                background: collected ? GREEN : `linear-gradient(90deg, ${ORANGE}, ${PINK})`,
              }}
            >
              {collected ? "Collected ✓" : "Collect All"}
            </button>
          </div>
        </section>

        {/* ===== Section E: Mega Campaign Hero Banner ===== */}
        <section className="mx-[10px] mb-2 overflow-hidden rounded-[10px] p-4 text-white" style={{ background: "linear-gradient(120deg, #F51957 0%, #F85606 45%, #2563EB 100%)" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[18px] font-extrabold leading-tight">12.12 GRAND YEAR END SALE</p>
              <span className="mt-2 inline-block rounded-full bg-black px-3 py-1 text-[10px] font-bold text-white">
                CAMPAIGN STARTS @ 11 DEC (8PM)
              </span>
            </div>
            <div className="shrink-0 text-center">
              <div className="text-4xl">🛍️</div>
              <span className="mt-1 inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold" style={{ color: PINK }}>
                ADD TO CART
              </span>
            </div>
          </div>
        </section>

        {/* ===== Section F: Daily Shera Deals ===== */}
        <section className="mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">
              Daily Shera Deals{" "}
              <span className="ml-1 rounded px-1.5 py-0.5 text-[10px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                CHOICE
              </span>
            </p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Shop Now | Free Gift! ›
            </span>
          </div>
          {dealProducts.length === 0 ? (
            <p className="mt-2 py-3 text-center text-[12px] text-gray-500">
              New deals coming soon — sellers are adding products.
            </p>
          ) : (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {dealProducts.map((d) => (
              <Link key={d.id} href={`/${d.storeSlug}/${d.slug}`} className="block">
                {d.img ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={d.img} alt={d.title} className="aspect-square w-full rounded-md object-cover" loading="lazy" />
                ) : (
                  <span className="flex aspect-square w-full items-center justify-center rounded-md bg-gray-100 text-[11px] font-bold text-gray-400">
                    No image
                  </span>
                )}
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[13px] font-bold text-gray-900">{formatTaka(d.price)}</span>
                  {d.discount > 0 && (
                    <span className="rounded px-1 py-0.5 text-[10px] font-extrabold text-[#111]" style={{ backgroundColor: YELLOW }}>
                      -{d.discount}%
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
          )}
        </section>

        {/* ===== Section G: Flash Sale ===== */}
        <section className="mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">
              <Zap className="mr-1 inline h-4 w-4 align-[-2px]" style={{ color: ORANGE }} />
              Flash Sale{" "}
              <span className="ml-1 inline-flex items-center gap-0.5 text-[13px] font-bold" style={{ color: PINK }}>
                <span className="rounded bg-pink-100 px-1.5 py-0.5">{hh}</span>:
                <span className="rounded bg-pink-100 px-1.5 py-0.5">{mm}</span>:
                <span className="rounded bg-pink-100 px-1.5 py-0.5">{ss}</span>
              </span>
            </p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Shop More ›
            </span>
          </div>
          {dealProducts.length === 0 ? (
            <p className="mt-2 py-3 text-center text-[12px] text-gray-500">
              New flash deals coming soon — sellers are adding products.
            </p>
          ) : (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {dealProducts.map((f) => (
              <Link key={f.id} href={`/${f.storeSlug}/${f.slug}`} className="block">
                <div className="relative">
                  {f.img ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={f.img} alt={f.title} className="aspect-square w-full rounded-md object-cover" loading="lazy" />
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center rounded-md bg-gray-100 text-[11px] font-bold text-gray-400">
                      No image
                    </span>
                  )}
                  {f.discount > 0 && (
                    <span className="absolute left-1 top-1 rounded px-1 py-0.5 text-[10px] font-extrabold text-white" style={{ backgroundColor: PINK }}>
                      -{f.discount}%
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[13px] font-bold text-gray-900">{formatTaka(f.price)}</p>
              </Link>
            ))}
          </div>
          )}
        </section>

        {/* ===== Section H: Top Ranking ===== */}
        <section className="mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">Top Ranking</p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Discover More Rankings ›
            </span>
          </div>
          {rankingProducts.length === 0 ? (
            <p className="mt-2 py-3 text-center text-[12px] text-gray-500">
              Rankings will appear as sellers add products.
            </p>
          ) : (
          <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {rankingProducts.map((r, i) => (
              <Link key={r.id} href={`/${r.storeSlug}/${r.slug}`} className="block w-[110px] shrink-0 overflow-hidden rounded-lg border border-gray-100">
                <p className="truncate bg-gray-100 px-2 py-1 text-[11px] font-bold text-gray-700">{r.categoryName ?? r.storeName}</p>
                <div className="relative">
                  {r.img ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={r.img} alt={r.title} className="aspect-square w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400">
                      No image
                    </span>
                  )}
                  <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-yellow-400 text-[11px] font-extrabold text-black shadow">
                    #{i + 1}
                  </span>
                </div>
              </Link>
            ))}
          </div>
          )}
        </section>
          </>
        )}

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

        {/* ===== Section I: Sticky Filter Tabs + Masonry Feed ===== */}
        <div ref={feedRef} className="sticky top-[54px] z-40 flex gap-1 overflow-x-auto bg-white px-2 py-2 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold ${tab === t.key ? "border-b-2" : "text-gray-500"}`}
              style={tab === t.key ? { color: PINK, borderColor: PINK } : undefined}
            >
              {t.label}
            </button>
          ))}
        </div>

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
          {realLoaded && totalFound === 0 && !isSearching && realProducts.length > 0 && (
            <p className="mb-2 rounded-lg bg-white p-4 text-center text-[13px] text-gray-500 [column-span:all]">
              No products in this tab yet.
            </p>
          )}
          {realLoaded && totalFound === 0 && !isSearching && realProducts.length === 0 && (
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
          {/* Real store products only (Daraz model). */}
          {realFiltered.map((r, i) => feedCard(realToFeed(r), i))}

          {/* DarazMall promo card inside masonry */}
          <div className="mb-2 break-inside-avoid overflow-hidden rounded-lg p-4 text-white shadow-sm" style={{ background: "linear-gradient(135deg, #2563EB, #FACC15)" }}>
            <p className="text-[15px] font-extrabold leading-snug">DarazMall BRAND DAY</p>
            <p className="mt-1 text-[12px] font-bold">BEST DEALS ARE LIVE!! 40% OFF</p>
            <button
              onClick={() => showToast("DarazMall Brand Day — 40% OFF deals are live!")}
              className="mt-3 rounded-full bg-white px-4 py-1.5 text-[12px] font-extrabold"
              style={{ color: PINK }}
            >
              Shop Now
            </button>
          </div>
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
          <button onClick={() => setChatOpen(true)} className="flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">💬</span>Messages
          </button>
          <button
            onClick={goToDeals}
            className="relative -mt-6 h-12 w-12 overflow-hidden rounded-xl border-2 border-white shadow-lg"
            aria-label="Today's deal"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=120&q=80" alt="Deal" className="h-full w-full object-cover" />
          </button>
          <button onClick={() => setCartOpen(true)} className="relative flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">🛒</span>Cart
            <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
              {cart.length}
            </span>
          </button>
          <a href="/account" className="flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">👤</span>Account
          </a>
        </nav>

        {/* ===== Cart Drawer ===== */}
        {cartOpen && (
          <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40" onClick={() => setCartOpen(false)}>
            <div className="w-[min(480px,100%)] rounded-t-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-bold">Your Cart ({cart.length})</p>
                <button onClick={() => setCartOpen(false)} className="text-xl leading-none text-gray-500" aria-label="Close cart">
                  ×
                </button>
              </div>
              {cart.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-gray-500">Your cart is empty.</p>
              ) : (
                <>
                  <div className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
                    {cart.map((c, i) => (
                      <div key={`${c.id}-${i}`} className="flex items-center gap-2 rounded-lg border border-gray-100 p-2">
                        {c.img ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={c.img} alt={c.title} className="h-12 w-12 rounded object-cover" />
                        ) : (
                          <span className="flex h-12 w-12 items-center justify-center rounded bg-gray-100 text-[9px] font-bold text-gray-400">
                            No image
                          </span>
                        )}
                        <p className="min-w-0 flex-1 text-[12px] leading-snug">{c.title}</p>
                        <span className="text-[13px] font-bold" style={{ color: ORANGE }}>
                          {formatTaka(c.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t pt-3">
                    <span className="text-[13px] font-bold">Total</span>
                    <span className="text-[16px] font-extrabold" style={{ color: ORANGE }}>
                      {formatTaka(cartTotal)}
                    </span>
                  </div>
                  <button
                    onClick={() => showToast("Checkout is COD — place your order from the product page.")}
                    className="mt-3 w-full rounded-full py-2.5 text-[14px] font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Checkout (COD)
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* ===== Chat Drawer (Messages) ===== */}
        {chatOpen && (
          <div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/40" onClick={() => setChatOpen(false)}>
            <div
              className="flex h-[70vh] w-[min(480px,100%)] flex-col rounded-t-2xl bg-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                <p className="text-[15px] font-extrabold text-gray-900">💬 Messages — Seller & Support Chat</p>
                <button onClick={() => setChatOpen(false)} className="text-xl leading-none text-gray-500" aria-label="Close chat">
                  ×
                </button>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto bg-gray-50 px-4 py-3">
                {chatMessages.map((m, i) => (
                  <div key={i} className={`flex ${m.from === "me" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                        m.from === "me" ? "rounded-br-sm bg-[#F85606] text-white" : "rounded-bl-sm bg-white text-gray-800 shadow-sm"
                      }`}
                    >
                      {m.from !== "me" && (
                        <p className="mb-0.5 text-[10px] font-bold" style={{ color: GREEN }}>
                          Love Bazar Support
                        </p>
                      )}
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 border-t border-gray-100 p-3">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") sendChat();
                  }}
                  placeholder="Type your message..."
                  className="h-[44px] flex-1 rounded-full border border-gray-300 px-4 text-[13px] outline-none focus:border-[#F85606]"
                />
                <button
                  onClick={sendChat}
                  className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[16px] text-white"
                  style={{ backgroundColor: ORANGE }}
                  aria-label="Send message"
                >
                  ➤
                </button>
              </div>
            </div>
          </div>
        )}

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
