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
import BangladeshAddressSelects from "@/app/[store_slug]/[product_slug]/BangladeshAddressSelects";
import {
  isDhakaDistrict,
  isValidAddressSelection,
  type BdAddressValue,
} from "@/lib/bd-address";
import { Check, ShieldCheck } from "lucide-react";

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
  const [order, setOrder] = useState<null | {
    id: string;
    total: number;
    district: string;
    upazila: string;
    address: string;
    zone: "inside_dhaka" | "outside_dhaka";
    payment: "COD" | "bKash" | "Nagad";
    deliveryFee: number;
    discount: number;
  }>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Form state (checkout) — new design (prompt §§4–7): cascading
  // Division / District / Upazila selects, zone derived from district.
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [email, setEmail] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [bdAddress, setBdAddress] = useState<BdAddressValue>({ division: "", district: "", upazila: "" });
  const [addressText, setAddressText] = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [zone, setZone] = useState<"inside_dhaka" | "outside_dhaka">("inside_dhaka");
  const [payment, setPayment] = useState<"COD" | "bKash" | "Nagad">("COD");
  const [voucher, setVoucher] = useState("");
  const [voucherApplied, setVoucherApplied] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [copiedOrder, setCopiedOrder] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [copiedSeller, setCopiedSeller] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);

  // DEMO placeholder seller number (known fake — see
  // DEMO_CHECKOUT_REBUILD_REPORT.md). Never presented as a real seller
  // number; the demo checkout creates no real order.
  const SELLER_NUMBER = "01712-345678";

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
    setFieldErrors({});
    setEmail("");
    setBdAddress({ division: "", district: "", upazila: "" });
    setAddressText("");
    setDeliveryInstructions("");
    setZone("inside_dhaka");
    setPayment("COD");
    setSenderNumber("");
    setTrxId("");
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

  // Related grid: live search filter + tab sort.
  const filteredRelated = useMemo(() => {
    let list = related;
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((p) => p.title.toLowerCase().includes(q));
    if (relatedTab === "bestselling") list = [...list].sort((a, b) => b.reviews - a.reviews);
    if (relatedTab === "toprated") list = [...list].sort((a, b) => b.rating - a.rating);
    return list;
  }, [related, query, relatedTab]);

  // Checkout pricing (prompt §§6, 10). Zone is derived from the selected
  // district (Dhaka -> Inside Dhaka, any other -> Outside Dhaka). The
  // delivery fee comes from the product's own delivery charges
  // (deliveryInside / deliveryOutside — the charges the seller writes
  // in Add Product; ৳60 / ৳130 for the sample products). FREE only
  // when the charge is 0 or the order meets the product's
  // free-delivery threshold — never from a badge.
  const subtotal = unitPrice * qty;
  const zoneLocked = bdAddress.district !== "";
  const isDhaka = zone === "inside_dhaka";
  const voucherDiscount = voucherApplied ? 100 : 0;
  const baseDeliveryCharge = isDhaka ? product.deliveryInside : product.deliveryOutside;
  const isFreeDelivery =
    product.freeDeliveryAbove != null &&
    subtotal - voucherDiscount >= product.freeDeliveryAbove;
  const deliveryFee = baseDeliveryCharge === 0 || isFreeDelivery ? 0 : baseDeliveryCharge;
  // Product discount from the demo product's own listed prices
  // (oldPrice vs price) — the "regular vs sale" idea from the real
  // checkout's savings. The Subtotal row below shows the REGULAR
  // price, so this discount IS deducted there and the price rows add
  // up. 0 when the product has no struck-through price.
  const productDiscount = Math.max(0, product.oldPrice - product.price) * qty;
  // Regular-price subtotal: (oldPrice + package extra) x qty when a
  // discount applies, else the sale subtotal. listSubtotal minus
  // productDiscount always equals subtotal, so the displayed Total
  // Payable (grandTotal) never changes.
  const listSubtotal =
    productDiscount > 0 ? (product.oldPrice + selectedPkg.extra) * qty : subtotal;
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

  // Delivery-address change (prompt §5): Division change resets
  // District + Upazila, District change resets Upazila; the zone is
  // derived from the district as soon as one is chosen.
  const handleAddressChange = (next: BdAddressValue) => {
    setBdAddress(next);
    if (next.district && next.district !== bdAddress.district) {
      setZone(isDhakaDistrict(next.district) ? "inside_dhaka" : "outside_dhaka");
    }
    setFieldErrors((prev) => {
      const nextErrs = { ...prev };
      if (next.division !== bdAddress.division) {
        delete nextErrs.division;
        delete nextErrs.district;
        delete nextErrs.upazila;
      } else if (next.district !== bdAddress.district) {
        delete nextErrs.district;
        delete nextErrs.upazila;
      } else {
        delete nextErrs.upazila;
      }
      return nextErrs;
    });
  };

  const PHONE_RE = /^01[3-9]\d{8}$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const TRX_ID_RE = /^[A-Za-z0-9]{8,15}$/;

  const placeOrder = () => {
    const errs: Record<string, string> = {};
    if (custName.trim().length < 2) errs.name = "Please enter your full name.";
    if (!PHONE_RE.test(custPhone.replace(/[^0-9]/g, ""))) {
      errs.phone = "Please enter a valid Bangladesh mobile number (01XXXXXXXXX).";
    }
    if (email.trim() && !EMAIL_RE.test(email.trim())) {
      errs.email = "Please enter a valid email address.";
    }
    if (altPhone.trim() && !PHONE_RE.test(altPhone.replace(/[^0-9]/g, ""))) {
      errs.altPhone = "Please enter a valid Bangladesh mobile number (01XXXXXXXXX).";
    }
    if (!bdAddress.division) errs.division = "Please select your division.";
    if (!bdAddress.district) errs.district = "Please select your district.";
    if (!bdAddress.upazila) errs.upazila = "Please select your upazila / thana.";
    if (
      bdAddress.division &&
      bdAddress.district &&
      bdAddress.upazila &&
      !isValidAddressSelection(bdAddress.division, bdAddress.district, bdAddress.upazila)
    ) {
      errs.upazila = "This upazila / thana does not belong to the selected district.";
    }
    if (!addressText.trim()) errs.address = "Please enter your full delivery address.";
    if (payment === "bKash" || payment === "Nagad") {
      if (!PHONE_RE.test(senderNumber.replace(/[^0-9]/g, ""))) {
        errs.senderNumber = `Please enter your ${payment} sender number (01XXXXXXXXX).`;
      }
      if (!TRX_ID_RE.test(trxId.trim())) {
        errs.trxId = "Please enter a valid Transaction ID (8–15 letters or digits).";
      }
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    // DEMO ONLY: no API call, no real order. The order ID is generated
    // locally, exactly as the old demo checkout did.
    const orderId = `LB-${Math.floor(10000 + Math.random() * 89999)}`;
    setOrder({
      id: orderId,
      total: grandTotal,
      district: bdAddress.district,
      upazila: bdAddress.upazila,
      address: addressText.trim(),
      zone,
      payment,
      deliveryFee,
      discount: voucherDiscount,
    });
  };

  const copySellerNumber = async () => {
    try {
      await navigator.clipboard.writeText(SELLER_NUMBER.replace("-", ""));
    } catch {
      /* clipboard unavailable — still show feedback */
    }
    setCopiedSeller(true);
    showToast("Seller number copied!");
    setTimeout(() => setCopiedSeller(false), 2000);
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
      {/* Dual-view toggle — desktop only, never overlaps the mobile header */}
      <button
        onClick={() => setView(view === "mobile" ? "desktop" : "mobile")}
        className="fixed right-3 top-3 z-[70] hidden rounded-full bg-gray-900/85 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg lg:flex"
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
            <span className="flex h-[36px] w-[36px] flex-col items-center justify-center rounded-md text-[7px] font-extrabold leading-[1.1] text-white" style={{ background: `linear-gradient(135deg, ${PINK}, ${ORANGE})` }}>
              <span>DIGITAL</span>
              <span>GOODS</span>
            </span>
            <button
              onClick={() => showToast(cartCount === 0 ? "Your cart is empty." : `${cartCount} item(s) in your cart.`)}
              className="relative flex h-[36px] w-[36px] items-center justify-center rounded-md border border-gray-200 bg-white text-[18px]"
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
              <p>📍 Standard Delivery (Dhaka / All Bangladesh) · <span className="font-bold">2 - 4 Days</span> · <span className="font-bold" style={{ color: GREEN }}>{deliveryFee === 0 ? "FREE" : formatTaka(deliveryFee)}</span></p>
              <p>💵 Cash on Delivery Available</p>
              <p>✅ Open Box Check Available</p>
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
                </p>
                <p className="text-[11px] text-gray-500">Active 5 minutes ago · Dhaka, Bangladesh</p>
              </div>
              <Link
                href="/store/gadget-zone-bd"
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

          {/* 5. Highlights, description, specs, box, warranty, reviews */}
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Highlights</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-gray-700">
              {details.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Product Description</p>
            <div className={`mt-2 space-y-2.5 ${descExpanded ? "" : "[display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:4] overflow-hidden"}`}>
              {details.description.map((para, i) => (
                <p key={i} className="text-[13px] leading-relaxed text-gray-700">
                  {para}
                </p>
              ))}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={details.showcaseImage}
              alt={product.title}
              className="mt-3 w-full rounded-xl object-cover"
              loading="lazy"
            />
            <button
              onClick={() => setDescExpanded((e) => !e)}
              className="mt-3 w-full rounded-full border py-2 text-[13px] font-bold"
              style={{ color: ORANGE, borderColor: ORANGE }}
            >
              {descExpanded ? "Show Less ▲" : "View More ▼"}
            </button>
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
            <p className="text-[14px] font-bold text-gray-900">What&apos;s in the Box</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {details.boxContents.map((b, i) => (
                <div key={b} className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50 px-3 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white" style={{ backgroundColor: ORANGE }}>
                    {i + 1}
                  </span>
                  <span className="text-[12px] font-semibold leading-snug text-gray-800">{b}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="mt-2 bg-white p-3">
            <p className="text-[14px] font-bold text-gray-900">Warranty & Returns</p>
            <p className="mt-2 text-[13px] leading-relaxed text-gray-700">{details.warranty}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-gray-50 py-3">
                <p className="text-[17px]">↩️</p>
                <p className="mt-1 text-[11px] font-bold text-gray-800">7-Day Return</p>
                <p className="text-[10px] text-gray-500">Easy return</p>
              </div>
              <div className="rounded-xl bg-gray-50 py-3">
                <p className="text-[17px]">🛡️</p>
                <p className="mt-1 text-[11px] font-bold text-gray-800">Buyer Protection</p>
                <p className="text-[10px] text-gray-500">Full refund if damaged</p>
              </div>
              <div className="rounded-xl bg-gray-50 py-3">
                <p className="text-[17px]">💵</p>
                <p className="mt-1 text-[11px] font-bold text-gray-800">Cash on Delivery</p>
                <p className="text-[10px] text-gray-500">Pay after checking</p>
              </div>
            </div>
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
          <Link href="/store/gadget-zone-bd" className="flex w-[52px] shrink-0 flex-col items-center text-[11px] font-bold text-gray-700">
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

        {/* ===== PART 4: Checkout view — NEW design (prompt §§2–11) ===== */}
        {checkoutOpen && (
          <div className="fixed inset-0 z-[80] overflow-y-auto" style={{ backgroundColor: CANVAS }}>
            <div className={containerCls + " min-h-screen bg-white pb-10 shadow-[0_0_40px_rgba(0,0,0,0.12)]"}>
              {/* Minimal checkout header (prompt §3): seller identity +
                  Checkout title + Secure Checkout badge. */}
              <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gray-100 bg-white px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    onClick={() => setCheckoutOpen(false)}
                    className="shrink-0 text-[20px] font-bold leading-none text-gray-800"
                    aria-label="Back"
                  >
                    ←
                  </button>
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    {details.sellerName.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-gray-900">{details.sellerName}</p>
                    <h2 className="text-lg font-extrabold leading-tight text-gray-900">Checkout</h2>
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1.5 text-xs font-bold text-green-700">
                  <ShieldCheck size={15} strokeWidth={2.5} />
                  Secure Checkout
                </span>
              </header>

              {order ? (
                <main className="mx-auto max-w-xl px-4 py-10">
                  <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                      <svg
                        className="h-8 w-8 text-green-600"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <h1 className="text-2xl font-extrabold text-gray-900">Order Placed</h1>
                    <p className="mt-2 text-sm text-gray-600">
                      Thank you! Your order has been placed successfully.
                    </p>
                    <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Order ID
                    </p>
                    <p className="text-2xl font-extrabold" style={{ color: ORANGE }}>
                      {order.id}
                    </p>
                    <p className="mt-3 text-sm text-gray-700">
                      {order.payment === "COD"
                        ? "Total to pay on delivery"
                        : `Total (${order.payment})`}
                      : <span className="font-bold">{formatTaka(order.total)}</span>
                    </p>
                    <p className="mt-2 text-sm text-gray-700">
                      Payment:{" "}
                      <span className="font-bold">
                        {order.payment === "COD"
                          ? "Unpaid — pay when your order arrives"
                          : "Pending Verification — we will verify your TrxID"}
                      </span>
                    </p>
                    <div className="mx-auto mt-4 max-w-sm rounded-xl bg-gray-50 p-3 text-left text-sm">
                      <p className="font-bold text-gray-900">Delivery Address</p>
                      <p className="mt-1 text-gray-700">{custName}</p>
                      <p className="text-gray-700">{custPhone}</p>
                      <p className="text-gray-700">{order.address}</p>
                      <p className="text-gray-700">
                        {order.upazila}, {order.district}
                      </p>
                      <p className="text-gray-700">
                        {order.zone === "inside_dhaka" ? "Inside Dhaka" : "Outside Dhaka"}
                      </p>
                      <div className="mt-2 flex justify-between border-t border-gray-200 pt-2">
                        <span className="text-gray-600">Delivery Charge</span>
                        <span className="font-semibold">
                          {order.deliveryFee === 0 ? "FREE" : formatTaka(order.deliveryFee)}
                        </span>
                      </div>
                      {order.discount > 0 && (
                        <div className="flex justify-between py-0.5">
                          <span className="text-gray-600">Coupon discount</span>
                          <span className="font-semibold text-green-700">
                            −{formatTaka(order.discount)}
                          </span>
                        </div>
                      )}
                      <p className="mt-1 text-gray-700">
                        Estimated delivery:{" "}
                        <span className="font-bold">
                          {order.zone === "inside_dhaka" ? "2 - 3 days" : "3 - 5 days"}
                        </span>
                      </p>
                    </div>
                    <p className="mt-3 text-sm text-gray-600">
                      We will call you shortly to confirm your order. Please keep your
                      phone nearby.
                    </p>
                    <button
                      onClick={copyOrderId}
                      className="mt-4 w-full rounded-full border py-2 text-[13px] font-bold"
                      style={{ color: ORANGE, borderColor: ORANGE }}
                    >
                      {copiedOrder ? "✓ Order ID Copied!" : "Copy Order ID"}
                    </button>
                    <button
                      onClick={() => setTrackOpen(true)}
                      className="mt-2 w-full rounded-full border py-2 text-[13px] font-bold text-gray-700"
                      style={{ borderColor: "#D1D5DB" }}
                    >
                      📦 Track My Order
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setCheckoutOpen(false);
                      setOrder(null);
                      router.push("/");
                    }}
                    className="mt-4 h-[46px] w-full rounded-full text-[14px] font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Continue Shopping
                  </button>
                </main>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    placeOrder();
                  }}
                  noValidate
                >
                  <div className="px-4 py-4">
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                      {/* ---------------- LEFT: form sections ---------------- */}
                      <div className="min-w-0 space-y-5">
                        {/* Contact Information (prompt §4) */}
                        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                          <h3 className="text-base font-extrabold text-gray-900">
                            Contact Information
                          </h3>
                          <div className="mt-4 space-y-4">
                            <div>
                              <label htmlFor="demo-cust-name" className="text-sm font-bold text-gray-800">
                                Full Name
                              </label>
                              <input
                                id="demo-cust-name"
                                type="text"
                                value={custName}
                                onChange={(e) => {
                                  setCustName(e.target.value);
                                  if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: "" }));
                                }}
                                placeholder="Your full name"
                                autoComplete="name"
                                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                              />
                              {fieldErrors.name && (
                                <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.name}</p>
                              )}
                            </div>

                            <div>
                              <label htmlFor="demo-cust-phone" className="text-sm font-bold text-gray-800">
                                Mobile Number
                              </label>
                              <input
                                id="demo-cust-phone"
                                type="tel"
                                inputMode="numeric"
                                value={custPhone}
                                onChange={(e) => {
                                  const v = e.target.value.replace(/[^\d]/g, "").slice(0, 11);
                                  setCustPhone(v);
                                  if (fieldErrors.phone && PHONE_RE.test(v)) {
                                    setFieldErrors((p) => ({ ...p, phone: "" }));
                                  }
                                }}
                                placeholder="01XXXXXXXXX"
                                autoComplete="tel"
                                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                              />
                              {fieldErrors.phone ? (
                                <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.phone}</p>
                              ) : (
                                <p className="mt-1 text-xs text-gray-500">
                                  11-digit Bangladesh number starting with 01.
                                </p>
                              )}
                            </div>

                            <div>
                              <label htmlFor="demo-cust-email" className="text-sm font-bold text-gray-800">
                                Email Address <span className="font-normal text-gray-500">(optional)</span>
                              </label>
                              <input
                                id="demo-cust-email"
                                type="email"
                                value={email}
                                onChange={(e) => {
                                  setEmail(e.target.value);
                                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" }));
                                }}
                                placeholder="you@example.com"
                                autoComplete="email"
                                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                              />
                              {fieldErrors.email ? (
                                <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.email}</p>
                              ) : (
                                <p className="mt-1 text-xs text-gray-500">
                                  Optional — only used for order updates.
                                </p>
                              )}
                            </div>

                            <div>
                              <label htmlFor="demo-cust-alt-phone" className="text-sm font-bold text-gray-800">
                                Alternative Phone <span className="font-normal text-gray-500">(optional)</span>
                              </label>
                              <input
                                id="demo-cust-alt-phone"
                                type="tel"
                                inputMode="numeric"
                                value={altPhone}
                                onChange={(e) => {
                                  const v = e.target.value.replace(/[^\d]/g, "").slice(0, 11);
                                  setAltPhone(v);
                                  if (fieldErrors.altPhone && PHONE_RE.test(v)) {
                                    setFieldErrors((p) => ({ ...p, altPhone: "" }));
                                  }
                                }}
                                placeholder="01XXXXXXXXX"
                                autoComplete="tel"
                                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                              />
                              {fieldErrors.altPhone ? (
                                <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.altPhone}</p>
                              ) : (
                                <p className="mt-1 text-xs text-gray-500">
                                  Another number where the courier can reach you.
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Delivery Address (prompt §5) */}
                        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                          <h3 className="text-base font-extrabold text-gray-900">
                            Delivery Address
                          </h3>
                          <div className="mt-4 space-y-4">
                            <BangladeshAddressSelects
                              value={bdAddress}
                              required
                              errors={fieldErrors}
                              idPrefix="demo-bd-address"
                              onChange={handleAddressChange}
                            />

                            <div>
                              <label htmlFor="demo-cust-address" className="text-sm font-bold text-gray-800">
                                Full Delivery Address
                              </label>
                              <textarea
                                id="demo-cust-address"
                                value={addressText}
                                onChange={(e) => {
                                  setAddressText(e.target.value);
                                  if (fieldErrors.address) setFieldErrors((p) => ({ ...p, address: "" }));
                                }}
                                placeholder="House, road, area, village"
                                rows={3}
                                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                              />
                              {fieldErrors.address && (
                                <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.address}</p>
                              )}
                            </div>

                            <div>
                              <label htmlFor="demo-delivery-instructions" className="text-sm font-bold text-gray-800">
                                Order Note <span className="font-normal text-gray-500">(optional)</span>
                              </label>
                              <textarea
                                id="demo-delivery-instructions"
                                value={deliveryInstructions}
                                onChange={(e) => setDeliveryInstructions(e.target.value)}
                                placeholder="e.g. Call before delivery, leave with the guard"
                                rows={2}
                                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Shipping Method (prompt §6) */}
                        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                          <h3 className="text-base font-extrabold text-gray-900">
                            Shipping Method
                          </h3>
                          <div className="mt-4 grid grid-cols-2 gap-2">
                            {(
                              [
                                { id: "inside_dhaka" as const, label: "Inside Dhaka", charge: product.deliveryInside },
                                { id: "outside_dhaka" as const, label: "Outside Dhaka", charge: product.deliveryOutside },
                              ] as const
                            ).map((z) => (
                              <button
                                key={z.id}
                                type="button"
                                disabled={zoneLocked}
                                aria-pressed={zone === z.id}
                                onClick={() => setZone(z.id)}
                                className={`relative rounded-xl border-2 px-3 py-2.5 text-left ${
                                  zone === z.id
                                    ? "border-[#F85606] bg-orange-50"
                                    : "border-gray-200 bg-white"
                                } ${zoneLocked ? "cursor-not-allowed opacity-70" : ""}`}
                              >
                                {zone === z.id && (
                                  <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#F85606] text-white">
                                    <Check size={12} strokeWidth={3.5} />
                                  </span>
                                )}
                                <span className="block pr-6 text-sm font-bold text-gray-900">{z.label}</span>
                                <span className="block text-xs text-gray-600">
                                  {z.charge === 0 || isFreeDelivery ? (
                                    <span className="font-bold text-green-700">FREE delivery</span>
                                  ) : (
                                    <>Delivery {formatTaka(z.charge)}</>
                                  )}
                                </span>
                              </button>
                            ))}
                          </div>
                          {zoneLocked && (
                            <p className="mt-2 text-xs text-gray-500">
                              Delivery zone is set from your district.
                            </p>
                          )}
                        </div>

                        {/* Payment Method (prompt §7) */}
                        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                          <h3 className="text-base font-extrabold text-gray-900">
                            Payment Method
                          </h3>
                          <div className="mt-4 space-y-2" role="radiogroup" aria-label="Payment method">
                            <button
                              type="button"
                              role="radio"
                              aria-checked={payment === "COD"}
                              onClick={() => setPayment("COD")}
                              className={`flex w-full items-center gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left ${
                                payment === "COD"
                                  ? "border-[#F85606] bg-orange-50"
                                  : "border-gray-200 bg-white"
                              }`}
                            >
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                  payment === "COD" ? "bg-[#F85606] text-white" : "border-2 border-gray-300 text-transparent"
                                }`}
                              >
                                <Check size={12} strokeWidth={3.5} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-bold text-gray-900">
                                  Cash on Delivery
                                </span>
                                <span className="block text-xs text-gray-600">
                                  Pay when you receive the product.
                                </span>
                              </span>
                              <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                                Recommended
                              </span>
                            </button>

                            {(["bKash", "Nagad"] as const).map((m) => {
                              const selected = payment === m;
                              return (
                                <button
                                  key={m}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  onClick={() => setPayment(m)}
                                  className={`flex w-full items-center gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left ${
                                    selected
                                      ? "border-[#F85606] bg-orange-50"
                                      : "border-gray-200 bg-white"
                                  }`}
                                >
                                  <span
                                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                      selected ? "bg-[#F85606] text-white" : "border-2 border-gray-300 text-transparent"
                                    }`}
                                  >
                                    <Check size={12} strokeWidth={3.5} />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold text-gray-900">
                                      {m}
                                    </span>
                                    <span className="block text-xs text-gray-600">
                                      Pay to the seller&apos;s number — TrxID required.
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {(payment === "bKash" || payment === "Nagad") && (
                            <div className="mt-3 space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
                              <div className="rounded-lg border border-gray-200 bg-white px-3 py-2.5">
                                <p className="text-xs font-bold text-gray-500">
                                  Send payment to this {payment} number (Personal)
                                </p>
                                <div className="mt-1.5 flex items-center justify-between gap-2">
                                  <span className="text-base font-extrabold tracking-wide text-gray-900">
                                    {SELLER_NUMBER}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={copySellerNumber}
                                    className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:border-[#F85606] hover:text-[#F85606]"
                                  >
                                    {copiedSeller ? "Copied" : "Copy Number"}
                                  </button>
                                </div>
                                <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
                                  Payment is made directly to the seller. Love Bazar does not
                                  receive or hold these direct seller payments.
                                </p>
                              </div>
                              <div>
                                <label className="mb-1 block text-[12px] font-bold text-gray-800">
                                  Your Sender Number (আপনার বিকাশ/নগদ নাম্বার)
                                </label>
                                <div className="flex h-[46px] items-center overflow-hidden rounded-xl border border-gray-300 bg-white focus-within:border-[#F85606]">
                                  <span className="flex h-full shrink-0 items-center border-r border-gray-200 bg-gray-50 px-2.5 text-[13px] font-semibold text-gray-700">
                                    🇧🇩 +880
                                  </span>
                                  <input
                                    value={senderNumber}
                                    onChange={(e) => {
                                      const v = e.target.value.replace(/[^\d]/g, "").slice(0, 11);
                                      setSenderNumber(v);
                                      if (fieldErrors.senderNumber && PHONE_RE.test(v)) {
                                        setFieldErrors((p) => ({ ...p, senderNumber: "" }));
                                      }
                                    }}
                                    placeholder="01XXXXXXXXX"
                                    inputMode="tel"
                                    className="h-full w-full px-3.5 text-[14px] outline-none"
                                  />
                                </div>
                                {fieldErrors.senderNumber && (
                                  <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.senderNumber}</p>
                                )}
                              </div>
                              <div>
                                <label className="mb-1 block text-[12px] font-bold text-gray-800">
                                  Transaction ID (TrxID) (ট্রানজেকশন আইডি)
                                </label>
                                <input
                                  value={trxId}
                                  onChange={(e) => {
                                    setTrxId(e.target.value.trim());
                                    if (fieldErrors.trxId) setFieldErrors((p) => ({ ...p, trxId: "" }));
                                  }}
                                  placeholder="e.g., 9H7K2L8M1P"
                                  autoComplete="off"
                                  className="h-[46px] w-full rounded-xl border border-gray-300 bg-white px-3.5 text-[14px] outline-none focus:border-[#F85606]"
                                />
                                {fieldErrors.trxId ? (
                                  <p className="mt-1 text-xs font-semibold text-red-600">{fieldErrors.trxId}</p>
                                ) : (
                                  <p className="mt-1 text-xs text-gray-500">
                                    Enter the transaction ID after sending the payment.
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* ---------------- RIGHT: sticky Order Summary (prompt §§8–11) ---------------- */}
                      <aside className="min-w-0 self-start rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-20">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-extrabold text-gray-900">
                            Order Summary
                          </h3>
                          <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">
                            1 product
                          </span>
                        </div>

                        <div className="mt-4 flex gap-3 border-b border-gray-100 pb-4">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={gallery[0]}
                            alt={product.title}
                            className="h-16 w-16 shrink-0 rounded-lg border border-gray-100 object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold leading-snug text-gray-900">
                              {product.title}
                            </p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              {color} · {selectedPkg.label}
                              {selectedPkg.extra > 0 && ` (+${formatTaka(selectedPkg.extra)})`}
                            </p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              {formatTaka(unitPrice)} × {qty}
                            </p>
                            <span className="mt-1.5 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setQty((q) => Math.max(1, q - 1))}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-[15px] font-bold"
                                aria-label="Decrease quantity"
                              >
                                −
                              </button>
                              <span className="w-5 text-center text-[13px] font-bold">{qty}</span>
                              <button
                                type="button"
                                onClick={() => setQty((q) => Math.min(details.stock, q + 1))}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-[15px] font-bold"
                                aria-label="Increase quantity"
                              >
                                +
                              </button>
                            </span>
                          </div>
                          <p className="shrink-0 text-sm font-extrabold text-gray-900">
                            {formatTaka(subtotal)}
                          </p>
                        </div>

                        {/* Coupon Code (prompt §9) — demo LOVE100 only, kept
                            as the known demo voucher (see report). */}
                        <div className="mt-4 border-b border-gray-100 pb-4">
                          <label htmlFor="demo-coupon-code" className="text-sm font-bold text-gray-800">
                            Coupon Code <span className="font-normal text-gray-500">(optional)</span>
                          </label>
                          <div className="mt-1.5 flex gap-2">
                            <input
                              id="demo-coupon-code"
                              type="text"
                              value={voucher}
                              onChange={(e) => {
                                setVoucher(e.target.value.toUpperCase());
                                if (voucherApplied) setVoucherApplied(false);
                              }}
                              placeholder="Enter coupon code"
                              autoComplete="off"
                              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] uppercase outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                            />
                            <button
                              type="button"
                              onClick={applyVoucher}
                              disabled={!voucher.trim()}
                              className="shrink-0 rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                              style={{ backgroundColor: ORANGE }}
                            >
                              Apply
                            </button>
                          </div>
                          {voucherApplied && (
                            <p className="mt-1.5 flex items-center justify-between text-xs font-semibold text-green-700">
                              <span>Coupon LOVE100 applied — you save {formatTaka(voucherDiscount)}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setVoucherApplied(false);
                                  setVoucher("");
                                }}
                                className="font-bold text-gray-500 underline"
                              >
                                Remove
                              </button>
                            </p>
                          )}
                        </div>

                        {/* Price Details (prompt §10) */}
                        <div className="mt-4 space-y-1.5 text-sm">
                          <div className="flex justify-between py-0.5">
                            <span className="text-gray-600">Subtotal</span>
                            <span className="font-semibold text-gray-900">{formatTaka(listSubtotal)}</span>
                          </div>
                          {productDiscount > 0 && (
                            <div className="flex justify-between py-0.5">
                              <span className="text-gray-600">Product Discount</span>
                              <span className="font-semibold text-green-700">
                                −{formatTaka(productDiscount)}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between py-0.5">
                            <span className="text-gray-600">
                              Shipping Fee ({zone === "inside_dhaka" ? "Inside Dhaka" : "Outside Dhaka"})
                              {deliveryFee === 0 && (
                                <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                                  FREE delivery
                                </span>
                              )}
                            </span>
                            <span className="font-semibold text-gray-900">
                              {deliveryFee === 0 ? "৳0" : formatTaka(deliveryFee)}
                            </span>
                          </div>
                          {voucherApplied && (
                            <div className="flex justify-between py-0.5">
                              <span className="text-gray-600">Coupon Discount</span>
                              <span className="font-semibold text-green-700">−{formatTaka(voucherDiscount)}</span>
                            </div>
                          )}
                          <div className="mt-2 flex justify-between border-t border-gray-200 pt-3 text-base">
                            <span className="font-bold text-gray-900">Total Payable</span>
                            <span className="font-extrabold" style={{ color: ORANGE }}>
                              {formatTaka(grandTotal)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={details.stock <= 0}
                          className="mt-4 w-full rounded-xl py-4 text-lg font-extrabold text-white shadow-lg disabled:opacity-60"
                          style={{ backgroundColor: ORANGE }}
                        >
                          {details.stock <= 0 ? "Out of Stock" : `Confirm Order — ${formatTaka(grandTotal)}`}
                        </button>
                        {payment === "COD" && (
                          <p className="mt-2 text-center text-xs text-gray-500">
                            Cash on Delivery — pay when you receive the product.
                          </p>
                        )}
                        <p className="mt-2 text-center text-[11px] text-gray-400">
                          By placing this order you agree to Love Bazar&apos;s 7-day return policy.
                        </p>
                      </aside>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Track Order timeline modal */}
        {trackOpen && order && (
          <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40" onClick={() => setTrackOpen(false)}>
            <div className="w-[min(480px,100%)] rounded-t-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-extrabold text-gray-900">📦 Track Order #{order.id}</p>
                <button onClick={() => setTrackOpen(false)} className="text-xl leading-none text-gray-500" aria-label="Close tracking">
                  ×
                </button>
              </div>
              <p className="mt-1 text-[12px] text-gray-500">
                {details.sellerName} · {order.zone === "inside_dhaka" ? "2 - 3 days" : "3 - 5 days"} delivery
              </p>
              <div className="mt-5">
                {[
                  { label: "Order Placed", sub: "Your order is confirmed", done: true, current: false },
                  { label: "Packed by Seller", sub: "Seller is packing your parcel", done: false, current: true },
                  { label: "Shipped via Courier", sub: "On the way to you", done: false, current: false },
                  { label: "Delivered", sub: "Parcel delivered to you", done: false, current: false },
                ].map((step, i, arr) => (
                  <div key={step.label} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
                        style={{ backgroundColor: step.done ? GREEN : step.current ? ORANGE : "#D1D5DB" }}
                      >
                        {step.done ? "✓" : i + 1}
                      </span>
                      {i < arr.length - 1 && (
                        <span className="w-0.5 flex-1" style={{ backgroundColor: step.done ? GREEN : "#E5E7EB", minHeight: 28 }} />
                      )}
                    </div>
                    <div className="pb-5">
                      <p className={`text-[13px] font-bold ${step.done || step.current ? "text-gray-900" : "text-gray-400"}`}>
                        {step.label}
                        {step.current && (
                          <span className="ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: ORANGE }}>
                            In progress
                          </span>
                        )}
                      </p>
                      <p className="text-[12px] text-gray-500">{step.sub}</p>
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={() => setTrackOpen(false)}
                className="mt-2 h-[44px] w-full rounded-full text-[14px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                Close
              </button>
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
