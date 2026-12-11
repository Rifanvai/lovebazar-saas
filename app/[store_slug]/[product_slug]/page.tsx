"use client";

/**
 * Love Bazar SaaS — Part 3: Customer-Facing Single-Product Landing Page
 * Route: /[store_slug]/[product_slug]
 *
 * Paid-traffic landing page for Facebook / TikTok ads. Mobile-first,
 * lean, zero distractions, no login required. Loads the vendor + product
 * from Supabase (Part 1 schema), shows the offer, and submits a COD
 * order to /api/orders/create. Orders are created locked
 * (is_unlocked = false) — the vendor unlocks them with 1 credit.
 *
 * Pixel tracking: Facebook Pixel (PageView on load, Purchase on order)
 * and TikTok Pixel (page on load, CompletePayment on order) fire ONLY
 * when the vendor has the corresponding pixel ID set.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import LpSections from "@/lib/lp-sections";
import {
  LOW_STOCK_AT,
  RETURN_POLICY_DAYS,
  getLpTemplate,
  parseLpSections,
  type LpPage,
  type ProductRow,
} from "../../dashboard/_lib/types";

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
  /** M8 (Store Builder V2): the vendor's own publish switch
   * (migration 0014). The query below requires it to be true, so
   * an unpublished store's product pages never render. */
  is_published: boolean;
};

type ProductVariant = { size: string; color: string; stock: number };

type ProductSpecification = { key: string; value: string };

type Product = {
  id: string;
  vendor_id: string;
  title: string;
  slug: string;
  /** Seller's stock-keeping code (migration 0010). Shown only when filled. */
  sku: string | null;
  /** Seller-entered specification rows (migration 0010). Shown only when
   * at least one row is filled. */
  specifications: ProductSpecification[] | null;
  /** Seller-entered warranty text (migration 0010). Shown only when filled. */
  warranty: string | null;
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
  free_delivery_above: number | null;
  /** Real variants as stored by the dashboard (size/color/stock each).
   *  The dashboard stores a single { size: "Standard", color: "Black" }
   *  variant when the vendor entered no variants — that means "no
   *  variants", not a real choice. */
  variants: ProductVariant[] | null;
  is_active: boolean;
  /** M2 (Universal Storefront): real creation time, selected by
   * PRODUCT_COLUMNS below and passed through to ProductRow. */
  created_at: string;
};

type DeliveryZone = "inside_dhaka" | "outside_dhaka";

const PHONE_RE = /^01[3-9]\d{8}$/;
const BRAND = "#F85606";
const STOCK_BAR_MAX = 50;

/** Explicit product columns (never buying_cost) — shared by the main
 * product load and the related-products load below. */
const PRODUCT_COLUMNS =
  "id, vendor_id, title, slug, sku, specifications, warranty, regular_price, offer_price, stock_quantity, images, video_url, description, bullet_benefits, review_images, delivery_inside_dhaka, delivery_outside_dhaka, free_delivery_above, variants, is_active, created_at";

/** Adapt the page's Product row to the shared landing-page renderer
 * (ProductRow). buying_cost is never fetched, so it is 0 here — the
 * renderer never reads it. Nulls become the renderer's empty
 * values ("" / []). */
function toLpProductRow(p: Product): ProductRow {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    sku: p.sku ?? "",
    specifications: p.specifications ?? [],
    warranty: p.warranty ?? "",
    regular_price: p.regular_price,
    offer_price: p.offer_price,
    buying_cost: 0,
    stock_quantity: p.stock_quantity,
    images: p.images ?? [],
    video_url: p.video_url,
    description: p.description ?? "",
    bullet_benefits: p.bullet_benefits ?? [],
    review_images: p.review_images ?? [],
    delivery_inside_dhaka: p.delivery_inside_dhaka,
    delivery_outside_dhaka: p.delivery_outside_dhaka,
    free_delivery_above: p.free_delivery_above,
    open_box_check: false,
    pinned: false,
    allow_resellers: false,
    wholesale_price: null,
    variants: (p.variants ?? []).map((v) => ({
      size: v.size,
      color: v.color,
      stock: v.stock,
    })),
    is_active: p.is_active,
    /* M2: real value now — the public query selects created_at
       (replaces the Dashboard upgrade's created_at: "" stub). No
       live consumer reads it today (the LP renderer never sorts by
       it), but the row is now truthful for any future "newest" sort,
       and it serves New Arrivals on the storefront. Nothing depended
       on the empty-string value. M6: sold_count was dropped from
       ProductRow with the Customize prune — nothing on this page, in
       the LP renderer, or in the dashboard ever read it; real sold
       counts come only from the product_sold_counts view (0016),
       read directly by the storefront. */
    created_at: p.created_at,
  };
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
function fmt(n: number): string {
  return `৳${Number(n).toLocaleString("en-US")}`;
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

  /* ---- Published landing page (Module 6) ---- */
  /* The published primary landing-page row for this product, or null
   * when there is none (or the query failed, e.g. migration 0013
   * not run yet). Null means: render exactly as today. */
  const [lp, setLp] = useState<LpPage | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const lpMode = lp !== null;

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
  /* Optional delivery details (migration 0011) — ALL four are
   * optional: the order still succeeds with them empty. */
  const [altPhone, setAltPhone] = useState("");
  const [altPhoneError, setAltPhoneError] = useState("");
  const [district, setDistrict] = useState("");
  const [upazila, setUpazila] = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [zone, setZone] = useState<DeliveryZone>("inside_dhaka");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [placed, setPlaced] = useState(false);
  const [orderNumber, setOrderNumber] = useState<number | null>(null);
  const [placedTotal, setPlacedTotal] = useState(0);
  /* API-authoritative confirmation totals (never the client estimate). */
  const [placedDiscount, setPlacedDiscount] = useState(0);
  const [placedDelivery, setPlacedDelivery] = useState(0);
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  /* The variant that was actually ordered (shown in the confirmation). */
  const [placedVariant, setPlacedVariant] = useState("");

  /* ---- Coupon (validated by GET /api/coupons/validate; API is authoritative) ---- */
  const [couponCode, setCouponCode] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState<number | null>(null);
  const [couponError, setCouponError] = useState("");
  const [couponApplying, setCouponApplying] = useState(false);

  /* ---- Reseller ref (?ref= … / localStorage 'lb-ref') ---- */
  const [resellerCode, setResellerCode] = useState("");

  /* ---- Approved customer reviews (GET /api/reviews, approved only) ---- */
  type ApprovedReview = {
    customer_name: string;
    rating: number;
    comment: string;
    created_at: string;
  };
  const [approvedReviews, setApprovedReviews] = useState<ApprovedReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewName, setReviewName] = useState("");
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState(false);

  /* ---- Order chat (confirmation view) ---- */
  type OrderMessage = {
    sender_role: string;
    sender_name: string | null;
    body: string;
    created_at: string;
  };
  const [orderMessages, setOrderMessages] = useState<OrderMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);

  /* ---- Lead capture (checkout abandonment): at most once per page load ---- */
  const leadSentRef = useRef(false);
  const leadFormRef = useRef({
    name: "",
    phone: "",
    vendorId: "",
    productTitle: "",
    productImg: "",
    placed: false,
  });

  const countdown = useCountdownToMidnight();
  const touchStartX = useRef<number | null>(null);

  /* ---- Load vendor + product ---- */
  useEffect(() => {
    // A different product must not inherit the previous one's variant
    // or landing page.
    setSize("");
    setColor("");
    setLp(null);
    setRelatedProducts([]);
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
            "id, store_name, store_slug, logo_url, phone, fb_pixel_id, tiktok_pixel_id, whatsapp_number, is_active, is_published"
          )
          .eq("store_slug", storeSlug)
          .eq("is_active", true)
          // M8 (Store Builder V2): the vendor's own publish switch.
          // BOTH flags must be on for the public product page —
          // is_active (admin suspend / vendor pause in My Store) and
          // is_published (vendor publish control in Store Design).
          // Either one off shows "Store not available".
          .eq("is_published", true)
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
          .select(PRODUCT_COLUMNS)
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
        /* ---- Published landing page (Module 6) ---- */
        /* After the product loads successfully: fetch its published
         * primary landing-page row, then related products for the
         * landing page. ANY failure here (table missing because
         * migration 0013 has not run yet, RLS, network) means "no
         * landing page" — the page renders exactly as today, never
         * an error, never a crash. */
        let lpRow: LpPage | null = null;
        let relatedRows: Product[] = [];
        try {
          const { data: lpData, error: lpErr } = await sb
            .from("product_landing_pages")
            .select("*")
            .eq("product_id", (p as Product).id)
            .eq("status", "published")
            .eq("is_primary", true)
            .maybeSingle();
          if (!lpErr && lpData) lpRow = lpData as LpPage;
        } catch {
          /* No landing page — render as today. */
        }
        if (lpRow) {
          try {
            const { data: relData, error: relErr } = await sb
              .from("products")
              .select(PRODUCT_COLUMNS)
              .eq("vendor_id", vendorRow.id)
              .eq("is_active", true)
              .neq("id", (p as Product).id)
              .order("created_at", { ascending: false })
              .limit(8);
            if (!relErr && relData) relatedRows = relData as Product[];
          } catch {
            /* Related products are optional — the landing page
             * renders without them. */
          }
        }
        if (!cancelled) {
          setVendor(vendorRow);
          setProduct(p as Product);
          setLp(lpRow);
          setRelatedProducts(relatedRows);
          // Real variants only: auto-select the first in-stock size/color
          // pair so the variant is recorded with the order. A single
          // { size: "Standard", color: "Black" } variant means the vendor
          // entered no variants — no picker, no selection.
          const vs = (((p as Product).variants ?? []) as ProductVariant[]).filter(
            (v) => v && (v.size || v.color)
          );
          const real =
            vs.length > 1 ||
            (vs.length === 1 && !(vs[0].size === "Standard" && vs[0].color === "Black"));
          if (real) {
            const firstSize = [...new Set(vs.map((v) => v.size).filter(Boolean))].find(
              (s) => vs.some((v) => v.size === s && Number(v.stock) > 0)
            );
            if (firstSize) {
              setSize(firstSize);
              const firstColor = [...new Set(vs.map((v) => v.color).filter(Boolean))].find(
                (c) =>
                  (vs.find((v) => v.size === firstSize && v.color === c)?.stock ?? 0) > 0
              );
              if (firstColor) setColor(firstColor);
            }
          }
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

  /* ---- Link-visit analytics: count this customer visit once per browser
     session (POST /api/link-click, kind 'product'). The vendor's own
     dashboard clicks are never counted — the Links page does not fire. ---- */
  useEffect(() => {
    if (!vendor || !product) return;
    try {
      const key = `lb-link-product-${product.id}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
      void fetch("/api/link-click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendor_id: vendor.id, kind: "product", ref_id: product.id }),
        keepalive: true,
      }).catch(() => {
        /* Link tracking must never disturb the product page. */
      });
    } catch {
      /* sessionStorage unavailable — skip tracking silently. */
    }
  }, [vendor, product]);

  /* ---- Landing-page analytics beacon (Module 6, LP mode only) ----
   * Fire-and-forget inserts into landing_page_events via the anon
   * client. Never blocks the purchase; every failure is silent.
   * No PII: visitor_id is a random UUID stored in localStorage. */
  function getLpVisitorId(): string {
    try {
      const existing = window.localStorage.getItem("lb-lp-visitor");
      if (existing) return existing;
      let id = "";
      if (
        typeof crypto !== "undefined" &&
        typeof (crypto as { randomUUID?: unknown }).randomUUID === "function"
      ) {
        id = (crypto as { randomUUID: () => string }).randomUUID();
      } else {
        id = `lb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
      }
      window.localStorage.setItem("lb-lp-visitor", id);
      return id;
    } catch {
      return "";
    }
  }

  function sendLpEvent(
    event: "page_view" | "cta_click" | "checkout_initiated"
  ) {
    if (!lp) return;
    try {
      const sb = getSupabase();
      void sb
        .from("landing_page_events")
        /* The anon client is untyped (no generated Database types), so
           the payload is cast — the table and its event CHECK
           constraint are enforced server-side by migration 0013. */
        .insert({
          landing_page_id: lp.id,
          vendor_id: lp.vendor_id,
          product_id: lp.product_id,
          event,
          visitor_id: getLpVisitorId(),
        } as never)
        .then(
          () => undefined,
          () => undefined
        );
    } catch {
      /* Analytics must never disturb the customer or the purchase. */
    }
  }

  /* LP page_view: once per browser session per landing page, like
   * the existing link-click tracking above. */
  useEffect(() => {
    if (!lp) return;
    try {
      const key = `lb-lp-view-${lp.id}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
      sendLpEvent("page_view");
    } catch {
      /* Analytics must never disturb the product page. */
    }
    // sendLpEvent reads only the current lp row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lp]);

  /* ---- Reseller ref: ?ref= on load wins, else the stored 'lb-ref' ---- */
  useEffect(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search)
        .get("ref")
        ?.trim();
      if (fromUrl) {
        setResellerCode(fromUrl);
        window.localStorage.setItem("lb-ref", fromUrl);
      } else {
        const stored = window.localStorage.getItem("lb-ref")?.trim();
        if (stored) setResellerCode(stored);
      }
    } catch {
      /* Storage / URL unavailable — reseller code simply stays empty. */
    }
  }, []);

  /* ---- Approved reviews for this product (approved only, via the API) ---- */
  useEffect(() => {
    if (!vendor || !product) return;
    let cancelled = false;
    setReviewsLoading(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/reviews?product_id=${encodeURIComponent(product.id)}&vendor_id=${encodeURIComponent(vendor.id)}`
        );
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && data?.success && Array.isArray(data.reviews)) {
          setApprovedReviews(data.reviews as ApprovedReview[]);
        }
      } catch {
        /* Reviews failing to load must not block the product page. */
      } finally {
        if (!cancelled) setReviewsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendor, product]);

  /* ---- Lead capture: keep the latest checkout details in a ref so the
     page-exit listener (registered once) never reads stale state. ---- */
  useEffect(() => {
    leadFormRef.current = {
      name,
      phone,
      vendorId: vendor?.id ?? "",
      productTitle: product?.title ?? "",
      productImg: (product?.images ?? [])[0] ?? "",
      placed,
    };
  }, [name, phone, vendor, product, placed]);

  /* Capture a lead at most once per page load. Returns true if a lead
     was actually sent (beacon or fetch); false if already sent or the
     customer has not filled a valid name + phone. */
  const captureLead = async (useBeacon: boolean): Promise<boolean> => {
    if (leadSentRef.current) return false;
    const f = leadFormRef.current;
    if (f.placed || !f.vendorId) return false;
    if (f.name.trim().length < 2 || !PHONE_RE.test(f.phone.trim())) return false;
    leadSentRef.current = true;
    const payload = JSON.stringify({
      vendor_id: f.vendorId,
      customer_name: f.name.trim(),
      customer_phone: f.phone.trim(),
      product_title: f.productTitle,
      product_img: f.productImg || undefined,
    });
    try {
      if (useBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
        /* Blob with a JSON content type so /api/leads parses the body;
           the payload is exactly the JSON object above. */
        navigator.sendBeacon(
          "/api/leads",
          new Blob([payload], { type: "application/json" })
        );
      } else {
        await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        });
      }
    } catch {
      /* Lead capture must never disturb the customer. */
    }
    return true;
  };

  /* ---- Lead capture on page exit (abandoned checkout) ---- */
  useEffect(() => {
    const onExit = () => {
      void captureLead(true);
    };
    window.addEventListener("beforeunload", onExit);
    window.addEventListener("pagehide", onExit);
    return () => {
      window.removeEventListener("beforeunload", onExit);
      window.removeEventListener("pagehide", onExit);
    };
    // captureLead reads only refs, so registering once is correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- Order chat thread (confirmation view) ---- */
  useEffect(() => {
    if (!placed || !placedOrderId || !vendor) return;
    let cancelled = false;
    setChatLoading(true);
    setChatError("");
    (async () => {
      try {
        const res = await fetch(
          `/api/messages?order_id=${encodeURIComponent(placedOrderId)}&vendor_id=${encodeURIComponent(vendor.id)}`
        );
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          if (res.ok && data?.success && Array.isArray(data.messages)) {
            setOrderMessages(data.messages as OrderMessage[]);
          } else {
            setChatError("Could not load messages. Please try again.");
          }
        }
      } catch {
        if (!cancelled) setChatError("Could not load messages. Please try again.");
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [placed, placedOrderId, vendor]);

  async function sendChatMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!vendor || !placedOrderId || chatSending) return;
    const body = chatInput.trim();
    if (!body) return;
    setChatSending(true);
    setChatError("");
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: placedOrderId,
          vendor_id: vendor.id,
          sender_role: "customer",
          sender_name: name.trim() || undefined,
          body,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setChatError(
          (data?.error as string) || "Could not send the message. Please try again."
        );
        return;
      }
      setOrderMessages((prev) => [
        ...prev,
        {
          sender_role: "customer",
          sender_name: name.trim() || null,
          body,
          created_at: new Date().toISOString(),
        },
      ]);
      setChatInput("");
    } catch {
      setChatError("Network error. Please check your connection and try again.");
    } finally {
      setChatSending(false);
    }
  }

  /* ---- Coupon: validate against the API with the current subtotal ---- */
  function clearCoupon() {
    setCouponDiscount(null);
    setAppliedCouponCode("");
    setCouponError("");
  }

  async function applyCoupon() {
    if (!vendor || couponApplying) return;
    const code = couponCode.trim();
    if (!code) {
      setCouponError("Enter a coupon code.");
      return;
    }
    setCouponApplying(true);
    setCouponError("");
    try {
      const res = await fetch(
        `/api/coupons/validate?vendor_id=${encodeURIComponent(vendor.id)}&code=${encodeURIComponent(code)}&subtotal=${subtotal}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.valid) {
        setCouponDiscount(null);
        setAppliedCouponCode("");
        setCouponError(
          (data?.error as string) || "Could not validate the coupon. Please try again."
        );
        return;
      }
      setCouponDiscount(Number(data.discount) || 0);
      setAppliedCouponCode(code.toUpperCase());
      setCouponError("");
    } catch {
      setCouponDiscount(null);
      setAppliedCouponCode("");
      setCouponError("Network error. Please check your connection and try again.");
    } finally {
      setCouponApplying(false);
    }
  }

  /* Quantity change invalidates an applied coupon: the discount was
     validated against the old subtotal, so it must be applied again. */
  function changeQty(next: number) {
    if (couponDiscount !== null) clearCoupon();
    setQty(next);
  }

  /* Variant pickers: tapping the selected option clears it. The quantity
   * is clamped to the newly selected combination's stock. */
  function clampQtyToVariant(s: string, c: string) {
    if (!s || !c) return;
    const stock = variantFor(s, c)?.stock ?? 0;
    if (stock > 0) setQty((q) => Math.min(q, Math.max(1, stock)));
  }
  function pickSize(next: string) {
    const s = size === next ? "" : next;
    setSize(s);
    clampQtyToVariant(s, color);
  }
  function pickColor(next: string) {
    const c = color === next ? "" : next;
    setColor(c);
    clampQtyToVariant(size, c);
  }

  /* ---- Review form: POSTs to /api/reviews (stored as 'pending') ---- */
  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!vendor || !product || reviewSubmitting) return;
    if (reviewName.trim().length < 2) {
      setReviewError("Please enter your name.");
      return;
    }
    if (reviewRating < 1 || reviewRating > 5) {
      setReviewError("Please choose a star rating from 1 to 5.");
      return;
    }
    if (reviewComment.trim().length < 3) {
      setReviewError("Please write a short review (at least 3 characters).");
      return;
    }
    setReviewSubmitting(true);
    setReviewError("");
    setReviewSuccess(false);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: vendor.id,
          product_id: product.id,
          product_title: product.title,
          customer_name: reviewName.trim(),
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setReviewError(
          (data?.error as string) || "Could not submit your review. Please try again."
        );
        return;
      }
      setReviewSuccess(true);
      setReviewName("");
      setReviewRating(0);
      setReviewComment("");
    } catch {
      setReviewError("Network error. Please check your connection and try again.");
    } finally {
      setReviewSubmitting(false);
    }
  }

  const avgRating =
    approvedReviews.length > 0
      ? approvedReviews.reduce((s, r) => s + Number(r.rating || 0), 0) /
        approvedReviews.length
      : 0;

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

  /* ---- Real variants (size/color/stock as stored by the dashboard) ----
   * Only the product's own options are offered — never hardcoded sizes
   * or colours. A single { size: "Standard", color: "Black" } variant
   * is the dashboard's "no variants" placeholder: no picker at all. */
  const variants = useMemo(
    () => (product?.variants ?? []).filter((v) => v && (v.size || v.color)),
    [product]
  );
  const hasRealVariants =
    variants.length > 1 ||
    (variants.length === 1 &&
      !(variants[0].size === "Standard" && variants[0].color === "Black"));
  const sizes = useMemo(
    () => [...new Set(variants.map((v) => v.size).filter(Boolean))],
    [variants]
  );
  const colors = useMemo(
    () => [...new Set(variants.map((v) => v.color).filter(Boolean))],
    [variants]
  );
  const variantFor = (s: string, c: string) =>
    variants.find((v) => v.size === s && v.color === c);
  /* An option is disabled when no in-stock variant exists for it (given
   * the other axis, when one is already chosen). */
  const sizeDisabled = (s: string) => {
    if (!hasRealVariants) return false;
    if (color) return (variantFor(s, color)?.stock ?? 0) <= 0;
    return !variants.some((v) => v.size === s && v.stock > 0);
  };
  const colorDisabled = (c: string) => {
    if (!hasRealVariants) return false;
    if (size) return (variantFor(size, c)?.stock ?? 0) <= 0;
    return !variants.some((v) => v.color === c && v.stock > 0);
  };
  const selectedVariant = size && color ? variantFor(size, color) : undefined;
  const variantOutOfStock =
    hasRealVariants && size !== "" && color !== "" && (selectedVariant?.stock ?? 0) <= 0;
  /* With real variants the order must carry one: a missing or
   * out-of-stock combination cannot be ordered. */
  const variantInvalid =
    hasRealVariants && (!size || !color || variantOutOfStock);
  const maxQty = selectedVariant
    ? Math.max(1, selectedVariant.stock)
    : Math.max(1, product?.stock_quantity ?? 1);
  const isLowStock =
    !!product && product.stock_quantity > 0 && product.stock_quantity <= LOW_STOCK_AT;
  const stockPct = product
    ? Math.max(4, Math.min(100, Math.round((product.stock_quantity / STOCK_BAR_MAX) * 100)))
    : 0;
  const subtotal = unitPrice * qty;
  /* Coupon discount shown in the summary is an estimate only: the
     /api/orders/create response is authoritative for the confirmation. */
  const discount = couponDiscount ?? 0;
  const baseDeliveryCharge = product
    ? zone === "inside_dhaka"
      ? product.delivery_inside_dhaka
      : product.delivery_outside_dhaka
    : 0;
  /* Free delivery — mirrors /api/orders/create exactly: free when
     free_delivery_above is set and (subtotal − discount) reaches it. */
  const isFreeDelivery =
    !!product &&
    product.free_delivery_above !== null &&
    product.free_delivery_above !== undefined &&
    subtotal - discount >= Number(product.free_delivery_above);
  const deliveryCharge = isFreeDelivery ? 0 : baseDeliveryCharge;
  const grandTotal = subtotal - discount + deliveryCharge;
  const contact = vendor ? vendor.whatsapp_number || vendor.phone : null;
  const telLink = toTelLink(contact);

  /* ---- Landing-page renderer inputs (Module 6) ---- */
  const lpProduct = useMemo(
    () => (product ? toLpProductRow(product) : null),
    [product]
  );
  const lpRelated = useMemo(
    () => relatedProducts.map((r) => toLpProductRow(r)),
    [relatedProducts]
  );

  const scrollToForm = () => {
    /* LP mode only: an Order Now tap is a cta_click (no-op when no
     * published landing page exists). This is the single call site
     * for the sticky header button and the landing-page renderer's
     * Order Now buttons. */
    sendLpEvent("cta_click");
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
    /* Alternative phone is optional — validated only when filled. */
    if (altPhone.trim() && !PHONE_RE.test(altPhone.trim())) {
      setAltPhoneError("Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX), or leave it empty.");
      ok = false;
    } else {
      setAltPhoneError("");
    }
    if (!ok) return;
    if (hasRealVariants && (!size || !color)) {
      setSubmitError("Please choose a size and color before ordering.");
      return;
    }
    if (variantOutOfStock) {
      setSubmitError("This size and color combination is out of stock — please choose another.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      const variant = [
        size ? `Size: ${size}` : "",
        color ? `Color: ${color}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      /* LP mode only: the customer started checkout (no-op without
       * a published landing page). Fires after validation passed,
       * right before the order POST. */
      sendLpEvent("checkout_initiated");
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
          alt_phone: altPhone.trim() || undefined,
          district: district.trim() || undefined,
          upazila: upazila.trim() || undefined,
          delivery_instructions: deliveryInstructions.trim() || undefined,
          delivery_zone: zone,
          variant: variant || undefined,
          coupon_code: appliedCouponCode || undefined,
          reseller_code: resellerCode.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setSubmitError(
          (data?.error as string) || "Could not place your order. Please try again."
        );
        /* Order failed after the customer submitted: capture a lead
           (once per page load — the same guard as the exit beacon). */
        await captureLead(false);
        setSubmitting(false);
        return;
      }
      /* Confirmation shows the API's numbers, never the client estimate. */
      setPlacedTotal(Number(data.total_amount ?? grandTotal));
      setPlacedDiscount(Number(data.discount_amount ?? 0));
      setPlacedDelivery(Number(data.delivery_charge ?? 0));
      setPlacedOrderId(typeof data.order_id === "string" ? data.order_id : null);
      setPlacedVariant(variant);
      setOrderNumber(data.order_number as number);
      setPlaced(true);
      trackPurchase(Number(data.total_amount ?? grandTotal), vendor);
    } catch {
      setSubmitError("Network error. Please check your connection and try again.");
      /* Network failure after submit: capture a lead (once per page load). */
      await captureLead(false);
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
            {placedVariant && (
              <p className="mt-2 text-sm text-gray-700">
                Variant: <span className="font-bold">{placedVariant}</span>
              </p>
            )}
            {(placedDiscount > 0 || placedDelivery === 0) && (
              <div className="mx-auto mt-3 max-w-xs rounded-xl bg-gray-50 p-3 text-left text-sm">
                {placedDiscount > 0 && (
                  <div className="flex justify-between py-0.5">
                    <span className="text-gray-600">Coupon discount</span>
                    <span className="font-semibold text-green-700">
                      −{fmt(placedDiscount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-0.5">
                  <span className="text-gray-600">Delivery Charge</span>
                  <span className="font-semibold">
                    {placedDelivery === 0 ? "FREE" : fmt(placedDelivery)}
                  </span>
                </div>
              </div>
            )}
            <p className="mt-3 text-sm text-gray-600">
              We will call you shortly to confirm your order. Please keep your
              phone nearby.
            </p>
          </div>

          {/* Message the seller about this order */}
          <div className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-gray-900">
              Message the seller about this order
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Ask about delivery, payment, or anything else about order #
              {orderNumber}.
            </p>
            {chatLoading ? (
              <p className="mt-4 text-sm text-gray-500">Loading messages...</p>
            ) : orderMessages.length === 0 ? (
              <p className="mt-4 rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-500">
                No messages yet
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {orderMessages.map((m, i) => (
                  <div
                    key={i}
                    className={`flex ${m.sender_role === "customer" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        m.sender_role === "customer"
                          ? "rounded-br-sm text-white"
                          : "rounded-bl-sm bg-gray-100 text-gray-800"
                      }`}
                      style={
                        m.sender_role === "customer"
                          ? { backgroundColor: BRAND }
                          : undefined
                      }
                    >
                      <p className="text-[11px] font-bold opacity-80">
                        {m.sender_role === "customer"
                          ? m.sender_name || "You"
                          : vendor.store_name}
                      </p>
                      <p className="mt-0.5 whitespace-pre-line">{m.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {chatError && (
              <p className="mt-3 text-xs font-semibold text-red-600">{chatError}</p>
            )}
            <form onSubmit={sendChatMessage} className="mt-4 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Write a message to the seller..."
                maxLength={2000}
                className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="shrink-0 rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                style={{ backgroundColor: BRAND }}
              >
                {chatSending ? "Sending..." : "Send"}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  /* ---- Main landing page ---- */
  const pad = (n: number) => String(n).padStart(2, "0");

  /* ---- Write-a-review form (Module 6) ----
   * Extracted so it can stay visible in LP mode, where the page's
   * own reviews list is replaced by the landing-page renderer's
   * reviews section. Same JSX, same handler. */
  const reviewForm = (
          <div className="mt-5 rounded-2xl border border-gray-200 p-4">
            <h3 className="text-base font-extrabold">Write a review</h3>
            <form onSubmit={handleReviewSubmit} className="mt-3 space-y-3" noValidate>
              <div>
                <label htmlFor="review-name" className="text-sm font-bold text-gray-800">
                  Your Name
                </label>
                <input
                  id="review-name"
                  type="text"
                  value={reviewName}
                  onChange={(e) => setReviewName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                />
              </div>
              <div>
                <span className="text-sm font-bold text-gray-800">Rating</span>
                <div className="mt-1.5 flex gap-1" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={reviewRating === n}
                      aria-label={`${n} star${n > 1 ? "s" : ""}`}
                      onClick={() => setReviewRating(n)}
                      className={`h-10 w-10 rounded-lg text-xl ${
                        reviewRating >= n ? "text-amber-500" : "text-gray-300"
                      }`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="review-comment" className="text-sm font-bold text-gray-800">
                  Your Review
                </label>
                <textarea
                  id="review-comment"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share your experience with this product..."
                  rows={3}
                  className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                />
              </div>
              {reviewError && (
                <p className="text-xs font-semibold text-red-600">{reviewError}</p>
              )}
              {reviewSuccess && (
                <p className="rounded-lg bg-green-50 px-3 py-2.5 text-sm font-semibold text-green-700">
                  Thanks! Your review is pending approval.
                </p>
              )}
              <button
                type="submit"
                disabled={reviewSubmitting}
                className="rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                style={{ backgroundColor: BRAND }}
              >
                {reviewSubmitting ? "Submitting..." : "Submit Review"}
              </button>
            </form>
          </div>
  );

  /* ---- Purchase block (Module 6) ----
   * Variant picker + quantity + the COD order form, extracted into a
   * slot so the landing-page renderer can host it inside its pricing
   * section in LP mode. Same JSX, same handlers, no logic change.
   * In non-LP mode it renders at its original position below. */
  const purchaseSlot = (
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
                  onClick={() => changeQty(Math.max(1, qty - 1))}
                  disabled={qty <= 1}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-xl font-bold disabled:opacity-40"
                >
                  −
                </button>
                <span className="w-8 text-center text-lg font-extrabold">{qty}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => changeQty(Math.min(maxQty, qty + 1))}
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

            {/* Size / Color — the product's REAL variants only, with
                out-of-stock options disabled. No picker at all when the
                product has no variants. */}
            {hasRealVariants && (
              <>
                <div>
                  <label className="text-sm font-bold text-gray-800">Size</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {sizes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={sizeDisabled(s)}
                        onClick={() => pickSize(s)}
                        className={`rounded-full border px-4 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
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
                  <label className="text-sm font-bold text-gray-800">Color</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {colors.map((c) => (
                      <button
                        key={c}
                        type="button"
                        disabled={colorDisabled(c)}
                        onClick={() => pickColor(c)}
                        className={`rounded-full border px-4 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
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
                {variantOutOfStock && (
                  <p className="text-xs font-semibold text-red-600">
                    This size and color combination is out of stock — please choose another.
                  </p>
                )}
              </>
            )}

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

            {/* Alternative Phone (optional) */}
            <div>
              <label htmlFor="cust-alt-phone" className="text-sm font-bold text-gray-800">
                Alternative Phone <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <input
                id="cust-alt-phone"
                type="tel"
                inputMode="numeric"
                value={altPhone}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d]/g, "").slice(0, 11);
                  setAltPhone(v);
                  if (altPhoneError && PHONE_RE.test(v)) setAltPhoneError("");
                }}
                placeholder="01XXXXXXXXX"
                autoComplete="tel"
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
              {altPhoneError ? (
                <p className="mt-1 text-xs font-semibold text-red-600">{altPhoneError}</p>
              ) : (
                <p className="mt-1 text-xs text-gray-500">
                  Another number where the courier can reach you.
                </p>
              )}
            </div>

            {/* District (optional) */}
            <div>
              <label htmlFor="cust-district" className="text-sm font-bold text-gray-800">
                District <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <input
                id="cust-district"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g. Dhaka"
                autoComplete="address-level1"
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
            </div>

            {/* Upazila / Thana (optional) */}
            <div>
              <label htmlFor="cust-upazila" className="text-sm font-bold text-gray-800">
                Upazila / Thana <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <input
                id="cust-upazila"
                type="text"
                value={upazila}
                onChange={(e) => setUpazila(e.target.value)}
                placeholder="e.g. Savar"
                autoComplete="address-level2"
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
            </div>

            {/* Delivery Instructions (optional) */}
            <div>
              <label htmlFor="cust-delivery-instructions" className="text-sm font-bold text-gray-800">
                Delivery Instructions <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <textarea
                id="cust-delivery-instructions"
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="e.g. Call before delivery, leave with the guard"
                rows={2}
                className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
              />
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
                      {isFreeDelivery ? (
                        <span className="font-bold text-green-700">FREE delivery</span>
                      ) : (
                        <>Delivery {fmt(z.charge)}</>
                      )}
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

            {/* Coupon code */}
            <div>
              <label htmlFor="coupon-code" className="text-sm font-bold text-gray-800">
                Coupon Code <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="coupon-code"
                  type="text"
                  value={couponCode}
                  onChange={(e) => {
                    setCouponCode(e.target.value.toUpperCase());
                    /* A changed code invalidates the previously applied discount. */
                    if (couponDiscount !== null) clearCoupon();
                  }}
                  placeholder="Enter coupon code"
                  autoComplete="off"
                  className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] uppercase outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                />
                <button
                  type="button"
                  onClick={applyCoupon}
                  disabled={couponApplying || !couponCode.trim()}
                  className="shrink-0 rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                  style={{ backgroundColor: BRAND }}
                >
                  {couponApplying ? "Checking..." : "Apply"}
                </button>
              </div>
              {couponDiscount !== null && appliedCouponCode && (
                <p className="mt-1.5 flex items-center justify-between text-xs font-semibold text-green-700">
                  <span>
                    Coupon {appliedCouponCode} applied — you save {fmt(couponDiscount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearCoupon();
                      setCouponCode("");
                    }}
                    className="font-bold text-gray-500 underline"
                  >
                    Remove
                  </button>
                </p>
              )}
              {couponError && (
                <p className="mt-1 text-xs font-semibold text-red-600">{couponError}</p>
              )}
            </div>

            {/* Live totals */}
            <div className="rounded-xl bg-gray-50 p-3.5 text-sm">
              <div className="flex justify-between py-0.5">
                <span className="text-gray-600">
                  Subtotal ({qty} × {fmt(unitPrice)})
                </span>
                <span className="font-semibold">{fmt(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between py-0.5">
                  <span className="text-gray-600">Coupon Discount</span>
                  <span className="font-semibold text-green-700">−{fmt(discount)}</span>
                </div>
              )}
              <div className="flex justify-between py-0.5">
                <span className="text-gray-600">
                  Delivery Charge ({zone === "inside_dhaka" ? "Inside Dhaka" : "Outside Dhaka"})
                  {isFreeDelivery && (
                    <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                      FREE delivery
                    </span>
                  )}
                </span>
                <span className="font-semibold">
                  {isFreeDelivery ? "৳0" : fmt(deliveryCharge)}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between border-t border-gray-200 pt-2 text-base">
                <span className="font-bold">Grand Total</span>
                <span className="font-extrabold" style={{ color: BRAND }}>
                  {fmt(grandTotal)}
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Estimated total — the final amount is confirmed when your order is placed.
              </p>
            </div>

            {submitError && (
              <p className="rounded-lg bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-600">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !inStock || variantInvalid}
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
  );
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
        {/* Landing-page mode (Module 6): when a published landing
            page exists for this product, the shared renderer shows
            the product from the same live product data — gallery,
            title/price, bullets, description, specs and reviews —
            and hosts the purchase block inside its pricing section.
            The page's own duplicate blocks below are suppressed. */}
        {lp && lpProduct && (
          <LpSections
            mode="live"
            product={lpProduct}
            sections={parseLpSections(lp.sections_published)}
            template={getLpTemplate(lp.template)}
            vendor={{
              store_name: vendor.store_name,
              store_slug: vendor.store_slug,
              phone: vendor.phone,
            }}
            reviews={approvedReviews}
            related={lpRelated}
            purchaseSlot={purchaseSlot}
            onOrderNow={scrollToForm}
          />
        )}
        {!lpMode && (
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
          {product.free_delivery_above !== null &&
            product.free_delivery_above !== undefined && (
              <p className="mt-2 inline-flex items-center rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">
                FREE delivery on orders of {fmt(Number(product.free_delivery_above))} or more
              </p>
            )}
        </section>
        )}

        {/* (3) Urgency & scarcity — the countdown renders ONLY when the
            product actually has an offer (offer_price < regular_price);
            showing "Special offer ends in" on a full-price product would
            invent an offer that does not exist. */}
        <section className="mt-4 rounded-2xl border border-orange-100 bg-orange-50 p-4">
          {hasDiscount && (
            <>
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
            </>
          )}
          <div className={hasDiscount ? "mt-4" : ""}>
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
        {!lpMode && product.bullet_benefits && product.bullet_benefits.length > 0 && (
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

        {!lpMode && product.description && (
          <section className="mt-6">
            <h2 className="text-lg font-extrabold">Product Description</h2>
            <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
              {product.description}
            </p>
          </section>
        )}

        {/* Highlights — only claims backed by real data: Cash on
            Delivery is the payment method, delivery covers Bangladesh,
            and the return line is the store's own policy
            (RETURN_POLICY_DAYS). No "genuine product", no invented
            warranty, no "best price guaranteed". */}
        {!lpMode && (
        <section className="mt-6">
          <h2 className="text-lg font-extrabold">Highlights</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-gray-700">
            <li>Cash on Delivery — pay when you receive the product.</li>
            <li>Delivery across Bangladesh.</li>
            <li>
              {RETURN_POLICY_DAYS}-day return policy — return products within{" "}
              {RETURN_POLICY_DAYS} days of delivery.
            </li>
          </ul>
        </section>
        )}

        {/* Specifications */}
        {!lpMode && (
        <section className="mt-6">
          <h2 className="text-lg font-extrabold">Specifications</h2>
          <table className="mt-2 w-full text-sm">
            <tbody>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Product</td>
                <td className="py-2 text-gray-800">{product.title}</td>
              </tr>
              {product.sku && product.sku.trim() !== "" && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">SKU</td>
                  <td className="py-2 text-gray-800">{product.sku.trim()}</td>
                </tr>
              )}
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
                <td className="py-2 text-gray-800">৳{product.delivery_inside_dhaka}</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Delivery Outside Dhaka</td>
                <td className="py-2 text-gray-800">৳{product.delivery_outside_dhaka}</td>
              </tr>
              {product.free_delivery_above !== null &&
                product.free_delivery_above !== undefined && (
                  <tr className="border-b border-gray-100">
                    <td className="py-2 pr-2 font-bold text-gray-500">Free Delivery</td>
                    <td className="py-2 text-gray-800">
                      FREE on orders of {fmt(Number(product.free_delivery_above))} or more
                    </td>
                  </tr>
                )}
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Payment</td>
                <td className="py-2 text-gray-800">Cash on Delivery (COD)</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Return</td>
                <td className="py-2 text-gray-800">{RETURN_POLICY_DAYS}-day return policy</td>
              </tr>
              {/* Seller-entered specifications — only when the seller
                  filled at least one row. */}
              {(product.specifications ?? [])
                .filter((s) => s && (s.key?.trim() !== "" || s.value?.trim() !== ""))
                .map((s, i) => (
                  <tr key={i} className="border-b border-gray-100">
                    <td className="py-2 pr-2 font-bold text-gray-500">
                      {s.key?.trim() !== "" ? s.key.trim() : "Specification"}
                    </td>
                    <td className="py-2 text-gray-800">{s.value?.trim() ?? ""}</td>
                  </tr>
                ))}
              {product.warranty && product.warranty.trim() !== "" && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">Warranty</td>
                  <td className="py-2 text-gray-800">{product.warranty.trim()}</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
        )}

        {!lpMode && product.review_images && product.review_images.filter(Boolean).length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-extrabold">Photos shared by the seller</h2>
            <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
              {product.review_images.filter(Boolean).map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Photo shared by the seller ${i + 1}`}
                  className="h-56 w-44 shrink-0 snap-start rounded-xl border border-gray-100 object-cover"
                />
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">
              Photos shared by the seller — not customer reviews. Swipe to see more.
            </p>
          </section>
        )}

        {/* Customer reviews (approved only) + write a review */}
        {!lpMode && (
        <section className="mt-6">
          <h2 className="text-lg font-extrabold">Customer Reviews</h2>
          {reviewsLoading ? (
            <p className="mt-2 text-sm text-gray-500">Loading reviews...</p>
          ) : approvedReviews.length === 0 ? (
            <p className="mt-2 text-sm text-gray-600">No customer reviews yet.</p>
          ) : (
            <>
              <p className="mt-2 text-sm font-bold text-gray-800">
                {avgRating.toFixed(1)} ★ ({approvedReviews.length}{" "}
                {approvedReviews.length === 1 ? "review" : "reviews"})
              </p>
              <ul className="mt-3 space-y-3">
                {approvedReviews.map((r, i) => (
                  <li key={i} className="rounded-xl border border-gray-100 bg-gray-50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-gray-800">
                        {r.customer_name}
                      </span>
                      <span className="text-sm font-bold text-amber-500" aria-label={`${r.rating} out of 5 stars`}>
                        {"★".repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}
                        {"☆".repeat(5 - Math.max(0, Math.min(5, Number(r.rating) || 0)))}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-sm text-gray-700">
                      {r.comment}
                    </p>
                    {r.created_at && (
                      <p className="mt-1.5 text-xs text-gray-400">
                        {new Date(r.created_at).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {reviewForm}
        </section>
        )}

        {lpMode && reviewForm}

        {!lpMode && purchaseSlot}
      </main>

      {/* Floating Direct Call — orders stay inside Love Bazar, no WhatsApp */}
      {telLink && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          <a
            href={telLink}
            aria-label="Call the store"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg"
          >
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 011 1V20a1 1 0 01-1 1C10.4 21 3 13.6 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.24.2 2.45.57 3.57a1 1 0 01-.25 1.02l-2.2 2.2z" />
            </svg>
          </a>
        </div>
      )}
    </div>
  );
}
