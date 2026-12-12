/**
 * Love Bazar Seller Dashboard — shared types & constants.
 *
 * Single source of truth for every dashboard route page. Pages must import
 * types from here instead of re-declaring them, so the whole dashboard
 * stays consistent.
 *
 * BUSINESS RULES (decided by Md — do not change without his word):
 * - 1 Credit = ৳5. Unlocking one order costs 1 Credit. Signup bonus 25 Credits.
 * - 0% sales commission. No subscriptions.
 * - NO WhatsApp anywhere in the UI or text.
 * - Real data only: never invent sales, orders, ratings or reviews.
 *   When a vendor has no real data, pages show an honest empty state.
 */

/** M5 (Product System §3E): the variant combo shape lives in ONE
 * place — lib/variants.ts — and ProductVariant (below) is its alias,
 * so the form, the data layer, the product page and the order route
 * can never drift into three different shapes again. A combo is
 * `{ options: { [axis]: value }, stock, price?, sku?, image? }`.
 * Legacy `{ size, color, stock }` rows are normalised on read
 * (normalizeVariantCombo), never stored that way again. */
import type { VariantCombo } from "../../../lib/variants";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

export const CREDIT_PRICE_BDT = 5; // 1 Credit = ৳5
export const UNLOCK_COST_CREDITS = 1; // unlocking one order costs 1 Credit
export const SIGNUP_BONUS_CREDITS = 25; // 25 Free Credits = ৳125 = 25 free orders
export const LOW_STOCK_AT = 5; // stock <= 5 counts as low stock
export const RETURN_POLICY_DAYS = 7; // single source of truth for the 7-day return policy

/**
 * Slugs a store may NOT use: they collide with real Next.js routes
 * (static pages / API routes), which take precedence over the
 * /[store_slug] route — a store saved under one of these would be
 * unreachable at its own link. Enforced by the My Store page.
 */
export const RESERVED_SLUGS = [
  "dashboard",
  "login",
  "signup",
  "admin",
  "api",
  "account",
  "store",
  "product",
  "checkout",
  "cart",
  "search",
  "_next",
  "favicon.ico",
] as const;

// Admin bKash / Nagad numbers vendors send recharge money to.
// TODO (Md): replace with the real admin numbers before real sellers recharge.
export const ADMIN_BKASH_NUMBER = "01XXXXXXXXX";
export const ADMIN_NAGAD_NUMBER = "01XXXXXXXXX";

export const BD_MOBILE_RE = /^01[3-9]\d{8}$/;

/** Fallback product image when a product/order has no photo. */
export const FALLBACK_IMG =
  "https://media-cdn.bnn.in.th/359673/TP-Link-Tapo-C200-square_medium.jpg";

/* ------------------------------------------------------------------ */
/* Recharge packages                                                   */
/* ------------------------------------------------------------------ */

export type RechargePackage = {
  id: string;
  label: string;
  credits: number;
  bonus: number;
  priceBdt: number;
  note: string;
};

export const RECHARGE_PACKAGES: RechargePackage[] = [
  { id: "trial", label: "Free Trial", credits: 25, bonus: 0, priceBdt: 0, note: "25 Orders Free on Signup" },
  { id: "starter", label: "Starter Pack", credits: 20, bonus: 0, priceBdt: 100, note: "20 Orders" },
  { id: "growth", label: "Growth Pack", credits: 100, bonus: 5, priceBdt: 500, note: "105 Orders" },
  { id: "pro", label: "Pro Pack", credits: 200, bonus: 20, priceBdt: 1000, note: "220 Orders" },
  { id: "custom", label: "Custom Amount", credits: 0, bonus: 0, priceBdt: 0, note: "Amount in ৳ ÷ 5 = Total Credits" },
];

/* ------------------------------------------------------------------ */
/* Couriers                                                            */
/* ------------------------------------------------------------------ */

export const COURIERS = [
  { id: "steadfast", label: "Steadfast", prefix: "SF" },
  { id: "pathao", label: "Pathao", prefix: "PT" },
  { id: "redx", label: "RedX", prefix: "RX" },
  { id: "ecourier", label: "eCourier", prefix: "EC" },
] as const;

export type CourierId = (typeof COURIERS)[number]["id"];

/* ------------------------------------------------------------------ */
/* Domain types (match the Supabase schema; see supabase/migrations)   */
/* ------------------------------------------------------------------ */

export type Vendor = {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  store_name: string | null;
  store_slug: string;
  logo_url: string | null;
  /** vendors.banner_url (migration 0007, exposed in public_stores by
   * migration 0016). The storefront hero banner's canonical source
   * (M3 Store Design). Null = no banner uploaded yet. */
  banner_url?: string | null;
  credit_balance: number;
  fb_pixel_id: string | null;
  fb_capi_token: string | null;
  tiktok_pixel_id: string | null;
  theme_settings: unknown;
  is_active: boolean;
  /** vendors.business_address (migration 0007). Optional — older
   * rows / older selects may omit it; null = not set yet. */
  business_address?: string | null;
  /** M8 (Store Builder V2): the vendor's own publish switch
   * (migration 0014, boolean, default true). Optional — the column
   * does not exist until 0014 runs; absent means published (the
   * column default). False hides the store AND its products from
   * the public; true shows them as long as is_active is also true.
   * The vendor's own dashboard reads the vendors row directly, so
   * unpublishing never locks the vendor out. */
  is_published?: boolean | null;
};

/** M5 (Product System §3E): ONE variant type — the VariantCombo
 * alias from lib/variants.ts (see the import at the top of this
 * file). A combo is `{ options: { [axis]: value }, stock, price?,
 * sku?, image? }`; the old `{ size, color, stock }` shape is legacy
 * and is normalised to this shape on read. */
export type ProductVariant = VariantCombo;

/** One seller-entered specification row (label + value), stored as a
 *  JSONB array in products.specifications (migration 0010). */
export type ProductSpecification = { key: string; value: string };

export type ProductRow = {
  id: string;
  title: string;
  slug: string;
  /** Seller's own stock-keeping code. Shown on the public product page
   *  only when filled; never required. */
  sku: string;
  /** Seller-entered specification rows. Shown on the public product
   *  page only when at least one row is filled. */
  specifications: ProductSpecification[];
  /** Seller-entered warranty text (e.g. "7-day replacement"). Shown on
   *  the public product page only when filled. */
  warranty: string;
  regular_price: number;
  offer_price: number | null;
  buying_cost: number;
  stock_quantity: number;
  images: string[];
  video_url: string | null;
  description: string;
  bullet_benefits: string[];
  review_images: string[];
  delivery_inside_dhaka: number;
  delivery_outside_dhaka: number;
  free_delivery_above: number | null;
  open_box_check: boolean;
  pinned: boolean;
  allow_resellers: boolean;
  wholesale_price: number | null;
  variants: ProductVariant[];
  is_active: boolean;
  category_id?: string | null;
  /** M2 (Product System, migration 0023): seller-entered Basic Info
   * fields (prompt §3A). Tolerant reads in mapProductRow — "" / []
   * until 0023 runs; the form edits these in Section 1. Optional on
   * the type (not just defaulted) so the product-page fallback row
   * and the demo row — files M2 must not touch — still compile; the
   * provider always fills them via mapProductRow, so a loaded row
   * always carries values. M7 may make them required when it updates
   * the page fallback. */
  brand?: string;
  short_description?: string;
  product_type?: string;
  tags?: string[];
  features?: string[];
  usage_instructions?: string;
  /** M2 (migration 0023): Delivery & Shipping measurements. Null =
   * not set. M6 owns the form UI; saveProduct preserves the stored
   * values on edit until then. */
  weight_kg?: number | null;
  package_length_cm?: number | null;
  package_width_cm?: number | null;
  package_height_cm?: number | null;
  processing_time?: string;
  delivery_info?: string;
  /** M2 (migration 0023): per-product Return / Refund / Replacement /
   * Warranty policy fields. M6 owns the form UI. */
  return_policy?: string;
  return_period?: string;
  refund_policy?: string;
  replacement_policy?: string;
  warranty_duration?: string;
  warranty_details?: string;
  /** M2 (migration 0023): product-level SEO fields. M6 owns the form
   * UI; the slug input stays in Basic Information until M6 moves it
   * here. */
  seo_title?: string;
  meta_description?: string;
  seo_keywords?: string;
  /** M2 (migration 0023): alt texts, index-aligned with images
   * (same position = alt text for that image). M3 owns the form UI. */
  image_alt_texts?: string[];
  /** M2 (migration 0023): per-product low-stock threshold. Null =
   * use the platform default LOW_STOCK_AT. M4 owns the form UI. */
  low_stock_threshold?: number | null;
  /** M4 (migration 0023): short seller-entered offer note (prompt
   * §3C), e.g. "Buy 2 Get 1 Free". M7 displays it on the product
   * page under the price; the discount % is always computed from
   * regular/offer, never stored. */
  offer_info?: string;
  /** M2: keep created_at (the query selects "*") for the Dashboard
     "new this month" product count. Missing on legacy rows -> "". */
  created_at: string;
};

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "ready_to_ship"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "failed_delivery"
  | "return_requested"
  | "returned"
  | "refunded";

/** Stored payment state (orders.payment_status, migration 0018;
 * set by the order-create API, M6). "unpaid" = COD not yet
 * delivered; "pending_verification" = bKash/Nagad payment sent,
 * waiting for the seller to check the TrxID; "paid" = verified. */
export type PaymentStatus = "unpaid" | "pending_verification" | "paid";

export type OrderRow = {
  id: string;
  order_number: number;
  product_id?: string | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  product_title: string;
  product_img: string;
  variant: string;
  quantity: number;
  total_amount: number;
  delivery_zone: "Inside Dhaka" | "Outside Dhaka";
  delivery_charge: number;
  payment_method: "COD" | "bKash" | "Nagad";
  /** M7 (Checkout, D8): stored payment state (orders.payment_status,
   * migration 0018). Null = the row predates the column, or the
   * orders_seller view has not been rebuilt to include it yet — the
   * UI falls back to the derived rule (see isPaid in
   * app/dashboard/orders/page.tsx) instead of crashing or blanking. */
  payment_status: PaymentStatus | null;
  /** bKash/Nagad sender number (orders.sender_number, migration
   * 0007). Always null today — the checkout never collects it (M6)
   * — but the drawer shows it if a row ever has one. */
  sender_number: string | null;
  trx_id: string | null;
  /** Advance delivery charge (migration 0025): amount/method/TrxID
   * the COD customer prepaid. Null when not applicable or when the
   * orders_seller view does not expose them yet. */
  advance_delivery_amount: number | null;
  advance_payment_method: string | null;
  advance_trx_id: string | null;
  customer_success_rate: number | null;
  is_vip: boolean;
  is_unlocked: boolean;
  order_status: OrderStatus;
  courier_tracking_id: string | null;
  courier_name: string | null;
  created_at: string;
  minutes_ago: number;
  /** When the order was unlocked (null while still locked). Set by the
   * unlock RPC (migration 0011). */
  unlocked_at: string | null;
  /** The vendor's own private note on this order (migration 0011).
   * Never shown to the customer. */
  internal_notes: string;
  /** The seller's own stock-keeping code, from the joined product. */
  sku: string | null;
  /** Discount given on this order (migration 0008). */
  discount_amount: number;
  /** Coupon code used on this order, if any (migration 0008). */
  coupon_code: string | null;
  /** Customer's second phone — visible only after unlock (migration
   * 0011: NULL while locked, like customer_phone). */
  alt_phone: string | null;
  /** Delivery location details — visible only after unlock (migration
   * 0011: NULL while locked). */
  district: string | null;
  upazila: string | null;
  delivery_instructions: string | null;
  /** True only for a vendor-triggered "Test New Order" simulation. Never counts in stats. */
  is_test?: boolean;
};

/** One row of the per-order activity timeline (order_events,
 * migration 0011). `at` is the event's created_at. */
export type OrderEvent = { id: string; event: string; label: string; at: string; };

export type LeadRow = {
  id: string;
  customer_name: string;
  customer_phone: string;
  product_title: string;
  product_img: string;
  minutes_ago: number;
  contacted: boolean;
};

export type ResellerRow = {
  id: string;
  name: string;
  shop: string;
  orders: number;
  earned: number;
  margin_pct: number;
  active: boolean;
};

export type CouponRow = {
  id: string;
  code: string;
  kind: "flat" | "percent";
  value: number;
  min_order: number;
  expiry: string;
  usage_limit: number;
  used: number;
  active: boolean;
};

export type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  /** M2 (Product System, migration 0023): the parent category's id
   * for a SUBCATEGORY row; null = top-level category. Absent (null)
   * until 0023 runs — the categories query selects "*" so the column
   * arrives automatically once it exists. */
  parent_id?: string | null;
};

export type ChatMsg = { from: "me" | "customer" | "system"; text: string; at: string };

export type OrderFilter = "locked" | "unlocked" | "shipped" | "delivered" | "returns" | "all";

/* ------------------------------------------------------------------ */
/* Store Customize — theme & design settings (saved as JSON in          */
/* vendors.theme_settings, migration 0006). Defaults are neutral:      */
/* a new vendor starts with a clean store, not demo-store content.     */
/* ------------------------------------------------------------------ */

export type BannerSlide = {
  image: string;
  headline: string;
  subtext: string;
  buttonText: string;
  buttonLink: string;
};


/** M7 (Store Builder V2) — per-section sort order. "default" keeps the
 * section's natural order (pinned first for Featured, newest first for
 * Best Sellers / New Arrivals / Trending, offer-only for Flash Deals).
 * A per-section sort applies ONLY inside that section — the global
 * Default Sort Order (StoreSettings.sortOrder) still governs the main
 * "All Products" grid and never touches homepage sections. */
export type SectionSort = "default" | "newest" | "price-low" | "price-high";

/** Optional per-section configuration (Advanced Store Builder).
 * Values are coerced on parse — never trust raw JSON types. */
export type StoreSectionConfig = {
  subheading?: string;
  image?: string;
  buttonText?: string;
  buttonLink?: string;
  background?: string;
  align?: "left" | "center";
  spacing?: "compact" | "normal" | "roomy";
  customHtml?: string;
  categoryId?: string;
  limit?: number;
  /** M7: per-section sort (see SectionSort). Absent = "default". */
  sort?: SectionSort;
};

export type StoreSectionItem = {
  id: string;
  label: string;
  enabled: boolean;
  title: string;
  config?: StoreSectionConfig;
};

/** M6 (Store Builder V2) — one editable navigation-menu link.
 * `href` is rendered as a real link only when it is a safe URL
 * (absolute http(s)://, site-relative /… or anchor #…) — anything
 * else renders as plain text, same safe-link rule as banner buttons. */
export type NavMenuItem = {
  label: string;
  href: string;
};

/** M6: header layout the seller picks in Header & Navigation.
 * "classic" = follow the template family's header (row for
 * marketplace, centred for editorial/boutique/showcase, compact for
 * dense-catalog); "centered"/"compact" override the family. */
export type HeaderLayout = "classic" | "centered" | "compact";

/** M6: logo position inside the header's brand row. "center" centres
 * the logo + store name (a no-op on the already-centred header
 * variant); "left" keeps the family's arrangement. */
export type LogoPosition = "left" | "center";

export type StoreSettings = {
  logoUrl: string;
  storeName: string;
  slogan: string;
  about: string;
  announcementEnabled: boolean;
  announcementText: string;
  /** M6 (Store Builder V2): header & navigation settings, additive.
   * headerLayout "classic" follows the template family's header;
   * logoPosition centres the brand row when "center"; navMenu empty
   * = auto menu (Home, All Products, top categories); searchVisible
   * hides the store search box when false; stickyHeader pins the
   * header + nav to the top while scrolling; accountLinkVisible
   * shows a link to the customer Account Hub (/account). No cart
   * icon exists anywhere (D2: COD-only, there is no cart). */
  headerLayout: HeaderLayout;
  logoPosition: LogoPosition;
  navMenu: NavMenuItem[];
  searchVisible: boolean;
  stickyHeader: boolean;
  accountLinkVisible: boolean;
  themeId: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  banners: BannerSlide[];
  sections: StoreSectionItem[];
  /** Optional video file URL for the Store Video section (empty = no video). */
  storeVideoUrl: string;
  gridCols: number;
  /** M7 (Store Builder V2): the vendor's explicit product image ratio.
   * OPTIONAL and additive — absent means "no explicit choice", so the
   * universal storefront's fixed card ratio applies.
   * It is deliberately NOT defaulted to "1:1" here: a store that never
   * chose a ratio keeps the current 1:1 behaviour. Once
   * the vendor picks one in the Collection panel it is saved and wins
   * over the family default. */
  imageRatio?: "1:1" | "4:3" | "16:9";
  /** M7 (Store Builder V2): products per page for the main "All
   * Products" grid. 0 = show all (the current behaviour — no
   * pagination). 12 / 24 / 48 paginate that grid only; homepage
   * sections keep their own per-section limits. */
  productsPerPage: number;
  showFreeDeliveryBadge: boolean;
  showDiscountBadge: boolean;
  showRating: boolean;
  showSold: boolean;
  sortOrder: string;
  facebookUrl: string;
  tiktokUrl: string;
  youtubeUrl: string;
  inAppChatEnabled: boolean;
  showReturnPolicy: boolean;
  showDeliveryPolicy: boolean;
  showWarranty: boolean;
  showPaymentBadges: boolean;
  seoTitle: string;
  seoDescription: string;
  shareImage: string;
  /** Mobile-only logo override (empty = reuse logoUrl). */
  mobileLogoUrl: string;
  /** Browser-tab favicon URL (empty = site default). */
  faviconUrl: string;
  /** Short brand description shown in the store header / about area. */
  brandDescription: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
  /** Heading font id (from FONT_OPTIONS). */
  headingFont: string;
  buttonStyle: "rounded" | "pill" | "square";
  /** Corner radius in px (0–24, clamped on parse). */
  borderRadius: number;
  shadowStyle: "none" | "soft" | "strong";
  /** Seller's own domain (empty = Love Bazar store link). DNS /
   * connectivity is wired by a later phase — this only stores the text. */
  customDomain: string;
  /** Footer copyright line (empty = default "© <store> <year>"). */
  footerCopyright: string;
  /** M4 (Store Builder V2): the store's layout override. Optional
   * and additive — set when a template is applied (its family), or
   * carried from a template's settings JSON. Absent = resolve the
   * family from themeId; "custom"/unknown themeId = marketplace. */
  layout?: StoreLayoutOverride;
};

/** One store-design theme preset. `primary`/`accent` are the colours
 * the old customize page applies; the extra fields are the full design
 * (secondary/background/text colours, fonts, button & card shape) that
 * the Advanced Store Builder applies in one click. `swatch` is always
 * [primary, accent, background] for the preset picker dots. */
export type ThemePreset = {
  id: string;
  name: string;
  tagline: string;
  category: string;
  primary: string;
  accent: string;
  secondary: string;
  background: string;
  text: string;
  fontFamily: string;
  headingFont: string;
  buttonStyle: "rounded" | "pill" | "square";
  borderRadius: number;
  shadowStyle: "none" | "soft" | "strong";
  swatch: string[];
  /** M4 (Store Builder V2): the layout family this template belongs
   * to. Optional — kept for the saved JSON shape only; the universal
   * storefront (M1) renders one fixed layout and never resolves a
   * family. A preset without it has no family. */
  layoutFamily?: StoreLayoutFamilyId;
  /** M4: per-template layout override carried in the template's
   * settings JSON (`layout` object). Wins over the family defaults
   * when present. Additive, never required. */
  layout?: StoreLayoutOverride;
};

export const THEME_PRESETS: ThemePreset[] = [
  { id: "daraz", name: "Daraz Orange", tagline: "Bold & trusted — the marketplace look", category: "General Ecommerce Store", primary: "#F85606", accent: "#FF6A00", secondary: "#111827", background: "#FFFFFF", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#F85606", "#FF6A00", "#FFFFFF"] },
  { id: "emerald", name: "Emerald", tagline: "Fresh & calm — grocery, organic, health", category: "Grocery Store", primary: "#059669", accent: "#10B981", secondary: "#111827", background: "#FFFFFF", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#059669", "#10B981", "#FFFFFF"] },
  { id: "pink", name: "Royal Pink", tagline: "Soft & premium — fashion, beauty, ladies", category: "Beauty & Cosmetics", primary: "#DB2777", accent: "#EC4899", secondary: "#111827", background: "#FFFFFF", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#DB2777", "#EC4899", "#FFFFFF"] },
  { id: "dark", name: "Dark Premium", tagline: "Luxury look — gadgets, watches, premium", category: "Electronics Store", primary: "#111827", accent: "#F59E0B", secondary: "#111827", background: "#111827", text: "#F9FAFB", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#111827", "#F59E0B", "#111827"] },
  { id: "fashion", name: "Blush Boutique", tagline: "Soft & stylish — fashion, clothing, ladies", category: "Fashion Store", primary: "#C2185B", accent: "#F06292", secondary: "#111827", background: "#FFF7F9", text: "#111827", fontFamily: "jakarta", headingFont: "jakarta", buttonStyle: "pill", borderRadius: 16, shadowStyle: "soft", swatch: ["#C2185B", "#F06292", "#FFF7F9"] },
  { id: "electronics", name: "Volt Tech", tagline: "Sharp & modern — gadgets, electronics, tech", category: "Electronics Store", primary: "#1D4ED8", accent: "#38BDF8", secondary: "#111827", background: "#F8FAFC", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#1D4ED8", "#38BDF8", "#F8FAFC"] },
  { id: "beauty", name: "Glow Studio", tagline: "Glow & glam — beauty, skincare, cosmetics", category: "Beauty & Cosmetics", primary: "#7C3AED", accent: "#F472B6", secondary: "#111827", background: "#FDF4FF", text: "#111827", fontFamily: "jakarta", headingFont: "jakarta", buttonStyle: "pill", borderRadius: 16, shadowStyle: "soft", swatch: ["#7C3AED", "#F472B6", "#FDF4FF"] },
  { id: "grocery", name: "Fresh Mart", tagline: "Fresh & everyday — grocery, food, daily needs", category: "Grocery Store", primary: "#15803D", accent: "#FACC15", secondary: "#111827", background: "#F0FDF4", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#15803D", "#FACC15", "#F0FDF4"] },
  { id: "furniture", name: "Timber Home", tagline: "Warm & homely — furniture, home decor", category: "Furniture Store", primary: "#92400E", accent: "#D97706", secondary: "#111827", background: "#FFFBEB", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 8, shadowStyle: "soft", swatch: ["#92400E", "#D97706", "#FFFBEB"] },
  { id: "jewellery", name: "Golden Luxe", tagline: "Rich & elegant — jewellery, gold, premium", category: "Jewellery Store", primary: "#111827", accent: "#D4AF37", secondary: "#111827", background: "#FFFBF0", text: "#111827", fontFamily: "jakarta", headingFont: "jakarta", buttonStyle: "pill", borderRadius: 16, shadowStyle: "strong", swatch: ["#111827", "#D4AF37", "#FFFBF0"] },
  { id: "general", name: "Sky Store", tagline: "Clean & friendly — general store, everything", category: "General Ecommerce Store", primary: "#0284C7", accent: "#38BDF8", secondary: "#111827", background: "#FFFFFF", text: "#111827", fontFamily: "default", headingFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft", swatch: ["#0284C7", "#38BDF8", "#FFFFFF"] },
  { id: "minimal", name: "Mono Minimal", tagline: "Quiet luxury — premium minimal, clean lines", category: "Premium Minimal Store", primary: "#111827", accent: "#6B7280", secondary: "#111827", background: "#FFFFFF", text: "#111827", fontFamily: "jakarta", headingFont: "jakarta", buttonStyle: "square", borderRadius: 8, shadowStyle: "none", swatch: ["#111827", "#6B7280", "#FFFFFF"] },
];



/** Known template slugs: the 12 seeded presets plus "custom"
 * (seller-tuned colours). parseStoreSettings whitelists themeId
 * against this set — an unknown/stale id falls back to "custom" so
 * it never renders as raw text. NOTE: a template added to the DB
 * later (admin/migration) has a slug this static set does not know,
 * so it would read back as "custom" until this list is extended —
 * its saved colours/fonts are still kept exactly as saved. */
export const KNOWN_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  ...THEME_PRESETS.map((t) => t.id),
  "custom",
]);




/* ------------------------------------------------------------------ */

/** The 5 layout families. Picked to fit the 12 seed templates:
 * marketplace (general stores), editorial (minimal / home),
 * boutique (fashion / beauty), dense-catalog (grocery / everyday),
 * showcase (dark / luxe). */
export type StoreLayoutFamilyId =
  | "marketplace"
  | "editorial"
  | "boutique"
  | "dense-catalog"
  | "showcase";

export type StoreLayoutHeader = "row" | "centered" | "compact";
export type StoreLayoutHero = "overlay" | "below" | "card" | "strip" | "panel";
export type StoreLayoutCardImageRatio =
  | "square"
  | "portrait-4-5"
  | "portrait-3-4"
  | "landscape-4-3";
export type StoreLayoutCardStyle = "bordered" | "borderless" | "compact";


/** Optional per-template / per-store layout override. Every field is
 * optional; only present, valid values are applied on top of the
 * family's definition. Stored as `layout` inside a template's
 * settings JSON or inside the vendor's theme_settings JSON. */
export type StoreLayoutOverride = {
  family?: StoreLayoutFamilyId;
  header?: StoreLayoutHeader;
  hero?: StoreLayoutHero;
  gridColsMobile?: 1 | 2 | 3;
  gridColsDesktop?: 2 | 3 | 4;
  cardImageRatio?: StoreLayoutCardImageRatio;
  cardStyle?: StoreLayoutCardStyle;
  sectionHeadingAlign?: "left" | "center";
  categoriesPosition?: "below-search" | "under-header";
};



export function isStoreLayoutFamilyId(value: unknown): value is StoreLayoutFamilyId {
  return (
    typeof value === "string" &&
    (value === "marketplace" ||
      value === "editorial" ||
      value === "boutique" ||
      value === "dense-catalog" ||
      value === "showcase")
  );
}

/** Coerce a raw `layout` value (template settings JSON or saved
 * theme_settings) into a StoreLayoutOverride. Only known keys with
 * valid values survive; anything else is dropped. Returns undefined
 * when the raw value holds nothing usable. Never throws. */
export function parseLayoutOverride(raw: unknown): StoreLayoutOverride | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: StoreLayoutOverride = {};
  if (isStoreLayoutFamilyId(r.family)) out.family = r.family;
  if (r.header === "row" || r.header === "centered" || r.header === "compact")
    out.header = r.header;
  if (
    r.hero === "overlay" ||
    r.hero === "below" ||
    r.hero === "card" ||
    r.hero === "strip" ||
    r.hero === "panel"
  )
    out.hero = r.hero;
  if (r.gridColsMobile === 1 || r.gridColsMobile === 2 || r.gridColsMobile === 3)
    out.gridColsMobile = r.gridColsMobile;
  if (
    r.gridColsDesktop === 2 ||
    r.gridColsDesktop === 3 ||
    r.gridColsDesktop === 4
  )
    out.gridColsDesktop = r.gridColsDesktop;
  if (
    r.cardImageRatio === "square" ||
    r.cardImageRatio === "portrait-4-5" ||
    r.cardImageRatio === "portrait-3-4" ||
    r.cardImageRatio === "landscape-4-3"
  )
    out.cardImageRatio = r.cardImageRatio;
  if (
    r.cardStyle === "bordered" ||
    r.cardStyle === "borderless" ||
    r.cardStyle === "compact"
  )
    out.cardStyle = r.cardStyle;
  if (r.sectionHeadingAlign === "left" || r.sectionHeadingAlign === "center")
    out.sectionHeadingAlign = r.sectionHeadingAlign;
  if (r.categoriesPosition === "below-search" || r.categoriesPosition === "under-header")
    out.categoriesPosition = r.categoriesPosition;
  return Object.keys(out).length > 0 ? out : undefined;
}








export const FONT_OPTIONS: Array<{ id: string; name: string; stack: string }> = [
  { id: "default", name: "Modern Sans (Default)", stack: "Inter, system-ui, sans-serif" },
  { id: "jakarta", name: "Plus Jakarta Sans", stack: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" },
  { id: "hind", name: "Hind Siliguri (Bengali-friendly)", stack: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif" },
];

/**
 * Storefront section registry (Advanced Store Builder). The 7 original
 * sections keep their current defaults (enabled/order) so existing
 * stores look unchanged; the 10 new sections all default to DISABLED
 * for the same reason. DEFAULT_SECTIONS is built from this registry —
 * existing 7 first in current order, then the 10 new ones.
 */
export type SectionDefinition = {
  id: string;
  label: string;
  kind: "products" | "content" | "custom";
  defaultTitle: string;
  defaultEnabled: boolean;
  description: string;
  productSource?: "featured" | "best" | "new" | "deals" | "trending";
};

export const SECTION_DEFINITIONS: SectionDefinition[] = [
  { id: "featured", label: "Featured Products", kind: "products", defaultTitle: "Featured Products", defaultEnabled: true, description: "Hand-picked products you marked as featured.", productSource: "featured" },
  { id: "best", label: "Best Sellers", kind: "products", defaultTitle: "Best Sellers", defaultEnabled: true, description: "Your best-selling products, most sold first.", productSource: "best" },
  { id: "new", label: "New Arrivals", kind: "products", defaultTitle: "New Arrivals", defaultEnabled: true, description: "Your newest products, latest first.", productSource: "new" },
  { id: "deals", label: "Flash Deals", kind: "products", defaultTitle: "Flash Deals — Today Only", defaultEnabled: true, description: "Discounted products, for a limited time.", productSource: "deals" },
  { id: "video", label: "Store Video", kind: "content", defaultTitle: "Watch Our Store", defaultEnabled: false, description: "Your store video, played on the storefront." },
  { id: "story", label: "Brand Story", kind: "content", defaultTitle: "Our Story", defaultEnabled: true, description: "Your brand story — who you are and why customers trust you." },
  { id: "reviews", label: "Customer Reviews", kind: "content", defaultTitle: "What Customers Say", defaultEnabled: true, description: "Reviews from your real customers." },
  { id: "categories", label: "Featured Categories", kind: "products", defaultTitle: "Featured Categories", defaultEnabled: false, description: "Category chips so customers can jump to a category." },
  { id: "trending", label: "Trending Products", kind: "products", defaultTitle: "Trending Products", defaultEnabled: false, description: "Products getting the most attention right now.", productSource: "trending" },
  { id: "collections", label: "Product Collections", kind: "products", defaultTitle: "Product Collections", defaultEnabled: false, description: "Curated collections of your products.", productSource: "featured" },
  { id: "promo-grid", label: "Promotional Grid", kind: "content", defaultTitle: "Promotional Grid", defaultEnabled: false, description: "A grid of promo tiles — offers, bundles and highlights." },
  { id: "image-banner", label: "Image Banner", kind: "content", defaultTitle: "Image Banner", defaultEnabled: false, description: "A full-width image banner with a heading and button." },
  { id: "promo-banner", label: "Promotional Banner", kind: "content", defaultTitle: "Promotional Banner", defaultEnabled: false, description: "A bold sale / offer banner with a call-to-action button." },
  { id: "newsletter", label: "Newsletter", kind: "content", defaultTitle: "Newsletter", defaultEnabled: false, description: "Let customers join your newsletter for offers and updates." },
  { id: "image-text", label: "Image with Text", kind: "content", defaultTitle: "Image with Text", defaultEnabled: false, description: "An image beside your own text — brand, offer or story." },
  { id: "custom-html", label: "Custom HTML Section", kind: "custom", defaultTitle: "Custom HTML Section", defaultEnabled: false, description: "Your own HTML block, for anything the built-in sections cannot do." },
  { id: "testimonials", label: "Customer Testimonials", kind: "content", defaultTitle: "Customer Testimonials", defaultEnabled: false, description: "Customer words and photos that build trust." },
];

export const DEFAULT_SECTIONS: StoreSectionItem[] = SECTION_DEFINITIONS.map((d) => ({
  id: d.id,
  label: d.label,
  enabled: d.defaultEnabled,
  title: d.defaultTitle,
}));

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  logoUrl: "",
  storeName: "",
  slogan: "Quality products at the best price in Bangladesh",
  about: "",
  announcementEnabled: false,
  announcementText: "",
  headerLayout: "classic",
  logoPosition: "left",
  navMenu: [],
  searchVisible: true,
  stickyHeader: false,
  accountLinkVisible: true,
  themeId: "daraz",
  primaryColor: "#F85606",
  accentColor: "#FF6A00",
  fontFamily: "default",
  banners: [
    { image: "", headline: "Welcome to My Store", subtext: "Quality products • Cash on delivery all over Bangladesh", buttonText: "Shop Now", buttonLink: "" },
  ],
  sections: DEFAULT_SECTIONS.map((s) => ({ ...s })),
  storeVideoUrl: "",
  gridCols: 2,
  // M7: imageRatio is intentionally absent here (see the field comment):
  // no explicit choice = the layout family's card ratio, which is
  // square (1:1) for the default marketplace family — the current
  // behaviour. productsPerPage 0 = show all, also the current behaviour.
  productsPerPage: 0,
  showFreeDeliveryBadge: true,
  showDiscountBadge: true,
  showRating: true,
  showSold: true,
  sortOrder: "featured",
  facebookUrl: "",
  tiktokUrl: "",
  youtubeUrl: "",
  inAppChatEnabled: true,
  showReturnPolicy: true,
  showDeliveryPolicy: true,
  showWarranty: true,
  showPaymentBadges: true,
  seoTitle: "",
  seoDescription: "",
  shareImage: "",
  mobileLogoUrl: "",
  faviconUrl: "",
  brandDescription: "",
  secondaryColor: "#111827",
  backgroundColor: "#FFFFFF",
  textColor: "#111827",
  headingFont: "default",
  buttonStyle: "rounded",
  borderRadius: 12,
  shadowStyle: "soft",
  customDomain: "",
  footerCopyright: "",
};

/** Coerce one saved section config: strings stay strings (numbers are
 * stringified, anything else becomes ""), limit is clamped 1–12,
 * align/spacing keep only their allowed values (invalid → default).
 * Returns undefined when the raw value holds nothing usable, so the
 * section simply has no config key. Never throws. */
function parseSectionConfig(raw: unknown): StoreSectionConfig | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const cfg: StoreSectionConfig = {};
  const strKeys = [
    "subheading",
    "image",
    "buttonText",
    "buttonLink",
    "background",
    "customHtml",
    "categoryId",
  ] as const;
  for (const k of strKeys) {
    if (r[k] !== undefined && r[k] !== null) cfg[k] = String(r[k]);
  }
  if (r.align === "left" || r.align === "center") cfg.align = r.align;
  else if (r.align !== undefined && r.align !== null) cfg.align = "left";
  if (r.spacing === "compact" || r.spacing === "normal" || r.spacing === "roomy") cfg.spacing = r.spacing;
  else if (r.spacing !== undefined && r.spacing !== null) cfg.spacing = "normal";
  if (r.limit !== undefined && r.limit !== null) {
    const n = Number(r.limit);
    if (Number.isFinite(n)) cfg.limit = Math.min(12, Math.max(1, Math.round(n)));
  }
  // M7: per-section sort — only the four known values are kept; an
  // unknown value parses to "no sort key" (= the section default).
  if (
    r.sort === "default" ||
    r.sort === "newest" ||
    r.sort === "price-low" ||
    r.sort === "price-high"
  ) {
    cfg.sort = r.sort;
  }
  return Object.keys(cfg).length > 0 ? cfg : undefined;
}

function clampBorderRadius(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 12;
  return Math.min(24, Math.max(0, Math.round(n)));
}

function validFontId(value: unknown): string {
  return typeof value === "string" && FONT_OPTIONS.some((f) => f.id === value)
    ? value
    : "default";
}


/** Merge saved JSON over the defaults so old or missing keys never break the UI. */
export function parseStoreSettings(raw: unknown): StoreSettings {
  const base = JSON.parse(JSON.stringify(DEFAULT_STORE_SETTINGS)) as StoreSettings;
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<StoreSettings> & Record<string, unknown>;
  const merged: StoreSettings = { ...base, ...r };
  // New brand fields: coerce to strings (never trust raw JSON types),
  // then validate the shaped values.
  const newStrKeys = [
    "mobileLogoUrl",
    "faviconUrl",
    "brandDescription",
    "secondaryColor",
    "backgroundColor",
    "textColor",
    "customDomain",
    "footerCopyright",
  ] as const;
  for (const k of newStrKeys) {
    const v = (r as Record<string, unknown>)[k];
    merged[k] = v === undefined || v === null ? base[k] : String(v);
  }
  merged.borderRadius = clampBorderRadius(r.borderRadius);
  merged.buttonStyle =
    r.buttonStyle === "rounded" || r.buttonStyle === "pill" || r.buttonStyle === "square"
      ? r.buttonStyle
      : "rounded";
  merged.shadowStyle =
    r.shadowStyle === "none" || r.shadowStyle === "soft" || r.shadowStyle === "strong"
      ? r.shadowStyle
      : "soft";
  merged.headingFont = validFontId(r.headingFont);
  merged.fontFamily = validFontId(r.fontFamily);
  // M2 (Store Builder V2): themeId whitelist. A saved themeId must be
  // a known template slug ("custom" = seller-tuned colours). An
  // unknown or stale id (e.g. a retired template) falls back to
  // "custom" so it never renders as raw text in the UI — and every
  // saved colour/font is kept exactly as saved, never reset. A
  // missing themeId keeps the default ("daraz"), it is NOT "custom".
  merged.themeId =
    r.themeId === undefined || r.themeId === null
      ? base.themeId
      : typeof r.themeId === "string" && KNOWN_TEMPLATE_IDS.has(r.themeId)
        ? r.themeId
        : "custom";
  // M4 (Store Builder V2): layout override, additive only. A saved
  // `layout` object is coerced field by field (invalid values are
  // dropped, never reset); a missing/invalid value means "no
  // override" — the family resolves from themeId instead. Never
  // renames or removes any other key.
  merged.layout = parseLayoutOverride(r.layout);
  // An explicitly saved empty banners array stays empty (the vendor
  // deleted every banner) instead of silently restoring the default.
  if (Array.isArray(r.banners)) {
    merged.banners = r.banners.slice(0, 5).map((b) => ({
      image: String((b as BannerSlide | null)?.image ?? ""),
      headline: String((b as BannerSlide | null)?.headline ?? ""),
      subtext: String((b as BannerSlide | null)?.subtext ?? ""),
      buttonText: String((b as BannerSlide | null)?.buttonText ?? ""),
      buttonLink: String((b as BannerSlide | null)?.buttonLink ?? ""),
    }));
  }
  if (Array.isArray(r.sections) && r.sections.length > 0) {
    // Preserve EVERY saved section (not just registry ids): saved
    // sections first, in the order they were saved, deduplicated by
    // id, then any registry sections missing from the saved array
    // appended in registry order. (Previously this rebuilt sections
    // in DEFAULT_SECTIONS order and silently dropped unknown ids and
    // the saved order.)
    const ordered: StoreSectionItem[] = [];
    for (const saved of r.sections) {
      if (!saved || typeof saved !== "object") continue;
      const s = saved as Partial<StoreSectionItem> & Record<string, unknown>;
      const id = typeof s.id === "string" ? s.id.trim() : String(s.id ?? "").trim();
      if (!id) continue;
      if (ordered.some((o) => o.id === id)) continue;
      const reg = SECTION_DEFINITIONS.find((d) => d.id === id);
      const label =
        typeof s.label === "string" && s.label.trim() !== ""
          ? s.label
          : reg?.label ?? id;
      const title =
        typeof s.title === "string" && s.title.trim() !== ""
          ? s.title
          : reg?.defaultTitle ?? label;
      const item: StoreSectionItem = {
        id,
        label,
        enabled: s.enabled !== false,
        title,
      };
      const config = parseSectionConfig(s.config);
      if (config) item.config = config;
      ordered.push(item);
    }
    for (const d of SECTION_DEFINITIONS) {
      if (!ordered.some((o) => o.id === d.id)) {
        ordered.push({ id: d.id, label: d.label, enabled: d.defaultEnabled, title: d.defaultTitle });
      }
    }
    merged.sections = ordered;
  }
  // M6 (Store Builder V2): header & navigation settings, additive
  // only. Invalid values fall back to the defaults above — never
  // reset, never throw. A saved navMenu keeps only rows with a
  // non-empty label and a safe href (http(s)://, /… or #…), capped
  // at 10 links; an empty/invalid menu parses to [] = auto menu.
  merged.headerLayout =
    r.headerLayout === "centered" || r.headerLayout === "compact"
      ? r.headerLayout
      : "classic";
  merged.logoPosition = r.logoPosition === "center" ? "center" : "left";
  merged.searchVisible =
    typeof r.searchVisible === "boolean" ? r.searchVisible : base.searchVisible;
  merged.stickyHeader =
    typeof r.stickyHeader === "boolean" ? r.stickyHeader : base.stickyHeader;
  merged.accountLinkVisible =
    typeof r.accountLinkVisible === "boolean"
      ? r.accountLinkVisible
      : base.accountLinkVisible;
  merged.navMenu = Array.isArray(r.navMenu)
    ? (r.navMenu as unknown[])
        .slice(0, 10)
        .map((item) => {
          const it = (item ?? {}) as Record<string, unknown>;
          return {
            label: typeof it.label === "string" ? it.label.trim() : "",
            href: typeof it.href === "string" ? it.href.trim() : "",
          };
        })
        .filter((item) => item.label !== "" && isSafeNavHref(item.href))
    : [];
  if (merged.gridCols !== 2 && merged.gridCols !== 3) merged.gridCols = 2;
  // M7 (Store Builder V2): product display settings, additive only.
  // imageRatio: only a saved, valid explicit choice is kept. Absent
  // or invalid = no explicit choice — the universal storefront's
  // fixed card ratio applies at render time, never a reset.
  merged.imageRatio =
    r.imageRatio === "1:1" || r.imageRatio === "4:3" || r.imageRatio === "16:9"
      ? r.imageRatio
      : undefined;
  // productsPerPage: only 12 / 24 / 48 paginate; anything else
  // (including a missing value) means show-all, the current behaviour.
  merged.productsPerPage =
    r.productsPerPage === 12 || r.productsPerPage === 24 || r.productsPerPage === 48
      ? r.productsPerPage
      : 0;
  return merged;
}

/** M6: a nav-menu href is only rendered as a real link when it is a
 * safe URL — absolute http(s)://, site-relative /… or an anchor #….
 * Anything else (including javascript:) renders as plain text. */
export function isSafeNavHref(href: string): boolean {
  const h = (href ?? "").trim();
  return (
    h.startsWith("http://") || h.startsWith("https://") || h.startsWith("/") || h.startsWith("#")
  );
}


/* ------------------------------------------------------------------ */
/* Product Landing Page Builder (Module 2 — Types)                     */
/*                                                                     */
/* Additive only: nothing above this block is touched, and no          */
/* existing export changes behaviour. The landing-page builder         */
/* customises the existing /{store_slug}/{product_slug} page — it      */
/* never replaces it and never changes a product's data.               */
/* ------------------------------------------------------------------ */

/** One landing-page template preset. The design fields mirror the
 * store theme fields (primaryColor/accentColor/backgroundColor/
 * textColor/headingFont/buttonStyle/borderRadius/shadowStyle) so the
 * public renderer can apply a template the same way the storefront
 * applies a theme. `bodyFont` is the body-text font id (same ids as
 * FONT_OPTIONS: "default" | "jakarta" | "hind"). */
export type LpTemplate = {
  id: string;
  name: string;
  tagline: string;
  category: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  buttonStyle: "rounded" | "pill" | "square";
  borderRadius: number;
  shadowStyle: "none" | "soft" | "strong";
};

export const LP_TEMPLATES: LpTemplate[] = [
  { id: "premium-sales", name: "Premium Sales", tagline: "Bold & persuasive — built to sell", category: "Premium Sales", description: "A bold, high-energy sales page in the Love Bazar brand orange, with a strong hero and a clear Order Now call to action.", primaryColor: "#F85606", accentColor: "#FF6A00", backgroundColor: "#FFFFFF", textColor: "#111827", headingFont: "default", bodyFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft" },
  { id: "minimal", name: "Minimal", tagline: "Quiet & clean — the product speaks for itself", category: "Minimal", description: "A near-monochrome, distraction-free page with generous white space — the product photo does the selling.", primaryColor: "#111827", accentColor: "#6B7280", backgroundColor: "#FFFFFF", textColor: "#111827", headingFont: "jakarta", bodyFont: "jakarta", buttonStyle: "square", borderRadius: 8, shadowStyle: "none" },
  { id: "fashion", name: "Fashion Product", tagline: "Warm & stylish — clothing, shoes, accessories", category: "Fashion Product", description: "A warm rose-and-cream page for fashion products, with soft pill buttons and an elegant feel.", primaryColor: "#C2185B", accentColor: "#F06292", backgroundColor: "#FFF7F9", textColor: "#2B1A20", headingFont: "jakarta", bodyFont: "jakarta", buttonStyle: "pill", borderRadius: 16, shadowStyle: "soft" },
  { id: "electronics", name: "Electronics Product", tagline: "Sharp & modern — gadgets, phones, tech", category: "Electronics Product", description: "A dark-navy and electric-blue page for electronics, with a sharp, technical feel.", primaryColor: "#0A1B3D", accentColor: "#2563EB", backgroundColor: "#F8FAFC", textColor: "#0F172A", headingFont: "default", bodyFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft" },
  { id: "beauty", name: "Beauty Product", tagline: "Soft & glowing — skincare, cosmetics, care", category: "Beauty Product", description: "A soft pink page for beauty products, with gentle pill buttons and a fresh, glowing feel.", primaryColor: "#DB2777", accentColor: "#F472B6", backgroundColor: "#FDF2F8", textColor: "#111827", headingFont: "jakarta", bodyFont: "jakarta", buttonStyle: "pill", borderRadius: 16, shadowStyle: "soft" },
  { id: "furniture", name: "Furniture Product", tagline: "Warm & homely — furniture, home decor", category: "Furniture Product", description: "A warm wood-brown and cream page for furniture and home decor, with a calm, homely feel.", primaryColor: "#92400E", accentColor: "#D97706", backgroundColor: "#FFFBEB", textColor: "#292524", headingFont: "default", bodyFont: "default", buttonStyle: "rounded", borderRadius: 8, shadowStyle: "soft" },
  { id: "jewellery", name: "Jewellery Product", tagline: "Rich & elegant — gold, jewellery, premium", category: "Jewellery Product", description: "A gold-on-black luxury page for jewellery and premium products, with strong shadows and pill buttons.", primaryColor: "#111827", accentColor: "#D4AF37", backgroundColor: "#FFFBF0", textColor: "#111827", headingFont: "jakarta", bodyFont: "jakarta", buttonStyle: "pill", borderRadius: 16, shadowStyle: "strong" },
  { id: "high-converting", name: "High-Converting Product", tagline: "Maximum contrast — every section pushes the order", category: "High-Converting Product", description: "A high-contrast green-and-white page tuned for conversion, with bold buttons and trust signals at every step.", primaryColor: "#15803D", accentColor: "#16A34A", backgroundColor: "#FFFFFF", textColor: "#111827", headingFont: "default", bodyFont: "default", buttonStyle: "rounded", borderRadius: 12, shadowStyle: "soft" },
];

export type LpTemplateId = (typeof LP_TEMPLATES)[number]["id"];

/** Look up a template by id. Unknown ids fall back to the
 * 'premium-sales' preset — never throws, never returns undefined. */
export function getLpTemplate(id: string): LpTemplate {
  return LP_TEMPLATES.find((t) => t.id === id) ?? LP_TEMPLATES[0];
}

/**
 * Landing-page section registry (prompt Part 5). 19 sections.
 * Default-enabled sections make a fresh auto-generated page look
 * complete without the seller configuring anything; the 5
 * default-disabled sections (video, comparison, discount-banner,
 * promotional, faq) are opt-in because they need extra content from
 * the seller. LP_DEFAULT_SECTIONS is built from this registry.
 */
export type LpSectionDefinition = {
  id: string;
  label: string;
  kind: "product" | "content" | "custom";
  defaultTitle: string;
  defaultEnabled: boolean;
  description: string;
};

export const LP_SECTION_DEFINITIONS: LpSectionDefinition[] = [
  { id: "hero", label: "Hero Section", kind: "content", defaultTitle: "Hero Section", defaultEnabled: true, description: "The top of the page — product headline, key promise and Order Now button." },
  { id: "gallery", label: "Product Gallery", kind: "product", defaultTitle: "Product Gallery", defaultEnabled: true, description: "The product photos, shown large so customers can see every detail." },
  { id: "introduction", label: "Product Introduction", kind: "content", defaultTitle: "Product Introduction", defaultEnabled: true, description: "A short introduction to the product — what it is and who it is for." },
  { id: "features", label: "Key Features", kind: "content", defaultTitle: "Key Features", defaultEnabled: true, description: "The product's main features, as a clear list." },
  { id: "benefits", label: "Benefits", kind: "content", defaultTitle: "Benefits", defaultEnabled: true, description: "What the customer gains — the reasons to buy, not just the specs." },
  { id: "specifications", label: "Specifications", kind: "product", defaultTitle: "Specifications", defaultEnabled: true, description: "The product's specification rows, taken from the product itself." },
  { id: "video", label: "Product Video", kind: "content", defaultTitle: "Product Video", defaultEnabled: false, description: "The product video, played on the page. Needs a video uploaded on the product." },
  { id: "comparison", label: "Comparison Table", kind: "content", defaultTitle: "Comparison Table", defaultEnabled: false, description: "A side-by-side comparison with other products. Needs the seller's comparison rows." },
  { id: "pricing", label: "Pricing & Offer", kind: "product", defaultTitle: "Pricing & Offer", defaultEnabled: true, description: "The price, offer price and any discount, taken from the product itself." },
  { id: "discount-banner", label: "Discount Banner", kind: "content", defaultTitle: "Discount Banner", defaultEnabled: false, description: "A bold discount / limited-offer banner. Needs the seller's offer text." },
  { id: "promotional", label: "Promotional Offer", kind: "content", defaultTitle: "Promotional Offer", defaultEnabled: false, description: "A promotional offer block — bundle, gift or special deal. Needs the seller's offer text." },
  { id: "reviews", label: "Customer Reviews", kind: "content", defaultTitle: "Customer Reviews", defaultEnabled: true, description: "Reviews from real customers of this product." },
  { id: "faq", label: "Frequently Asked Questions", kind: "content", defaultTitle: "Frequently Asked Questions", defaultEnabled: false, description: "Answers to common questions. Needs the seller's questions and answers." },
  { id: "shipping", label: "Shipping Information", kind: "content", defaultTitle: "Shipping Information", defaultEnabled: true, description: "Delivery charges and delivery info, taken from the product itself." },
  { id: "return-policy", label: "Return Policy", kind: "content", defaultTitle: "Return Policy", defaultEnabled: true, description: "The return policy for this product." },
  { id: "trust-badges", label: "Trust Badges", kind: "content", defaultTitle: "Trust Badges", defaultEnabled: true, description: "Trust signals — cash on delivery, genuine product, fast delivery." },
  { id: "cta", label: "Call to Action", kind: "content", defaultTitle: "Call to Action", defaultEnabled: true, description: "A final Order Now call to action before the customer leaves the page." },
  { id: "related", label: "Related Products", kind: "product", defaultTitle: "Related Products", defaultEnabled: true, description: "Other products from the same store the customer may also like." },
  { id: "footer", label: "Footer", kind: "custom", defaultTitle: "Footer", defaultEnabled: true, description: "The page footer — store name, contact and copyright." },
];

/** Optional per-section configuration for a landing-page section.
 * Mirrors StoreSectionConfig, plus heading/body for marketing copy
 * (the store sections have no free-form copy fields of their own).
 * Values are coerced on parse — never trust raw JSON types. */
export type LpSectionConfig = {
  subheading?: string;
  image?: string;
  buttonText?: string;
  buttonLink?: string;
  background?: string;
  align?: "left" | "center";
  spacing?: "compact" | "normal" | "roomy";
  customHtml?: string;
  heading?: string;
  body?: string;
  limit?: number;
};

export type LpSectionItem = {
  id: string;
  kind: string;
  title: string;
  enabled: boolean;
  config?: LpSectionConfig;
};

/** One row of product_landing_pages (migration 0013). sections_draft
 * is the design being edited; sections_published is what the public
 * product page renders. Draft never goes live by itself. */
export type LpPage = {
  id: string;
  vendor_id: string;
  product_id: string;
  slug: string;
  template: string;
  status: "draft" | "published";
  is_primary: boolean;
  sections_draft: LpSectionItem[];
  sections_published: LpSectionItem[];
  seo_title: string | null;
  seo_description: string | null;
  og_image: string | null;
  created_at: string;
  updated_at: string;
};

/** One saved snapshot of a landing page's design
 * (landing_page_versions, migration 0013). Restoring one goes to
 * DRAFT, never straight to live. */
export type LpVersion = {
  id: string;
  landing_page_id: string;
  vendor_id: string;
  version_no: number;
  sections: LpSectionItem[];
  label: string;
  created_at: string;
};

export const LP_DEFAULT_SECTIONS: LpSectionItem[] = LP_SECTION_DEFINITIONS.map((d) => ({
  id: d.id,
  kind: d.kind,
  title: d.defaultTitle,
  enabled: d.defaultEnabled,
  config: {},
}));

/** Fresh copies of LP_DEFAULT_SECTIONS, so callers can edit the
 * returned array without mutating the shared default. */
function freshLpDefaultSections(): LpSectionItem[] {
  return LP_DEFAULT_SECTIONS.map((s) => ({ ...s, config: { ...s.config } }));
}

/** Coerce one saved landing-page section config, in the style of
 * parseSectionConfig: strings stay strings (numbers are stringified,
 * anything else becomes ""), limit is clamped 1–12, align/spacing
 * keep only their allowed values (invalid → default). Returns
 * undefined when the raw value holds nothing usable, so the section
 * simply has no config key. Never throws. */
function parseLpSectionConfig(raw: unknown): LpSectionConfig | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const cfg: LpSectionConfig = {};
  const strKeys = [
    "subheading",
    "image",
    "buttonText",
    "buttonLink",
    "background",
    "customHtml",
    "heading",
    "body",
  ] as const;
  for (const k of strKeys) {
    if (r[k] !== undefined && r[k] !== null) cfg[k] = String(r[k]);
  }
  if (r.align === "left" || r.align === "center") cfg.align = r.align;
  else if (r.align !== undefined && r.align !== null) cfg.align = "left";
  if (r.spacing === "compact" || r.spacing === "normal" || r.spacing === "roomy") cfg.spacing = r.spacing;
  else if (r.spacing !== undefined && r.spacing !== null) cfg.spacing = "normal";
  if (r.limit !== undefined && r.limit !== null) {
    const n = Number(r.limit);
    if (Number.isFinite(n)) cfg.limit = Math.min(12, Math.max(1, Math.round(n)));
  }
  return Object.keys(cfg).length > 0 ? cfg : undefined;
}

/** Tolerant landing-page sections parser, in the style of
 * parseStoreSettings: non-array input returns the defaults; saved
 * sections keep their order and unknown ids are preserved; any
 * registry section missing from the saved array is appended
 * (enabled=false, so a newly added section never appears live by
 * surprise); ids are deduplicated. Never throws. */
export function parseLpSections(value: unknown): LpSectionItem[] {
  try {
    if (!Array.isArray(value)) return freshLpDefaultSections();
    const ordered: LpSectionItem[] = [];
    for (const saved of value) {
      if (!saved || typeof saved !== "object") continue;
      const s = saved as Partial<LpSectionItem> & Record<string, unknown>;
      const id = typeof s.id === "string" ? s.id.trim() : String(s.id ?? "").trim();
      if (!id) continue;
      if (ordered.some((o) => o.id === id)) continue;
      const reg = LP_SECTION_DEFINITIONS.find((d) => d.id === id);
      const title =
        typeof s.title === "string" && s.title.trim() !== ""
          ? s.title
          : reg?.defaultTitle ?? id;
      const item: LpSectionItem = {
        id,
        kind: typeof s.kind === "string" && s.kind.trim() !== "" ? s.kind : reg?.kind ?? "content",
        title,
        enabled: s.enabled !== false,
      };
      const config = parseLpSectionConfig(s.config);
      if (config) item.config = config;
      ordered.push(item);
    }
    for (const d of LP_SECTION_DEFINITIONS) {
      if (!ordered.some((o) => o.id === d.id)) {
        ordered.push({ id: d.id, kind: d.kind, title: d.defaultTitle, enabled: false, config: {} });
      }
    }
    return ordered;
  } catch {
    return freshLpDefaultSections();
  }
}

/** Default section set for a template. In this build every template
 * starts from the same section set — template differences live in
 * the design fields (colours, fonts, radius), not in which sections
 * a page has. A template never changes saved custom sections. */
export function defaultLpSectionsForTemplate(_templateId: string): LpSectionItem[] {
  return freshLpDefaultSections();
}

/** "Landing Page Settings" section of the Add Product form
 * (Module 3): whether the product gets a landing page at all, which
 * template it starts from, whether it is auto-generated on save,
 * and whether it is published right after creation. */
export type LpFormSettings = {
  enabled: boolean;
  template: string;
  autoGenerate: boolean;
  publishAfterCreate: boolean;
};

export const DEFAULT_LP_FORM_SETTINGS: LpFormSettings = {
  enabled: false,
  template: "premium-sales",
  autoGenerate: true,
  publishAfterCreate: false,
};
