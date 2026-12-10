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
  credit_balance: number;
  fb_pixel_id: string | null;
  fb_capi_token: string | null;
  tiktok_pixel_id: string | null;
  theme_settings: unknown;
  is_active: boolean;
};

export type ProductVariant = { size: string; color: string; stock: number };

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
  sold_count: number;
  category_id?: string | null;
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
  trx_id: string | null;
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

export type StoreSectionItem = {
  id: string;
  label: string;
  enabled: boolean;
  title: string;
};

export type StoreSettings = {
  logoUrl: string;
  storeName: string;
  slogan: string;
  about: string;
  announcementEnabled: boolean;
  announcementText: string;
  themeId: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  banners: BannerSlide[];
  sections: StoreSectionItem[];
  /** Optional video file URL for the Store Video section (empty = no video). */
  storeVideoUrl: string;
  gridCols: number;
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
};

export const THEME_PRESETS: Array<{
  id: string;
  name: string;
  tagline: string;
  primary: string;
  accent: string;
  swatch: string[];
}> = [
  { id: "daraz", name: "Daraz Orange", tagline: "Bold & trusted — the marketplace look", primary: "#F85606", accent: "#FF6A00", swatch: ["#F85606", "#FF6A00", "#FFF1E6"] },
  { id: "emerald", name: "Emerald", tagline: "Fresh & calm — grocery, organic, health", primary: "#059669", accent: "#10B981", swatch: ["#059669", "#10B981", "#ECFDF5"] },
  { id: "pink", name: "Royal Pink", tagline: "Soft & premium — fashion, beauty, ladies", primary: "#DB2777", accent: "#EC4899", swatch: ["#DB2777", "#EC4899", "#FDF2F8"] },
  { id: "dark", name: "Dark Premium", tagline: "Luxury look — gadgets, watches, premium", primary: "#111827", accent: "#F59E0B", swatch: ["#111827", "#F59E0B", "#F3F4F6"] },
];

export const FONT_OPTIONS: Array<{ id: string; name: string; stack: string }> = [
  { id: "default", name: "Modern Sans (Default)", stack: "Inter, system-ui, sans-serif" },
  { id: "jakarta", name: "Plus Jakarta Sans", stack: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" },
  { id: "hind", name: "Hind Siliguri (Bengali-friendly)", stack: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif" },
];

export const DEFAULT_SECTIONS: StoreSectionItem[] = [
  { id: "featured", label: "Featured Products", enabled: true, title: "Featured Products" },
  { id: "best", label: "Best Sellers", enabled: true, title: "Best Sellers" },
  { id: "new", label: "New Arrivals", enabled: true, title: "New Arrivals" },
  { id: "deals", label: "Flash Deals", enabled: true, title: "Flash Deals — Today Only" },
  { id: "video", label: "Store Video", enabled: false, title: "Watch Our Store" },
  { id: "story", label: "Brand Story", enabled: true, title: "Our Story" },
  { id: "reviews", label: "Customer Reviews", enabled: true, title: "What Customers Say" },
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  logoUrl: "",
  storeName: "",
  slogan: "Quality products at the best price in Bangladesh",
  about: "",
  announcementEnabled: false,
  announcementText: "",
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
};

/** Merge saved JSON over the defaults so old or missing keys never break the UI. */
export function parseStoreSettings(raw: unknown): StoreSettings {
  const base = JSON.parse(JSON.stringify(DEFAULT_STORE_SETTINGS)) as StoreSettings;
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<StoreSettings>;
  const merged: StoreSettings = { ...base, ...r };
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
    // Preserve the vendor's SAVED section order: saved sections first,
    // in the order they were saved, then any default sections missing
    // from the saved array appended in default order. (Previously this
    // rebuilt sections in DEFAULT_SECTIONS order and silently dropped
    // the saved order.)
    const ordered: StoreSectionItem[] = [];
    for (const saved of r.sections) {
      const d = DEFAULT_SECTIONS.find((x) => x.id === (saved as StoreSectionItem | null)?.id);
      if (!d) continue;
      if (ordered.some((o) => o.id === d.id)) continue;
      ordered.push({
        id: d.id,
        label: d.label,
        enabled: (saved as StoreSectionItem).enabled !== false,
        title: String((saved as StoreSectionItem).title ?? d.title),
      });
    }
    for (const d of DEFAULT_SECTIONS) {
      if (!ordered.some((o) => o.id === d.id)) ordered.push({ ...d });
    }
    merged.sections = ordered;
  }
  if (merged.gridCols !== 2 && merged.gridCols !== 3) merged.gridCols = 2;
  return merged;
}
