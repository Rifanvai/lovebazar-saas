"use client";
import { ChatSkeleton, LinesSkeleton, Skeleton } from "@/components/skeleton";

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
import { useParams, usePathname, useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import {
  Activity,
  Battery,
  Camera,
  Check,
  ChevronRight,
  Droplets,
  Feather,
  Gem,
  Heart,
  MessageCircle,
  Monitor,
  ShieldCheck,
  ShoppingCart,
  Volume2,
  Wifi,
  Zap,
} from "lucide-react";
import LpSections from "@/lib/lp-sections";
import { ProductChatPanel } from "@/components/customer-chat";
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
  RETURN_POLICY_DAYS,
  getLpTemplate,
  parseLpSections,
  type LpPage,
  type ProductRow,
} from "../../dashboard/_lib/types";

/** Design tokens (app/product/[id]/page.tsx, read-only design
 * source): the same PINK search border and GOLD star colour, so the
 * real product page matches the reference product page
 * (reference-product-page-final.png) — white background, pink
 * Search, orange prices / Buy Now, yellow Add to Cart, light-grey
 * cards, green stock / delivery. */
import { GOLD, PINK } from "@/lib/daraz-products";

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

/* Md's loading fix (2026-12-12): last-viewed product cache.
 * Repeat / back navigation to a product already seen this session
 * paints instantly from here while fresh data revalidates in the
 * background (price/stock are still server-checked at order time).
 * Keyed by "<store_slug>/<product_slug>". */
type ProductPageCacheEntry = {
  vendor: Vendor;
  product: Product;
  lp: LpPage | null;
  categoryName: string | null;
  subcategoryName: string | null;
  relatedProducts: Product[];
};
const productPageCache = new Map<string, ProductPageCacheEntry>();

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
const BRAND = "#FF005A";
/** Bright yellow Add to Cart button (reference product page). */
const YELLOW = "#FFD814";
/** Light-grey card background (reference product page). */
const CARD = "#F6F6F6";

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

/** Compact count for the rating row: 2486 -> "2.5k" (the reference
 * shows "2.5k Ratings"). */
function fmtCompact(n: number): string {
  if (n >= 1000) {
    const v = n / 1000;
    return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(n);
}

/** Decorative icon for one Product Highlights item, picked from the
 * seller's own title keywords — the title itself is always the
 * seller's text; only the icon is chosen here, with a generic
 * diamond fallback. */
function HighlightIcon({ title }: { title: string }) {
  const t = title.toLowerCase();
  const props = { className: "h-6 w-6", strokeWidth: 1.8 } as const;
  if (/display|screen|led|lcd/.test(t)) return <Monitor {...props} />;
  if (/light|feather|slim|thin/.test(t)) return <Feather {...props} />;
  if (/sport|run|fitness|gym|workout/.test(t)) return <Activity {...props} />;
  if (/battery|charge|power/.test(t)) return <Battery {...props} />;
  if (/water|waterproof|splash|rain/.test(t)) return <Droplets {...props} />;
  if (/wireless|wifi|bluetooth/.test(t)) return <Wifi {...props} />;
  if (/sound|audio|speaker|bass/.test(t)) return <Volume2 {...props} />;
  if (/camera|photo|lens/.test(t)) return <Camera {...props} />;
  if (/fast|speed|quick|turbo/.test(t)) return <Zap {...props} />;
  if (/comfort|soft|love|care/.test(t)) return <Heart {...props} />;
  if (/quality|premium|shield|protect|durab|strong/.test(t))
    return <ShieldCheck {...props} />;
  return <Gem {...props} />;
}

/** Colour-axis classifier (MASTER: used ONLY to HIDE the Colour
 * axis from the public page and to auto-derive it in pickOption —
 * never to render a colour UI). "Colour" is the same axis. */
function isColorAxisName(axis: string): boolean {
  const a = axis.trim().toLowerCase();
  return a === "color" || a === "colour";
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
  /* Defect fix (2026-12-12): a published landing page must NOT
   * replace the standard product page. The product URL
   * /[store_slug]/[product_slug] always renders the standard
   * product page; the landing page lives at its own shareable
   * URL /[store_slug]/[product_slug]/landing (same component,
   * re-exported by landing/page.tsx), so LP mode is gated on
   * the route, not merely on a landing page existing. */
  const pathname = usePathname();
  const isLandingRoute = (pathname ?? "").endsWith("/landing");
  const lpMode = lp !== null && isLandingRoute;

  const [selectedImage, setSelectedImage] = useState(0);
  /* Header + hero state: site search, toast feedback (search /
   * wishlist / cart), a local wishlist toggle (no backend — the
   * demo's own pattern), and the real sold count
   * (product_sold_counts, 0 when absent — never invented). */
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState("");
  const [wishlisted, setWishlisted] = useState(false);
  const [soldCount, setSoldCount] = useState(0);
  /* M7 (§5A): fullscreen gallery preview — null = closed, otherwise
   * the index into the zoom image list (the selected variant's image
   * first when one is set, then the product images). */
  const [zoomIdx, setZoomIdx] = useState<number | null>(null);
  /* Reference-page card states: description / specs start collapsed
   * (Read More / View All expand in place); delivery + variant
   * cards start open; return details start collapsed. */
  const [descOpen, setDescOpen] = useState(false);
  const [benefitsOpen, setBenefitsOpen] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [variantOpen, setVariantOpen] = useState(true);
  const [reviewsAll, setReviewsAll] = useState(false);
  const [relatedAll, setRelatedAll] = useState(false);
  /* Md (2026-12-12): the checkout/order form must NOT be visible
   * all the time on the normal product page — it appears only when
   * the customer taps Buy Now or Add to Cart (scrollToForm reveals
   * it), and stays visible after that. LP mode ignores this state:
   * the landing-page renderer hosts the form visibly as before. */
  const [checkoutRevealed, setCheckoutRevealed] = useState(false);
  /* Md (2026-12-12): pre-order seller chat — the bottom-bar Chat
   * button opens the real message panel (product card + quick/custom message, no name/mobile, no
   * account; seller replies from the dashboard). Message only,
   * no calling option on this page. */
  const [sellerChatOpen, setSellerChatOpen] = useState(false);
  /* Md (2026-12-12): Daraz-style variant panel — tapping Buy Now or
   * Add to Cart opens a bottom sheet (Color Family image tiles,
   * Size/Package pills, Quantity stepper, Buy Now total button);
   * the Order Summary Edit option reopens the same panel. The panel
   * is the ONLY place colour selection + quantity live outside the
   * order form (Md's order supersedes the master prompt's two
   * removals inside this panel only — the page body is unchanged).
   * null = closed; the value is which entry opened it. */
  const [variantPanel, setVariantPanel] = useState<
    null | "buy" | "cart" | "edit"
  >(null);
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

  /* ---- SPECIAL VOUCHER badge (reference page): true only when the
   * vendor actually has an active coupon that applies to this
   * product's subtotal — checked by the read-only
   * /api/coupons/available route (same rules as the checkout's
   * /api/coupons/validate: active, not expired, usage limit,
   * min_order). Coupons are vendor-wide (no per-product scope in
   * the coupons table), so "applies" = a vendor coupon passes
   * those checks for this subtotal. No coupon codes are ever
   * returned. Defaults to false — the badge simply stays hidden. */
  const [hasVoucher, setHasVoucher] = useState(false);

  /* ---- Reseller ref (?ref= … / localStorage 'lb-ref') ---- */
  const [resellerCode, setResellerCode] = useState("");

  /* ---- Approved customer reviews (GET /api/reviews, approved only) ---- */
  type ApprovedReview = {
    id: string;
    customer_name: string;
    rating: number;
    comment: string;
    created_at: string;
    /* Real flags from /api/reviews: verified = order-linked review
       (migration 0030), helpful_count = real Helpful taps. */
    verified?: boolean;
    helpful_count?: number;
  };
  const [approvedReviews, setApprovedReviews] = useState<ApprovedReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewPhone, setReviewPhone] = useState("");
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [helpfulVoted, setHelpfulVoted] = useState<Set<string>>(new Set());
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

  const touchStartX = useRef<number | null>(null);

  /* ---- Load vendor + product ----
   * Instant-open fix (Md, 2026-12-14: tapping a product took
   * 2-3s). Critical path is now ONE parallel round trip: the
   * store row and the product-by-slug candidates are fetched
   * together (the product matching this store wins; a scoped
   * fallback query covers >20 same-slug products), then the page
   * paints. Everything else — landing page (only on the /landing
   * route; it was fetched and discarded on every normal product
   * view), category names/list, 0023 extra fields, parent
   * category, related products — streams in behind the paint and
   * updates in place. A module cache (productPageCache) makes
   * repeat / back navigation paint instantly while fresh data
   * revalidates in the background. Data, sections, design and
   * checkout are unchanged; price/stock are still server-checked
   * at order time. */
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
    setLoadError("");
    if (!storeSlug || !productSlug) {
      setLoadError("Invalid store or product link.");
      setLoading(false);
      return;
    }
    const cacheKey = `${storeSlug}/${productSlug}`;
    const cached = productPageCache.get(cacheKey);
    // Real variants only: auto-select the FIRST in-stock combination
    // (all axes) so the variant is recorded with the order. A single
    // { options: { Size: "Standard", Color: "Black" } } combo means
    // the vendor entered no variants — no picker, no selection.
    const autoSelectVariant = (prod: Product) => {
      const vs = (prod.variants ?? [])
        .map((v) => normalizeVariantCombo(v))
        .filter(
          (v): v is VariantCombo =>
            v !== null && Object.keys(v.options).length > 0
        );
      if (checkRealVariants(vs)) {
        const firstInStock = vs.find((v) => v.stock > 0);
        if (firstInStock) setSelection({ ...firstInStock.options });
      }
    };
    if (cached) {
      // Instant paint from the last view; fresh data revalidates
      // below and updates the page in place.
      setVendor(cached.vendor);
      setProduct(cached.product);
      setLp(cached.lp);
      setCategoryName(cached.categoryName);
      setSubcategoryName(cached.subcategoryName);
      setRelatedProducts(cached.relatedProducts);
      autoSelectVariant(cached.product);
      setLoading(false);
    } else {
      setLoading(true);
    }
    let cancelled = false;
    (async () => {
      try {
        const sb = getSupabase();
        /* ---- ONE parallel round trip: store + product candidates.
         * The product query is by slug alone (it cannot filter by
         * vendor_id until the store row arrives); the candidate
         * whose vendor_id matches this store is the product. ---- */
        const [vendorRes, candidateRes] = await Promise.all([
          sb
            .from("public_stores")
            .select(
              "id, store_name, store_slug, logo_url, phone, fb_pixel_id, tiktok_pixel_id, whatsapp_number, is_active, is_published"
            )
            .eq("store_slug", storeSlug)
            .eq("is_active", true)
            // M8 (Store Builder V2): BOTH flags must be on for the
            // public product page — is_active and is_published.
            // Either one off shows "Store not available".
            .eq("is_published", true)
            // limit(1) + maybeSingle, not single(): duplicate rows
            // must never turn a real card link into an error page
            // (Md, 2026-12-13/14).
            .limit(1)
            .maybeSingle(),
          sb
            .from("products")
            .select(PRODUCT_COLUMNS)
            .eq("slug", productSlug)
            .eq("is_active", true)
            .order("created_at", { ascending: false })
            .limit(20),
        ]);
        const v = vendorRes.data;
        if (vendorRes.error || !v) {
          if (!cancelled && !cached) {
            setLoadError("Store not available.");
            setLoading(false);
          }
          return;
        }
        const vendorRow = v as Vendor;
        let productRow =
          ((candidateRes.data ?? []) as Product[]).find(
            (row) => row.vendor_id === vendorRow.id
          ) ?? null;
        if (!productRow) {
          /* Fallback: more than 20 stores share this slug (or the
           * candidate query failed) — the old vendor-scoped query. */
          const { data: p, error: pErr } = await sb
            .from("products")
            .select(PRODUCT_COLUMNS)
            .eq("vendor_id", vendorRow.id)
            .eq("slug", productSlug)
            .eq("is_active", true)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (pErr || !p) {
            if (!cancelled && !cached) {
              setLoadError("Product not found.");
              setLoading(false);
            }
            return;
          }
          productRow = p as Product;
        }
        const catId = productRow.category_id;
        type CategoryRow = {
          id: string;
          name: string;
          parent_id: string | null;
        };
        /* Keep the cached copy's 0023 fields on first paint (same
         * product) so brand/highlights do not flash out and back
         * in during revalidation. */
        const initialProduct: Product =
          cached && cached.product.id === productRow.id
            ? { ...cached.product, ...productRow }
            : productRow;
        /* ---- First paint (normal product route): core data is
         * here after one round trip. The /landing route keeps the
         * old behaviour — it waits for the landing-page row below
         * so the standard page never flashes before the LP. ---- */
        if (!isLandingRoute) {
          productPageCache.set(cacheKey, {
            vendor: vendorRow,
            product: initialProduct,
            lp: cached?.lp ?? null,
            categoryName: cached?.categoryName ?? null,
            subcategoryName: cached?.subcategoryName ?? null,
            relatedProducts: cached?.relatedProducts ?? [],
          });
          if (!cancelled) {
            setVendor(vendorRow);
            setProduct(initialProduct);
            if (!cached) autoSelectVariant(productRow);
            setLoading(false);
          }
        }
        /* ---- Background batch 1: landing page (landing route
         * only), category row + list, 0023 extra fields. Each
         * query keeps its old best-effort semantics — any failure
         * means "absent", never an error page. ---- */
        const [lpRow, catRow, catList, extraFields] = await Promise.all([
          (async (): Promise<LpPage | null> => {
            if (!isLandingRoute) return cached?.lp ?? null;
            try {
              const { data: lpData, error: lpErr } = await sb
                .from("product_landing_pages")
                .select("*")
                .eq("product_id", productRow.id)
                .eq("status", "published")
                .eq("is_primary", true)
                .maybeSingle();
              if (!lpErr && lpData) return lpData as LpPage;
            } catch {
              /* No landing page — render as today. */
            }
            return null;
          })(),
          (async (): Promise<CategoryRow | null> => {
            if (!catId) return null;
            try {
              const { data: catData } = await sb
                .from("categories")
                .select("id, name, parent_id")
                .eq("vendor_id", vendorRow.id)
                .eq("id", catId)
                .maybeSingle();
              return (catData as CategoryRow | null) ?? null;
            } catch {
              return null;
            }
          })(),
          (async (): Promise<CategoryRow[]> => {
            if (!catId) return [];
            try {
              const { data } = await sb
                .from("categories")
                .select("id, parent_id")
                .eq("vendor_id", vendorRow.id);
              return (data ?? []) as CategoryRow[];
            } catch {
              return [];
            }
          })(),
          (async (): Promise<Partial<Product>> => {
            try {
              const { data: extraRow, error: extraErr } = await sb
                .from("products")
                .select(PRODUCT_0023_COLUMNS)
                .eq("id", productRow.id)
                .limit(1)
                .maybeSingle();
              if (!extraErr && extraRow)
                return extraRow as Partial<Product>;
            } catch {
              /* 0023 not run yet — new fields stay empty. */
            }
            return {};
          })(),
        ]);
        const fullProduct: Product = { ...initialProduct, ...extraFields };
        const catParentId = catRow?.parent_id ?? null;
        let catName: string | null =
          catRow && !catRow.parent_id ? catRow.name : null;
        let subName: string | null = null;
        productPageCache.set(cacheKey, {
          vendor: vendorRow,
          product: fullProduct,
          lp: lpRow,
          categoryName: catName,
          subcategoryName: subName,
          relatedProducts: cached?.relatedProducts ?? [],
        });
        if (!cancelled) {
          setVendor(vendorRow);
          setProduct(fullProduct);
          setLp(lpRow);
          setCategoryName(catName);
          setSubcategoryName(subName);
          if (!cached) autoSelectVariant(productRow);
          setLoading(false);
        }
        /* ---- Background batch 2: parent-category name + related
         * products (M8 §5L: same store, same category family,
         * real published products only; fallback = store's newest
         * so the related section never goes empty for a reason the
         * seller cannot see). Streams in after first paint. ---- */
        const family = new Set<string>();
        if (catId) {
          family.add(catId);
          if (catParentId) family.add(catParentId);
          for (const r of catList) {
            if (r.parent_id === catId) family.add(r.id);
            if (catParentId && r.parent_id === catParentId)
              family.add(r.id);
          }
        }
        const [parentRow, relatedRows] = await Promise.all([
          (async (): Promise<CategoryRow | null> => {
            if (!catRow?.parent_id) return null;
            try {
              const { data: parentData } = await sb
                .from("categories")
                .select("id, name")
                .eq("vendor_id", vendorRow.id)
                .eq("id", catRow.parent_id)
                .maybeSingle();
              return (parentData as CategoryRow | null) ?? null;
            } catch {
              return null;
            }
          })(),
          (async (): Promise<Product[]> => {
            try {
              if (family.size > 0) {
                const { data: famData, error: famErr } = await sb
                  .from("products")
                  .select(PRODUCT_COLUMNS)
                  .eq("vendor_id", vendorRow.id)
                  .eq("is_active", true)
                  .neq("id", productRow.id)
                  .in("category_id", [...family])
                  .order("created_at", { ascending: false })
                  .limit(8);
                if (!famErr && famData && famData.length > 0)
                  return famData as Product[];
              }
              const { data: relData, error: relErr } = await sb
                .from("products")
                .select(PRODUCT_COLUMNS)
                .eq("vendor_id", vendorRow.id)
                .eq("is_active", true)
                .neq("id", productRow.id)
                .order("created_at", { ascending: false })
                .limit(8);
              if (!relErr && relData) return relData as Product[];
            } catch {
              /* Related products are optional. */
            }
            return [];
          })(),
        ]);
        if (catRow?.parent_id) {
          if (parentRow) {
            catName = parentRow.name;
            subName = catRow.name;
          } else {
            catName = catRow.name;
          }
        }
        productPageCache.set(cacheKey, {
          vendor: vendorRow,
          product: fullProduct,
          lp: lpRow,
          categoryName: catName,
          subcategoryName: subName,
          relatedProducts: relatedRows,
        });
        if (!cancelled) {
          setCategoryName(catName);
          setSubcategoryName(subName);
          setRelatedProducts(relatedRows);
        }
      } catch {
        if (!cancelled && !cached) {
          setLoadError("Could not load this page. Please try again.");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeSlug, productSlug, isLandingRoute]);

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
    if (!lp || !isLandingRoute) return;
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
  }, [lp, isLandingRoute]);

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
  /* Md (2026-12-12, variant panel): when one axis changes, adopt the
   * first IN-STOCK combination carrying the new value, preferring
   * the combination that keeps the most of the customer's other
   * choices. This replaces the old hidden-colour re-derivation:
   * colour is now chosen by the customer in the Buy Now panel, so
   * picking a Size must never silently override their colour when
   * that colour+size combination exists — other axes only move
   * when the chosen combination itself has no stock. When no
   * in-stock combination carries the value, the plain selection is
   * kept and the out-of-stock messaging takes over. */
  function adoptCombo(
    axis: string,
    value: string,
    base: Record<string, string>
  ): Record<string, string> {
    let best: VariantCombo | undefined;
    let bestScore = -1;
    for (const v of variants) {
      if (v.options[axis] !== value || v.stock <= 0) continue;
      const score = Object.entries(base).filter(
        ([a, val]) => a !== axis && v.options[a] === val
      ).length;
      if (score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    return best ? { ...best.options } : { ...base, [axis]: value };
  }
  function clampQtyToSelection(next: Record<string, string>) {
    const matched = matchVariantCombo(variants, next);
    if (matched && matched.stock > 0) {
      setQty((q) => Math.min(q, Math.max(1, matched.stock)));
    }
  }
  function pickOption(axis: string, value: string) {
    if (selection[axis] === value) {
      const next = { ...selection };
      delete next[axis];
      setSelection(next);
      return;
    }
    const next = hasRealVariants
      ? adoptCombo(axis, value, selection)
      : { ...selection, [axis]: value };
    setSelection(next);
    clampQtyToSelection(next);
  }
  /* Variant panel pick (Md, 2026-12-12): like Daraz, tapping the
   * already-selected colour/size in the panel does NOT deselect it —
   * the panel always carries a complete selection. Changing the
   * variant changes the subtotal, so an applied coupon (validated
   * against the old subtotal) is cleared, same rule as changeQty. */
  function panelPick(axis: string, value: string) {
    if (selection[axis] === value) return;
    if (couponDiscount !== null) clearCoupon();
    const next = adoptCombo(axis, value, selection);
    setSelection(next);
    clampQtyToSelection(next);
  }
  /* Panel option availability: a colour/size is only disabled when
   * NO in-stock combination carries it at all — picking it adopts a
   * valid combination (adoptCombo), so every size and colour the
   * seller configured stays tappable while any stock exists. */
  function panelValueHasStock(axis: string, value: string): boolean {
    return variants.some((v) => v.options[axis] === value && v.stock > 0);
  }
  /* Colour tile image: the seller's own image for that colour (first
   * combination of the colour that has one), else the product's
   * main image — never an invented image. */
  function colorTileImage(axis: string, value: string): string {
    const withImage = variants.find(
      (v) => v.options[axis] === value && v.image?.trim()
    );
    return withImage?.image?.trim() || images[0] || "";
  }

  /* ---- Review form: POSTs to /api/reviews (stored as 'pending') ---- */
  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!vendor || !product || reviewSubmitting) return;
    if (reviewPhone.replace(/\D/g, "").length < 11) {
      setReviewError(
        "Enter the mobile number you used for your order — only verified purchasers can review."
      );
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
          customer_phone: reviewPhone.trim(),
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
      setReviewPhone("");
      setReviewRating(0);
      setReviewComment("");
    } catch {
      setReviewError("Network error. Please check your connection and try again.");
    } finally {
      setReviewSubmitting(false);
    }
  }

  /* Helpful tap: one per review per device (localStorage), count is
     the server's real helpful_count — UI only moves on success. */
  async function handleHelpful(reviewId: string) {
    if (!reviewId || helpfulVoted.has(reviewId)) return;
    try {
      const res = await fetch("/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review_id: reviewId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) return;
      setApprovedReviews((prev) =>
        prev.map((r) =>
          r.id === reviewId
            ? { ...r, helpful_count: Number(data.helpful_count) || 0 }
            : r
        )
      );
      setHelpfulVoted((prev) => {
        const next = new Set(prev);
        next.add(reviewId);
        try {
          window.localStorage.setItem(
            "lb-helpful-voted",
            JSON.stringify(Array.from(next))
          );
        } catch { /* storage unavailable — vote still counted server-side */ }
        return next;
      });
    } catch { /* vote simply does not register */ }
  }

  useEffect(() => {
    try {
      const saved = JSON.parse(
        window.localStorage.getItem("lb-helpful-voted") ?? "[]"
      ) as unknown;
      if (Array.isArray(saved)) {
        setHelpfulVoted(new Set(saved.filter((x) => typeof x === "string")));
      }
    } catch { /* ignore */ }
  }, []);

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
  /* Gallery shows at most 5 images (the reference shows 5
   * thumbnails; the seller form caps uploads at 5 too). */
  const galleryImages = useMemo(() => images.slice(0, 5), [images]);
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
  /* MASTER + Md (2026-12-12): the page BODY shows one pill row per
   * NON-colour axis only ("Select Package" / "Select Size" /
   * "Select Model") — colour selection lives in the Buy Now variant
   * panel (Color Family tiles), never as a body section. */
  const displayAxes = useMemo(
    () => axes.filter((a) => !isColorAxisName(a)),
    [axes]
  );
  const colorAxes = useMemo(() => axes.filter(isColorAxisName), [axes]);
  /* Panel section order (Daraz reference): Color Family first, then
   * Size, then every other axis (Package / Model / custom) as pills. */
  const panelAxes = useMemo(
    () => [
      ...colorAxes,
      ...axes.filter((a) => a === "Size"),
      ...axes.filter((a) => a !== "Size" && !colorAxes.includes(a)),
    ],
    [axes, colorAxes]
  );
  /* Selected-values line in the panel header, Daraz-style
   * ("Beige, M" — values only, colour first). */
  const panelSelectedText = panelAxes
    .map((a) => selection[a]?.trim())
    .filter(Boolean)
    .join(", ");
  const visibleAxesSelected = displayAxes.every((a) =>
    Boolean(selection[a]?.trim())
  );
  /* Whether ANY in-stock combo matches the BODY-visible selection —
   * the honest out-of-stock test for the body pill rows. */
  const visibleMatchExists = useMemo(
    () =>
      !hasRealVariants ||
      !visibleAxesSelected ||
      variants.some(
        (v) =>
          v.stock > 0 &&
          displayAxes.every((a) => v.options[a] === selection[a])
      ),
    [hasRealVariants, visibleAxesSelected, variants, displayAxes, selection]
  );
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
  /* MASTER: the variant is unorderable when no in-stock combination
   * matches the body-visible selection either. */
  const variantNoStock =
    variantOutOfStock ||
    (hasRealVariants && visibleAxesSelected && !visibleMatchExists);
  /* With real variants the order must carry one: a missing or
   * out-of-stock combination cannot be ordered. */
  const variantInvalid =
    hasRealVariants && (!allAxesSelected || variantNoStock);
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
   * paid (unitPrice), never a stale offer price. */
  const hasDiscount = !!product && unitPrice < product.regular_price;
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
    galleryImages[Math.min(selectedImage, galleryImages.length - 1)];
  /* M7 (§5A): fullscreen zoom browses the variant image (when one is
   * selected) followed by the product images. */
  const zoomImages = useMemo(() => {
    const list = [...galleryImages];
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
  /* Stock pill: the chosen variant's stock when a variant is fully
   * selected, else the product stock. */
  const galleryInStock =
    hasRealVariants && allAxesSelected
      ? (selectedVariant?.stock ?? 0) > 0
      : inStock;
  /* Sticky-bar state: truly out of stock (product or the chosen
   * variant) disables both buttons; an incomplete variant selection
   * leaves them enabled so the tap scrolls to the form, where the
   * variant picker guides the customer. */
  const stickyOutOfStock = !inStock || variantNoStock;
  /* ---- Reference-page derived values (MASTER 2026-12-11) ---- */
  /* Product Highlights: the seller's own features (the form field is
   * labelled "Product Highlights"), at most 4 short titles. Empty =
   * the card hides entirely. */
  const highlights = useMemo(
    () =>
      (product?.features ?? [])
        .map((f) => f.trim())
        .filter(Boolean)
        .slice(0, 4),
    [product]
  );
  /* Benefits: the seller's own bullet_benefits, shown inside the
   * Product Description card. */
  const benefits = useMemo(
    () => (product?.bullet_benefits ?? []).filter(Boolean),
    [product]
  );
  const hasDescriptionContent = Boolean(
    product?.description?.trim() ||
      benefits.length > 0 ||
      product?.usage_instructions?.trim()
  );
  /* Specifications: Brand / Product Type / SKU / Category /
   * Subcategory first (the reference preview reads "Brand: Urban
   * Tech | Model: WT-1025 | Material: Silicone"), then the seller's
   * own specification rows — Model / Material live there when the
   * seller entered them. Empty = the card hides entirely. */
  const specRows = useMemo(() => {
    if (!product) return [];
    const rows: { key: string; value: string }[] = [];
    const seen = new Set<string>();
    const push = (key: string, value: string | null | undefined) => {
      const v = (value ?? "").trim();
      const k = key.trim().toLowerCase();
      if (v !== "" && !seen.has(k)) {
        seen.add(k);
        rows.push({ key: key.trim(), value: v });
      }
    };
    /* Category-specific ordering (Md, 2026-12-13): the seller's own
     * specification rows are ordered by what matters for this
     * product's category — e.g. a dress reads Fabric, Dress Type,
     * Gender, Sleeve, Neck Type, Pattern, Size & Fit, Length, Care
     * Instructions first. Rows are NEVER invented: only values the
     * seller actually entered (plus the real fields below) appear,
     * so a dress with no Fabric entered simply has no Fabric row. */
    const family = [
      categoryName ?? "",
      subcategoryName ?? "",
      product.product_type ?? "",
      product.title ?? "",
    ]
      .join(" ")
      .toLowerCase();
    const isFashion =
      /fashion|clothing|dress|kurti|saree|shirt|panjabi|bra|inner|wear|shoe|sneaker|bag|watch.*fashion/.test(
        family
      );
    const isElectronics =
      /electronic|gadget|earbud|speaker|kettle|smart ?watch|phone|mobile|headphone|charger/.test(
        family
      );
    const order = isFashion
      ? [
          "fabric", "material", "dress type", "type", "gender", "sleeve",
          "neck type", "neck", "pattern", "size & fit", "size", "length",
          "fit", "color", "colour", "care instructions", "care", "brand",
          "model",
        ]
      : isElectronics
        ? [
            "brand", "model", "display", "screen", "battery", "charging",
            "connectivity", "bluetooth", "capacity", "power", "material",
            "color", "colour", "warranty",
          ]
        : ["brand", "model", "material", "size", "color", "colour", "type"];
    const sellerSpecs = (product.specifications ?? []).filter(
      (x) => x && (x.key?.trim() || x.value?.trim())
    );
    const rank = (key: string) => {
      const k = key.trim().toLowerCase();
      const i = order.findIndex((o) => k === o || k.includes(o));
      return i === -1 ? order.length : i;
    };
    const orderedSellerSpecs = [...sellerSpecs].sort(
      (a, b) => rank(a.key ?? "") - rank(b.key ?? "")
    );
    for (const sp of orderedSellerSpecs) {
      push(sp.key?.trim() || "Specification", sp.value);
    }
    /* Real product fields after the category-specific rows. */
    push("Brand", product.brand);
    push("Product Type", product.product_type);
    if (categoryName) push("Category", categoryName);
    if (subcategoryName) push("Subcategory", subcategoryName);
    /* Real variant choices (e.g. Size: M, L, XL) when configured. */
    for (const axis of hasRealVariants ? displayAxes : []) {
      const values = variantValuesOf(variants, axis);
      if (values.length > 0) push(axis, values.join(", "));
    }
    if (product.weight_kg != null && Number(product.weight_kg) > 0)
      push("Weight", `${Number(product.weight_kg)} kg`);
    const dims = [
      product.package_length_cm,
      product.package_width_cm,
      product.package_height_cm,
    ].filter((n) => n != null && Number(n) > 0);
    if (dims.length === 3)
      push("Package Size", `${dims.map((n) => Number(n)).join(" × ")} cm`);
    push("SKU", displaySku || null);
    return rows;
  }, [product, displaySku, categoryName, subcategoryName, displayAxes, variants, hasRealVariants]);
  /* Return & Warranty summary line (reference: "7 Days Return Policy
   * • 6 Months Warranty"). Return is the platform-standard 7 days
   * unless the seller set their own period; warranty appears ONLY
   * when the seller configured one. */
  const warrantySummary = product?.warranty_duration?.trim()
    ? `${product.warranty_duration.trim()} Warranty`
    : product?.warranty?.trim() || "";
  const hasReturnDetails = Boolean(
    product?.return_policy?.trim() ||
      product?.refund_policy?.trim() ||
      product?.replacement_policy?.trim() ||
      product?.warranty_details?.trim()
  );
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

  /* ---- Landing-page renderer inputs (Module 6) ---- */
  const lpProduct = useMemo(
    () => (product ? toLpProductRow(product) : null),
    [product]
  );
  const lpRelated = useMemo(
    () => relatedProducts.map((r) => toLpProductRow(r)),
    [relatedProducts]
  );

  /* ---- SPECIAL VOUCHER badge: re-check whenever the vendor, the
   * product or the subtotal changes. Any failure leaves the badge
   * hidden — never shown on a guess. ---- */
  useEffect(() => {
    if (!vendor || !product) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/coupons/available?vendor_id=${encodeURIComponent(
            vendor.id
          )}&subtotal=${subtotal}`
        );
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data) {
          setHasVoucher(Boolean(data.available));
        }
      } catch {
        /* Badge stays hidden — the page never blocks on it. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendor, product, subtotal]);

  const scrollToForm = () => {
    /* LP mode only: an Order Now tap is a cta_click (no-op when no
     * published landing page exists). This is the single call site
     * for the sticky header button and the landing-page renderer's
     * Order Now buttons. */
    sendLpEvent("cta_click");
    /* Md (2026-12-12, refined 2026-12-13): checkout is NOT a section
     * appended below the product page / You May Also Like — scrolling
     * the product page must never reach it. On the normal product
     * page, revealing checkout replaces the product view with the
     * checkout view (see the main render below), so jump to the top.
     * In LP mode the form is already visible, so this only scrolls. */
    if (!checkoutRevealed) {
      setCheckoutRevealed(true);
      window.setTimeout(() => {
        if (lpMode) {
          document
            .getElementById("order-form")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          window.scrollTo({ top: 0 });
        }
      }, 60);
      return;
    }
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
    if (variantInvalid) {
      setSubmitError(
        variantNoStock
          ? "This variant combination is out of stock — please choose another."
          : "Please choose a variant before ordering."
      );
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

  /* ---- Skeleton state (no loading text — owner rule) ---- */
  if (loading) {
    return (
      <div className="min-h-screen bg-white pb-24" aria-hidden="true">
        <div className="mx-auto max-w-6xl px-3 pt-3 sm:px-4">
          <Skeleton className="mb-3 h-10 w-full rounded-full" />
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <Skeleton className="aspect-square w-full rounded-2xl" />
              <div className="mt-2 flex gap-2">
                <Skeleton className="h-16 w-16 rounded-xl" />
                <Skeleton className="h-16 w-16 rounded-xl" />
                <Skeleton className="h-16 w-16 rounded-xl" />
                <Skeleton className="h-16 w-16 rounded-xl" />
              </div>
            </div>
            <div className="space-y-3">
              <Skeleton className="h-8 w-40 rounded" />
              <Skeleton className="h-5 w-full rounded" />
              <Skeleton className="h-5 w-3/4 rounded" />
              <Skeleton className="h-4 w-1/2 rounded" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
            </div>
          </div>
        </div>
        <div className="fixed inset-x-0 bottom-0 border-t border-gray-100 bg-white px-3 py-2.5">
          <div className="mx-auto flex max-w-6xl gap-2">
            <Skeleton className="h-11 w-14 rounded-xl" />
            <Skeleton className="h-11 w-14 rounded-xl" />
            <Skeleton className="h-11 flex-1 rounded-xl" />
            <Skeleton className="h-11 flex-1 rounded-xl" />
          </div>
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
              <div className="mt-4"><ChatSkeleton /></div>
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
                className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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

  /* ---- Write-a-review form (Module 6) ----
   * Extracted so it can stay visible in LP mode, where the page's
   * own reviews list is replaced by the landing-page renderer's
   * reviews section. Same JSX, same handler. */
  const reviewForm = (
          <div className="mt-3 border-t border-gray-200 pt-3">
            {/* Write a Review + Add Review on the SAME line (Md). */}
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-bold text-gray-900">
                Write a Review
              </h3>
              <button
                type="button"
                onClick={() => setReviewFormOpen((o) => !o)}
                aria-expanded={reviewFormOpen}
                className="shrink-0 rounded-full border px-3 py-1 text-[12px] font-bold"
                style={{ color: BRAND, borderColor: BRAND }}
              >
                {reviewFormOpen ? "Close" : "+ Add Review"}
              </button>
            </div>
            {reviewSuccess && !reviewFormOpen && (
              <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-[12px] font-semibold text-green-700">
                Thanks! Your verified review is pending approval.
              </p>
            )}
            {reviewFormOpen && (
            <form onSubmit={handleReviewSubmit} className="mt-2.5 space-y-2.5" noValidate>
              <p className="text-[11px] leading-snug text-gray-500">
                Only verified purchasers can review. Enter the mobile
                number used for your delivered order — one review per
                order item.
              </p>
              <div>
                <label htmlFor="review-phone" className="text-[12px] font-bold text-gray-800">
                  Order Mobile Number
                </label>
                <input
                  id="review-phone"
                  type="tel"
                  inputMode="tel"
                  value={reviewPhone}
                  onChange={(e) => setReviewPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  autoComplete="tel"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-[13px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
                />
              </div>
              <div>
                <span className="text-[12px] font-bold text-gray-800">Rating</span>
                <div className="mt-0.5 flex gap-0.5" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={reviewRating === n}
                      aria-label={`${n} star${n > 1 ? "s" : ""}`}
                      onClick={() => setReviewRating(n)}
                      className={`h-9 w-9 rounded-lg text-[20px] leading-none ${
                        reviewRating >= n ? "text-amber-500" : "text-gray-300"
                      }`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="review-comment" className="text-[12px] font-bold text-gray-800">
                  Your Review
                </label>
                <textarea
                  id="review-comment"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share your experience with this product..."
                  rows={3}
                  maxLength={1000}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-[13px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
                />
              </div>
              {reviewError && (
                <p className="text-[12px] font-semibold text-red-600">{reviewError}</p>
              )}
              {reviewSuccess && (
                <p className="rounded-lg bg-green-50 px-3 py-2 text-[12px] font-semibold text-green-700">
                  Thanks! Your verified review is pending approval.
                </p>
              )}
              <button
                type="submit"
                disabled={reviewSubmitting}
                className="rounded-lg px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60"
                style={{ backgroundColor: BRAND }}
              >
                {reviewSubmitting ? "Submitting..." : "Submit Review"}
              </button>
            </form>
            )}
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
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 text-xl font-bold transition hover:border-[#FF005A] disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="w-8 text-center text-lg font-extrabold">{qty}</span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => changeQty(Math.min(maxQty, qty + 1))}
                        disabled={qty >= maxQty || !inStock}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 text-xl font-bold transition hover:border-[#FF005A] disabled:opacity-40"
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
                                className={`min-h-[44px] rounded-full border px-5 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                                  selection[axis] === value
                                    ? "border-[#FF005A] bg-pink-50 text-[#FF005A] ring-2 ring-pink-100"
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
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
                        className="mt-1.5 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
                            ? "border-[#FF005A] bg-pink-50"
                            : "border-gray-200 bg-white"
                        } ${zoneLocked ? "cursor-not-allowed opacity-70" : ""}`}
                      >
                        {zone === z.id && (
                          <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF005A] text-white">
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
                          ? "border-[#FF005A] bg-pink-50"
                          : "border-gray-200 bg-white"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          paymentMethod === "COD" ? "bg-[#FF005A] text-white" : "border-2 border-gray-300 text-transparent"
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
                              ? "border-[#FF005A] bg-pink-50"
                              : "border-gray-200 bg-white"
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                              selected ? "bg-[#FF005A] text-white" : "border-2 border-gray-300 text-transparent"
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
                              className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:border-[#FF005A] hover:text-[#FF005A]"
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
                          className={`mt-1.5 w-full rounded-lg border bg-white px-3.5 py-2.5 text-[15px] outline-none focus:ring-2 focus:ring-pink-100 ${
                            trxIdError
                              ? "border-red-500 focus:border-red-500"
                              : "border-gray-300 focus:border-[#FF005A]"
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
                  <span className="flex shrink-0 items-center gap-2">
                    {/* Md (2026-12-12): Edit from the Order Summary —
                        reopens the variant panel so the customer can
                        change colour / size / quantity here; the
                        summary lines + total update from the same
                        selection state. LP mode keeps its in-form
                        pickers, so no Edit entry there. */}
                    {!lpMode && (
                      <button
                        type="button"
                        onClick={() => setVariantPanel("edit")}
                        className="rounded-full border border-[#FF005A] px-3 py-1 text-xs font-bold text-[#FF005A]"
                      >
                        Edit
                      </button>
                    )}
                    <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">
                      1 product
                    </span>
                  </span>
                </div>

                {/* Item row */}
                <div className="mt-4 flex gap-3 border-b border-gray-100 pb-4">
                  {images.length > 0 ? (
                    <img
                      src={displayedImage || images[0]}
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

                {/* Quantity — non-LP only: the public page has NO
                    quantity selector (master prompt); quantity lives
                    in the checkout flow, so the stepper sits here in
                    the order form. LP mode already has its own
                    quantity card above in this form. */}
                {!lpMode && (
                  <div className="mt-4 flex items-center justify-between border-b border-gray-100 pb-4">
                    <span className="text-sm font-bold text-gray-800">Quantity</span>
                    <span className="flex items-center gap-2">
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
                      <span className="text-xs text-gray-500">
                        {inStock
                          ? `${
                              selectedVariant
                                ? selectedVariant.stock
                                : product.stock_quantity
                            } in stock`
                          : "Out of stock"}
                      </span>
                    </span>
                  </div>
                )}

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
                      className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3.5 py-2.5 text-[15px] uppercase outline-none focus:border-[#FF005A] focus:ring-2 focus:ring-pink-100"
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
      style={{ backgroundColor: "#FFFFFF" }}
    >
      {/* (1) Sticky top: the website search bar, exactly like the
          reference product page — back arrow, search input with a
          1.5px PINK border, PINK Search button, orange DEALS button,
          cart icon (plain: no real cart exists, so no count badge
          and no fake drawer). Search and DEALS scroll to the related
          products, like the demo watch page. In LP mode the old
          store header stays — the landing-page renderer owns that
          layout. */}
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
      <header className="sticky top-0 z-50 bg-white shadow-sm">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-2.5 py-2 lg:max-w-6xl">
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
              placeholder="Search products..."
              className="min-w-0 flex-1 px-2.5 text-[13px] outline-none placeholder:text-gray-400"
              aria-label="Search products"
            />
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
          <button
            type="button"
            onClick={() => {
              document
                .getElementById("related-grid")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            className="flex h-[38px] shrink-0 items-center rounded-md px-3 text-[13px] font-extrabold text-white"
            style={{ backgroundColor: BRAND }}
          >
            DEALS
          </button>
          {/* No real cart exists (no cart store, no /api/cart — the
              homepage "+ Cart" and the demo page's cart are local demo
              UI only), so this is a plain icon: no count badge, no
              fake drawer. */}
          <button
            type="button"
            onClick={() =>
              showToast("No cart yet — Add to Cart and Buy Now open the order form.")
            }
            className="relative flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white"
            aria-label="Cart"
          >
            <ShoppingCart className="h-5 w-5 text-gray-700" strokeWidth={2} />
          </button>
        </div>
      </header>
      )}

      <main className="mx-auto w-full max-w-3xl px-3 pb-36 lg:max-w-6xl">
        {/* Md (2026-12-13): once Buy Now / Add to Cart reveals
            checkout on the normal product page, the product sections
            (including You May Also Like) unmount and only the
            checkout view shows — checkout is never reached by
            scrolling the product page, and the two never stack on
            one page. LP mode is unchanged. */}
        {(!checkoutRevealed || lpMode) && (
        <>
        {/* No breadcrumb: the reference product page has none. */}
        {/* (2) Product hero & media showcase */}
        {/* Landing-page mode (Module 6): when a published landing
            page exists for this product, the shared renderer shows
            the product from the same live product data — gallery,
            title/price, bullets, description, specs and reviews —
            and hosts the purchase block inside its pricing section.
            The page's own duplicate blocks below are suppressed. */}
        {lpMode && lp && lpProduct && (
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
        <div className="pt-2 lg:grid lg:grid-cols-2 lg:gap-6">
          {/* LEFT (desktop): gallery + optional video. Mobile: this is
              the top of the page, exactly like the reference. */}
          <div className="min-w-0">
            {galleryImages.length > 0 ? (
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
                  {/* OFF badge, top-right — orange (reference), ONLY
                      when the price actually paid is below the
                      regular price. (The green % OFF badge lives in
                      the price block below, like the reference.) */}
                  {hasDiscount && (
                    <span
                      className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[12px] font-extrabold text-white"
                      style={{ backgroundColor: BRAND }}
                    >
                      {savingsPct}% OFF
                    </span>
                  )}
                  {galleryImages.length > 1 && (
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
                          setSelectedImage((i) =>
                            Math.min(galleryImages.length - 1, i + 1)
                          )
                        }
                        disabled={selectedImage === galleryImages.length - 1}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 px-2.5 py-1.5 text-lg font-bold text-gray-800 shadow disabled:opacity-40"
                      >
                        ›
                      </button>
                      {/* "n / N" counter, bottom-right (reference). */}
                      <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-bold text-white">
                        {selectedImage + 1} / {galleryImages.length}
                      </span>
                    </>
                  )}
                </div>
                <div className="mt-2 flex gap-2 overflow-x-auto px-3 pb-1">
                  {galleryImages.map((src, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSelectedImage(i)}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${
                        i === selectedImage ? "border-[#FF005A]" : "border-transparent"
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
          </div>

          {/* RIGHT (desktop): price block + highlights + variants.
              Mobile: directly under the gallery, like the reference. */}
          <div className="min-w-0">
            {/* Price block — big orange price, strikethrough + green
                % OFF only on a real discount, SPECIAL VOUCHER only
                when a real coupon applies (hasVoucher), Wishlist at
                the right, title, rating-or-New + SKU, In Stock pill
                + Brand. Real data only. */}
            <section className="mt-3 lg:mt-0">
              <div className="flex items-start justify-between gap-2">
                <p className="flex flex-wrap items-baseline gap-2">
                  <span className="text-[26px] font-extrabold leading-none" style={{ color: BRAND }}>
                    {fmt(unitPrice)}
                  </span>
                  {hasDiscount && (
                    <>
                      <span className="text-[15px] text-gray-400 line-through">
                        {fmt(product.regular_price)}
                      </span>
                      <span className="rounded bg-green-600 px-1.5 py-0.5 text-[12px] font-extrabold text-white">
                        {savingsPct}% OFF
                      </span>
                    </>
                  )}
                </p>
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
              {hasVoucher && (
                <span
                  className="mt-2 inline-block rounded-md border px-2 py-0.5 text-[11px] font-extrabold tracking-wide"
                  style={{ color: PINK, borderColor: PINK }}
                >
                  SPECIAL VOUCHER
                </span>
              )}
              <h1 className="mt-2 text-xl font-extrabold leading-snug text-gray-900 sm:text-2xl">
                {product.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-600">
                {/* Rating ONLY from approved reviews; no reviews =
                    "New" — never invented. Sold count is fetched
                    (product_sold_counts) but the reference design has
                    no sold slot in this row, so it is not shown here. */}
                {approvedReviews.length > 0 ? (
                  <p className="flex flex-wrap items-center">
                    <span style={{ color: GOLD }}>★</span>
                    &nbsp;{avgRating.toFixed(1)} (
                    {fmtCompact(approvedReviews.length)} Ratings)
                    {displaySku !== "" && (
                      <>
                        &nbsp;|&nbsp;SKU:{" "}
                        <span className="font-semibold text-gray-800">
                          {displaySku}
                        </span>
                      </>
                    )}
                  </p>
                ) : (
                  <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[12px] font-bold text-gray-600">
                    New
                  </span>
                )}
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${
                    galleryInStock
                      ? "bg-green-100 text-green-700"
                      : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {galleryInStock ? "✓ In Stock" : "Out of Stock"}
                </span>
                {product.brand?.trim() && (
                  <span className="text-[13px] text-gray-600">
                    Brand:{" "}
                    <span className="font-semibold text-gray-800">
                      {product.brand.trim()}
                    </span>
                  </span>
                )}
              </p>
            </section>

            {/* Product Highlights — the seller's own features, up to
                4, each with a keyword-picked icon. Hidden entirely
                when the seller entered no features. */}
            {highlights.length > 0 && (
              <section className="mt-3 rounded-2xl p-4" style={{ backgroundColor: CARD }}>
                <h2 className="flex items-center gap-2 text-[16px] font-extrabold text-gray-900">
                  <Gem className="h-5 w-5" style={{ color: BRAND }} />
                  Product Highlights
                </h2>
                <div className="mt-3 grid grid-cols-4 divide-x divide-gray-200">
                  {highlights.map((h, i) => (
                    <div
                      key={i}
                      className="flex flex-col items-center gap-1.5 px-1 text-center"
                    >
                      <span style={{ color: BRAND }}>
                        <HighlightIcon title={h} />
                      </span>
                      <span className="line-clamp-2 text-[12px] font-semibold leading-snug text-gray-800">
                        {h}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Choose Your Variant — PACKAGE pills (Standard selected
                with orange border + check / Premium / Gift Box —
                whichever the product actually has) plus any other
                genuinely configured non-colour axes (Size, Model),
                same pill style, one row per axis. Colour selection
                is NOT a body section (Md, 2026-12-12): colours are
                chosen in the Buy Now variant panel (Color Family
                tiles). Hidden entirely when the product has no
                variants. NO quantity selector and NO Total Price row
                on the page body — quantity lives in the panel + the
                order form below. */}
            {hasRealVariants && displayAxes.length > 0 && (
              <section className="mt-3 rounded-2xl p-4" style={{ backgroundColor: CARD }}>
                <button
                  type="button"
                  onClick={() => setVariantOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-2"
                  aria-expanded={variantOpen}
                >
                  <span className="flex items-center gap-2 text-[16px] font-extrabold text-gray-900">
                    <Gem className="h-5 w-5" style={{ color: BRAND }} />
                    Choose Your Variant
                  </span>
                  <ChevronRight
                    className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${
                      variantOpen ? "rotate-90" : ""
                    }`}
                  />
                </button>
                {variantOpen && (
                  <div className="mt-3 space-y-4">
                    {displayAxes.map((axis) => {
                      const selected = selection[axis] ?? "";
                      return (
                        <div key={axis}>
                          <p className="text-[14px] font-bold text-gray-900">
                            Select {axis}
                            {selected ? `: ${selected}` : ""}
                          </p>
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
                                    ? "border-[#FF005A] bg-pink-50 font-bold text-[#FF005A]"
                                    : "border-gray-300 bg-white font-semibold text-gray-700"
                                }`}
                              >
                                {selection[axis] === value ? `${value} ✓` : value}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    {variantNoStock && (
                      <p className="text-xs font-semibold text-red-600">
                        This variant combination is out of stock — please choose another.
                      </p>
                    )}
                    {hasRealVariants && !allAxesSelected && (
                      <p className="text-xs text-gray-500">
                        Select a variant to see availability.
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
        )}

        {/* ===== Product Information (Md, 2026-12-13) =====
            STRICT DESIGN MATCH: ONE compact white section below the
            unchanged upper product page — main heading 17px, section
            headings 14px, information text 12px, supporting text
            11px, divider lines between sections, two-column rows
            (label left, value right). Real data only: delivery
            charges, description, category-specific specifications,
            return/warranty — empty parts hide, nothing is invented.
            FIXED COMPACT SIZE (Md): however much info the seller
            gives, this section stays the same compact size — every
            seller text is line-clamped and expansions scroll inside
            fixed-height boxes instead of growing the section. */}
        {!lpMode && (
        <section className="mt-3 bg-white px-4 py-3 sm:rounded-2xl">
          <h2 className="text-[17px] font-extrabold leading-snug text-gray-900">
            Product Information
          </h2>

          {/* Delivery Information — two-column rows. */}
          <div className="mt-3 border-t border-gray-200 pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-bold text-gray-900">
                Delivery Information
              </h3>
              {galleryInStock && (
                <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">
                  ✓ Delivery Available
                </span>
              )}
            </div>
            <dl className="mt-1.5">
              <div className="flex items-start justify-between gap-4 border-b border-gray-100 py-1.5">
                <dt className="text-[12px] text-gray-500">Inside Dhaka</dt>
                <dd className="text-right text-[12px] font-semibold text-gray-800">
                  {product.delivery_inside_dhaka > 0
                    ? fmt(product.delivery_inside_dhaka)
                    : "Free"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 border-b border-gray-100 py-1.5">
                <dt className="text-[12px] text-gray-500">Outside Dhaka</dt>
                <dd className="text-right text-[12px] font-semibold text-gray-800">
                  {product.delivery_outside_dhaka > 0
                    ? fmt(product.delivery_outside_dhaka)
                    : "Free"}
                </dd>
              </div>
              {product.free_delivery_above !== null &&
                product.free_delivery_above !== undefined && (
                  <div className="flex items-start justify-between gap-4 border-b border-gray-100 py-1.5">
                    <dt className="text-[12px] text-gray-500">Free Delivery</dt>
                    <dd className="text-right text-[12px] font-semibold text-gray-800">
                      Orders of {fmt(Number(product.free_delivery_above))} or more
                    </dd>
                  </div>
                )}
              {product.processing_time?.trim() && (
                <div className="flex items-start justify-between gap-4 border-b border-gray-100 py-1.5">
                  <dt className="text-[12px] text-gray-500">Estimated Delivery</dt>
                  <dd className="line-clamp-2 max-w-[60%] break-words text-right text-[12px] font-semibold text-gray-800">
                    {product.processing_time.trim()}
                  </dd>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 py-1.5">
                <dt className="text-[12px] text-gray-500">Payment</dt>
                <dd className="text-right text-[12px] font-semibold text-gray-800">
                  Cash on Delivery
                </dd>
              </div>
            </dl>
            <p className="text-[11px] leading-snug text-gray-500">
              Pay when you receive the product.
            </p>
            {product.delivery_info?.trim() && (
              <p className="mt-1 line-clamp-2 whitespace-pre-line break-words text-[11px] leading-snug text-gray-500">
                {product.delivery_info.trim()}
              </p>
            )}
          </div>

          {/* Product Description + Benefits + Usage. */}
          {hasDescriptionContent && (
            <div className="mt-3 border-t border-gray-200 pt-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-bold text-gray-900">
                  Product Description
                </h3>
                {product.description?.trim() && (
                  <button
                    type="button"
                    onClick={() => setDescOpen((o) => !o)}
                    className="shrink-0 text-[12px] font-bold"
                    style={{ color: BRAND }}
                  >
                    {descOpen ? "Read Less" : "Read More"}
                  </button>
                )}
              </div>
              {product.description?.trim() && (
                <p
                  className={`mt-1.5 whitespace-pre-line break-words text-[12px] leading-relaxed text-gray-700 ${
                    descOpen ? "max-h-40 overflow-y-auto pr-1" : "line-clamp-3"
                  }`}
                >
                  {product.description.trim()}
                </p>
              )}
              {benefits.length > 0 && (
                <>
                  <h4 className="mt-2.5 text-[14px] font-bold text-gray-900">
                    Benefits
                  </h4>
                  <ul className={`mt-1 space-y-1 ${benefitsOpen ? "max-h-32 overflow-y-auto pr-1" : ""}`}>
                    {(benefitsOpen ? benefits : benefits.slice(0, 4)).map((b, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-[12px] leading-snug text-gray-700"
                      >
                        <span
                          className="mt-px flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: BRAND }}
                        >
                          <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                        </span>
                        <span className="line-clamp-2 break-words">{b}</span>
                      </li>
                    ))}
                  </ul>
                  {benefits.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setBenefitsOpen((o) => !o)}
                      aria-expanded={benefitsOpen}
                      className="mt-1 text-[12px] font-bold"
                      style={{ color: BRAND }}
                    >
                      {benefitsOpen
                        ? "Show Less"
                        : `+${benefits.length - 4} more benefits`}
                    </button>
                  )}
                </>
              )}
              {product.usage_instructions?.trim() && (
                <>
                  <h4 className="mt-2.5 text-[14px] font-bold text-gray-900">
                    Usage Instructions
                  </h4>
                  <p
                    className={`mt-1 whitespace-pre-line break-words text-[12px] leading-relaxed text-gray-700 ${
                      descOpen ? "max-h-32 overflow-y-auto pr-1" : "line-clamp-2"
                    }`}
                  >
                    {product.usage_instructions.trim()}
                  </p>
                </>
              )}
            </div>
          )}

          {/* Specifications — category-specific two-column rows,
              label left / value right, divider under every row. */}
          {specRows.length > 0 && (
            <div className="mt-3 border-t border-gray-200 pt-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-bold text-gray-900">
                  Specifications
                </h3>
                {specRows.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setSpecsOpen((o) => !o)}
                    className="shrink-0 text-[12px] font-bold"
                    style={{ color: BRAND }}
                  >
                    {specsOpen ? "Show Less" : "View All"}
                  </button>
                )}
              </div>
              <dl className={`mt-1.5 ${specsOpen ? "max-h-56 overflow-y-auto pr-1" : ""}`}>
                {(specsOpen ? specRows : specRows.slice(0, 6)).map((s, i, arr) => (
                  <div
                    key={i}
                    className={`flex items-start justify-between gap-4 py-1.5 ${
                      i < arr.length - 1 ? "border-b border-gray-100" : ""
                    }`}
                  >
                    <dt className="line-clamp-2 max-w-[40%] shrink-0 break-words text-[12px] text-gray-500">{s.key}</dt>
                    <dd className="line-clamp-2 max-w-[60%] break-words text-right text-[12px] font-semibold text-gray-800">
                      {s.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Return & Warranty — two-column rows + seller policy text. */}
          <div className="mt-3 border-t border-gray-200 pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-bold text-gray-900">
                Return &amp; Warranty
              </h3>
              {hasReturnDetails && (
                <button
                  type="button"
                  onClick={() => setReturnOpen((o) => !o)}
                  className="shrink-0 text-[12px] font-bold"
                  style={{ color: BRAND }}
                  aria-expanded={returnOpen}
                >
                  {returnOpen ? "Show Less" : "View Details"}
                </button>
              )}
            </div>
            <dl className="mt-1.5">
              <div className="flex items-start justify-between gap-4 border-b border-gray-100 py-1.5">
                <dt className="text-[12px] text-gray-500">Return</dt>
                <dd className="line-clamp-2 max-w-[60%] break-words text-right text-[12px] font-semibold text-gray-800">
                  {product.return_period?.trim() ||
                    `${RETURN_POLICY_DAYS} Days Return Policy`}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-1.5">
                <dt className="text-[12px] text-gray-500">Warranty</dt>
                <dd className="line-clamp-2 max-w-[60%] break-words text-right text-[12px] font-semibold text-gray-800">
                  {warrantySummary || "No warranty"}
                </dd>
              </div>
            </dl>
            {returnOpen && hasReturnDetails && (
              <div className="mt-1 max-h-32 space-y-1 overflow-y-auto break-words pr-1 text-[11px] leading-snug text-gray-500">
                {product.return_policy?.trim() && (
                  <p className="whitespace-pre-line">{product.return_policy.trim()}</p>
                )}
                {product.refund_policy?.trim() && (
                  <p className="whitespace-pre-line">{product.refund_policy.trim()}</p>
                )}
                {product.replacement_policy?.trim() && (
                  <p className="whitespace-pre-line">{product.replacement_policy.trim()}</p>
                )}
                {product.warranty_details?.trim() && (
                  <p className="whitespace-pre-line">{product.warranty_details.trim()}</p>
                )}
              </div>
            )}
          </div>
        </section>
        )}

        {/* Customer Reviews — compact design (Md, 2026-12-13):
            total count beside the heading, average + stars + rating
            breakdown from real approved reviews, Verified Purchase
            only on order-linked reviews, Helpful with real counts.
            Write a Review / + Add Review share one line (reviewForm);
            only verified purchasers can submit, one per order item. */}
        {!lpMode && (
        <section className="mt-3 bg-white px-4 py-3 sm:rounded-2xl">
          <div className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 text-[17px] font-extrabold leading-snug text-gray-900">
              Customer Reviews{" "}
              <span className="text-[12px] font-bold text-gray-500">
                ({approvedReviews.length.toLocaleString("en-US")})
              </span>
            </h2>
            {approvedReviews.length > 3 && (
              <button
                type="button"
                onClick={() => setReviewsAll((v) => !v)}
                className="flex shrink-0 items-center gap-0.5 text-[12px] font-bold"
                style={{ color: BRAND }}
              >
                {reviewsAll ? "Show Less" : "View All"}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {reviewsLoading ? (
            <div className="mt-2"><LinesSkeleton lines={3} /></div>
          ) : approvedReviews.length === 0 ? (
            <p className="mt-1.5 text-[12px] text-gray-600">
              No reviews yet. Verified purchasers can write the first review.
            </p>
          ) : (
            <>
              <div className="mt-2 flex items-end gap-2.5 border-b border-gray-100 pb-2.5">
                <span className="text-[24px] font-extrabold leading-none text-gray-900">
                  {avgRating.toFixed(1)}
                </span>
                <span className="pb-px">
                  <span
                    className="text-[14px] font-bold leading-none"
                    style={{ color: GOLD }}
                    aria-label={`${avgRating.toFixed(1)} out of 5 stars`}
                  >
                    {"★".repeat(Math.round(avgRating))}
                    {"☆".repeat(5 - Math.round(avgRating))}
                  </span>
                  <span className="block text-[11px] text-gray-500">
                    ({approvedReviews.length.toLocaleString("en-US")} Reviews)
                  </span>
                </span>
              </div>
              <div className="mt-2 space-y-1" aria-label="Rating breakdown">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const count = ratingBreakdown[stars - 1];
                  const pct =
                    approvedReviews.length > 0
                      ? Math.round((count / approvedReviews.length) * 100)
                      : 0;
                  return (
                    <div key={stars} className="flex items-center gap-2 text-[11px]">
                      <span className="w-6 shrink-0 font-bold text-gray-700">
                        {stars} ★
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-5 shrink-0 text-right font-bold text-gray-500">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
              <ul className={reviewsAll ? "mt-1 max-h-80 overflow-y-auto pr-1" : "mt-1"}>
                {(reviewsAll ? approvedReviews : approvedReviews.slice(0, 3)).map((r, i, arr) => (
                  <li
                    key={r.id || i}
                    className={`py-2.5 ${i < arr.length - 1 ? "border-b border-gray-100" : ""}`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold text-white"
                        style={{ backgroundColor: BRAND }}
                      >
                        {(r.customer_name || "?").charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="max-w-full truncate text-[12px] font-bold leading-snug text-gray-800">
                            {r.customer_name}
                          </span>
                          {r.verified && (
                            <span className="shrink-0 rounded-full bg-green-100 px-1.5 py-px text-[10px] font-bold text-green-700">
                              ✓ Verified Purchase
                            </span>
                          )}
                        </span>
                        <span className="text-[12px] font-bold leading-none text-amber-500" aria-label={`${r.rating} out of 5 stars`}>
                          {"★".repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}
                          {"☆".repeat(5 - Math.max(0, Math.min(5, Number(r.rating) || 0)))}
                        </span>
                      </div>
                      {r.created_at && (
                        <span className="ml-auto shrink-0 text-[11px] text-gray-400">
                          {new Date(r.created_at).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 whitespace-pre-line break-words text-[12px] leading-relaxed text-gray-700">
                      {r.comment}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleHelpful(r.id)}
                      disabled={!r.id || helpfulVoted.has(r.id)}
                      aria-pressed={helpfulVoted.has(r.id)}
                      className={`mt-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                        helpfulVoted.has(r.id)
                          ? "border-green-200 bg-green-50 text-green-700"
                          : "border-gray-200 text-gray-600"
                      }`}
                    >
                      {helpfulVoted.has(r.id) ? "✓ Helpful" : "Helpful"}
                      {(r.helpful_count ?? 0) > 0
                        ? ` (${(r.helpful_count ?? 0).toLocaleString("en-US")})`
                        : ""}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {reviewForm}
        </section>
        )}

        {lpMode && reviewForm}

        {/* More From This Seller + You May Also Like — same compact
            design. Both grids are this store's real published
            products (the related pool): the first four under More
            From This Seller, the next four under You May Also Like,
            so no product is shown twice. "View More" expands More
            From This Seller to the full pool. No fake feedback %,
            no "Verified Seller" badge (no such flag exists). */}
        {!lpMode && (
        <section className="mt-3 bg-white px-4 py-3 sm:rounded-2xl">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-extrabold leading-snug text-gray-900">
              More From This Seller
            </h2>
            {filteredRelated.length > 4 && !searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setRelatedAll((v) => !v)}
                className="flex shrink-0 items-center gap-0.5 text-[12px] font-bold"
                style={{ color: BRAND }}
              >
                {relatedAll ? "Show Less" : "View More"}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="mt-2.5 flex items-center gap-2.5 border-b border-gray-100 pb-2.5">
            {vendor.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={vendor.logo_url}
                alt={vendor.store_name}
                className="h-9 w-9 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-extrabold text-white"
                style={{ backgroundColor: BRAND }}
              >
                {vendor.store_name.charAt(0).toUpperCase()}
              </div>
            )}
            <p className="min-w-0 flex-1 truncate text-[12px] font-bold text-gray-900">
              {vendor.store_name}
            </p>
            <a
              href={`/${vendor.store_slug}`}
              className="shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold"
              style={{ color: BRAND, borderColor: BRAND }}
            >
              Visit Store
            </a>
          </div>
          {relatedProducts.length > 0 &&
            (filteredRelated.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-gray-500">
                No products match “{searchQuery}”. Try another keyword.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                {(searchQuery.trim() || relatedAll
                  ? filteredRelated
                  : filteredRelated.slice(0, 4)
                ).map((r) => {
                  const rImg = (r.images ?? []).filter(Boolean)[0];
                  const rPrice = r.offer_price ?? r.regular_price;
                  const rDiscount =
                    r.offer_price !== null && r.offer_price < r.regular_price;
                  const rPct = rDiscount
                    ? Math.round(
                        ((r.regular_price - rPrice) / r.regular_price) * 100
                      )
                    : 0;
                  return (
                    <a
                      key={r.id}
                      href={`/${vendor.store_slug}/${r.slug}`}
                      className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white"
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
                        <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] text-gray-500">
                          No image
                        </span>
                      )}
                      <span className="line-clamp-2 px-2 pt-1.5 text-[12px] font-semibold leading-snug text-gray-900">
                        {r.title}
                      </span>
                      <span className="flex flex-wrap items-center gap-1 px-2 pb-2 pt-0.5">
                        <span
                          className="text-[12px] font-extrabold"
                          style={{ color: BRAND }}
                        >
                          {fmt(rPrice)}
                        </span>
                        {rDiscount && (
                          <>
                            <span className="text-[11px] font-normal text-gray-400 line-through">
                              {fmt(r.regular_price)}
                            </span>
                            <span className="rounded bg-green-600 px-1 py-px text-[11px] font-extrabold text-white">
                              {rPct}% OFF
                            </span>
                          </>
                          )}
                      </span>
                    </a>
                  );
                })}
              </div>
            ))}
        </section>
        )}

        {!lpMode && !relatedAll && !searchQuery.trim() && filteredRelated.length > 4 && (
          <section id="related-grid" className="mt-3 scroll-mt-20 bg-white px-4 py-3 sm:rounded-2xl">
            <h2 className="text-[17px] font-extrabold leading-snug text-gray-900">
              You May Also Like
            </h2>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              {filteredRelated.slice(4, 8).map((r) => {
                const rImg = (r.images ?? []).filter(Boolean)[0];
                const rPrice = r.offer_price ?? r.regular_price;
                const rDiscount =
                  r.offer_price !== null && r.offer_price < r.regular_price;
                const rPct = rDiscount
                  ? Math.round(
                      ((r.regular_price - rPrice) / r.regular_price) * 100
                    )
                  : 0;
                return (
                  <a
                    key={r.id}
                    href={`/${vendor.store_slug}/${r.slug}`}
                    className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white"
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
                      <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] text-gray-500">
                        No image
                      </span>
                    )}
                    <span className="line-clamp-2 px-2 pt-1.5 text-[12px] font-semibold leading-snug text-gray-900">
                      {r.title}
                    </span>
                    <span className="flex flex-wrap items-center gap-1 px-2 pb-2 pt-0.5">
                      <span
                        className="text-[12px] font-extrabold"
                        style={{ color: BRAND }}
                      >
                        {fmt(rPrice)}
                      </span>
                      {rDiscount && (
                        <>
                          <span className="text-[11px] font-normal text-gray-400 line-through">
                            {fmt(r.regular_price)}
                          </span>
                          <span className="rounded bg-green-600 px-1 py-px text-[11px] font-extrabold text-white">
                            {rPct}% OFF
                          </span>
                        </>
                      )}
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        </>
        )}

        {/* Checkout/order form: hidden until the customer taps
            Buy Now or Add to Cart (Md, 2026-12-12), then it replaces
            the product view above instead of sitting below it
            (Md, 2026-12-13). Back to product returns to the product
            view with the form state kept. LP mode hosts the same
            slot visibly inside the renderer above. */}
        {!lpMode && checkoutRevealed && (
          <>
            <button
              type="button"
              onClick={() => {
                setCheckoutRevealed(false);
                window.scrollTo({ top: 0 });
              }}
              className="mt-3 text-[13px] font-bold text-gray-700"
            >
              ← Back to product
            </button>
            {purchaseSlot}
          </>
        )}
      </main>

      {/* Sticky bottom bar (non-LP only) — the reference page's fixed
          bar: Store | Chat | Add to Cart (yellow) | Buy Now (orange).
          BOTH buttons open the Daraz-style variant panel first (Md,
          2026-12-12: "বাই নাও চাপলে দেখাবে" — colour/size/quantity
          selection appears on Buy Now, not as a page section);
          confirming in the panel reveals the REAL COD order form
          (#order-form via scrollToForm): there is NO real cart
          system in the codebase, and Md forbade changing the
          checkout, so no cart is built here. Chat opens the real
          pre-order seller chat (message only, no calling). When the
          product (or the chosen variant) is out of stock both are
          disabled and Buy Now reads "Out of Stock" — no panel. The
          bar respects the mobile safe area
          (env(safe-area-inset-bottom)) and the page has pb-36 so it
          never covers product info. */}
      {!lpMode && (
        <div
          className="fixed bottom-0 left-1/2 z-50 w-full max-w-3xl -translate-x-1/2 border-t border-gray-200 bg-white shadow-[0_-2px_12px_rgba(0,0,0,0.08)] lg:max-w-6xl"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="flex items-center gap-2 px-3 pb-2.5 pt-2.5">
            <a
              href={`/${vendor.store_slug}`}
              className="flex w-[48px] shrink-0 flex-col items-center gap-0.5 text-[11px] font-bold text-gray-700"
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
              onClick={() => setSellerChatOpen(true)}
              className="flex w-[48px] shrink-0 flex-col items-center gap-0.5 text-[11px] font-bold text-gray-700"
              aria-label="Chat with the seller"
            >
              <MessageCircle className="h-[26px] w-[26px] text-gray-700" strokeWidth={1.8} />
              Chat
            </button>
            <button
              type="button"
              onClick={() => {
                /* Panel open: the same bottom-bar buttons confirm
                   (Md: no extra Buy Now inside the panel) — close
                   the panel and reveal/scroll to the order form
                   with the chosen variant + quantity. */
                if (variantPanel !== null) {
                  setVariantPanel(null);
                  scrollToForm();
                } else {
                  setVariantPanel("cart");
                }
              }}
              disabled={
                stickyOutOfStock || (variantPanel !== null && variantInvalid)
              }
              className="h-[42px] min-w-0 flex-1 whitespace-nowrap rounded-full text-[13px] font-bold text-[#111] disabled:opacity-40"
              style={{ backgroundColor: YELLOW }}
            >
              Add to Cart
            </button>
            <button
              type="button"
              onClick={() => {
                if (variantPanel !== null) {
                  setVariantPanel(null);
                  scrollToForm();
                } else {
                  setVariantPanel("buy");
                }
              }}
              disabled={
                stickyOutOfStock || (variantPanel !== null && variantInvalid)
              }
              className="h-[42px] min-w-0 flex-[1.3] whitespace-nowrap rounded-full text-[13px] font-bold text-white disabled:opacity-40"
              style={{ backgroundColor: BRAND }}
            >
              {stickyOutOfStock ? "Out of Stock" : "Buy Now"}
            </button>
          </div>
        </div>
      )}

      {/* Variant panel (Md, 2026-12-12 — Daraz reference): bottom
          sheet opened by Buy Now / Add to Cart, and reopened by the
          Order Summary Edit option. Header: thumbnail + price +
          strikethrough old price + selected colour/size text.
          Color Family = image tile per colour (seller's colour
          image, else main product image), selected tile orange
          border + light pink background. Size / Package / other
          axes = pills. Quantity stepper bounded by the chosen
          variant's stock. The panel has NO Buy Now button of its
          own (Md, 2026-12-12: "নিচে বাই নাও অপশন এমনিতেই থাকবে।
          এক্সট্রা করে আর বাই নাও অপশন বসাবে না") — the fixed
          bottom bar stays visible below the panel, and tapping its
          Buy Now again confirms: panel closes, COD order form
          reveals with the chosen variant + quantity (same selection
          state the summary + submit already read). X dismisses
          without ordering. Products with no variants show quantity
          only. */}
      {variantPanel !== null && !lpMode && (
        <div
          className="fixed inset-x-0 top-0 z-[80] bg-black/50"
          style={{
            bottom: "calc(62px + env(safe-area-inset-bottom))",
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Choose variant"
          onClick={() => setVariantPanel(null)}
        >
          <div
            className="absolute bottom-0 left-1/2 flex max-h-full w-full max-w-3xl -translate-x-1/2 flex-col rounded-t-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
              {/* Header */}
              <div className="flex items-start gap-3">
                {displayedImage ? (
                  <img
                    src={displayedImage}
                    alt={product.title}
                    className="h-[72px] w-[72px] shrink-0 rounded-lg border border-gray-100 object-cover"
                  />
                ) : (
                  <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs text-gray-500">
                    No image
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  {hasDiscount && (
                    <p className="text-[13px] font-bold" style={{ color: BRAND }}>
                      {fmt(savings)} off
                    </p>
                  )}
                  <p
                    className="text-[24px] font-extrabold leading-tight"
                    style={{ color: BRAND }}
                  >
                    {fmt(unitPrice)}
                  </p>
                  {hasDiscount && (
                    <p className="text-[13px] text-gray-400 line-through">
                      {fmt(product.regular_price)}
                    </p>
                  )}
                  <p className="mt-0.5 truncate text-[13px] text-gray-500">
                    {panelSelectedText || product.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVariantPanel(null)}
                  aria-label="Close"
                  className="shrink-0 rounded-full p-1 text-[22px] leading-none text-gray-400"
                >
                  ×
                </button>
              </div>

              {/* Axis sections: Color Family tiles, then pills */}
              {hasRealVariants &&
                panelAxes.map((axis) => {
                  const isColor = colorAxes.includes(axis);
                  return (
                    <div key={axis} className="mt-4 border-t border-gray-100 pt-4">
                      <p className="text-[16px] font-extrabold text-gray-900">
                        {isColor ? "Color Family" : axis}
                      </p>
                      {isColor ? (
                        <div className="mt-3 grid grid-cols-3 gap-2.5">
                          {variantValuesOf(variants, axis).map((value) => {
                            const selected = selection[axis] === value;
                            const tileImg = colorTileImage(axis, value);
                            return (
                              <button
                                key={value}
                                type="button"
                                disabled={!panelValueHasStock(axis, value)}
                                onClick={() => panelPick(axis, value)}
                                aria-pressed={selected}
                                className={`overflow-hidden rounded-lg border text-left disabled:cursor-not-allowed disabled:opacity-40 ${
                                  selected
                                    ? "border-[#FF005A] bg-[#FFF0F5]"
                                    : "border-gray-200 bg-white"
                                }`}
                              >
                                {tileImg ? (
                                  <img
                                    src={tileImg}
                                    alt={value}
                                    className="aspect-square w-full object-cover"
                                  />
                                ) : (
                                  <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-xs text-gray-500">
                                    {value}
                                  </span>
                                )}
                                <span
                                  className={`block truncate px-1 py-1.5 text-center text-[13px] ${
                                    selected
                                      ? "font-bold text-[#FF005A]"
                                      : "font-semibold text-gray-600"
                                  }`}
                                >
                                  {value}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {variantValuesOf(variants, axis).map((value) => {
                            const selected = selection[axis] === value;
                            return (
                              <button
                                key={value}
                                type="button"
                                disabled={!panelValueHasStock(axis, value)}
                                onClick={() => panelPick(axis, value)}
                                aria-pressed={selected}
                                className={`min-w-[72px] rounded-md border px-4 py-2.5 text-[14px] disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through ${
                                  selected
                                    ? "border-[#FF005A] bg-[#FFF0F5] font-bold text-[#FF005A]"
                                    : "border-gray-300 bg-white font-semibold text-gray-700"
                                }`}
                              >
                                {value}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

              {/* Quantity */}
              <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-4">
                <span className="text-[16px] font-extrabold text-gray-900">
                  Quantity
                </span>
                <span className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => changeQty(Math.max(1, qty - 1))}
                    disabled={qty <= 1}
                    className="flex h-9 w-9 items-center justify-center rounded-md bg-gray-100 text-lg font-bold text-gray-700 disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-[15px] font-extrabold">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => changeQty(Math.min(maxQty, qty + 1))}
                    disabled={qty >= maxQty || !inStock}
                    className="flex h-9 w-9 items-center justify-center rounded-md bg-gray-100 text-lg font-bold text-gray-700 disabled:opacity-40"
                  >
                    +
                  </button>
                </span>
              </div>
              {variantNoStock && (
                <p className="mt-2 text-xs font-semibold text-red-600">
                  This variant combination is out of stock — please choose another.
                </p>
              )}
              {hasRealVariants && !allAxesSelected && (
                <p className="mt-2 text-xs text-gray-500">
                  Please choose {panelAxes.filter((a) => !selection[a]).join(", ")}.
                </p>
              )}
              {/* Running total (display only — confirming is the
                  bottom bar's Buy Now, per Md; no extra button). */}
              <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
                <span className="text-[14px] font-bold text-gray-700">
                  Total ({fmt(unitPrice)} × {qty})
                </span>
                <span
                  className="text-[18px] font-extrabold"
                  style={{ color: BRAND }}
                >
                  {fmt(subtotal)}
                </span>
              </div>
              <p className="mt-1 text-right text-xs text-gray-500">
                Tap Buy Now below to continue
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Pre-order seller chat (Md, 2026-12-12). */}
      {sellerChatOpen && (
        <ProductChatPanel
          context={{
            storeSlug: vendor.store_slug,
            storeName: vendor.store_name,
            productId: product.id,
            productTitle: product.title,
            productSlug: product.slug,
            productImage: images[0] ?? null,
          }}
          onClose={() => setSellerChatOpen(false)}
        />
      )}

      {/* Toast (search / wishlist / cart feedback, like the demo). */}
      {toast && (
        <div className="fixed bottom-[96px] left-1/2 z-[90] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-3 text-center text-[13px] font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

    </div>
  );
}
