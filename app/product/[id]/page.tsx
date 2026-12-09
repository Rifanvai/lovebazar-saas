"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  PLACEHOLDERS,
  formatTaka,
} from "@/lib/daraz-products";
import {
  getProductById,
  getRelatedProducts,
  getGallery,
  getDetails,
} from "@/lib/product-details";

const AMBER = "#FFB000";

export default function ProductDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const product = getProductById(Number(params.id));
  const [view, setView] = useState<"mobile" | "desktop">("mobile");
  const [query, setQuery] = useState("");
  const [phIdx, setPhIdx] = useState(0);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [color, setColor] = useState("Black");
  const [pkgIdx, setPkgIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [wishlisted, setWishlisted] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [toast, setToast] = useState("");
  const [relatedTab, setRelatedTab] = useState<"related" | "bestselling" | "toprated">("related");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [order, setOrder] = useState<null | { id: string; total: number; district: string }>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Form state (checkout)
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [district, setDistrict] = useState<"dhaka" | "outside">("dhaka");
  const [custAddress, setCustAddress] = useState("");
  const [payment, setPayment] = useState<"COD" | "bKash" | "Nagad" | "Card">("COD");
  const [voucher, setVoucher] = useState("");
  const [voucherApplied, setVoucherApplied] = useState(false);
  const [formError, setFormError] = useState("");
  const [copiedOrder, setCopiedOrder] = useState(false);

  // Reset per-product state when the product changes (related click).
  useEffect(() => {
    setGalleryIdx(0);
    setColor("Black");
    setPkgIdx(0);
    setQty(1);
    setWishlisted(false);
    setCheckoutOpen(false);
    setOrder(null);
    setVoucher("");
    setVoucherApplied(false);
    setFormError("");
  }, [params.id]);

  // Rotating search placeholder.
  useEffect(() => {
    const t = setInterval(() => setPhIdx((i) => (i + 1) % PLACEHOLDERS.length), 2500);
    return () => clearInterval(t);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  if (!product) return notFound();
  const details = getDetails(product);
  const gallery = getGallery(product);
  const related = getRelatedProducts(product.id);
  const selectedPkg = details.packages[pkgIdx];
  const unitPrice = product.price + selectedPkg.extra;
  const hasFreeDelivery = product.badges.includes("FREE DELIVERY");

  // Related grid: live search filter + tab sort.
  const filteredRelated = useMemo(() => {
    let list = related;
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((p) => p.title.toLowerCase().includes(q));
    if (relatedTab === "bestselling") list = [...list].sort((a, b) => b.reviews - a.reviews);
    if (relatedTab === "toprated") list = [...list].sort((a, b) => b.rating - a.rating);
    return list;
  }, [related, query, relatedTab]);

  // Checkout pricing.
  const subtotal = unitPrice * qty;
  const deliveryFee = hasFreeDelivery ? 0 : district === "dhaka" ? 60 : 120;
  const voucherDiscount = voucherApplied ? 100 : 0;
  const grandTotal = Math.max(0, subtotal + deliveryFee - voucherDiscount);

  const openProduct = (id: number) => {
    router.push(`/product/${id}`);
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ behavior: "smooth" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const shareProduct = async () => {
    const url = `${window.location.origin}/product/${product.id}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Product link copied!");
    } catch {
      showToast("Product link copied!");
    }
  };

  const applyVoucher = () => {
    if (voucher.trim().toUpperCase() === "LOVE100") {
      setVoucherApplied(true);
      showToast("Voucher applied! −৳100");
    } else {
      setVoucherApplied(false);
      showToast("Invalid voucher code. Try LOVE100.");
    }
  };

  const placeOrder = () => {
    setFormError("");
    if (!custName.trim()) return setFormError("Please enter your full name.");
    if (!/^01[3-9]\d{8}$/.test(custPhone.replace(/[^0-9]/g, ""))) {
      return setFormError("Please enter a valid Bangladesh mobile number (01XXXXXXXXX).");
    }
    if (!custAddress.trim()) return setFormError("Please enter your full street address.");
    const orderId = `LB-${Math.floor(10000 + Math.random() * 89999)}`;
    setOrder({ id: orderId, total: grandTotal, district: district === "dhaka" ? "Dhaka City" : "Outside Dhaka" });
  };

  const copyOrderId = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.id);
    } catch {
      /* clipboard unavailable — still show feedback */
    }
    setCopiedOrder(true);
    setTimeout(() => setCopiedOrder(false), 2000);
  };

  const stars = [5, 4, 3, 2, 1];
  const starPct = [78, 15, 4, 2, 1];

  const containerCls =
    view === "mobile"
      ? "mx-auto min-h-screen w-full max-w-[480px]"
      : "mx-auto min-h-screen w-full max-w-[1200px]";

  return (
    <div ref={topRef} className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      {/* Dual-view toggle */}
      <button
        onClick={() => setView(view === "mobile" ? "desktop" : "mobile")}
        className="fixed right-3 top-3 z-[70] rounded-full bg-gray-900/85 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg"
      >
        {view === "mobile" ? "🖥️ Full Desktop View" : "📱 Mobile App View"}
      </button>

      <div className={containerCls}>
        {/* ===== PART 1: Sticky search header ===== */}
        <header className="sticky top-0 z-50 flex items-center gap-2 bg-white px-2.5 py-2 shadow-sm">
          <button
            onClick={() => router.back()}
            className="shrink-0 text-[20px] font-bold leading-none"
            style={{ color: "#222222" }}
            aria-label="Back"
          >
            ←
          </button>
          <div
            className="flex h-[38px] flex-1 items-center overflow-hidden rounded-lg bg-white"
            style={{ border: `1.5px solid ${PINK}` }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={PLACEHOLDERS[phIdx]}
              className="min-w-0 flex-1 px-2.5 text-[13px] outline-none placeholder:text-gray-400"
              aria-label="Search products"
            />
            <button
              onClick={() => showToast("Visual Search: Upload an image to find matching products")}
              className="shrink-0 px-1.5 text-[16px] text-gray-500"
              aria-label="Visual search"
            >
              📷
            </button>
            <button
              onClick={() => {
                const el = document.getElementById("related-grid");
                el?.scrollIntoView({ behavior: "smooth" });
              }}
              className="m-[2px] shrink-0 rounded-md px-3 py-1.5 text-[13px] font-bold text-white"
              style={{ backgroundColor: PINK }}
            >
              Search
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="flex h-[38px] w-[38px] flex-col items-center justify-center rounded-md text-[7px] font-extrabold leading-[1.1] text-white" style={{ background: `linear-gradient(135deg, ${PINK}, ${ORANGE})` }}>
              <span>DIGITAL</span>
              <span>GOODS</span>
            </span>
            <button
              onClick={() => showToast(cartCount === 0 ? "Your cart is empty." : `${cartCount} item(s) in your cart.`)}
              className="relative flex h-[38px] w-[38px] items-center justify-center rounded-md border border-gray-200 bg-white text-[18px]"
              aria-label="Cart"
            >
              🛒
              {cartCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* ===== PART 2: Product details ===== */}
        <main className="pb-[85px]">
          {/* 1. Image gallery */}
          <section className="bg-white">
            <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={gallery[galleryIdx]}
                src={gallery[galleryIdx]}
                alt={product.title}
                className="h-full w-full object-cover"
              />
              <button
                onClick={shareProduct}
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[16px] shadow"
                aria-label="Share product"
              >
                ↗️
              </button>
              <button
                onClick={() => setGalleryIdx((i) => (i - 1 + gallery.length) % gallery.length)}
                className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[16px] shadow"
                aria-label="Previous image"
              >
                ‹
              </button>
              <button
                onClick={() => setGalleryIdx((i) => (i + 1) % gallery.length)}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[16px] shadow"
                aria-label="Next image"
              >
                ›
              </button>
              <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">
                {galleryIdx + 1}/{gallery.length}
              </span>
              <span className="absolute bottom-3 left-3 rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: ORANGE }}>
                -{product.discount}%
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto px-3 py-2">
              {gallery.map((src, i) => (
                <button
                  key={i}
                  onClick={() => setGalleryIdx(i)}
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${i === galleryIdx ? "border-[#F85606]" : "border-transparent"}`}
                  aria-label={`View image ${i + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </section>

          {/* 2. Price, badges & title */}
          <section className="mt-2 bg-white p-3">
            <p className="flex items-baseline gap-2">
              <span className="text-[24px] font-extrabold" style={{ color: ORANGE }}>
                {formatTaka(unitPrice)}
              </span>
              <span className="text-[14px] text-gray-400 line-through">{formatTaka(product.oldPrice)}</span>
              <span className="rounded px-1.5 py-0.5 text-[12px] font-extrabold text-[#111]" style={{ backgroundColor: YELLOW }}>
                -{product.discount}%
              </span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {product.badges.includes("FREE DELIVERY") && (
                <span className="px-2 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: GREEN }}>
                  FREE DELIVERY
                </span>
              )}
              {product.badges.includes("VOUCHER MAX") && (
                <span className="border px-2 py-0.5 text-[11px] font-bold" style={{ backgroundColor: "#fff", color: PINK, borderColor: PINK }}>
                  VOUCHER MAX
                </span>
              )}
              {product.tags.includes("12.12") && (
                <span className="rounded px-1.5 py-0.5 text-[11px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                  12.12
                </span>
              )}
              {product.tags.includes("dM") && (
                <span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: PURPLE_DM }}>
                  dM
                </span>
              )}
            </div>
            <h1 className="mt-2 text-[16px] font-bold leading-snug text-[#111827] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
              {product.title}
            </h1>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="flex items-center text-[12px] text-[#757575]">
                <span style={{ color: GOLD }}>★</span>&nbsp;{product.rating} ({product.reviews} Ratings)&nbsp;·&nbsp;{product.sold}
              </p>
              <button
                onClick={() => {
                  setWishlisted((w) => !w);
                  showToast(wishlisted ? "Removed from wishlist." : "Added to wishlist! ❤️");
                }}
                className="flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-bold"
                style={wishlisted ? { color: PINK, borderColor: PINK } : { color: "#666", borderColor: "#ddd" }}
                aria-label="Toggle wishlist"
              >
                {wishlisted ? "❤️" : "🤍"} Wishlist
              </button>
            </div>
          </section>

          {/* 3. Variant & quantity */}
          <section className="mt-2 bg-white p-3">
            <p className="text-[13px] font-bold text-gray-900">Color: <span className="font-normal text-gray-600">{color}</span></p>
            <div className="mt-2 flex gap-2">
              {details.colors.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`rounded-full border px-4 py-1.5 text-[13px] font-bold ${color === c ? "text-white" : "text-gray-700"}`}
                  style={color === c ? { backgroundColor: ORANGE, borderColor: ORANGE } : { borderColor: "#D1D5DB" }}
                >
                  {c}
                </button>
              ))}
            </div>
            <p className="mt-4 text-[13px] font-bold text-gray-900">Package / Edition</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {details.packages.map((p, i) => (
                <button
                  key={p.label}
                  onClick={() => setPkgIdx(i)}
                  className={`rounded-full border px-3.5 py-1.5 text-[12px] font-bold ${pkgIdx === i ? "text-white" : "text-gray-700"}`}
                  style={pkgIdx === i ? { backgroundColor: ORANGE, borderColor: ORANGE } : { borderColor: "#D1D5DB" }}
                >
                  {p.label}
                  {p.extra > 0 && ` +${formatTaka(p.extra)}`}
                </button>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <span className="text-[13px] font-bold text-gray-900">Quantity</span>
              <button
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-[18px] font-bold disabled:opacity-40"
                disabled={qty <= 1}
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span className="w-8 text-center text-[15px] font-extrabold">{qty}</span>
              <button
                onClick={() => setQty((q) => Math.min(details.stock, q + 1))}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-[18px] font-bold disabled:opacity-40"
                disabled={qty >= details.stock}
                aria-label="Increase quantity"
              >
                +
              </button>
              <span className="text-[12px] font-semibold" style={{ color: GREEN }}>
                In Stock ({details.stock} available)
              </span>
            </div>
            <p className="mt-3 border-t border-gray-100 pt-3 text-[14px]">
              <span className="text-gray-500">Total: </span>
              <span className="text-[17px] font-extrabold" style={{ color: ORANGE }}>
                {formatTaka(unitPrice * qty)}
              </span>
            </p>
          </section>

          {/* 4. Delivery & seller */}
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Delivery & Service</p>
            <div className="mt-2 space-y-1.5 text-[13px] text-gray-700">
              <p>📍 Standard Delivery (Dhaka / All Bangladesh) · <span className="font-bold">2 - 4 Days</span> · <span className="font-bold" style={{ color: GREEN }}>{hasFreeDelivery ? "FREE" : formatTaka(deliveryFee)}</span></p>
              <p>💵 Cash on Delivery Available</p>
              <p>↩️ 7 Days Happy Return</p>
              <p>🛡️ 1 Year Brand Warranty</p>
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-gray-100 p-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold text-white" style={{ backgroundColor: ORANGE }}>
                {details.sellerName.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[14px] font-bold text-gray-900">
                  {details.sellerName}
                  <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: GREEN }}>
                    ✓ Verified Seller
                  </span>
                </p>
                <p className="text-[11px] text-gray-500">Active 5 minutes ago · Dhaka, Bangladesh</p>
              </div>
              <Link
                href="/demo-store"
                className="shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold"
                style={{ color: ORANGE, borderColor: ORANGE }}
              >
                Visit Store
              </Link>
            </div>
            <div className="mt-3 grid grid-cols-3 divide-x divide-gray-100 rounded-xl bg-gray-50 py-2.5 text-center">
              <div>
                <p className="text-[14px] font-extrabold" style={{ color: GREEN }}>{details.sellerPositive}%</p>
                <p className="text-[10px] text-gray-500">Positive Seller Ratings</p>
              </div>
              <div>
                <p className="text-[14px] font-extrabold" style={{ color: GREEN }}>{details.sellerShipOnTime}%</p>
                <p className="text-[10px] text-gray-500">Ship on Time</p>
              </div>
              <div>
                <p className="text-[14px] font-extrabold" style={{ color: GREEN }}>{details.sellerChatResponse}%</p>
                <p className="text-[10px] text-gray-500">Chat Response Rate</p>
              </div>
            </div>
          </section>

          {/* 5. Highlights, specs, reviews */}
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Highlights</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-gray-700">
              {details.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Specifications</p>
            <table className="mt-2 w-full text-[13px]">
              <tbody>
                {details.specs.map(([k, v]) => (
                  <tr key={k} className="border-b border-gray-100">
                    <td className="w-2/5 py-2 pr-2 font-bold text-gray-500">{k}</td>
                    <td className="py-2 text-gray-800">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Ratings & Reviews</p>
            <div className="mt-2 flex items-center gap-3">
              <span className="text-[28px] font-extrabold text-gray-900">{product.rating} / 5</span>
              <div className="flex-1 space-y-1">
                {stars.map((s, i) => (
                  <div key={s} className="flex items-center gap-2 text-[11px] text-gray-500">
                    <span className="w-6 shrink-0">{s}★</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                      <span className="block h-full rounded-full" style={{ width: `${starPct[i]}%`, backgroundColor: GOLD }} />
                    </span>
                    <span className="w-8 shrink-0 text-right">{starPct[i]}%</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-3 space-y-3">
              {details.reviews.map((r) => (
                <div key={r.name} className="flex gap-2.5 border-t border-gray-100 pt-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.avatar} alt={r.name} className="h-9 w-9 shrink-0 rounded-full object-cover" />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-[12px] font-bold text-gray-900">
                      {r.name}
                      <span style={{ color: GOLD }}>{"★".repeat(r.rating)}</span>
                      <span className="rounded bg-green-50 px-1.5 py-0.5 text-[10px] font-bold" style={{ color: GREEN }}>
                        ✓ Verified Purchase
                      </span>
                      <span className="font-normal text-gray-400">{r.date}</span>
                    </p>
                    <p className="mt-1 text-[13px] leading-relaxed text-gray-700">{r.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ===== PART 3: Related products masonry grid ===== */}
          <section id="related-grid" className="mt-2 bg-white p-3">
            <div className="flex items-center gap-2">
              <span className="h-5 w-1 rounded-full" style={{ backgroundColor: ORANGE }} />
              <h2 className="text-[15px] font-extrabold text-gray-900">More in Electronics & Gadgets</h2>
            </div>
            <div className="mt-3 flex gap-2">
              {(
                [
                  ["related", "Related"],
                  ["bestselling", "Best Selling"],
                  ["toprated", "Top Rated"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setRelatedTab(key)}
                  className={`rounded-full border px-3.5 py-1.5 text-[12px] font-bold ${relatedTab === key ? "text-white" : "text-gray-600"}`}
                  style={relatedTab === key ? { backgroundColor: ORANGE, borderColor: ORANGE } : { borderColor: "#E5E7EB" }}
                >
                  {label}
                </button>
              ))}
            </div>
            {filteredRelated.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-gray-500">
                No products match “{query}”. Try another keyword.
              </p>
            ) : (
              <div className={view === "mobile" ? "mt-3 columns-2 gap-2" : "mt-3 grid grid-cols-4 gap-2"}>
                {filteredRelated.map((p) => (
                  <article
                    key={p.id}
                    onClick={() => openProduct(p.id)}
                    className="mb-2 break-inside-avoid cursor-pointer overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-gray-100"
                  >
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
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>

        {/* ===== PART 4: Fixed bottom bar ===== */}
        <div className="fixed bottom-0 left-1/2 z-50 flex h-[58px] w-[min(480px,100%)] -translate-x-1/2 items-center gap-2 border-t border-gray-200 bg-white px-3 shadow-[0_-2px_12px_rgba(0,0,0,0.08)]" style={view === "desktop" ? { width: "min(1200px,100%)" } : undefined}>
          <Link href="/demo-store" className="flex w-[52px] shrink-0 flex-col items-center text-[11px] font-bold text-gray-700">
            <span className="text-[17px] leading-none">🏪</span>Store
          </Link>
          <button
            onClick={() => showToast("Chat with the seller — coming from Account.")}
            className="flex w-[52px] shrink-0 flex-col items-center text-[11px] font-bold text-gray-700"
          >
            <span className="text-[17px] leading-none">💬</span>Chat
          </button>
          <button
            onClick={() => {
              setCartCount((c) => c + qty);
              showToast(`Added to cart: ${product.title.slice(0, 28)}…`);
            }}
            className="h-[42px] flex-1 rounded-full text-[13px] font-bold text-[#111]"
            style={{ backgroundColor: AMBER }}
          >
            Add to Cart
          </button>
          <button
            onClick={() => setCheckoutOpen(true)}
            className="h-[42px] flex-[1.4] rounded-full text-[13px] font-bold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            Buy Now — {formatTaka(unitPrice * qty)}
          </button>
        </div>

        {/* ===== PART 4: Checkout view ===== */}
        {checkoutOpen && (
          <div className="fixed inset-0 z-[80] overflow-y-auto" style={{ backgroundColor: CANVAS }}>
            <div className={containerCls + " min-h-screen bg-white pb-10 shadow-[0_0_40px_rgba(0,0,0,0.12)]"}>
              <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-gray-100 bg-white px-4 py-3">
                <button onClick={() => setCheckoutOpen(false)} className="text-[16px] font-bold text-gray-800" aria-label="Back">
                  ← Checkout
                </button>
                <span className="ml-auto rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-bold" style={{ color: GREEN }}>
                  🔒 100% Secure Checkout
                </span>
              </header>

              {order ? (
                <div className="px-4 py-8 text-center">
                  <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-50 text-[40px]" style={{ color: GREEN }}>
                    ✓
                  </span>
                  <h2 className="mt-4 text-[20px] font-extrabold text-gray-900">Order Placed Successfully!</h2>
                  <p className="mt-1 text-[13px] text-gray-500">
                    Thank you, {custName}! Your order is confirmed. We will call {custPhone} to confirm delivery.
                  </p>
                  <div className="mx-auto mt-5 max-w-[360px] rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-sm">
                    <p className="flex items-center justify-between text-[14px]">
                      <span className="font-bold text-gray-700">Order ID</span>
                      <span className="font-extrabold" style={{ color: ORANGE }}>
                        #{order.id}
                      </span>
                    </p>
                    <p className="mt-2 flex items-center justify-between text-[13px] text-gray-600">
                      <span>Delivery to</span>
                      <span className="font-bold">{order.district}</span>
                    </p>
                    <p className="mt-2 flex items-center justify-between text-[13px] text-gray-600">
                      <span>Estimated delivery</span>
                      <span className="font-bold">{district === "dhaka" ? "2 - 3 days" : "3 - 5 days"}</span>
                    </p>
                    <p className="mt-2 flex items-center justify-between text-[13px] text-gray-600">
                      <span>Payment</span>
                      <span className="font-bold">{payment === "COD" ? "Cash on Delivery" : payment}</span>
                    </p>
                    <p className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3 text-[15px]">
                      <span className="font-bold text-gray-800">Total Payable</span>
                      <span className="font-extrabold" style={{ color: ORANGE }}>
                        {formatTaka(order.total)}
                      </span>
                    </p>
                    <button
                      onClick={copyOrderId}
                      className="mt-3 w-full rounded-full border py-2 text-[13px] font-bold"
                      style={{ color: ORANGE, borderColor: ORANGE }}
                    >
                      {copiedOrder ? "✓ Order ID Copied!" : "Copy Order ID"}
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setCheckoutOpen(false);
                      setOrder(null);
                      router.push("/");
                    }}
                    className="mt-6 h-[46px] w-full max-w-[360px] rounded-full text-[14px] font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Continue Shopping
                  </button>
                </div>
              ) : (
                <div className="px-4 py-4">
                  {/* Shipping address */}
                  <h2 className="text-[15px] font-extrabold text-gray-900">Shipping Address</h2>
                  <div className="mt-3 space-y-3">
                    <input
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] outline-none focus:border-[#F85606]"
                    />
                    <div className="flex overflow-hidden rounded-xl border border-gray-300 focus-within:border-[#F85606]">
                      <span className="flex items-center border-r border-gray-200 bg-gray-50 px-2.5 text-[13px] font-semibold text-gray-700">
                        🇧🇩 +880
                      </span>
                      <input
                        value={custPhone}
                        onChange={(e) => setCustPhone(e.target.value)}
                        placeholder="17XXXXXXXX"
                        inputMode="tel"
                        className="w-full px-3.5 py-3 text-[14px] outline-none"
                      />
                    </div>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value as "dhaka" | "outside")}
                      className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-3 text-[14px] outline-none focus:border-[#F85606]"
                      aria-label="District"
                    >
                      <option value="dhaka">Dhaka City — Delivery {hasFreeDelivery ? "FREE" : "৳60"}</option>
                      <option value="outside">Outside Dhaka — Delivery {hasFreeDelivery ? "FREE" : "৳120"}</option>
                    </select>
                    <textarea
                      value={custAddress}
                      onChange={(e) => setCustAddress(e.target.value)}
                      placeholder="Full Street Address (House, Road, Area)"
                      rows={2}
                      className="w-full rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] outline-none focus:border-[#F85606]"
                    />
                  </div>

                  {/* Package summary */}
                  <h2 className="mt-6 text-[15px] font-extrabold text-gray-900">📦 Package 1 — Sold by {details.sellerName}</h2>
                  <div className="mt-3 flex gap-3 rounded-2xl border border-gray-200 p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={gallery[0]} alt={product.title} className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[13px] font-bold leading-snug text-gray-900">{product.title}</p>
                      <p className="mt-0.5 text-[12px] text-gray-500">
                        {color} · {selectedPkg.label}
                        {selectedPkg.extra > 0 && ` (+${formatTaka(selectedPkg.extra)})`}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <button
                            onClick={() => setQty((q) => Math.max(1, q - 1))}
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-[15px] font-bold"
                            aria-label="Decrease quantity"
                          >
                            −
                          </button>
                          <span className="w-5 text-center text-[13px] font-bold">{qty}</span>
                          <button
                            onClick={() => setQty((q) => Math.min(details.stock, q + 1))}
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-[15px] font-bold"
                            aria-label="Increase quantity"
                          >
                            +
                          </button>
                        </span>
                        <span className="text-[15px] font-extrabold" style={{ color: ORANGE }}>
                          {formatTaka(unitPrice * qty)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Voucher */}
                  <h2 className="mt-6 text-[15px] font-extrabold text-gray-900">Voucher Code</h2>
                  <div className="mt-3 flex gap-2">
                    <input
                      value={voucher}
                      onChange={(e) => {
                        setVoucher(e.target.value);
                        setVoucherApplied(false);
                      }}
                      placeholder="Enter code (try LOVE100)"
                      className="w-full rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] uppercase outline-none focus:border-[#F85606]"
                    />
                    <button
                      onClick={applyVoucher}
                      className="shrink-0 rounded-full px-5 text-[13px] font-bold text-white"
                      style={{ backgroundColor: voucherApplied ? GREEN : ORANGE }}
                    >
                      {voucherApplied ? "✓ Applied" : "Apply"}
                    </button>
                  </div>
                  {voucherApplied && (
                    <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-[13px] font-bold" style={{ color: GREEN }}>
                      🎉 LOVE100 applied — you saved ৳100!
                    </p>
                  )}

                  {/* Payment methods */}
                  <h2 className="mt-6 text-[15px] font-extrabold text-gray-900">Payment Method</h2>
                  <div className="mt-3 space-y-2">
                    {(
                      [
                        ["COD", "💵 Cash on Delivery (COD)", "Recommended"],
                        ["bKash", "📱 bKash Payment", ""],
                        ["Nagad", "🔥 Nagad Payment", ""],
                        ["Card", "💳 Visa / Mastercard", ""],
                      ] as const
                    ).map(([key, label, tag]) => (
                      <button
                        key={key}
                        onClick={() => setPayment(key)}
                        className={`flex w-full items-center gap-2 rounded-xl border px-3.5 py-3 text-left text-[14px] font-bold ${payment === key ? "bg-orange-50" : "bg-white"}`}
                        style={payment === key ? { borderColor: ORANGE } : { borderColor: "#E5E7EB" }}
                      >
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2"
                          style={payment === key ? { borderColor: ORANGE } : { borderColor: "#D1D5DB" }}
                        >
                          {payment === key && <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: ORANGE }} />}
                        </span>
                        <span className="flex-1">{label}</span>
                        {tag && (
                          <span className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ backgroundColor: GREEN }}>
                            {tag}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Price breakdown */}
                  <h2 className="mt-6 text-[15px] font-extrabold text-gray-900">Price Breakdown</h2>
                  <div className="mt-3 space-y-1.5 rounded-2xl border border-gray-200 p-4 text-[14px]">
                    <p className="flex justify-between text-gray-700">
                      <span>Item Subtotal ({qty} × {formatTaka(unitPrice)})</span>
                      <span>{formatTaka(subtotal)}</span>
                    </p>
                    <p className="flex justify-between text-gray-700">
                      <span>Delivery Fee ({district === "dhaka" ? "Dhaka City" : "Outside Dhaka"})</span>
                      <span>{deliveryFee === 0 ? "FREE" : formatTaka(deliveryFee)}</span>
                    </p>
                    {voucherApplied && (
                      <p className="flex justify-between font-bold" style={{ color: GREEN }}>
                        <span>Voucher Discount (LOVE100)</span>
                        <span>−{formatTaka(voucherDiscount)}</span>
                      </p>
                    )}
                    <p className="flex justify-between border-t border-gray-100 pt-2.5 text-[16px] font-extrabold">
                      <span>Total Payable</span>
                      <span style={{ color: ORANGE }}>{formatTaka(grandTotal)}</span>
                    </p>
                  </div>

                  {formError && (
                    <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">{formError}</p>
                  )}
                  <button
                    onClick={placeOrder}
                    className="mt-4 h-[48px] w-full rounded-full text-[15px] font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Place Order — {formatTaka(grandTotal)}
                  </button>
                  <p className="mt-2 text-center text-[11px] text-gray-400">
                    By placing this order you agree to Love Bazar&apos;s 7-day return policy.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-[120px] left-1/2 z-[90] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-3 text-center text-[13px] font-semibold text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
