"use client";

/**
 * Love Bazar SaaS — Part 3: Customer-Facing Single-Product Landing Page
 * Route: /[store_slug]/[product_slug]
 *
 * Paid-traffic landing page for Facebook / TikTok ads. Mobile-first,
 * lean, zero distractions, no login required. Loads the vendor + product
 * from Supabase (Part 1 schema), shows the offer, and submits a COD
 * order to /api/orders/create. Orders are created locked
 * (is_unlocked = false) — the vendor unlocks them with 5 credits.
 *
 * Pixel tracking: Facebook Pixel (PageView on load, Purchase on order)
 * and TikTok Pixel (page on load, CompletePayment on order) fire ONLY
 * when the vendor has the corresponding pixel ID set.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Supabase browser client (public anon key). RLS (Part 1) allows      */
/* public read of active vendors / active products.                     */
/* ------------------------------------------------------------------ */
let cachedClient: ReturnType<typeof createClient> | null = null;
function getSupabase() {
  if (cachedClient) return cachedClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  cachedClient = createClient(url, key);
  return cachedClient;
}

/* ------------------------------------------------------------------ */
/* Types (mirror the Part 1 schema)                                    */
/* ------------------------------------------------------------------ */
type Vendor = {
  id: string;
  store_name: string;
  store_slug: string;
  logo_url: string | null;
  phone: string | null;
  fb_pixel_id: string | null;
  tiktok_pixel_id: string | null;
  whatsapp_number: string | null;
  is_active: boolean;
};

type Product = {
  id: string;
  vendor_id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[] | null;
  video_url: string | null;
  description: string | null;
  bullet_benefits: string[] | null;
  review_images: string[] | null;
  delivery_inside_dhaka: number;
  delivery_outside_dhaka: number;
  is_active: boolean;
};

type DeliveryZone = "inside_dhaka" | "outside_dhaka";

const PHONE_RE = /^01[3-9]\d{8}$/;
const BRAND = "#F85606";
const LOW_STOCK_AT = 20;
const STOCK_BAR_MAX = 50;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
function fmt(n: number): string {
  return `৳${Number(n).toLocaleString("en-US")}`;
}

function toWaLink(num: string | null | undefined): string | null {
  if (!num) return null;
  const d = num.replace(/\D/g, "");
  if (!d) return null;
  const intl = d.startsWith("880")
    ? d
    : d.startsWith("0")
      ? `880${d.slice(1)}`
      : d;
  return `https://wa.me/${intl}`;
}

function toTelLink(num: string | null | undefined): string | null {
  if (!num) return null;
  const d = num.replace(/\D/g, "");
  if (!d) return null;
  const intl = d.startsWith("880")
    ? d
    : d.startsWith("0")
      ? `880${d.slice(1)}`
      : d;
  return `tel:+${intl}`;
}

type VideoEmbed = { kind: "youtube" | "facebook"; src: string } | null;

/** Convert a YouTube or Facebook video URL into an embeddable URL. */
function toVideoEmbed(raw: string | null | undefined): VideoEmbed {
  if (!raw) return null;
  const url = raw.trim();
  if (!url) return null;
  const yt = url.match(
    /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/
  );
  if (yt) {
    return { kind: "youtube", src: `https://www.youtube.com/embed/${yt[1]}` };
  }
  if (/facebook\.com|fb\.watch/.test(url)) {
    return {
      kind: "facebook",
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        url
      )}&show_text=false&width=560`,
    };
  }
  return null;
}

/** Live countdown to midnight (the special offer ends tonight). */
function useCountdownToMidnight() {
  const [left, setLeft] = useState({ h: 0, m: 0, s: 0 });
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const end = new Date(now);
      end.setHours(24, 0, 0, 0);
      const diff = Math.max(0, end.getTime() - now.getTime());
      setLeft({
        h: Math.floor(diff / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return left;
}

/* ------------------------------------------------------------------ */
/* Pixel helpers (fire only when the vendor set a pixel ID)             */
/* ------------------------------------------------------------------ */
function initFacebookPixel(pixelId: string) {
  if (typeof window === "undefined") return;
  const w = window as unknown as Record<string, any>;
  if (w.fbq) {
    w.fbq("init", pixelId);
    w.fbq("track", "PageView");
    return;
  }
  (function (f: any, b: Document, e: string, v: string) {
    if (f.fbq) return;
    // `n` is the standard fbq stub: a function object that also carries
    // queue/push/loaded/version fields. Typed as `any` because those
    // extra fields are not part of a plain function type.
    const n: any = (f.fbq = function (...args: any[]) {
      if (n.callMethod) n.callMethod.apply(n, args);
      else n.queue.push(args);
    });
    if (!f._fbq) f._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = "2.0";
    n.queue = [];
    const t = b.createElement(e) as HTMLScriptElement;
    t.async = true;
    t.src = v;
    const s = b.getElementsByTagName(e)[0];
    if (s.parentNode) s.parentNode.insertBefore(t, s);
  })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
  (window as unknown as Record<string, any>).fbq("init", pixelId);
  (window as unknown as Record<string, any>).fbq("track", "PageView");
}

function initTikTokPixel(pixelId: string) {
  if (typeof window === "undefined") return;
  const w = window as unknown as Record<string, any>;
  if (w.ttq) {
    w.ttq.page();
    return;
  }
  (function (win: any, doc: Document, t: string) {
    win.TiktokAnalyticsObject = t;
    const ttq = (win[t] = win[t] || []);
    ttq.methods = [
      "page", "track", "identify", "instances", "debug", "on", "off",
      "once", "ready", "alias", "group", "enableCookie", "disableCookie",
      "hold", "reveal", "load", "events",
    ];
    ttq.setAndDefer = function (o: any, m: string) {
      o[m] = function () {
        o.push([m].concat(Array.prototype.slice.call(arguments, 0)));
      };
    };
    for (let i = 0; i < ttq.methods.length; i++) {
      ttq.setAndDefer(ttq, ttq.methods[i]);
    }
    ttq.instance = function (id: string) {
      const e = ttq._i[id] || [];
      for (let n = 0; n < ttq.methods.length; n++) {
        ttq.setAndDefer(e, ttq.methods[n]);
      }
      return e;
    };
    ttq.load = function (id: string) {
      const e = "https://analytics.tiktok.com/i18n/pixel/events.js";
      ttq._i = ttq._i || {};
      ttq._i[id] = [];
      ttq._i[id]._u = e;
      const o = doc.createElement("script");
      o.type = "text/javascript";
      o.async = true;
      o.src = `${e}?sdkid=${id}&lib=${t}`;
      const a = doc.getElementsByTagName("script")[0];
      if (a.parentNode) a.parentNode.insertBefore(o, a);
    };
    ttq.load(pixelId);
    ttq.page();
  })(window, document, "ttq");
}

function trackPurchase(total: number, vendor: Vendor | null) {
  if (typeof window === "undefined" || !vendor) return;
  const w = window as unknown as Record<string, any>;
  if (vendor.fb_pixel_id && typeof w.fbq === "function") {
    w.fbq("track", "Purchase", { value: total, currency: "BDT" });
  }
  if (vendor.tiktok_pixel_id && w.ttq && typeof w.ttq.track === "function") {
    w.ttq.track("CompletePayment", { value: total, currency: "BDT" });
  }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function ProductLandingPage() {
  const params = useParams();
  const storeSlug = String(params.store_slug ?? "");
  const productSlug = String(params.product_slug ?? "");

  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [selectedImage, setSelectedImage] = useState(0);
  const [qty, setQty] = useState(1);
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [nameError, setNameError] = useState("");
  const [address, setAddress] = useState("");
  const [addressError, setAddressError] = useState("");
  const [zone, setZone] = useState<DeliveryZone>("inside_dhaka");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [placed, setPlaced] = useState(false);
  const [orderNumber, setOrderNumber] = useState<number | null>(null);
  const [placedTotal, setPlacedTotal] = useState(0);

  const countdown = useCountdownToMidnight();
  const touchStartX = useRef<number | null>(null);

  /* ---- Load vendor + product ---- */
  useEffect(() => {
    if (!storeSlug || !productSlug) {
      setLoadError("Invalid store or product link.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const sb = getSupabase();
        const { data: v, error: vErr } = await sb
          .from("public_stores")
          .select(
            "id, store_name, store_slug, logo_url, phone, fb_pixel_id, tiktok_pixel_id, whatsapp_number, is_active"
          )
          .eq("store_slug", storeSlug)
          .eq("is_active", true)
          .single();
        if (vErr || !v) {
          if (!cancelled) {
            setLoadError("Store not available.");
            setLoading(false);
          }
          return;
        }
        const vendorRow = v as Vendor;
        const { data: p, error: pErr } = await sb
          .from("products")
          .select(
            "id, vendor_id, title, slug, regular_price, offer_price, stock_quantity, images, video_url, description, bullet_benefits, review_images, delivery_inside_dhaka, delivery_outside_dhaka, is_active"
          )
          .eq("vendor_id", vendorRow.id)
          .eq("slug", productSlug)
          .eq("is_active", true)
          .single();
        if (pErr || !p) {
          if (!cancelled) {
            setLoadError("Product not found.");
            setLoading(false);
          }
          return;
        }
        if (!cancelled) {
          setVendor(vendorRow);
          setProduct(p as Product);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setLoadError("Could not load this page. Please try again.");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeSlug, productSlug]);

  /* ---- Pixels: PageView on load (only when the vendor set an ID) ---- */
  useEffect(() => {
    if (!vendor) return;
    if (vendor.fb_pixel_id) initFacebookPixel(vendor.fb_pixel_id);
    if (vendor.tiktok_pixel_id) initTikTokPixel(vendor.tiktok_pixel_id);
  }, [vendor]);

  /* ---- Derived values ---- */
  const images = useMemo(() => (product?.images ?? []).filter(Boolean), [product]);
  const video = useMemo(() => toVideoEmbed(product?.video_url), [product]);
  const unitPrice = product ? (product.offer_price ?? product.regular_price) : 0;
  const hasDiscount =
    !!product && product.offer_price != null && product.offer_price < product.regular_price;
  const savings =
    hasDiscount && product ? product.regular_price - (product.offer_price as number) : 0;
  const savingsPct =
    hasDiscount && product ? Math.round((savings / product.regular_price) * 100) : 0;
  const inStock = (product?.stock_quantity ?? 0) > 0;
  const maxQty = Math.max(1, product?.stock_quantity ?? 1);
  const isLowStock =
    !!product && product.stock_quantity > 0 && product.stock_quantity <= LOW_STOCK_AT;
  const stockPct = product
    ? Math.max(4, Math.min(100, Math.round((product.stock_quantity / STOCK_BAR_MAX) * 100)))
    : 0;
  const subtotal = unitPrice * qty;
  const deliveryCharge = product
    ? zone === "inside_dhaka"
      ? product.delivery_inside_dhaka
      : product.delivery_outside_dhaka
    : 0;
  const grandTotal = subtotal + deliveryCharge;
  const contact = vendor ? vendor.whatsapp_number || vendor.phone : null;
  const waLink = toWaLink(contact);
  const telLink = toTelLink(contact);

  const scrollToForm = () => {
    document.getElementById("order-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ---- Gallery swipe (mobile) ---- */
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current == null || images.length < 2) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(dx) > 40) {
      if (dx < 0) setSelectedImage((i) => Math.min(images.length - 1, i + 1));
      else setSelectedImage((i) => Math.max(0, i - 1));
    }
    touchStartX.current = null;
  };

  /* ---- Submit order ---- */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!vendor || !product || submitting || !inStock) return;
    let ok = true;
    if (name.trim().length < 2) {
      setNameError("Please enter your full name.");
      ok = false;
    } else {
      setNameError("");
    }
    if (!PHONE_RE.test(phone.trim())) {
      setPhoneError("Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX).");
      ok = false;
    } else {
      setPhoneError("");
    }
    if (address.trim().length < 5) {
      setAddressError("Please enter your full delivery address.");
      ok = false;
    } else {
      setAddressError("");
    }
    if (!ok) return;

    setSubmitting(true);
    setSubmitError("");
    try {
      const variant = [
        size ? `Size: ${size}` : "",
        color ? `Color: ${color}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      const res = await fetch("/api/orders/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: vendor.id,
          product_id: product.id,
          quantity: qty,
          customer_name: name.trim(),
          customer_phone: phone.trim(),
          customer_address: address.trim(),
          delivery_zone: zone,
          variant: variant || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setSubmitError(
          (data?.error as string) || "Could not place your order. Please try again."
        );
        setSubmitting(false);
        return;
      }
      setPlacedTotal(grandTotal);
      setOrderNumber(data.order_number as number);
      setPlaced(true);
      trackPurchase(grandTotal, vendor);
    } catch {
      setSubmitError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  /* ---- Loading state ---- */
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-4">
        <div className="text-center">
          <div
            className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-gray-200"
            style={{ borderTopColor: BRAND }}
          />
          <p className="text-sm text-gray-600">Loading product...</p>
        </div>
      </div>
    );
  }

  /* ---- Not found / unavailable ---- */
  if (loadError || !vendor || !product) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-4">
        <div className="max-w-sm text-center">
          <svg
            className="mx-auto mb-4 h-12 w-12 text-gray-300"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"
            />
          </svg>
          <h1 className="text-xl font-bold text-gray-900">Product not found</h1>
          <p className="mt-2 text-sm text-gray-600">
            {loadError || "This store or product is not available."}
          </p>
        </div>
      </div>
    );
  }

  /* ---- Thank-you screen (after a successful order) ---- */
  if (placed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <header className="border-b border-gray-100 bg-white">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
            {vendor.logo_url ? (
              <img
                src={vendor.logo_url}
                alt={vendor.store_name}
                className="h-9 w-9 rounded-full object-cover"
              />
            ) : (
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full font-extrabold text-white"
                style={{ backgroundColor: BRAND }}
              >
                {vendor.store_name.charAt(0).toUpperCase()}
              </div>
            )}
            <p className="text-sm font-bold text-gray-900">{vendor.store_name}</p>
          </div>
        </header>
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
            <h1 className="text-2xl font-extrabold text-gray-900">Order Confirmed!</h1>
            <p className="mt-2 text-sm text-gray-600">
              Thank you! Your order has been placed successfully.
            </p>
            <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Order ID
            </p>
            <p className="text-2xl font-extrabold" style={{ color: BRAND }}>
              #{orderNumber}
            </p>
            <p className="mt-3 text-sm text-gray-700">
              Total (Cash on Delivery): <span className="font-bold">{fmt(placedTotal)}</span>
            </p>
            <p className="mt-3 text-sm text-gray-600">
              We will call you shortly to confirm your order. Please keep your
              phone nearby.
            </p>
            {waLink && (
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-block rounded-full bg-green-600 px-5 py-2.5 text-sm font-bold text-white"
              >
                Chat on WhatsApp
              </a>
            )}
          </div>
        </main>
      </div>
    );
  }

  /* ---- Main landing page ---- */
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="min-h-screen bg-white text-gray-900">
      {/* (1) Sticky top header */}
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {vendor.logo_url ? (
              <img
                src={vendor.logo_url}
                alt={vendor.store_name}
                className="h-9 w-9 rounded-full object-cover"
              />
            ) : (
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-extrabold text-white"
                style={{ backgroundColor: BRAND }}
              >
                {vendor.store_name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight">
                {vendor.store_name}
              </p>
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
                Verified Store
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={scrollToForm}
            className="shrink-0 rounded-full px-4 py-2 text-sm font-bold text-white shadow"
            style={{ backgroundColor: BRAND }}
          >
            Order Now
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-24">
        {/* (2) Product hero & media showcase */}
        <section className="pt-4">
          {images.length > 0 ? (
            <div>
              <div
                className="relative aspect-square w-full overflow-hidden rounded-2xl bg-gray-100"
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
              >
                <img
                  src={images[Math.min(selectedImage, images.length - 1)]}
                  alt={product.title}
                  className="h-full w-full object-cover"
                />
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous image"
                      onClick={() =>
                        setSelectedImage((i) => Math.max(0, i - 1))
                      }
                      disabled={selectedImage === 0}
                      className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-2.5 py-1.5 text-lg font-bold text-gray-800 shadow disabled:opacity-40"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      aria-label="Next image"
                      onClick={() =>
                        setSelectedImage((i) => Math.min(images.length - 1, i + 1))
                      }
                      disabled={selectedImage === images.length - 1}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-2.5 py-1.5 text-lg font-bold text-gray-800 shadow disabled:opacity-40"
                    >
                      ›
                    </button>
                    <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {selectedImage + 1} / {images.length}
                    </span>
                  </>
                )}
              </div>
              {images.length > 1 && (
                <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                  {images.map((src, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSelectedImage(i)}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${
                        i === selectedImage ? "border-[#F85606]" : "border-transparent"
                      }`}
                    >
                      <img
                        src={src}
                        alt={`${product.title} ${i + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-gray-100 text-sm text-gray-500">
              No product image available
            </div>
          )}

          {/* Video player (YouTube / Facebook) — hidden when no video_url */}
          {video && (
            <div className="mt-4 overflow-hidden rounded-2xl bg-black">
              <iframe
                src={video.src}
                title="Product video"
                className="aspect-video w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          )}

          {/* Title + price */}
          <h1 className="mt-4 text-xl font-extrabold leading-snug sm:text-2xl">
            {product.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-2xl font-extrabold" style={{ color: BRAND }}>
              {fmt(unitPrice)}
            </span>
            {hasDiscount && (
              <>
                <span className="text-base text-gray-400 line-through">
                  {fmt(product.regular_price)}
                </span>
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-600">
                  Save {fmt(savings)} ({savingsPct}%)
                </span>
              </>
            )}
          </div>
        </section>

        {/* (3) Urgency & scarcity */}
        <section className="mt-4 rounded-2xl border border-orange-100 bg-orange-50 p-4">
          <p className="text-sm font-bold text-orange-800">
            Special offer ends in:
          </p>
          <div className="mt-2 flex items-center gap-1.5 text-center">
            {[
              { v: pad(countdown.h), l: "Hours" },
              { v: pad(countdown.m), l: "Mins" },
              { v: pad(countdown.s), l: "Secs" },
            ].map((u) => (
              <div key={u.l} className="flex-1">
                <div className="rounded-lg bg-white py-2 text-xl font-extrabold text-gray-900 shadow-sm">
                  {u.v}
                </div>
                <p className="mt-1 text-[11px] font-semibold text-orange-700">{u.l}</p>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <p
              className={`text-sm font-bold ${isLowStock ? "text-red-600" : "text-gray-700"}`}
            >
              {isLowStock
                ? `Only ${product.stock_quantity} items left in stock!`
                : `In stock — ${product.stock_quantity} available`}
            </p>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-gray-200">
              <div
                className={`h-full rounded-full ${isLowStock ? "bg-red-500" : "bg-green-500"}`}
                style={{ width: `${stockPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* (4) Persuasion & social proof */}
        {product.bullet_benefits && product.bullet_benefits.length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-extrabold">Why Buy This Product?</h2>
            <ul className="mt-3 space-y-2.5">
              {product.bullet_benefits.filter(Boolean).map((b, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[15px] text-gray-800">
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: BRAND }}
                  >
                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {product.description && (
          <section className="mt-6">
            <h2 className="text-lg font-extrabold">Product Description</h2>
            <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
              {product.description}
            </p>
          </section>
        )}

        {/* Highlights */}
        <section className="mt-6">
          <h2 className="text-lg font-extrabold">Highlights</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-gray-700">
            <li>100% genuine product — quality checked before dispatch.</li>
            <li>Fast delivery across Bangladesh with cash on delivery.</li>
            <li>Easy 7-day return if the product has any defect.</li>
            <li>Best price guaranteed — save {product.offer_price ? Math.round((1 - product.offer_price / product.regular_price) * 100) : 0}% today.</li>
          </ul>
        </section>

        {/* Specifications */}
        <section className="mt-6">
          <h2 className="text-lg font-extrabold">Specifications</h2>
          <table className="mt-2 w-full text-sm">
            <tbody>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Product</td>
                <td className="py-2 text-gray-800">{product.title}</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Price</td>
                <td className="py-2 text-gray-800">
                  ৳{product.offer_price ?? product.regular_price}
                  {product.offer_price && <span className="ml-2 text-gray-400 line-through">৳{product.regular_price}</span>}
                </td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Stock</td>
                <td className="py-2 text-gray-800">{inStock ? `${product.stock_quantity} in stock` : "Out of stock"}</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Delivery Inside Dhaka</td>
                <td className="py-2 text-gray-800">৳{product.delivery_inside_dhaka} · 24–48 hours</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Delivery Outside Dhaka</td>
                <td className="py-2 text-gray-800">৳{product.delivery_outside_dhaka} · 48–72 hours</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Payment</td>
                <td className="py-2 text-gray-800">Cash on Delivery (COD)</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Return</td>
                <td className="py-2 text-gray-800">7-day easy return</td>
              </tr>
              <tr>
                <td className="py-2 pr-2 font-bold text-gray-500">Warranty</td>
                <td className="py-2 text-gray-800">7-day replacement warranty</td>
              </tr>
            </tbody>
          </table>
        </section>

        {product.review_images && product.review_images.filter(Boolean).length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-extrabold">What Customers Say</h2>
            <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
              {product.review_images.filter(Boolean).map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Customer review ${i + 1}`}
                  className="h-56 w-44 shrink-0 snap-start rounded-xl border border-gray-100 object-cover"
                />
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">Swipe to see more reviews</p>
          </section>
        )}

        {/* (5) One-page checkout form */}
        <section id="order-form" className="mt-8 scroll-mt-20 rounded-2xl border border-gray-200 p-4 shadow-sm sm:p-5">
          <h2 className="text-lg font-extrabold">Order Now — Cash on Delivery</h2>
          <p className="mt-1 text-sm text-gray-600">
            Fill in your details below. No login needed. Pay when you receive the product.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            {/* Quantity */}
            <div>
              <label className="text-sm font-bold text-gray-800">Quantity</label>
              <div className="mt-1.5 flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  disabled={qty <= 1}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-xl font-bold disabled:opacity-40"
                >
                  −
                </button>
                <span className="w-8 text-center text-lg font-extrabold">{qty}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                  disabled={qty >= maxQty || !inStock}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-xl font-bold disabled:opacity-40"
                >
                  +
                </button>
                <span className="text-xs text-gray-500">
                  {inStock ? `${product.stock_quantity} in stock` : "Out of stock"}
                </span>
              </div>
            </div>

            {/* Size / Color — optional */}
            <div>
              <label className="text-sm font-bold text-gray-800">
                Size <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {["S", "M", "L", "XL"].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSize(size === s ? "" : s)}
                    className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
                      size === s
                        ? "border-[#F85606] bg-orange-50 text-[#F85606]"
                        : "border-gray-300 text-gray-700"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-bold text-gray-800">
                Color <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {["Black", "White", "Red", "Blue"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(color === c ? "" : c)}
                    className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
                      color === c
                        ? "border-[#F85606] bg-orange-50 text-[#F85606]"
                        : "border-gray-300 text-gray-700"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Name */}
            <div>
              <label htmlFor="cust-name" className="text-sm font-bold text-gray-800">
                Full Name
              </label>
              <input
                id="cust-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                autoComplete="name"
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
              {nameError && <p className="mt-1 text-xs font-semibold text-red-600">{nameError}</p>}
            </div>

            {/* Phone */}
            <div>
              <label htmlFor="cust-phone" className="text-sm font-bold text-gray-800">
                Mobile Number
              </label>
              <input
                id="cust-phone"
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d]/g, "").slice(0, 11);
                  setPhone(v);
                  if (phoneError && PHONE_RE.test(v)) setPhoneError("");
                }}
                placeholder="01XXXXXXXXX"
                autoComplete="tel"
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
              {phoneError ? (
                <p className="mt-1 text-xs font-semibold text-red-600">{phoneError}</p>
              ) : (
                <p className="mt-1 text-xs text-gray-500">
                  11-digit Bangladesh number starting with 01.
                </p>
              )}
            </div>

            {/* Address */}
            <div>
              <label htmlFor="cust-address" className="text-sm font-bold text-gray-800">
                Full Delivery Address
              </label>
              <textarea
                id="cust-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House, road, area, thana, district"
                rows={3}
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
              {addressError && (
                <p className="mt-1 text-xs font-semibold text-red-600">{addressError}</p>
              )}
            </div>

            {/* Delivery zone */}
            <fieldset>
              <legend className="text-sm font-bold text-gray-800">Delivery Zone</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "inside_dhaka" as DeliveryZone, label: "Inside Dhaka", charge: product.delivery_inside_dhaka },
                    { id: "outside_dhaka" as DeliveryZone, label: "Outside Dhaka", charge: product.delivery_outside_dhaka },
                  ] as const
                ).map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => setZone(z.id)}
                    className={`rounded-xl border-2 px-3 py-2.5 text-left ${
                      zone === z.id
                        ? "border-[#F85606] bg-orange-50"
                        : "border-gray-200 bg-white"
                    }`}
                  >
                    <span className="block text-sm font-bold">{z.label}</span>
                    <span className="block text-xs text-gray-600">
                      Delivery {fmt(z.charge)}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            {/* Payment method */}
            <div>
              <p className="text-sm font-bold text-gray-800">Payment Method</p>
              <div className="mt-1.5 flex items-center gap-2 rounded-xl border-2 border-[#F85606] bg-orange-50 px-3.5 py-3">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F85606] text-white">
                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <span className="text-sm font-bold">Cash on Delivery (COD)</span>
                <span className="ml-auto rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                  Selected
                </span>
              </div>
            </div>

            {/* Live totals */}
            <div className="rounded-xl bg-gray-50 p-3.5 text-sm">
              <div className="flex justify-between py-0.5">
                <span className="text-gray-600">
                  Subtotal ({qty} × {fmt(unitPrice)})
                </span>
                <span className="font-semibold">{fmt(subtotal)}</span>
              </div>
              <div className="flex justify-between py-0.5">
                <span className="text-gray-600">
                  Delivery Charge ({zone === "inside_dhaka" ? "Inside Dhaka" : "Outside Dhaka"})
                </span>
                <span className="font-semibold">{fmt(deliveryCharge)}</span>
              </div>
              <div className="mt-1.5 flex justify-between border-t border-gray-200 pt-2 text-base">
                <span className="font-bold">Grand Total</span>
                <span className="font-extrabold" style={{ color: BRAND }}>
                  {fmt(grandTotal)}
                </span>
              </div>
            </div>

            {submitError && (
              <p className="rounded-lg bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-600">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !inStock}
              className="w-full rounded-xl py-4 text-lg font-extrabold text-white shadow-lg disabled:opacity-60"
              style={{ backgroundColor: BRAND }}
            >
              {submitting
                ? "Placing your order..."
                : !inStock
                  ? "Out of Stock"
                  : `Confirm Order — ${fmt(grandTotal)}`}
            </button>
            <p className="text-center text-xs text-gray-500">
              Cash on Delivery — pay when you receive the product.
            </p>
          </form>
        </section>
      </main>

      {/* Floating WhatsApp / Direct Call */}
      {(waLink || telLink) && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {telLink && (
            <a
              href={telLink}
              aria-label="Call the store"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg"
            >
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 011 1V20a1 1 0 01-1 1C10.4 21 3 13.6 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.24.2 2.45.57 3.57a1 1 0 01-.25 1.02l-2.2 2.2z" />
              </svg>
            </a>
          )}
          {waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat on WhatsApp"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-green-500 text-white shadow-lg"
            >
              <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 004.79 1.22c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm0 18.03a8.1 8.1 0 01-4.13-1.13l-.3-.18-3.12.82.83-3.04-.2-.31a8.08 8.08 0 01-1.25-4.28c0-4.47 3.64-8.11 8.17-8.11 4.47 0 8.11 3.64 8.11 8.11 0 4.47-3.64 8.12-8.11 8.12zm4.45-6.07c-.24-.12-1.44-.71-1.66-.79-.22-.08-.39-.12-.55.12-.16.25-.63.8-.77.96-.14.16-.29.18-.53.06-.25-.12-1.03-.38-1.96-1.21-.72-.65-1.21-1.44-1.36-1.68-.14-.25-.01-.38.11-.5.11-.11.24-.29.37-.43.12-.14.16-.25.24-.41.08-.17.04-.31-.02-.43-.06-.12-.55-1.32-.75-1.81-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.65.31-.22.24-.86.84-.86 2.05 0 1.2.88 2.37 1 2.53.12.16 1.72 2.63 4.18 3.69.58.25 1.04.4 1.4.52.59.19 1.12.16 1.54.1.47-.07 1.44-.59 1.65-1.16.2-.57.2-1.05.14-1.16-.06-.1-.22-.16-.46-.28z" />
              </svg>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
