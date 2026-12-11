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
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { Check, ShieldCheck } from "lucide-react";
import LpSections from "@/lib/lp-sections";
import BangladeshAddressSelects, {
  type BdAddressValue,
} from "./BangladeshAddressSelects";
import { isDhakaDistrict, isValidAddressSelection } from "@/lib/bd-address";
/* M6: per-order quantity ceiling — same constant the create route
   enforces server-side (lib/constants.ts). */
import { MAX_ORDER_QUANTITY } from "@/lib/constants";
/** M5 (Product System §3E): variant reads go through the shared
 * helpers — stored combos are normalised to the new shape here,
 * so legacy { size, color } rows and new { options } rows read
 * identically. */
import {
  hasRealVariants as checkRealVariants,
  matchVariantCombo,
  normalizeVariantCombo,
  variantAxesOf,
  variantStringOf,
  variantValuesOf,
  type VariantCombo,
} from "@/lib/variants";
import {
  LOW_STOCK_AT,
  RETURN_POLICY_DAYS,
  getLpTemplate,
  parseLpSections,
  type LpPage,
  type ProductRow,
} from "../../dashboard/_lib/types";

/** Demo design tokens (app/product/[id]/page.tsx, read-only design
 * source): the same PINK search border, GREEN/YELLOW/GOLD badges,
 * CANVAS background and rotating search placeholders, so the real
 * product page matches the demo watch page same-to-same. */
import {
  CANVAS,
  GOLD,
  GREEN,
  PINK,
  PLACEHOLDERS,
} from "@/lib/daraz-products";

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

/** M5 (Product System §3E): ONE variant type — the VariantCombo
 * alias from lib/variants.ts. A combo is `{ options: { [axis]:
 * value }, stock, price?, sku?, image? }`; legacy `{ size, color,
 * stock }` rows are normalised to this shape on read (see the
 * variants memo below). */
type ProductVariant = VariantCombo;

type ProductSpecification = { key: string; value: string };

type Product = {
  id: string;
  vendor_id: string;
  title: string;
  slug: string;
  /** Category this product belongs to (migration 0007 — live, so
   * required here and selected in PRODUCT_COLUMNS). May point at a
   * CHILD categories row (a subcategory); the page resolves the
   * parent's name as Category and the child's as Subcategory. */
  category_id: string | null;
  /** Seller's stock-keeping code (migration 0010). Shown only when filled. */
  sku: string | null;
  /** Seller-entered specification rows (migration 0010). Shown only when
   * at least one row is filled. */
  specifications: ProductSpecification[] | null;
  /** Seller-entered warranty text (migration 0010). Shown only when filled. */
  warranty: string | null;
  /** M7 (Product System §3A/§3C/§3G/§3H/§3I, migration 0023):
   * seller-entered fields. All OPTIONAL on the type with tolerant
   * reads (?? "" / ?? [] / ?? null at use sites) — the page keeps
   * working when 0023 has not run yet: the main product query never
   * selects these columns (selecting a column that does not exist
   * fails the whole select), they arrive via a separate best-effort
   * query in the load effect that fails silently pre-0023. */
  brand?: string | null;
  short_description?: string | null;
  product_type?: string | null;
  tags?: string[] | null;
  features?: string[] | null;
  usage_instructions?: string | null;
  weight_kg?: number | null;
  package_length_cm?: number | null;
  package_width_cm?: number | null;
  package_height_cm?: number | null;
  processing_time?: string | null;
  delivery_info?: string | null;
  return_policy?: string | null;
  return_period?: string | null;
  refund_policy?: string | null;
  replacement_policy?: string | null;
  warranty_duration?: string | null;
  warranty_details?: string | null;
  seo_title?: string | null;
  meta_description?: string | null;
  seo_keywords?: string | null;
  image_alt_texts?: string[] | null;
  low_stock_threshold?: number | null;
  offer_info?: string | null;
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
  /** Real variants as stored by the dashboard — combos
   * { options, stock, price?, sku?, image? } (lib/variants.ts).
   * The dashboard stores a single { options: { Size: "Standard",
   * Color: "Black" } } combo when the vendor entered no variants —
   * that means "no variants", not a real choice. */
  variants: ProductVariant[] | null;
  is_active: boolean;
  /** M2 (Universal Storefront): real creation time, selected by
   * PRODUCT_COLUMNS below and passed through to ProductRow. */
  created_at: string;
};

type DeliveryZone = "inside_dhaka" | "outside_dhaka";

const PHONE_RE = /^01[3-9]\d{8}$/;
/** Email is optional — validated only when filled (M3, prompt §4). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BRAND = "#F85606";
const AMBER = "#FFB000";
const STOCK_BAR_MAX = 50;

/** Explicit product columns (never buying_cost) — shared by the main
 * product load and the related-products load below. category_id is
 * included: it exists since migration 0007. The 0023 columns are NOT
 * here (see PRODUCT_0023_COLUMNS below) — the main select must keep
 * working until Md runs 0023. */
const PRODUCT_COLUMNS =
  "id, vendor_id, title, slug, category_id, sku, specifications, warranty, regular_price, offer_price, stock_quantity, images, video_url, description, bullet_benefits, review_images, delivery_inside_dhaka, delivery_outside_dhaka, free_delivery_above, variants, is_active, created_at";

/** M7: the migration-0023 columns, selected ONLY by the separate
 * best-effort query in the load effect — never by the main product
 * select above. Selecting a column that does not exist yet fails the
 * whole select, so until 0023 runs this query errors and the new
 * fields simply stay empty (every use site hides them). */
const PRODUCT_0023_COLUMNS =
  "brand, short_description, product_type, tags, features, usage_instructions, weight_kg, package_length_cm, package_width_cm, package_height_cm, processing_time, delivery_info, return_policy, return_period, refund_policy, replacement_policy, warranty_duration, warranty_details, seo_title, meta_description, seo_keywords, image_alt_texts, low_stock_threshold, offer_info";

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
    /* M5 (§3E): combos are normalised to the new shape here, so a
     * legacy { size, color } row and a new { options } row feed the
     * renderer identically. */
    variants: (p.variants ?? [])
      .map((v) => normalizeVariantCombo(v))
      .filter((v): v is VariantCombo => v !== null),
    is_active: p.is_active,
    category_id: p.category_id ?? null,
    /* M7: 0023 fields, passed through with tolerant defaults — a
     * related-products row (PRODUCT_COLUMNS, no 0023 columns) or a
     * pre-0023 product simply carries the empty values, and the
     * renderer hides them. */
    brand: p.brand ?? "",
    short_description: p.short_description ?? "",
    product_type: p.product_type ?? "",
    tags: p.tags ?? [],
    features: p.features ?? [],
    usage_instructions: p.usage_instructions ?? "",
    weight_kg: p.weight_kg ?? null,
    package_length_cm: p.package_length_cm ?? null,
    package_width_cm: p.package_width_cm ?? null,
    package_height_cm: p.package_height_cm ?? null,
    processing_time: p.processing_time ?? "",
    delivery_info: p.delivery_info ?? "",
    return_policy: p.return_policy ?? "",
    return_period: p.return_period ?? "",
    refund_policy: p.refund_policy ?? "",
    replacement_policy: p.replacement_policy ?? "",
    warranty_duration: p.warranty_duration ?? "",
    warranty_details: p.warranty_details ?? "",
    seo_title: p.seo_title ?? "",
    meta_description: p.meta_description ?? "",
    seo_keywords: p.seo_keywords ?? "",
    image_alt_texts: p.image_alt_texts ?? [],
    low_stock_threshold: p.low_stock_threshold ?? null,
    offer_info: p.offer_info ?? "",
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

/** Colour name -> swatch hex for the Color variant selector. Only
 * common names are mapped (case-insensitive, trimmed); anything
 * unknown falls back to a neutral grey swatch — a product's colour
 * is never guessed. */
const COLOR_HEX: Record<string, string> = {
  black: "#111111",
  white: "#FFFFFF",
  blue: "#1D4ED8",
  red: "#DC2626",
  green: "#16A34A",
  yellow: "#EAB308",
  pink: "#EC4899",
  purple: "#7C3AED",
  brown: "#92400E",
  orange: "#EA580C",
  grey: "#9CA3AF",
  gray: "#9CA3AF",
  silver: "#C0C0C0",
  gold: "#D4AF37",
  navy: "#1E3A5F",
  maroon: "#7F1D1D",
  beige: "#E5DCC3",
  cream: "#FFFDD0",
  sky: "#38BDF8",
  teal: "#0D9488",
  cyan: "#06B6D4",
  lime: "#65A30D",
  magenta: "#D946EF",
  violet: "#8B5CF6",
  indigo: "#4F46E5",
  olive: "#808000",
  coral: "#FF7F50",
  lavender: "#E6E6FA",
  peach: "#FFDAB9",
  mint: "#98FF98",
  turquoise: "#40E0D0",
  khaki: "#C3B091",
  charcoal: "#36454F",
  burgundy: "#800020",
  rose: "#FF007F",
};
function colorHex(name: string): string {
  return COLOR_HEX[name.trim().toLowerCase()] ?? "#9CA3AF";
}

/** The Color axis renders as colour swatches (the reference shows
 * "Select Color: Black"); "Colour" is the same axis. Every other
 * axis renders as pills. */
function isColorAxisName(axis: string): boolean {
  const a = axis.trim().toLowerCase();
  return a === "color" || a === "colour";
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
  const router = useRouter();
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
  /* Demo header + hero state: site search with the demo's rotating
   * placeholder, toast feedback (search / wishlist / cart), a local
   * wishlist toggle (no backend — the demo's own pattern), and the
   * real sold count (product_sold_counts, 0 when absent — never
   * invented). */
  const [searchQuery, setSearchQuery] = useState("");
  const [phIdx, setPhIdx] = useState(0);
  const [toast, setToast] = useState("");
  const [wishlisted, setWishlisted] = useState(false);
  const [soldCount, setSoldCount] = useState(0);
  /* M7 (§5A): fullscreen gallery preview — null = closed, otherwise
   * the index into the zoom image list (the selected variant's image
   * first when one is set, then the product images). */
  const [zoomIdx, setZoomIdx] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  /* M7 (§5D): one selected value per variant axis, generalised from
   * the old size/color-only state. {} = nothing chosen yet. */
  const [selection, setSelection] = useState<Record<string, string>>({});
  /* M7 (§5B): category / subcategory names for the overview block.
   * Resolved from the product's category_id (child row + parent row);
   * null = none / could not be resolved — never blocks the page. */
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [subcategoryName, setSubcategoryName] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [nameError, setNameError] = useState("");
  /* M3: Email Address (Optional) — prompt §4. Sent as customer_email
     only when filled; there is no customer_email column yet (M8 adds
     it in migration 0020, M6 accepts it server-side). */
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [address, setAddress] = useState("");
  const [addressError, setAddressError] = useState("");
  /* Optional delivery details (migration 0011) — alt phone and
   * delivery instructions are optional. District + upazila below are
   * REQUIRED since M3: they come from the cascading selects. */
  const [altPhone, setAltPhone] = useState("");
  const [altPhoneError, setAltPhoneError] = useState("");
  const [district, setDistrict] = useState("");
  const [upazila, setUpazila] = useState("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [zone, setZone] = useState<DeliveryZone>("inside_dhaka");
  /* ---- Payment method (M5 checkout build) ----
   * COD is always available. bKash/Nagad are offered ONLY when the
   * seller saved a number for that method: the page fetches the
   * narrow GET /api/store-payment?vendor_id=… route (service-role,
   * returns only this vendor's numbers + account type + instructions
   * — payment_details is hidden from public_stores, so this page
   * cannot know otherwise). A method with no saved number stays
   * disabled with the honest "Not available for this store" text.
   * If the API fails, every card stays disabled except COD and no
   * number is shown — fail closed. Numbers are NEVER hardcoded or
   * invented here; only what the API returned is ever displayed.
   * payment_method / trx_id are sent in the order POST (M6 reads
   * them server-side); until then the create route ignores unknown
   * body keys, so submit cannot break. */
  type PaymentMethod = "COD" | "bKash" | "Nagad";
  type StorePayment = {
    bkash: string | null;
    nagad: string | null;
    bkash_account_type: string | null;
    nagad_account_type: string | null;
    bkash_instructions: string | null;
    nagad_instructions: string | null;
  };
  const [storePayment, setStorePayment] = useState<StorePayment | null>(null);
  /* A card is selectable only when that method's number exists
   * (non-null, non-empty) in the API response. */
  const PAYMENT_METHODS_AVAILABLE: Record<"bKash" | "Nagad", boolean> = {
    bKash: Boolean(storePayment?.bkash?.trim()),
    Nagad: Boolean(storePayment?.nagad?.trim()),
  };
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("COD");
  const [trxId, setTrxId] = useState("");
  const [trxIdError, setTrxIdError] = useState("");
  const [numberCopied, setNumberCopied] = useState(false);
  /* TrxID rule (M5): 8–15 alphanumeric characters. bKash and Nagad
   * TrxIDs are 10 chars in practice, but the range covers both
   * networks (and older/shorter formats) without false rejects;
   * spaces and punctuation are never valid in a TrxID. */
  const TRX_ID_RE = /^[A-Za-z0-9]{8,15}$/;
  /* Switching method clears the TrxID error but KEEPS any typed
   * TrxID value — never wipe what the customer already typed. */
  const selectPaymentMethod = (m: PaymentMethod) => {
    setPaymentMethod(m);
    setTrxIdError("");
    setNumberCopied(false);
  };
  const copySellerNumber = async (num: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(num);
      } else {
        /* Fallback for older browsers without the Clipboard API. */
        const ta = document.createElement("textarea");
        ta.value = num;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setNumberCopied(true);
      window.setTimeout(() => setNumberCopied(false), 2000);
    } catch {
      /* Copy failing must never block the order — the number stays
       * visible so the customer can type it manually. */
      setNumberCopied(false);
    }
  };
  /* ---- Bangladesh address (M1 cascading selects) ----
   * district/upazila below stay the POST source of truth; the M1
   * component writes into them (2018 spellings). Division is UI-only
   * — there is no division column, so it is never sent. */
  const [bdAddress, setBdAddress] = useState<BdAddressValue>({
    division: "",
    district: "",
    upazila: "",
  });
  /* M3: per-select inline errors for the REQUIRED address selects
     (prompt §5). Passed into BangladeshAddressSelects; each select
     shows its own message under itself. */
  const [addressErrors, setAddressErrors] = useState<{
    division?: string;
    district?: string;
    upazila?: string;
  }>({});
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
  /* M6: confirmation payment state, from the API response (never
     guessed client-side). payment_status is "unpaid" for COD and
     "pending_verification" for bKash/Nagad; delivery_zone is the
     server-derived zone (M4). */
  const [placedPaymentMethod, setPlacedPaymentMethod] =
    useState<PaymentMethod>("COD");
  const [placedPaymentStatus, setPlacedPaymentStatus] = useState("");
  const [placedDeliveryZone, setPlacedDeliveryZone] = useState("");
  /* M6: idempotency key (D9) — one UUID per submission attempt,
     kept in a ref. A retry after a network failure reuses the SAME
     key, so the server returns the original order instead of
     creating a second one. Cleared only on success. */
  const idempotencyKeyRef = useRef<string | null>(null);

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
    // A different product must not inherit the previous one's variant,
    // category or landing page.
    setSelection({});
    setCategoryName(null);
    setSubcategoryName(null);
    setLp(null);
    setRelatedProducts([]);
    setWishlisted(false);
    setSoldCount(0);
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
        /* M8 (§5L): related products are fetched below (after the
         * category is resolved) for BOTH modes — the old LP-only
         * fetch is gone: the non-LP page had no related section at
         * all, and the LP fetch ignored category entirely. */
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
        /* ---- M7 (§5B): category / subcategory names ----
         * The stored category_id may be a CHILD categories row (M2
         * contract): fetch it (vendor-scoped, anon-readable since
         * migration 0007) and, when it has a parent_id, fetch the
         * parent too — parent name = Category, child name =
         * Subcategory; no parent = the row itself is the Category.
         * Best-effort: any failure leaves both names null and the
         * overview simply shows no category — never blocks the page. */
        let catName: string | null = null;
        let subName: string | null = null;
        /* M8 (§5L): the parent id of a CHILD category row — the
         * related-products family below relates by the parent too. */
        let catParentId: string | null = null;
        const catId = (p as Product).category_id;
        if (catId) {
          try {
            /* The page's anon client is untyped (bare createClient
               resolves to a `never` schema), so the rows are cast —
               the columns are enforced by migration 0007 / 0023. */
            type CategoryRow = {
              id: string;
              name: string;
              parent_id: string | null;
            };
            const { data: catData } = await sb
              .from("categories")
              .select("id, name, parent_id")
              .eq("vendor_id", vendorRow.id)
              .eq("id", catId)
              .maybeSingle();
            const catRow = catData as CategoryRow | null;
            if (catRow) {
              if (catRow.parent_id) {
                catParentId = catRow.parent_id;
                const { data: parentData } = await sb
                  .from("categories")
                  .select("id, name")
                  .eq("vendor_id", vendorRow.id)
                  .eq("id", catRow.parent_id)
                  .maybeSingle();
                const parentRow = parentData as CategoryRow | null;
                if (parentRow) {
                  catName = parentRow.name;
                  subName = catRow.name;
                } else {
                  catName = catRow.name;
                }
              } else {
                catName = catRow.name;
              }
            }
          } catch {
            /* Category unreadable — the overview shows none. */
          }
        }
        /* ---- M8 (§5L): related products — same store, same
         * category family, real published products only. A product
         * whose category_id is a CHILD row relates by its parent
         * category too (siblings), and a parent-category product
         * relates by its children. When the product has no category
         * — or the family yields nothing — the fallback is the
         * store's newest products (the previous LP-only behaviour),
         * so the LP related section never goes empty for a reason
         * the seller cannot see. Unpublished products never appear
         * (is_active = true). Any failure leaves the list empty and
         * the page renders without it. */
        try {
          const family = new Set<string>();
          if (catId) {
            family.add(catId);
            if (catParentId) family.add(catParentId);
            type FamilyRow = { id: string; parent_id: string | null };
            const { data: catList } = await sb
              .from("categories")
              .select("id, parent_id")
              .eq("vendor_id", vendorRow.id);
            const rows = (catList ?? []) as FamilyRow[];
            for (const r of rows) {
              if (r.parent_id === catId) family.add(r.id);
              if (catParentId && r.parent_id === catParentId)
                family.add(r.id);
            }
          }
          if (family.size > 0) {
            const { data: famData, error: famErr } = await sb
              .from("products")
              .select(PRODUCT_COLUMNS)
              .eq("vendor_id", vendorRow.id)
              .eq("is_active", true)
              .neq("id", (p as Product).id)
              .in("category_id", [...family])
              .order("created_at", { ascending: false })
              .limit(8);
            if (!famErr && famData) relatedRows = famData as Product[];
          }
          if (relatedRows.length === 0) {
            const { data: relData, error: relErr } = await sb
              .from("products")
              .select(PRODUCT_COLUMNS)
              .eq("vendor_id", vendorRow.id)
              .eq("is_active", true)
              .neq("id", (p as Product).id)
              .order("created_at", { ascending: false })
              .limit(8);
            if (!relErr && relData) relatedRows = relData as Product[];
          }
        } catch {
          /* Related products are optional — the page renders
           * without them. */
        }
        /* ---- M7: new 0023 columns, best-effort ----
         * Separate query on purpose (see PRODUCT_0023_COLUMNS): the
         * main product select above must keep working when 0023 has
         * not run yet. Pre-0023 this query errors and the new fields
         * simply stay empty. */
        let extraFields: Partial<Product> = {};
        try {
          const { data: extraRow, error: extraErr } = await sb
            .from("products")
            .select(PRODUCT_0023_COLUMNS)
            .eq("id", (p as Product).id)
            .single();
          if (!extraErr && extraRow) {
            extraFields = extraRow as Partial<Product>;
          }
        } catch {
          /* 0023 not run yet — new fields stay empty. */
        }
        if (!cancelled) {
          setVendor(vendorRow);
          setProduct({ ...(p as Product), ...extraFields });
          setCategoryName(catName);
          setSubcategoryName(subName);
          setLp(lpRow);
          setRelatedProducts(relatedRows);
          // Real variants only: auto-select the FIRST in-stock
          // combination (all axes) so the variant is recorded with
          // the order. A single { options: { Size: "Standard",
          // Color: "Black" } } combo means the vendor entered no
          // variants — no picker, no selection. (M7 §5D: generalised
          // from the old Size/Color-only auto-select.)
          const vs = ((p as Product).variants ?? [])
            .map((v) => normalizeVariantCombo(v))
            .filter(
              (v): v is VariantCombo =>
                v !== null && Object.keys(v.options).length > 0
            );
          if (checkRealVariants(vs)) {
            const firstInStock = vs.find((v) => v.stock > 0);
            if (firstInStock) setSelection({ ...firstInStock.options });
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

  /* ---- M5: seller payment numbers (bKash/Nagad gating) ----
   * Fetched once the vendor is known. Any failure (network, 404 for
   * an unpublished store, server error) leaves storePayment null —
   * the bKash/Nagad cards stay disabled and no number is shown.
   * COD never depends on this fetch. */
  useEffect(() => {
    if (!vendor) return;
    let cancelled = false;
    setStorePayment(null);
    (async () => {
      try {
        const res = await fetch(
          `/api/store-payment?vendor_id=${encodeURIComponent(vendor.id)}`
        );
        const data = await res.json().catch(() => null);
        if (cancelled || !res.ok || !data) return;
        setStorePayment({
          bkash: typeof data.bkash === "string" ? data.bkash : null,
          nagad: typeof data.nagad === "string" ? data.nagad : null,
          bkash_account_type:
            typeof data.bkash_account_type === "string" ? data.bkash_account_type : null,
          nagad_account_type:
            typeof data.nagad_account_type === "string" ? data.nagad_account_type : null,
          bkash_instructions:
            typeof data.bkash_instructions === "string" ? data.bkash_instructions : null,
          nagad_instructions:
            typeof data.nagad_instructions === "string" ? data.nagad_instructions : null,
        });
      } catch {
        /* Fail closed: cards stay disabled, no number shown. */
      }
    })();
    return () => {
      cancelled = true;
    };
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

  /* ---- Real sold count (product_sold_counts, exactly like
     lib/real-products.ts) — 0 when the view has no row for this
     product. Never invented, never blocks the page. ---- */
  useEffect(() => {
    if (!vendor || !product) return;
    let cancelled = false;
    (async () => {
      try {
        const sb = getSupabase();
        const { data, error } = await sb
          .from("product_sold_counts")
          .select("product_id,sold_quantity")
          .eq("product_id", product.id)
          .maybeSingle();
        if (!cancelled && !error && data) {
          setSoldCount(
            Number((data as { sold_quantity: number }).sold_quantity) || 0
          );
        }
      } catch {
        /* Sold count stays 0 — the page never blocks on it. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendor, product]);

  /* ---- Rotating search placeholder (demo header) ---- */
  useEffect(() => {
    const t = setInterval(
      () => setPhIdx((i) => (i + 1) % PLACEHOLDERS.length),
      2500
    );
    return () => clearInterval(t);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2600);
  };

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

  /* M7 (§5D): one picker per axis. Tapping the selected option clears
   * that axis. The quantity is clamped to the newly matched
   * combination's stock. */
  function optionDisabled(axis: string, value: string): boolean {
    if (!hasRealVariants) return false;
    return !variants.some((v) => {
      if (v.options[axis] !== value || v.stock <= 0) return false;
      return Object.entries(selection).every(
        ([a, val]) => a === axis || v.options[a] === val
      );
    });
  }
  function pickOption(axis: string, value: string) {
    const next = { ...selection };
    if (next[axis] === value) delete next[axis];
    else next[axis] = value;
    setSelection(next);
    const matched = matchVariantCombo(variants, next);
    if (matched && matched.stock > 0) {
      setQty((q) => Math.min(q, Math.max(1, matched.stock)));
    }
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

  /* M8 (§5J): star breakdown from the REAL approved reviews —
   * counts per star (index 0 = 1 star … 4 = 5 stars). Never
   * invented: all zeros when there are no reviews. */
  const ratingBreakdown = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    for (const r of approvedReviews) {
      const n = Math.round(Number(r.rating) || 0);
      if (n >= 1 && n <= 5) counts[n - 1] += 1;
    }
    return counts;
  }, [approvedReviews]);

  /* ---- Derived values ---- */
  const images = useMemo(() => (product?.images ?? []).filter(Boolean), [product]);
  const video = useMemo(() => toVideoEmbed(product?.video_url), [product]);

  /* ---- Real variants (combos as stored by the dashboard) ----
   * Only the product's own options are offered — never hardcoded sizes
   * or colours. A single { options: { Size: "Standard",
   * Color: "Black" } } combo is the dashboard's "no variants"
   * placeholder: no picker at all. (M5 §3E: every stored combo is
   * normalised to the new shape here, so legacy { size, color }
   * rows read exactly like new { options } rows. M7 §5D: the pickers
   * below are generalised to ALL axes via variantAxesOf.) */
  const variants = useMemo(
    () =>
      (product?.variants ?? [])
        .map((v) => normalizeVariantCombo(v))
        .filter(
          (v): v is VariantCombo =>
            v !== null && Object.keys(v.options).length > 0
        ),
    [product]
  );
  const hasRealVariants = useMemo(() => checkRealVariants(variants), [variants]);
  /* M7 (§5D): one picker per axis, in canonical order (Size, Color,
   * Material, Model, then A–Z). */
  const axes = useMemo(() => variantAxesOf(variants), [variants]);
  const allAxesSelected = axes.every((a) => Boolean(selection[a]?.trim()));
  /* Exact-set match: a partial selection matches nothing, so the
   * price/SKU/stock below fall back to the product's own values
   * until every axis is chosen. */
  const selectedVariant = useMemo(
    () =>
      hasRealVariants && Object.keys(selection).length > 0
        ? matchVariantCombo(variants, selection)
        : undefined,
    [hasRealVariants, variants, selection]
  );
  const variantOutOfStock =
    hasRealVariants && allAxesSelected && (selectedVariant?.stock ?? 0) <= 0;
  /* With real variants the order must carry one: a missing or
   * out-of-stock combination cannot be ordered. */
  const variantInvalid =
    hasRealVariants && (!allAxesSelected || variantOutOfStock);
  /* M7 (§5C/§5D): the selected variant's own price, when the seller
   * set a positive one, IS the unit price; otherwise the product's
   * offer_price ?? regular_price. Subtotal and every order-form total
   * already derive from unitPrice, so they follow automatically. */
  const basePrice = product ? (product.offer_price ?? product.regular_price) : 0;
  const unitPrice =
    selectedVariant != null &&
    typeof selectedVariant.price === "number" &&
    selectedVariant.price > 0
      ? selectedVariant.price
      : basePrice;
  /* Discount badge / savings are computed against the price actually
   * paid (unitPrice), never a stale offer price. hasOffer
   * (offer_price < regular_price) still gates the "ends tonight"
   * countdown — a cheaper variant alone is not a time-limited offer. */
  const hasDiscount = !!product && unitPrice < product.regular_price;
  const hasOffer =
    !!product && product.offer_price != null && product.offer_price < product.regular_price;
  const savings =
    hasDiscount && product ? product.regular_price - unitPrice : 0;
  const savingsPct =
    hasDiscount && product ? Math.round((savings / product.regular_price) * 100) : 0;
  const inStock = (product?.stock_quantity ?? 0) > 0;
  /* M7 (§5D): the SKU actually being bought — the variant's own SKU
   * when the seller set one, else the product SKU. */
  const displaySku =
    selectedVariant?.sku?.trim() || product?.sku?.trim() || "";
  /* M7 (§5D): the image actually being bought — the variant's own
   * image when set, else the selected gallery image. */
  const displayedImage =
    selectedVariant?.image?.trim() ||
    images[Math.min(selectedImage, images.length - 1)];
  /* M7 (§5A): fullscreen zoom browses the variant image (when one is
   * selected) followed by the product images. */
  const zoomImages = useMemo(() => {
    const list = [...images];
    const vImg = selectedVariant?.image?.trim();
    if (vImg && !list.includes(vImg)) list.unshift(vImg);
    return list;
  }, [images, selectedVariant]);
  const zoomSrc =
    zoomIdx === null
      ? ""
      : zoomImages[Math.min(zoomIdx, zoomImages.length - 1)] ?? "";
  const zoomAlt =
    zoomSrc === ""
      ? product?.title ?? ""
      : (() => {
          const i = images.indexOf(zoomSrc);
          return i >= 0
            ? product?.image_alt_texts?.[i]?.trim() || product?.title || ""
            : product?.title || "";
        })();
  /* M7 (§5B): honest availability line for the overview — variant
   * stock when a variant is chosen, product stock otherwise. */
  let availabilityText = "Out of stock";
  if (inStock && product) {
    if (hasRealVariants) {
      availabilityText = !allAxesSelected
        ? "Select a variant to see availability"
        : selectedVariant && selectedVariant.stock > 0
          ? `In stock — ${selectedVariant.stock} available`
          : "Out of stock";
    } else {
      availabilityText = `In stock — ${product.stock_quantity} available`;
    }
  }
  /* ---- Demo-page derived values ---- */
  /* FREE DELIVERY badge: only when BOTH real delivery charges are
   * genuinely 0. Real products carry no `badges` field, so VOUCHER
   * MAX can never render. (The per-order free-delivery threshold
   * above is separate — it prices the order, it is not a badge.) */
  const hasFreeDeliveryBadge =
    !!product &&
    product.delivery_inside_dhaka === 0 &&
    product.delivery_outside_dhaka === 0;
  /* Gallery stock pill: the chosen variant's stock when a variant
   * is fully selected, else the product stock. */
  const galleryInStock =
    hasRealVariants && allAxesSelected
      ? (selectedVariant?.stock ?? 0) > 0
      : inStock;
  /* Stock actually available for the quantity row: the selected
   * variant's stock when one is chosen, else the product stock. */
  const qtyAvailable = selectedVariant
    ? selectedVariant.stock
    : (product?.stock_quantity ?? 0);
  /* Sticky-bar state: truly out of stock (product or the chosen
   * variant) disables both buttons; an incomplete variant selection
   * leaves them enabled so the tap scrolls to the form, where the
   * variant picker guides the customer. */
  const stickyOutOfStock = !inStock || variantOutOfStock;
  /* Related products filtered by the header search (title / brand),
   * like the demo's related-grid filter. Empty query = the full
   * list. */
  const filteredRelated = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return relatedProducts;
    return relatedProducts.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.brand ?? "").toLowerCase().includes(q)
    );
  }, [relatedProducts, searchQuery]);

  /* M6: the stepper can never offer more than the server's per-order
     ceiling (MAX_ORDER_QUANTITY) — the + button clamps to whichever
     is smaller, variant stock / total stock / the ceiling. */
  const maxQty = Math.min(
    selectedVariant
      ? Math.max(1, selectedVariant.stock)
      : Math.max(1, product?.stock_quantity ?? 1),
    MAX_ORDER_QUANTITY
  );
  /* M8 (§5B): the product's own low-stock threshold wins when the
   * seller set a positive one; otherwise the platform default
   * LOW_STOCK_AT. Drives both the "Only X left" line and the stock
   * bar below. */
  const lowStockAt =
    product?.low_stock_threshold != null &&
    product.low_stock_threshold > 0
      ? product.low_stock_threshold
      : LOW_STOCK_AT;
  const isLowStock =
    !!product && product.stock_quantity > 0 && product.stock_quantity <= lowStockAt;
  const stockPct = product
    ? Math.max(4, Math.min(100, Math.round((product.stock_quantity / STOCK_BAR_MAX) * 100)))
    : 0;
  const subtotal = unitPrice * qty;
  /* Shipping-fix (2026-12-11): the Subtotal row shows the REGULAR
   * price, so the Product Discount row below IS deducted and the
   * price rows add up: listSubtotal − savings×qty − coupon +
   * delivery = grandTotal. When there is no discount, listSubtotal
   * is the sale subtotal and no discount row renders. */
  const listSubtotal =
    hasDiscount && product ? product.regular_price * qty : subtotal;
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
  /* M4: once a district is chosen the zone is derived from it, so the
     shipping cards below are display-only until the district is
     cleared (e.g. by picking another division). */
  const zoneLocked = bdAddress.district !== "";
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

  /* ---- M7 (§5A): fullscreen gallery preview ----
   * Opens on the image currently displayed (the variant image when
   * one is selected, else the selected thumbnail). Prev/next browse
   * the zoom list; closing syncs the gallery to the image last
   * viewed, when it is a product image. Esc / backdrop / ✕ close. */
  const openZoom = () => {
    setZoomIdx(selectedVariant?.image?.trim() ? 0 : selectedImage);
  };
  const closeZoom = () => {
    if (zoomIdx !== null && zoomImages.length > 0) {
      const src = zoomImages[Math.min(zoomIdx, zoomImages.length - 1)];
      const i = images.indexOf(src);
      if (i >= 0) setSelectedImage(i);
    }
    setZoomIdx(null);
  };
  useEffect(() => {
    if (zoomIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeZoom();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // closeZoom reads only the current zoom state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomIdx]);

  /* ---- Submit order ---- */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!vendor || !product || submitting || !inStock) return;
    /* ---- Inline validation (M3): every failing field gets a clear
       inline error and blocks submit. Nothing here clears any field —
       all inputs are controlled state and keep their values on any
       failed validation or failed POST. ---- */
    let ok = true;
    let firstInvalidId = "";
    const markInvalid = (id: string) => {
      if (!firstInvalidId) firstInvalidId = id;
      ok = false;
    };
    if (name.trim().length < 2) {
      setNameError("Please enter your full name.");
      markInvalid("cust-name");
    } else {
      setNameError("");
    }
    if (!PHONE_RE.test(phone.trim())) {
      setPhoneError("Enter a valid Bangladeshi mobile number (01XXXXXXXXX).");
      markInvalid("cust-phone");
    } else {
      setPhoneError("");
    }
    /* Email is optional — validated only when filled. */
    if (email.trim() && !EMAIL_RE.test(email.trim())) {
      setEmailError("Enter a valid email address, or leave it empty.");
      markInvalid("cust-email");
    } else {
      setEmailError("");
    }
    /* Delivery address selects are REQUIRED (prompt §5): every level
       must be chosen and the division → district → upazila chain must
       be a real one in the dataset. */
    const nextAddressErrors: {
      division?: string;
      district?: string;
      upazila?: string;
    } = {};
    if (!bdAddress.division) {
      nextAddressErrors.division = "Please select a division.";
      markInvalid("bd-address-division");
    } else if (!bdAddress.district) {
      nextAddressErrors.district = "Please select a district.";
      markInvalid("bd-address-district");
    } else if (!bdAddress.upazila) {
      nextAddressErrors.upazila = "Please select an upazila / thana.";
      markInvalid("bd-address-upazila");
    } else if (
      !isValidAddressSelection(
        bdAddress.division,
        bdAddress.district,
        bdAddress.upazila,
      )
    ) {
      nextAddressErrors.upazila =
        "This upazila / thana does not belong to the selected district. Please choose again.";
      markInvalid("bd-address-upazila");
    }
    setAddressErrors(nextAddressErrors);
    if (address.trim().length < 5) {
      setAddressError("Please enter your full delivery address.");
      markInvalid("cust-address");
    } else {
      setAddressError("");
    }
    /* Alternative phone is optional — validated only when filled. */
    if (altPhone.trim() && !PHONE_RE.test(altPhone.trim())) {
      setAltPhoneError("Enter a valid Bangladeshi mobile number (01XXXXXXXXX), or leave it empty.");
      markInvalid("cust-alt-phone");
    } else {
      setAltPhoneError("");
    }
    /* M5: TrxID is REQUIRED for bKash/Nagad — trimmed, 8–15
       alphanumeric characters. COD shows no TrxID field, so nothing
       is checked for COD. */
    if (paymentMethod !== "COD") {
      if (!TRX_ID_RE.test(trxId.trim())) {
        setTrxIdError(
          "Enter a valid TrxID (8–15 letters or numbers) from your payment."
        );
        markInvalid("cust-trxid");
      } else {
        setTrxIdError("");
      }
    } else {
      setTrxIdError("");
    }
    if (!ok) {
      /* Focus the first invalid field so the customer sees what to fix. */
      const el = document.getElementById(firstInvalidId);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    if (hasRealVariants && !allAxesSelected) {
      setSubmitError("Please choose a variant before ordering.");
      return;
    }
    if (variantOutOfStock) {
      setSubmitError("This variant combination is out of stock — please choose another.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      /* M7 (§5D): canonical variant string, axes in canonical order
         (Size, Color, Material, Model, then A–Z) — the same string
         the create route parses generically. */
      const variant = variantStringOf(selection);
      /* LP mode only: the customer started checkout (no-op without
       * a published landing page). Fires after validation passed,
       * right before the order POST. */
      sendLpEvent("checkout_initiated");
      /* M6: idempotency key (D9) — generated once per attempt and
         kept in the ref until success, so a retry after a network
         failure sends the SAME key and the server returns the
         original order instead of creating a second one. A fresh
         attempt (after a validation error, before any POST) gets a
         fresh key because the ref is still empty. */
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : /* Older browsers without crypto.randomUUID: build a
               v4-shaped UUID from Math.random so the server's UUID
               check still passes. */
              "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
                const r = (Math.random() * 16) | 0;
                return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
              });
      }
      const res = await fetch("/api/orders/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: vendor.id,
          product_id: product.id,
          quantity: qty,
          customer_name: name.trim(),
          customer_phone: phone.trim(),
          /* M3: sent only when filled (JSON.stringify drops the
             undefined, so the key is omitted when empty). The API
             ignores unknown keys today (see route.ts OrderBody), so
             this cannot break submit before M6 accepts it and M8
             adds the customer_email column in migration 0020. */
          customer_email: email.trim() || undefined,
          customer_address: address.trim(),
          alt_phone: altPhone.trim() || undefined,
          /* M5: payment method + TrxID. The create route ignores
             unknown body keys today, so this cannot break submit
             before M6 reads them server-side. trx_id is sent only
             for bKash/Nagad (trimmed); COD sends no trx_id. There
             is no sender-number field — the seller verifies by
             TrxID alone. */
          payment_method: paymentMethod,
          trx_id: paymentMethod !== "COD" ? trxId.trim() || undefined : undefined,
          /* M6: idempotency key (D9) — the server returns the
             original order (HTTP 200) when this key was already
             used for the same vendor/product/phone. */
          idempotency_key: idempotencyKeyRef.current,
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
      /* M6: confirmation payment state from the API (D8/D10) — the
         screen reads these, never the pre-submit form values. The
         key is cleared so the NEXT order gets a fresh one. */
      setPlacedPaymentMethod(
        data.payment_method === "bKash" || data.payment_method === "Nagad"
          ? data.payment_method
          : "COD"
      );
      setPlacedPaymentStatus(
        typeof data.payment_status === "string" ? data.payment_status : ""
      );
      setPlacedDeliveryZone(
        typeof data.delivery_zone === "string" ? data.delivery_zone : ""
      );
      idempotencyKeyRef.current = null;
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
            <h1 className="text-2xl font-extrabold text-gray-900">Order Placed</h1>
            <p className="mt-2 text-sm text-gray-600">
              Thank you! Your order has been placed successfully.
            </p>
            <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Order ID
            </p>
            <p className="text-2xl font-extrabold" style={{ color: BRAND }}>
              LB-{orderNumber}
            </p>
            {/* M6 (D10): method-aware total label — COD is paid on
                delivery, bKash/Nagad was already sent by the
                customer. */}
            <p className="mt-3 text-sm text-gray-700">
              {placedPaymentMethod === "COD"
                ? "Total to pay on delivery"
                : `Total (${placedPaymentMethod})`}
              : <span className="font-bold">{fmt(placedTotal)}</span>
            </p>
            {/* M6 (D10): explicit payment-status line, from the API's
                payment_status (COD → unpaid, bKash/Nagad → pending
                verification). Never claims "Paid" — the seller
                verifies the TrxID first. */}
            <p className="mt-2 text-sm text-gray-700">
              Payment:{" "}
              <span className="font-bold">
                {placedPaymentStatus === "pending_verification"
                  ? "Pending Verification — we will verify your TrxID"
                  : "Unpaid — pay when your order arrives"}
              </span>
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
                  {/* M6: zone label from the server-derived delivery_zone
                      (M4) — the charge shown is the one the API priced. */}
                  <span className="text-gray-600">
                    Delivery Charge
                    {placedDeliveryZone === "inside_dhaka"
                      ? " (Inside Dhaka)"
                      : placedDeliveryZone === "outside_dhaka"
                        ? " (Outside Dhaka)"
                        : ""}
                  </span>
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
        <section id="order-form" className="mt-8 scroll-mt-20">
          {/* Minimal checkout header: store identity + secure badge. */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              {vendor.logo_url ? (
                <img
                  src={vendor.logo_url}
                  alt={vendor.store_name}
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-extrabold text-white"
                  style={{ backgroundColor: BRAND }}
                >
                  {vendor.store_name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-gray-900">
                  {vendor.store_name}
                </p>
                <h2 className="text-lg font-extrabold leading-tight text-gray-900">
                  Checkout
                </h2>
              </div>
            </div>
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1.5 text-xs font-bold text-green-700">
              <ShieldCheck size={15} strokeWidth={2.5} />
              Secure Checkout
            </span>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
              {/* ---------------- LEFT: form sections ---------------- */}
              <div className="min-w-0 space-y-5">
                {/* Quantity + variants — in LP mode this card stays
                    inside the form (the landing-page renderer hosts
                    the form in its pricing section). In non-LP mode
                    the hero section above the form carries the same
                    pickers + stepper on the SAME state, so the form
                    keeps only one copy and nothing is duplicated. */}
                {lpMode && (
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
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

                  {/* M7 (§5D): one picker per variant axis, from the
                      product's REAL variants only, with out-of-stock
                      options disabled. No picker at all when the
                      product has no variants. */}
                  {hasRealVariants && (
                    <div className="mt-4 space-y-4">
                      {axes.map((axis) => (
                        <div key={axis}>
                          <label className="text-sm font-bold text-gray-800">{axis}</label>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {variantValuesOf(variants, axis).map((value) => (
                              <button
                                key={value}
                                type="button"
                                disabled={optionDisabled(axis, value)}
                                onClick={() => pickOption(axis, value)}
                                className={`rounded-full border px-4 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                                  selection[axis] === value
                                    ? "border-[#F85606] bg-orange-50 text-[#F85606]"
                                    : "border-gray-300 text-gray-700"
                                }`}
                              >
                                {value}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                      {variantOutOfStock && (
                        <p className="text-xs font-semibold text-red-600">
                          This variant combination is out of stock — please choose another.
                        </p>
                      )}
                    </div>
                  )}
                </div>
                )}

                {/* Contact Information */}
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <h3 className="text-base font-extrabold text-gray-900">
                    Contact Information
                  </h3>
                  <div className="mt-4 space-y-4">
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

                    {/* Email Address (Optional) — prompt §4. Validated
                        only when filled (M3). */}
                    <div>
                      <label htmlFor="cust-email" className="text-sm font-bold text-gray-800">
                        Email Address <span className="font-normal text-gray-500">(optional)</span>
                      </label>
                      <input
                        id="cust-email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                          const v = e.target.value;
                          setEmail(v);
                          if (emailError && (!v.trim() || EMAIL_RE.test(v.trim()))) setEmailError("");
                        }}
                        placeholder="you@example.com"
                        autoComplete="email"
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100"
                      />
                      {emailError ? (
                        <p className="mt-1 text-xs font-semibold text-red-600">{emailError}</p>
                      ) : (
                        <p className="mt-1 text-xs text-gray-500">
                          Optional — only used for order updates.
                        </p>
                      )}
                    </div>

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
                  </div>
                </div>

                {/* Delivery Address */}
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <h3 className="text-base font-extrabold text-gray-900">
                    Delivery Address
                  </h3>
                  <div className="mt-4 space-y-4">
                    {/* Cascading Division / District / Upazila selects (M1).
                        District + upazila are stored into the order POST;
                        division is UI-only (no column exists). REQUIRED
                        since M3 (prompt §5): `required` + per-select
                        `errors` are wired in, and the M1 reset behaviour
                        (Division change clears District + Upazila,
                        District change clears Upazila) is kept as-is. */}
                    <BangladeshAddressSelects
                      value={bdAddress}
                      required
                      errors={addressErrors}
                      onChange={(next) => {
                        setBdAddress(next);
                        setDistrict(next.district);
                        setUpazila(next.upazila);
                        /* M4: derive the delivery zone from the district —
                           Dhaka district -> Inside Dhaka, any other
                           district -> Outside Dhaka. Only derive when a
                           district was actually chosen: an empty district
                           means the division just changed and cleared it,
                           so the zone keeps its current (manual) value.
                           The totals box recomputes from `zone`
                           automatically — no extra wiring needed. */
                        if (next.district && next.district !== bdAddress.district) {
                          setZone(
                            isDhakaDistrict(next.district)
                              ? "inside_dhaka"
                              : "outside_dhaka"
                          );
                        }
                        /* Clear the error(s) for the level(s) that just
                           changed, matching the M1 reset behaviour. */
                        setAddressErrors((prev) => {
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
                      }}
                    />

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
                  </div>
                </div>

                {/* Shipping Method */}
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <h3 className="text-base font-extrabold text-gray-900">
                    Shipping Method
                  </h3>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "inside_dhaka" as DeliveryZone, label: "Inside Dhaka", charge: product.delivery_inside_dhaka },
                        { id: "outside_dhaka" as DeliveryZone, label: "Outside Dhaka", charge: product.delivery_outside_dhaka },
                      ] as const
                    ).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        /* M4: once a district is chosen the zone is
                           derived from it, so manual tapping is disabled
                           and the selected card always shows the derived
                           zone. Before any district is chosen the cards
                           work as before (tap to select). */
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
                            <>Delivery {fmt(z.charge)}</>
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                  {/* M4: honest note while the zone is district-derived. */}
                  {zoneLocked && (
                    <p className="mt-2 text-xs text-gray-500">
                      Delivery zone is set from your district.
                    </p>
                  )}
                </div>

                {/* Payment Method */}
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <h3 className="text-base font-extrabold text-gray-900">
                    Payment Method
                  </h3>
                  <div className="mt-4 space-y-2" role="radiogroup" aria-label="Payment method">
                    {/* Cash on Delivery — always available, selected by default. */}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={paymentMethod === "COD"}
                      onClick={() => selectPaymentMethod("COD")}
                      className={`flex w-full items-center gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left ${
                        paymentMethod === "COD"
                          ? "border-[#F85606] bg-orange-50"
                          : "border-gray-200 bg-white"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          paymentMethod === "COD" ? "bg-[#F85606] text-white" : "border-2 border-gray-300 text-transparent"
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

                    {/* bKash / Nagad (M5): a card is selectable only when
                        the seller saved a number for that method
                        (GET /api/store-payment). No number saved means
                        the method is not offered — never shown with an
                        invented number. */}
                    {(
                      [
                        { id: "bKash" as "bKash" | "Nagad", label: "bKash" },
                        { id: "Nagad" as "bKash" | "Nagad", label: "Nagad" },
                      ] as const
                    ).map((m) => {
                      const available = PAYMENT_METHODS_AVAILABLE[m.id];
                      const selected = paymentMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={!available}
                          onClick={() => selectPaymentMethod(m.id)}
                          className={`flex w-full items-center gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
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
                              {m.label}
                            </span>
                            <span className="block text-xs text-gray-600">
                              {available
                                ? "Pay to the seller's number — TrxID required."
                                : "Not available for this store"}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* TrxID — shown for bKash/Nagad only (M5). The seller
                      number, account type and instructions come ONLY
                      from GET /api/store-payment — never hardcoded. */}
                  {paymentMethod !== "COD" &&
                    (() => {
                      const sellerNumber =
                        paymentMethod === "bKash"
                          ? storePayment?.bkash
                          : storePayment?.nagad;
                      const accountType =
                        paymentMethod === "bKash"
                          ? storePayment?.bkash_account_type
                          : storePayment?.nagad_account_type;
                      const instructions =
                        paymentMethod === "bKash"
                          ? storePayment?.bkash_instructions
                          : storePayment?.nagad_instructions;
                      return (
                    <div className="mt-3 space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
                      {sellerNumber ? (
                        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2.5">
                          <p className="text-xs font-bold text-gray-500">
                            Send payment to this {paymentMethod} number
                            {accountType ? ` (${accountType})` : ""}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="text-base font-extrabold tracking-wide text-gray-900">
                              {sellerNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => void copySellerNumber(sellerNumber)}
                              className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:border-[#F85606] hover:text-[#F85606]"
                            >
                              {numberCopied ? "Copied" : "Copy Number"}
                            </button>
                          </div>
                          {instructions && (
                            <p className="mt-1.5 text-xs leading-relaxed text-gray-600">
                              {instructions}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-500">
                          Seller&apos;s {paymentMethod} number is not available.
                        </div>
                      )}
                      <div>
                        <label htmlFor="cust-trxid" className="text-sm font-bold text-gray-800">
                          Transaction ID (TrxID)
                        </label>
                        <input
                          id="cust-trxid"
                          type="text"
                          value={trxId}
                          onChange={(e) => {
                            setTrxId(e.target.value.trim());
                            if (trxIdError) setTrxIdError("");
                          }}
                          placeholder="Enter the TrxID from your payment"
                          autoComplete="off"
                          aria-invalid={Boolean(trxIdError)}
                          className={`mt-1.5 w-full rounded-lg border bg-white px-3.5 py-2.5 text-[15px] outline-none focus:ring-2 focus:ring-orange-100 ${
                            trxIdError
                              ? "border-red-500 focus:border-red-500"
                              : "border-gray-300 focus:border-[#F85606]"
                          }`}
                        />
                        {trxIdError ? (
                          <p className="mt-1 text-xs font-semibold text-red-600">{trxIdError}</p>
                        ) : (
                          <p className="mt-1 text-xs text-gray-500">
                            Enter the transaction ID after sending the payment.
                          </p>
                        )}
                      </div>
                    </div>
                      );
                    })()}
                </div>
              </div>

              {/* ---------------- RIGHT: sticky Order Summary ---------------- */}
              <aside className="min-w-0 self-start rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-20">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-gray-900">
                    Order Summary
                  </h3>
                  <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">
                    1 product
                  </span>
                </div>

                {/* Item row */}
                <div className="mt-4 flex gap-3 border-b border-gray-100 pb-4">
                  {images.length > 0 ? (
                    <img
                      src={images[0]}
                      alt={product.title}
                      className="h-16 w-16 shrink-0 rounded-lg border border-gray-100 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs text-gray-500">
                      No image
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-snug text-gray-900">
                      {product.title}
                    </p>
                    {displaySku !== "" && (
                      <p className="mt-0.5 text-xs text-gray-500">
                        SKU: {displaySku}
                      </p>
                    )}
                    {variantStringOf(selection) !== "" && (
                      <p className="mt-0.5 text-xs text-gray-500">
                        {variantStringOf(selection)}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-gray-500">
                      {fmt(unitPrice)} × {qty}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-extrabold text-gray-900">
                    {fmt(subtotal)}
                  </p>
                </div>

                {/* Coupon Code — same applyCoupon flow, restyled. */}
                <div className="mt-4 border-b border-gray-100 pb-4">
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

                {/* Price Details */}
                <div className="mt-4 space-y-1.5 text-sm">
                  <div className="flex justify-between py-0.5">
                    <span className="text-gray-600">Subtotal</span>
                    <span className="font-semibold text-gray-900">{fmt(listSubtotal)}</span>
                  </div>
                  {hasDiscount && (
                    <div className="flex justify-between py-0.5">
                      <span className="text-gray-600">Product Discount</span>
                      <span className="font-semibold text-green-700">
                        −{fmt(savings * qty)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-0.5">
                    <span className="text-gray-600">
                      Shipping Fee ({zone === "inside_dhaka" ? "Inside Dhaka" : "Outside Dhaka"})
                      {isFreeDelivery && (
                        <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                          FREE delivery
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-gray-900">
                      {isFreeDelivery ? "৳0" : fmt(deliveryCharge)}
                    </span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between py-0.5">
                      <span className="text-gray-600">Coupon Discount</span>
                      <span className="font-semibold text-green-700">−{fmt(discount)}</span>
                    </div>
                  )}
                  <div className="mt-2 flex justify-between border-t border-gray-200 pt-3 text-base">
                    <span className="font-bold text-gray-900">Total Payable</span>
                    <span className="font-extrabold" style={{ color: BRAND }}>
                      {fmt(grandTotal)}
                    </span>
                  </div>
                  <p className="pt-1 text-xs text-gray-500">
                    Estimated total — the final amount is confirmed when your order is placed.
                  </p>
                </div>

                {submitError && (
                  <p className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-600">
                    {submitError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || !inStock || variantInvalid}
                  className="mt-4 w-full rounded-xl py-4 text-lg font-extrabold text-white shadow-lg disabled:opacity-60"
                  style={{ backgroundColor: BRAND }}
                >
                  {submitting
                    ? "Placing your order..."
                    : !inStock
                      ? "Out of Stock"
                      : `Confirm Order — ${fmt(grandTotal)}`}
                </button>
                {paymentMethod === "COD" && (
                  <p className="mt-2 text-center text-xs text-gray-500">
                    Cash on Delivery — pay when you receive the product.
                  </p>
                )}
              </aside>
            </div>
          </form>
        </section>
  );
  return (
    <div
      className="min-h-screen text-gray-900"
      style={{ backgroundColor: lpMode ? "#FFFFFF" : CANVAS }}
    >
      {/* (1) Sticky top: the website search bar, exactly like the demo
          watch page (same-to-same) — back arrow, search pill with a
          1.5px PINK border and rotating placeholder, camera button,
          red Search button, DIGITAL GOODS badge, cart button. In LP
          mode the old store header stays — the landing-page renderer
          owns that layout. */}
      {lpMode ? (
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
      ) : (
      <header className="sticky top-0 z-50 flex items-center gap-2 bg-white px-2.5 py-2 shadow-sm">
        <button
          type="button"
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={PLACEHOLDERS[phIdx]}
            className="min-w-0 flex-1 px-2.5 text-[13px] outline-none placeholder:text-gray-400"
            aria-label="Search products"
          />
          <button
            type="button"
            onClick={() => showToast("Visual Search: Upload an image to find matching products")}
            className="shrink-0 px-1.5 text-[16px] text-gray-500"
            aria-label="Visual search"
          >
            📷
          </button>
          <button
            type="button"
            onClick={() => {
              document
                .getElementById("related-grid")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            className="m-[2px] shrink-0 rounded-md px-3 py-1.5 text-[13px] font-bold text-white"
            style={{ backgroundColor: PINK }}
          >
            Search
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="flex h-[36px] w-[36px] flex-col items-center justify-center rounded-md text-[7px] font-extrabold leading-[1.1] text-white"
            style={{ background: `linear-gradient(135deg, ${PINK}, ${BRAND})` }}
          >
            <span>DIGITAL</span>
            <span>GOODS</span>
          </span>
          <button
            type="button"
            onClick={() => showToast("Your cart is empty.")}
            className="relative flex h-[36px] w-[36px] items-center justify-center rounded-md border border-gray-200 bg-white text-[18px]"
            aria-label="Cart"
          >
            🛒
          </button>
        </div>
      </header>
      )}

      <main className="mx-auto max-w-3xl px-4 pb-24">
        {/* Breadcrumb (non-LP only): Home / Category / Product. Home
            links to the homepage; there is no category listing page,
            so the category renders as plain text — never a dead link. */}
        {!lpMode && (
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap px-1 pb-1 pt-3 text-[13px] text-gray-500"
          >
            <a href="/" className="shrink-0 font-semibold hover:text-gray-800">
              Home
            </a>
            <span className="shrink-0">/</span>
            {categoryName && (
              <>
                <span className="shrink-0">{categoryName}</span>
                <span className="shrink-0">/</span>
              </>
            )}
            <span className="truncate font-semibold text-gray-800">
              {product.title}
            </span>
          </nav>
        )}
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
            categoryName={categoryName}
            subcategoryName={subcategoryName}
            purchaseSlot={purchaseSlot}
            onOrderNow={scrollToForm}
          />
        )}
        {!lpMode && (
        <section className="pt-2">
          {images.length > 0 ? (
            <div className="overflow-hidden rounded-2xl bg-white pb-3">
              <div
                className="relative aspect-square w-full overflow-hidden bg-gray-100"
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
              >
                {/* M7 (§5A): tap the main image for a fullscreen
                    preview. The displayed image is the selected
                    variant's own image when the seller set one, else
                    the selected gallery image. */}
                <button
                  type="button"
                  onClick={openZoom}
                  aria-label="View image fullscreen"
                  className="block h-full w-full cursor-zoom-in"
                >
                  <img
                    src={displayedImage}
                    alt={
                      selectedVariant?.image?.trim()
                        ? product.title
                        : product.image_alt_texts?.[selectedImage]?.trim() ||
                          product.title
                    }
                    className="h-full w-full object-cover"
                  />
                </button>
                {/* OFF badge, top-right — green, ONLY when the price
                    actually paid is below the regular price. */}
                {hasDiscount && (
                  <span
                    className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[12px] font-extrabold text-white"
                    style={{ backgroundColor: GREEN }}
                  >
                    -{savingsPct}% OFF
                  </span>
                )}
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
                    {/* Store-name pill, bottom-left (mockup). */}
                    <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-bold text-white">
                      {vendor.store_slug}
                    </span>
                  </>
                )}
              </div>
              {/* Stock pill + "Image n / N", below the image (mockup). */}
              <div className="flex items-center justify-between px-3 pt-2.5">
                <span
                  className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${
                    galleryInStock
                      ? "bg-green-100 text-green-700"
                      : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {galleryInStock ? "In Stock" : "Out of Stock"}
                </span>
                <span className="text-[13px] font-semibold text-gray-500">
                  Image {selectedImage + 1} / {images.length}
                </span>
              </div>
              <div className="mt-2 flex gap-2 overflow-x-auto px-3 pb-1">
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
                        alt={
                          product.image_alt_texts?.[i]?.trim() ||
                          `${product.title} ${i + 1}`
                        }
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              <p className="px-3 pt-1 text-[13px] text-gray-500">
                ছবি ট্যাপ করলে বড় ছবিটি পরিবর্তন হবে।
              </p>
              {/* M7 (§5A): fullscreen preview — the selected image large,
                  prev/next to browse, Esc / backdrop / ✕ to close.
                  Mobile-friendly: full-screen dark overlay, big touch
                  targets, the image fits the viewport. */}
              {zoomIdx !== null && (
                <div
                  className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4"
                  onClick={closeZoom}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Product image fullscreen preview"
                >
                  <button
                    type="button"
                    aria-label="Close preview"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeZoom();
                    }}
                    className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-xl font-bold text-gray-800 shadow"
                  >
                    ✕
                  </button>
                  {zoomImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous image"
                        onClick={(e) => {
                          e.stopPropagation();
                          setZoomIdx((i) =>
                            i === null
                              ? 0
                              : (i - 1 + zoomImages.length) % zoomImages.length
                          );
                        }}
                        className="absolute left-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl font-bold text-gray-800 shadow sm:left-4"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        aria-label="Next image"
                        onClick={(e) => {
                          e.stopPropagation();
                          setZoomIdx((i) =>
                            i === null ? 0 : (i + 1) % zoomImages.length
                          );
                        }}
                        className="absolute right-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl font-bold text-gray-800 shadow sm:right-4"
                      >
                        ›
                      </button>
                    </>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={zoomSrc}
                    alt={zoomAlt}
                    className="max-h-[85vh] max-w-full object-contain"
                    onClick={(e) => e.stopPropagation()}
                  />
                  {zoomImages.length > 1 && (
                    <span className="absolute bottom-4 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">
                      {Math.min((zoomIdx ?? 0) + 1, zoomImages.length)} /{" "}
                      {zoomImages.length}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-white text-sm text-gray-500">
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

          {/* Price, badges, title, rating, wishlist, brand/SKU —
              demo watch-page layout, real data only. */}
          <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-[24px] font-extrabold" style={{ color: BRAND }}>
                {fmt(unitPrice)}
              </span>
              {hasDiscount && (
                <>
                  <span className="text-[15px] text-gray-400 line-through">
                    {fmt(product.regular_price)}
                  </span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[12px] font-extrabold text-white"
                    style={{ backgroundColor: GREEN }}
                  >
                    -{savingsPct}%
                  </span>
                </>
              )}
            </p>
            {/* FREE DELIVERY only when both real delivery charges are
                0 (hasFreeDeliveryBadge). VOUCHER MAX never renders:
                real products carry no `badges` field. */}
            {hasFreeDeliveryBadge && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className="px-2 py-0.5 text-[11px] font-bold text-white"
                  style={{ backgroundColor: GREEN }}
                >
                  FREE DELIVERY
                </span>
              </div>
            )}
            {/* M7 (§5C): seller's offer note, verbatim, under the price —
                hidden when empty. Never a fake discount: the % above is
                always computed from regular vs the price actually paid. */}
            {product.offer_info?.trim() && (
              <p className="mt-2 inline-flex items-center rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700">
                {product.offer_info.trim()}
              </p>
            )}
            {product.free_delivery_above !== null &&
              product.free_delivery_above !== undefined && (
                <p className="mt-2 inline-flex items-center rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">
                  FREE delivery on orders of {fmt(Number(product.free_delivery_above))} or more
                </p>
              )}
            <h1 className="mt-2 text-xl font-extrabold leading-snug text-gray-900 sm:text-2xl">
              {product.title}
            </h1>
            {/* M7 (§5B): short description directly under the title —
                hidden when the seller left it empty. */}
            {product.short_description?.trim() && (
              <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
                {product.short_description.trim()}
              </p>
            )}
            <div className="mt-2 flex items-center justify-between gap-2">
              {/* Rating ONLY from approved reviews; sold ONLY from
                  product_sold_counts. No reviews = "New" — never
                  invented. */}
              {approvedReviews.length > 0 ? (
                <p className="flex flex-wrap items-center text-[13px] text-gray-600">
                  <span style={{ color: GOLD }}>★</span>
                  &nbsp;{avgRating.toFixed(1)} ({approvedReviews.length}{" "}
                  {approvedReviews.length === 1 ? "Review" : "Reviews"})
                  &nbsp;·&nbsp;{soldCount} Sold
                </p>
              ) : (
                <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[12px] font-bold text-gray-600">
                  New
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setWishlisted((w) => !w);
                  showToast(
                    wishlisted ? "Removed from wishlist." : "Added to wishlist!"
                  );
                }}
                className="flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-bold"
                style={
                  wishlisted
                    ? { color: PINK, borderColor: PINK }
                    : { color: "#666", borderColor: "#ddd" }
                }
                aria-label="Toggle wishlist"
              >
                {wishlisted ? "❤️" : "🤍"} Wishlist
              </button>
            </div>
            {/* "Brand: X · SKU: Y" — SKU only when the SKU string is
                non-empty; the whole line hides when both are empty. */}
            {(product.brand?.trim() || displaySku !== "") && (
              <p className="mt-2 text-[13px] text-gray-600">
                {product.brand?.trim() && (
                  <>
                    Brand:{" "}
                    <span className="font-semibold text-gray-800">
                      {product.brand.trim()}
                    </span>
                  </>
                )}
                {product.brand?.trim() && displaySku !== "" && " · "}
                {displaySku !== "" && (
                  <>
                    SKU:{" "}
                    <span className="font-semibold text-gray-800">{displaySku}</span>
                  </>
                )}
              </p>
            )}
          </section>
          {/* Variant selectors + quantity + total — the pickers live
              here (not in the order form below) in non-LP mode; they
              share the form's own selection/qty state, so price, SKU,
              stock and the gallery image all follow the existing
              variant logic (selectedVariant / displayedImage). One
              selector row per axis the product actually has. The
              COLOR axis renders as colour swatch boxes (filled
              rounded squares with the colour name below, selected =
              orange border); every other axis renders as pills. */}
          <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
            {hasRealVariants && (
              <div className="space-y-4">
                {axes.map((axis) => {
                  const isColor = isColorAxisName(axis);
                  const selected = selection[axis] ?? "";
                  return (
                    <div key={axis}>
                      <p className="text-[14px] font-bold text-gray-900">
                        {isColor
                          ? <>Select Color{selected ? `: ${selected}` : ""}</>
                          : <>Select {axis}</>}
                      </p>
                      {isColor ? (
                        <div className="mt-2 flex flex-wrap gap-3">
                          {variantValuesOf(variants, axis).map((value) => (
                            <button
                              key={value}
                              type="button"
                              disabled={optionDisabled(axis, value)}
                              onClick={() => pickOption(axis, value)}
                              aria-pressed={selection[axis] === value}
                              className="flex flex-col items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <span
                                className="h-[90px] w-[90px] rounded-xl border-2"
                                style={{
                                  backgroundColor: colorHex(value),
                                  borderColor:
                                    selection[axis] === value
                                      ? "#F85606"
                                      : "#D1D5DB",
                                }}
                              />
                              <span
                                className={`text-[12px] ${
                                  selection[axis] === value
                                    ? "font-bold text-gray-900"
                                    : "text-gray-600"
                                }`}
                              >
                                {value}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {variantValuesOf(variants, axis).map((value) => (
                            <button
                              key={value}
                              type="button"
                              disabled={optionDisabled(axis, value)}
                              onClick={() => pickOption(axis, value)}
                              aria-pressed={selection[axis] === value}
                              className={`rounded-lg border px-4 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                                selection[axis] === value
                                  ? "border-[#F85606] bg-orange-50 font-bold text-[#F85606]"
                                  : "border-gray-300 font-semibold text-gray-700"
                              }`}
                            >
                              {value}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {variantOutOfStock && (
                  <p className="text-xs font-semibold text-red-600">
                    This variant combination is out of stock — please choose another.
                  </p>
                )}
              </div>
            )}
            <div className={hasRealVariants ? "mt-4" : ""}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-bold text-gray-900">Quantity</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => changeQty(Math.max(1, qty - 1))}
                    disabled={qty <= 1}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-xl font-bold disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-[16px] font-extrabold">{qty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => changeQty(Math.min(maxQty, qty + 1))}
                    disabled={qty >= maxQty || !inStock}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-xl font-bold disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
              <p className="mt-1.5 text-[13px]">
                {hasRealVariants && !allAxesSelected ? (
                  <span className="text-gray-500">
                    Select a variant to see availability
                  </span>
                ) : qtyAvailable > 0 ? (
                  <span className="font-semibold text-green-700">
                    In Stock / {qtyAvailable} available
                  </span>
                ) : (
                  <span className="font-semibold text-gray-500">
                    Out of stock / 0 available
                  </span>
                )}
              </p>
              <p className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
                <span className="text-[15px] font-bold text-gray-900">Total Price</span>
                <span className="text-[20px] font-extrabold" style={{ color: BRAND }}>
                  {fmt(unitPrice * qty)}
                </span>
              </p>
            </div>
          </section>
        </section>
        )}

        {/* (3) Urgency & scarcity — the countdown renders ONLY when the
            product actually has an offer (offer_price < regular_price);
            showing "Special offer ends in" on a full-price product would
            invent an offer that does not exist. */}
        <section className="mt-2 rounded-2xl border border-orange-100 bg-orange-50 p-4">
          {hasOffer && (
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
          <div className={hasOffer ? "mt-4" : ""}>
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
          <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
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

        {/* Delivery Information card — the real per-product charges,
            processing time and conditions, plus Return & Refund and
            Warranty (warranty ONLY when the seller configured one).
            The old separate Delivery / Return sections' content
            lives here now, so nothing is lost. */}
        {!lpMode && (
        <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
          <h2 className="text-[16px] font-extrabold text-gray-900">Delivery Information</h2>
          <div className="mt-3 space-y-3">
            <div className="flex items-start gap-2.5">
              <span className="text-[18px] leading-none">🚚</span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-gray-900">Delivery Options</p>
                <p className="text-[13px] text-gray-600">
                  Inside Dhaka{" "}
                  {product.delivery_inside_dhaka > 0
                    ? fmt(product.delivery_inside_dhaka)
                    : "Free"}{" "}
                  / Outside Dhaka{" "}
                  {product.delivery_outside_dhaka > 0
                    ? fmt(product.delivery_outside_dhaka)
                    : "Free"}
                </p>
                {product.free_delivery_above !== null &&
                  product.free_delivery_above !== undefined && (
                    <p className="text-[13px] text-gray-600">
                      FREE on orders of {fmt(Number(product.free_delivery_above))} or more
                    </p>
                  )}
                {product.processing_time && product.processing_time.trim() !== "" && (
                  <p className="text-[13px] text-gray-600">
                    Processing Time: {product.processing_time.trim()}
                  </p>
                )}
                {product.delivery_info && product.delivery_info.trim() !== "" && (
                  <p className="whitespace-pre-line text-[13px] text-gray-600">
                    {product.delivery_info.trim()}
                  </p>
                )}
                <p className="text-[13px] text-gray-600">
                  Cash on Delivery — pay when you receive the product.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="text-[18px] leading-none">↩️</span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-gray-900">Return &amp; Refund</p>
                <p className="text-[13px] text-gray-600">
                  {product.return_period && product.return_period.trim() !== ""
                    ? product.return_period.trim()
                    : `${RETURN_POLICY_DAYS} days return policy (platform default)`}
                </p>
                {product.return_policy && product.return_policy.trim() !== "" && (
                  <p className="whitespace-pre-line text-[13px] text-gray-600">
                    {product.return_policy.trim()}
                  </p>
                )}
                {product.refund_policy && product.refund_policy.trim() !== "" && (
                  <p className="whitespace-pre-line text-[13px] text-gray-600">
                    {product.refund_policy.trim()}
                  </p>
                )}
                {product.replacement_policy && product.replacement_policy.trim() !== "" && (
                  <p className="whitespace-pre-line text-[13px] text-gray-600">
                    {product.replacement_policy.trim()}
                  </p>
                )}
              </div>
            </div>
            {(product.warranty?.trim() ||
              product.warranty_duration?.trim() ||
              product.warranty_details?.trim()) && (
              <div className="flex items-start gap-2.5">
                <span className="text-[18px] leading-none">🛡️</span>
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-gray-900">Warranty Information</p>
                  {product.warranty?.trim() && (
                    <p className="text-[13px] text-gray-600">{product.warranty.trim()}</p>
                  )}
                  {product.warranty_duration?.trim() && (
                    <p className="text-[13px] text-gray-600">
                      Duration: {product.warranty_duration.trim()}
                    </p>
                  )}
                  {product.warranty_details?.trim() && (
                    <p className="whitespace-pre-line text-[13px] text-gray-600">
                      {product.warranty_details.trim()}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
        )}

        {/* Highlights — only claims backed by real data: Cash on
            Delivery is the payment method, delivery covers Bangladesh,
            and the return line is the store's own policy
            (RETURN_POLICY_DAYS). No "genuine product", no invented
            warranty, no "best price guaranteed". */}
        {!lpMode && (
        <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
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

        {/* Product Details card — Description, Key Features (only
            when the seller added features), Usage Instructions, and
            the Specifications table (real specifications + Brand /
            Category / Subcategory / Tags / SKU / Availability rows).
            The old standalone Description and Specifications
            sections' content lives here now. */}
        {!lpMode && (
        <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
          <h2 className="text-[16px] font-extrabold text-gray-900">Product Details</h2>
          {product.description && product.description.trim() !== "" && (
            <>
              <h3 className="mt-3 text-[15px] font-extrabold text-gray-900">Description</h3>
              <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-gray-700">
                {product.description}
              </p>
            </>
          )}
          {(product.features ?? []).filter(Boolean).length > 0 && (
            <>
              <h3 className="mt-4 text-[15px] font-extrabold text-gray-900">Key Features</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px] text-gray-800">
                {(product.features ?? []).filter(Boolean).map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </>
          )}
          {product.usage_instructions && product.usage_instructions.trim() !== "" && (
            <>
              <h3 className="mt-4 text-[15px] font-extrabold text-gray-900">
                Usage Instructions
              </h3>
              <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-gray-700">
                {product.usage_instructions.trim()}
              </p>
            </>
          )}
          <h3 className="mt-4 text-[15px] font-extrabold text-gray-900">Specifications</h3>
          <table className="mt-1.5 w-full text-[13px]">
            <tbody>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Product</td>
                <td className="py-2 text-gray-800">{product.title}</td>
              </tr>
              {product.brand?.trim() && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">Brand</td>
                  <td className="py-2 text-gray-800">{product.brand.trim()}</td>
                </tr>
              )}
              {categoryName && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">Category</td>
                  <td className="py-2 text-gray-800">{categoryName}</td>
                </tr>
              )}
              {subcategoryName && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">Subcategory</td>
                  <td className="py-2 text-gray-800">{subcategoryName}</td>
                </tr>
              )}
              {displaySku !== "" && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">SKU</td>
                  <td className="py-2 text-gray-800">{displaySku}</td>
                </tr>
              )}
              {(product.tags ?? []).filter(Boolean).length > 0 && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 align-top font-bold text-gray-500">Tags</td>
                  <td className="py-2">
                    <span className="flex flex-wrap gap-1.5">
                      {(product.tags ?? []).filter(Boolean).map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700"
                        >
                          {t}
                        </span>
                      ))}
                    </span>
                  </td>
                </tr>
              )}
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Price</td>
                <td className="py-2 text-gray-800">
                  {fmt(unitPrice)}
                  {unitPrice < product.regular_price && (
                    <span className="ml-2 text-gray-400 line-through">
                      {fmt(product.regular_price)}
                    </span>
                  )}
                </td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Stock</td>
                <td className="py-2 text-gray-800">{inStock ? `${product.stock_quantity} in stock` : "Out of stock"}</td>
              </tr>
              <tr className="border-b border-gray-100">
                <td className="py-2 pr-2 font-bold text-gray-500">Availability</td>
                <td className="py-2 text-gray-800">{availabilityText}</td>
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
              {/* M8 (§5G/§5I): warranty duration + details — only
                  when the seller filled them. Weight / package
                  dimensions are delivery fields (M6) and are NOT
                  duplicated into specifications. */}
              {product.warranty_duration && product.warranty_duration.trim() !== "" && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">Warranty Duration</td>
                  <td className="py-2 text-gray-800">{product.warranty_duration.trim()}</td>
                </tr>
              )}
              {product.warranty_details && product.warranty_details.trim() !== "" && (
                <tr className="border-b border-gray-100">
                  <td className="py-2 pr-2 font-bold text-gray-500">Warranty Details</td>
                  <td className="py-2 text-gray-800">{product.warranty_details.trim()}</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
        )}


        {!lpMode && product.review_images && product.review_images.filter(Boolean).length > 0 && (
          <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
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

        {/* Customer reviews (approved only) + write a review.
            M8 (§5J): rating breakdown is computed from the real
            approved reviews (ratingBreakdown). NO "Verified Purchase"
            label: the reviews table (migration 0007) has no order
            link and no verified flag, and /api/reviews never sees
            an order — there is no honest way to know a reviewer
            bought this product, so the label is never shown. NO
            customer review images: /api/reviews POST accepts no
            images and the reviews table stores none — only the
            seller-shared photos above (product.review_images) exist,
            already labelled as seller photos. */}
        {!lpMode && (
        <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
          <h2 className="text-lg font-extrabold">Customer Reviews</h2>
          {reviewsLoading ? (
            <p className="mt-2 text-sm text-gray-500">Loading reviews...</p>
          ) : approvedReviews.length === 0 ? (
            <p className="mt-2 text-sm text-gray-600">Be the first to review this product.</p>
          ) : (
            <>
              <p className="mt-2 text-sm font-bold text-gray-800">
                {avgRating.toFixed(1)} ★ ({approvedReviews.length}{" "}
                {approvedReviews.length === 1 ? "review" : "reviews"})
              </p>
              <div className="mt-3 space-y-1.5" aria-label="Rating breakdown">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const count = ratingBreakdown[stars - 1];
                  const pct =
                    approvedReviews.length > 0
                      ? Math.round((count / approvedReviews.length) * 100)
                      : 0;
                  return (
                    <div key={stars} className="flex items-center gap-2 text-xs">
                      <span className="w-7 shrink-0 font-bold text-gray-700">
                        {stars} ★
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-6 shrink-0 text-right font-bold text-gray-500">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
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

        {/* M8 (§5K): seller & store information — public facts only:
            store name, logo and a Visit Store link. No phone, no
            payment details. NO "Verified Seller" badge: the vendors
            table has no verified flag (migration 0001) and no
            verification process exists, so showing one would be a
            fake claim. */}
        {!lpMode && (
        <section className="mt-2 rounded-2xl bg-white p-3 sm:p-4">
          <h2 className="text-lg font-extrabold">Sold By</h2>
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3.5">
            {vendor.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={vendor.logo_url}
                alt={vendor.store_name}
                className="h-11 w-11 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white"
                style={{ backgroundColor: BRAND }}
              >
                {vendor.store_name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-gray-900">
                {vendor.store_name}
              </p>
              <a
                href={`/${vendor.store_slug}`}
                className="text-sm font-bold"
                style={{ color: BRAND }}
              >
                Visit Store →
              </a>
            </div>
          </div>
        </section>
        )}

        {/* M8 (§5L): related products — same store, same category
            family (see the load effect), real published products
            only. Nothing renders when there are none. */}
        {!lpMode && relatedProducts.length > 0 && (
          <section id="related-grid" className="mt-2 scroll-mt-20 rounded-2xl bg-white p-3 sm:p-4">
            <h2 className="text-lg font-extrabold">Related Products</h2>
            {filteredRelated.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-gray-500">
                No products match “{searchQuery}”. Try another keyword.
              </p>
            ) : (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {filteredRelated.map((r) => {
                const rImg = (r.images ?? []).filter(Boolean)[0];
                const rPrice = r.offer_price ?? r.regular_price;
                const rDiscount =
                  r.offer_price !== null && r.offer_price < r.regular_price;
                return (
                  <a
                    key={r.id}
                    href={`/${vendor.store_slug}/${r.slug}`}
                    className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white"
                  >
                    {rImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={rImg}
                        alt={r.title}
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                      />
                    ) : (
                      <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-xs text-gray-500">
                        No image
                      </span>
                    )}
                    <span className="line-clamp-2 px-2.5 pt-2 text-[13px] font-bold leading-snug text-gray-900">
                      {r.title}
                    </span>
                    <span
                      className="px-2.5 pb-2.5 pt-1 text-sm font-extrabold"
                      style={{ color: BRAND }}
                    >
                      {fmt(rPrice)}
                      {rDiscount && (
                        <span className="ml-1.5 text-xs font-normal text-gray-400 line-through">
                          {fmt(r.regular_price)}
                        </span>
                      )}
                    </span>
                  </a>
                );
              })}
            </div>
            )}
          </section>
        )}

        {!lpMode && purchaseSlot}
      </main>

      {/* Sticky bottom bar (non-LP only) — exactly like the demo:
          Store + Add to Cart (amber) + Buy Now (orange). BOTH
          buttons open the REAL COD order form (#order-form via
          scrollToForm). No Chat button: no real chat exists. When
          the product (or the chosen variant) is out of stock both
          are disabled and Buy Now reads "Out of Stock". */}
      {!lpMode && (
        <div className="fixed bottom-0 left-1/2 z-50 flex h-[58px] w-full max-w-3xl -translate-x-1/2 items-center gap-2 border-t border-gray-200 bg-white px-3 shadow-[0_-2px_12px_rgba(0,0,0,0.08)]">
          <a
            href={`/${vendor.store_slug}`}
            className="flex w-[52px] shrink-0 flex-col items-center gap-0.5 text-[11px] font-bold text-gray-700"
          >
            <span
              className="flex h-[26px] w-[26px] items-center justify-center rounded-md text-[14px] font-extrabold text-white"
              style={{ backgroundColor: BRAND }}
            >
              {vendor.store_name.charAt(0).toUpperCase()}
            </span>
            Store
          </a>
          <button
            type="button"
            onClick={scrollToForm}
            disabled={stickyOutOfStock}
            className="h-[42px] flex-1 rounded-full text-[13px] font-bold text-[#111] disabled:opacity-40"
            style={{ backgroundColor: AMBER }}
          >
            Add to Cart
          </button>
          <button
            type="button"
            onClick={scrollToForm}
            disabled={stickyOutOfStock}
            className="h-[42px] flex-[1.4] rounded-full text-[13px] font-bold text-white disabled:opacity-40"
            style={{ backgroundColor: BRAND }}
          >
            {stickyOutOfStock ? "Out of Stock" : `Buy Now — ${fmt(unitPrice * qty)}`}
          </button>
        </div>
      )}

      {/* Toast (search / wishlist / cart feedback, like the demo). */}
      {toast && (
        <div className="fixed bottom-[76px] left-1/2 z-[90] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-3 text-center text-[13px] font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Floating Direct Call — orders stay inside Love Bazar, no WhatsApp.
          Lifted above the sticky bar in non-LP mode so the bar never
          covers it. */}
      {telLink && (
        <div
          className={`fixed right-4 z-50 flex flex-col gap-2 ${
            lpMode ? "bottom-4" : "bottom-[76px]"
          }`}
        >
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
