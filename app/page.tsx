"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  PINK,
  ORANGE,
  GREEN,
  YELLOW,
  CREAM,
  COIN_TEXT,
  CANVAS,
  GOLD,
  PURPLE_DM,
  PLACEHOLDERS,
  PRODUCTS,
  DAILY_DEALS,
  FLASH_ITEMS,
  RANKINGS,
  QUICK_ACTIONS,
  TABS,
  formatTaka,
} from "@/lib/daraz-products";
import type { Product, TabKey } from "@/lib/daraz-products";

export default function DarazCloneHomepage() {
  const [view, setView] = useState<"mobile" | "desktop">("mobile");
  const [query, setQuery] = useState("");
  const [phIdx, setPhIdx] = useState(0);
  const [tab, setTab] = useState<TabKey>("foryou");
  const [cart, setCart] = useState<Product[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [collected, setCollected] = useState(false);
  const [loginBar, setLoginBar] = useState(true);
  const [countdown, setCountdown] = useState(15 * 3600 + 21 * 60 + 43);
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = PRODUCTS.filter((p) => (tab === "foryou" ? true : p.tab === tab));
    if (q) list = list.filter((p) => p.title.toLowerCase().includes(q));
    return list;
  }, [query, tab]);

  const addToCart = (p: Product) => {
    setCart((c) => [...c, p]);
    showToast(`Added to cart: ${p.title.slice(0, 28)}…`);
  };

  const cartTotal = cart.reduce((s, p) => s + p.price, 0);

  const collectVouchers = () => {
    if (collected) return;
    setCollected(true);
    showToast("Vouchers collected! 15% OFF + Free Delivery applied.");
  };

  const productCard = (p: Product) => (
    <article key={p.id} className="mb-2 break-inside-avoid overflow-hidden rounded-lg bg-white shadow-sm">
      <Link href={`/product/${p.id}`} className="block">
        <div className={`relative w-full overflow-hidden ${p.aspect} bg-gray-100`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.img} alt={p.title} className="h-full w-full object-cover" loading="lazy" />
          <div className="absolute bottom-0 left-0 flex">
            {p.badges.includes("FREE DELIVERY") && (
              <span className="px-1.5 py-0.5 text-[9px] font-bold text-white" style={{ backgroundColor: GREEN }}>
                FREE DELIVERY
              </span>
            )}
            {p.badges.includes("VOUCHER MAX") && (
              <span className="border px-1.5 py-0.5 text-[9px] font-bold" style={{ backgroundColor: "#fff", color: PINK, borderColor: PINK }}>
                VOUCHER MAX
              </span>
            )}
          </div>
        </div>
        <div className="rounded-b-lg bg-white p-2">
          <h3 className="text-[12px] leading-snug text-[#212121] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
            {p.tags.includes("12.12") && (
              <span className="mr-1 rounded px-1 text-[9px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                12.12
              </span>
            )}
            {p.tags.includes("dM") && (
              <span className="mr-1 rounded px-1 text-[9px] font-bold text-white" style={{ backgroundColor: PURPLE_DM }}>
                dM
              </span>
            )}
            {p.tags.includes("COINS") && (
              <span className="mr-1 rounded px-1 py-0.5 text-[9px] font-bold" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
                🪙 COINS
              </span>
            )}
            {p.title}
          </h3>
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[15px] font-bold" style={{ color: ORANGE }}>
              {formatTaka(p.price)}
            </span>
            <span className="text-[11px] text-[#757575]">-{p.discount}%</span>
          </p>
          {p.coinSave !== undefined && (
            <span className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px]" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
              Coins save {formatTaka(p.coinSave)}
            </span>
          )}
          <p className="mt-1 flex items-center text-[10px] text-[#757575]">
            <span style={{ color: GOLD }}>★</span>&nbsp;{p.rating} ({p.reviews})&nbsp;·&nbsp;{p.sold}
          </p>
        </div>
      </Link>
      <div className="bg-white px-2 pb-2">
        <button
          onClick={() => addToCart(p)}
          className="w-full rounded-full py-1.5 text-[12px] font-bold text-white"
          style={{ backgroundColor: ORANGE }}
        >
          + Cart
        </button>
      </div>
    </article>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      {/* Desktop view toggle */}
      <div className="fixed right-3 top-3 z-[60] hidden sm:block">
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
          <div className="mt-2 grid grid-cols-3 gap-2">
            {DAILY_DEALS.map((d) => (
              <div key={d.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.img} alt="Daily deal" className="aspect-square w-full rounded-md object-cover" loading="lazy" />
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[13px] font-bold text-gray-900">{formatTaka(d.price)}</span>
                  <span className="rounded px-1 py-0.5 text-[10px] font-extrabold text-[#111]" style={{ backgroundColor: YELLOW }}>
                    -{d.off}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ===== Section G: Flash Sale ===== */}
        <section className="mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">
              Fla⚡h Sale{" "}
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
          <div className="mt-2 grid grid-cols-3 gap-2">
            {FLASH_ITEMS.map((f) => (
              <div key={f.id}>
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.img} alt="Flash sale" className="aspect-square w-full rounded-md object-cover" loading="lazy" />
                  <span className="absolute left-1 top-1 rounded px-1 py-0.5 text-[10px] font-extrabold text-white" style={{ backgroundColor: PINK }}>
                    -{f.off}%
                  </span>
                </div>
                <p className="mt-1 text-[13px] font-bold text-gray-900">{formatTaka(f.price)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ===== Section H: Top Ranking ===== */}
        <section className="mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">Top Ranking</p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Discover More Rankings ›
            </span>
          </div>
          <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {RANKINGS.map((r, i) => (
              <div key={r.cat} className="w-[110px] shrink-0 overflow-hidden rounded-lg border border-gray-100">
                <p className="bg-gray-100 px-2 py-1 text-[11px] font-bold text-gray-700">{r.cat}</p>
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.img} alt={r.cat} className="aspect-square w-full object-cover" loading="lazy" />
                  <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-yellow-400 text-[11px] font-extrabold text-black shadow">
                    #{i + 1}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ===== Section I: Sticky Filter Tabs + Masonry Feed ===== */}
        <div className="sticky top-[54px] z-40 flex gap-1 overflow-x-auto bg-white px-2 py-2 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
          {filtered.length === 0 && (
            <p className="col-span-2 rounded-lg bg-white p-4 text-center text-[13px] text-gray-500">
              No products match “{query}”. Try another search.
            </p>
          )}
          {filtered.map((p) => productCard(p))}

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

        {/* ===== Section J: Floating Login Bar ===== */}
        {loginBar && (
          <div className="fixed bottom-[56px] left-1/2 z-45 flex w-[min(460px,calc(100%-16px))] -translate-x-1/2 items-center justify-between gap-2 rounded-full px-3 py-2" style={{ backgroundColor: "rgba(28,28,28,0.94)" }}>
            <span className="text-[12px] text-white">Easy login with Facebook / Google.</span>
            <span className="flex shrink-0 items-center gap-1">
              <button
                onClick={() => showToast("Login with Facebook / Google — coming from Account.")}
                className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                LOG IN NOW
              </button>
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
          <a href="/account" className="flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">💬</span>Messages
          </a>
          <button
            onClick={() => showToast("Today's top deal — 12.12 Grand Year End Sale is live!")}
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
                <p className="py-6 text-center text-[13px] text-gray-500">Your cart is empty. Tap “+ Cart” on a product to add it.</p>
              ) : (
                <>
                  <div className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
                    {cart.map((c, i) => (
                      <div key={`${c.id}-${i}`} className="flex items-center gap-2 rounded-lg border border-gray-100 p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={c.img} alt={c.title} className="h-12 w-12 rounded object-cover" />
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
