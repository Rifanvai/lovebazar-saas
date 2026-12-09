"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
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
  PRODUCTS,
  formatTaka,
} from "@/lib/daraz-products";
import { RELATED_ELECTRONICS } from "@/lib/product-details";
import type { Product } from "@/lib/daraz-products";

const STORES: Record<string, { name: string; rating: number; followers: string; joined: string; positive: number; shipOnTime: number; chatResponse: number }> = {
  "gadget-zone-bd": {
    name: "Gadget Zone BD",
    rating: 4.9,
    followers: "12.4k",
    joined: "2023",
    positive: 94,
    shipOnTime: 98,
    chatResponse: 95,
  },
};

export default function StorefrontPage({ params }: { params: { slug: string } }) {
  const store = STORES[params.slug];
  const [following, setFollowing] = useState(false);
  const [query, setQuery] = useState("");
  const [voucherClaimed, setVoucherClaimed] = useState(false);
  const [toast, setToast] = useState("");

  if (!store) return notFound();

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  // Gadget Zone BD sells electronics: the 4 new electronics + the
  // electronics from the 12 (camera, grinder, watch, ink, earbuds).
  const storeProducts = useMemo(() => {
    const fromTwelve = PRODUCTS.filter((p) => [1, 3, 7, 8, 12].includes(p.id));
    const all = [...RELATED_ELECTRONICS, ...fromTwelve];
    const q = query.trim().toLowerCase();
    return q ? all.filter((p) => p.title.toLowerCase().includes(q)) : all;
  }, [query]);

  const card = (p: Product) => (
    <article key={p.id} className="mb-2 break-inside-avoid overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-gray-100">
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
        <div className="p-2">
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
    </article>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      <div className="mx-auto min-h-screen w-full max-w-[480px] bg-white pb-24 shadow-[0_0_40px_rgba(0,0,0,0.12)]">
        {/* Sticky mini header */}
        <header className="sticky top-0 z-50 flex items-center gap-2 bg-white px-3 py-2 shadow-sm">
          <Link href="/" className="text-[20px] font-bold leading-none text-[#222222]" aria-label="Back home">
            ←
          </Link>
          <p className="flex-1 truncate text-[14px] font-extrabold text-gray-900">{store.name}</p>
          <button
            onClick={() => {
              setFollowing((f) => !f);
              showToast(following ? "Unfollowed this store." : "Following this store! You'll get new deal alerts.");
            }}
            className={`rounded-full px-4 py-1.5 text-[12px] font-bold ${following ? "bg-gray-100 text-gray-700" : "text-white"}`}
            style={following ? undefined : { backgroundColor: ORANGE }}
          >
            {following ? "✓ Following" : "+ Follow"}
          </button>
        </header>

        {/* Cover banner */}
        <div className="relative overflow-hidden p-5 text-white" style={{ background: "linear-gradient(120deg, #F85606 0%, #F51957 60%, #7C3AED 100%)" }}>
          <div className="absolute -right-6 -top-10 h-32 w-32 rounded-full bg-white/10" />
          <div className="absolute -bottom-12 right-16 h-24 w-24 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-3">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-white text-[20px] font-extrabold" style={{ backgroundColor: "#1F2937" }}>
              GZ
            </span>
            <div>
              <p className="flex items-center gap-1.5 text-[18px] font-extrabold">
                {store.name}
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold" style={{ color: GREEN }}>
                  ✓ Verified Seller
                </span>
              </p>
              <p className="mt-0.5 text-[12px] text-white/90">
                <span style={{ color: "#FFD700" }}>★</span> {store.rating} · {store.followers} Followers · Joined {store.joined}
              </p>
              <p className="text-[11px] text-white/80">Dhaka, Bangladesh · Active 5 minutes ago</p>
            </div>
          </div>
        </div>

        {/* Seller metrics */}
        <div className="grid grid-cols-3 divide-x divide-gray-100 border-b border-gray-100 bg-white py-3 text-center">
          <div>
            <p className="text-[15px] font-extrabold" style={{ color: GREEN }}>{store.positive}%</p>
            <p className="text-[10px] text-gray-500">Positive Ratings</p>
          </div>
          <div>
            <p className="text-[15px] font-extrabold" style={{ color: GREEN }}>{store.shipOnTime}%</p>
            <p className="text-[10px] text-gray-500">Ship on Time</p>
          </div>
          <div>
            <p className="text-[15px] font-extrabold" style={{ color: GREEN }}>{store.chatResponse}%</p>
            <p className="text-[10px] text-gray-500">Chat Response</p>
          </div>
        </div>

        {/* In-store search */}
        <div className="px-3 pt-3">
          <div
            className="flex h-[38px] items-center overflow-hidden rounded-lg bg-white"
            style={{ border: `1.5px solid ${PINK}` }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search in ${store.name}...`}
              className="min-w-0 flex-1 px-3 text-[13px] outline-none placeholder:text-gray-400"
              aria-label="Search in store"
            />
            <span className="shrink-0 rounded-md px-3 py-1.5 text-[13px] font-bold text-white" style={{ backgroundColor: PINK, margin: 2 }}>
              Search
            </span>
          </div>
        </div>

        {/* Store voucher */}
        <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-[10px] bg-white p-3" style={{ border: "1.5px solid #FF85A1" }}>
          <div>
            <p className="text-[13px] font-extrabold text-gray-900">Store Voucher — ৳100 OFF</p>
            <p className="text-[11px] text-gray-500">On orders over ৳500 · This store only</p>
          </div>
          <button
            onClick={() => {
              if (voucherClaimed) return;
              setVoucherClaimed(true);
              showToast("Store voucher collected! ৳100 OFF applied at checkout.");
            }}
            className="shrink-0 rounded-full px-4 py-2 text-[12px] font-bold text-white"
            style={{ backgroundColor: voucherClaimed ? GREEN : ORANGE }}
          >
            {voucherClaimed ? "Collected ✓" : "Collect"}
          </button>
        </div>

        {/* Product grid */}
        <div className="px-3 pt-4">
          <div className="flex items-center gap-2">
            <span className="h-5 w-1 rounded-full" style={{ backgroundColor: ORANGE }} />
            <h2 className="text-[15px] font-extrabold text-gray-900">
              {query.trim() ? `Results for “${query.trim()}”` : "All Products"}
            </h2>
            <span className="text-[12px] text-gray-500">({storeProducts.length})</span>
          </div>
          {storeProducts.length === 0 ? (
            <p className="mt-4 rounded-lg bg-white p-6 text-center text-[13px] text-gray-500">
              No products match “{query}”. Try another keyword.
            </p>
          ) : (
            <div className="mt-3 columns-2 gap-2">{storeProducts.map((p) => card(p))}</div>
          )}
        </div>

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-[100px] left-1/2 z-[80] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-3 text-center text-[13px] font-semibold text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
