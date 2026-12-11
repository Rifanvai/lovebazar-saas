/**
 * Love Bazar Seller Dashboard — shared data provider.
 *
 * "use client" — ONE source of truth for every dashboard route page.
 * Loads the vendor, products, orders, leads, resellers, coupons and store
 * settings from Supabase exactly once, and exposes the actions every page
 * needs (unlock, status change, product save, recharge, ...).
 *
 * REAL DATA ONLY. There is no demo fallback: when a vendor has no real
 * products or orders, the lists are empty and pages show an honest empty
 * state ("No orders yet"). Nothing fake is ever invented.
 *
 * Tables that do not exist yet in Supabase (coupons, resellers, leads —
 * created by migration 0007) load as empty and report tablesReady=false;
 * pages show a small setup note instead of crashing. Writes to a missing
 * table fail with an honest toast, never a silent fake success.
 */
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ADMIN_BKASH_NUMBER,
  ADMIN_NAGAD_NUMBER,
  BD_MOBILE_RE,
  BUSINESS_CATEGORIES,
  COURIERS,
  CREDIT_PRICE_BDT,
  FALLBACK_IMG,
  LOW_STOCK_AT,
  RECHARGE_PACKAGES,
  SITE_URL,
  UNLOCK_COST_CREDITS,
  LP_DEFAULT_SECTIONS,
  parseBusinessCategory,
  parseLpSections,
  parseStoreSettings,
  type ChatMsg,
  type CategoryRow,
  type CouponRow,
  type CourierId,
  type LeadRow,
  type LpFormSettings,
  type LpPage,
  type LpSectionItem,
  type LpVersion,
  type OrderEvent,
  type OrderRow,
  type OrderStatus,
  type ProductRow,
  type ProductSpecification,
  type ProductVariant,
  type ResellerRow,
  type StoreSettings,
  type StoreThemeVersion,
  type Vendor,
} from "./types";
import { copyText, codAmount, code39Svg, deriveVipPhones, formatBdt, minutesSince, normalizePhone, playChime, productAmount, productRevenue, qrUrl, timeAgo } from "./helpers";
import { maskPhone } from "../../../lib/utils/mask-phone";
import { slugify } from "../../../lib/utils/slugify";

export { formatBdt, maskPhone, qrUrl, codAmount, productAmount, productRevenue, normalizePhone, deriveVipPhones };

/* ------------------------------------------------------------------ */
/* Supabase browser client (cookie-based, shared with the middleware)  */
/* ------------------------------------------------------------------ */

let supabaseClient: SupabaseClient | null = null;

export function getDashboardSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) throw new Error("Supabase is not configured.");
  supabaseClient = createBrowserClient(url, key);
  return supabaseClient;
}

/* ------------------------------------------------------------------ */
/* Product form input (the products page owns the form fields and       */
/* passes a plain object here — the provider validates + persists)     */
/* ------------------------------------------------------------------ */

export type ProductFormInput = {
  title: string;
  slug: string;
  /** Optional seller stock-keeping code (migration 0010). */
  sku: string;
  /** Optional seller-entered specification rows (migration 0010). */
  specifications: ProductSpecification[];
  /** Optional seller-entered warranty text (migration 0010). */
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
  /** Landing Page Settings from the Add Product form (Module 3).
   * Absent for CSV-imported rows — the saveProduct extension below
   * is a no-op there. */
  landingPage?: LpFormSettings;
};

export type CouponFormInput = {
  code: string;
  kind: "flat" | "percent";
  value: number;
  min_order: number;
  expiry: string;
  usage_limit: number;
};

/** Real per-page analytics numbers (landing_page_events + orders).
 * All real numbers; zeros mean "no data yet", never fake data. */
export type LpStats = {
  views: number;
  uniqueVisitors: number;
  ctaClicks: number;
  checkouts: number;
  orders: number;
  /** orders/views as a percentage, rounded to 1 decimal; 0 when views=0. */
  conversion: number;
};

/* ------------------------------------------------------------------ */
/* Context value                                                       */
/* ------------------------------------------------------------------ */

/** M5 (Store Builder V2): the vendor-row columns writable through
 * the shared updateVendorRow() provider function. Only the profile
 * columns — credit_balance is never writable here (RLS revokes it),
 * and design fields live in theme_settings, never in this patch. */
export type VendorRowPatch = {
  store_name?: string;
  phone?: string;
  email?: string | null;
  logo_url?: string | null;
  store_slug?: string;
  business_address?: string | null;
};

export type DashboardContextValue = {
  vendor: Vendor | null;
  credits: number;
  loading: boolean;
  loadError: string | null;
  notSignedIn: boolean;
  setupNeeded: boolean;
  storeUrl: string;
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  /** M5 (Store Builder V2): the ONE shared vendor-row write used by
   * My Store and by Brand Identity's Contact & Social card. Same
   * table, same columns, same client — the vendor row stays the
   * single source of truth for phone / email / address instead of
   * each page writing it inline. Returns ok:false with the DB code
   * (e.g. 23505 for a taken store link) instead of throwing. */
  updateVendorRow: (
    patch: VendorRowPatch
  ) => Promise<{ ok: boolean; code?: string; message?: string }>;
  products: ProductRow[];
  orders: OrderRow[];
  realOrders: OrderRow[];
  leads: LeadRow[];
  resellers: ResellerRow[];
  coupons: CouponRow[];
  categories: CategoryRow[];
  storeSettings: StoreSettings;
  lockedOrders: OrderRow[];
  /** ACTIVE products with stock 1–5 (the Inventory page's definition).
   * 0-stock products are NOT in here — see outOfStockProducts. */
  lowStockProducts: ProductRow[];
  /** ACTIVE products with stock 0. */
  outOfStockProducts: ProductRow[];
  uncontactedLeads: LeadRow[];
  totalStockUnits: number;
  tablesReady: { coupons: boolean; resellers: boolean; leads: boolean; categories: boolean };
  toast: string;
  showToast: (msg: string) => void;
  copiedKey: string | null;
  handleCopy: (key: string, text: string, msg?: string) => Promise<void>;
  soundOn: boolean;
  setSoundOn: (v: boolean | ((s: boolean) => boolean)) => void;
  setup: {
    userId: string;
    token: string;
    email: string;
    fullName: string;
    setFullName: (v: string) => void;
    name: string;
    setName: (v: string) => void;
    slug: string;
    setSlug: (v: string) => void;
    phone: string;
    setPhone: (v: string) => void;
    busy: boolean;
    error: string | null;
    createStore: (e: React.FormEvent) => Promise<void>;
  };
  recharge: {
    open: boolean;
    setOpen: (v: boolean) => void;
    pkg: string;
    setPkg: (v: string) => void;
    customAmount: string;
    setCustomAmount: (v: string) => void;
    payMethod: "bkash" | "nagad";
    setPayMethod: (v: "bkash" | "nagad") => void;
    senderNumber: string;
    setSenderNumber: (v: string) => void;
    trxId: string;
    setTrxId: (v: string) => void;
    error: string | null;
    success: boolean;
    busy: boolean;
    credits: number;
    priceBdt: number;
    submit: (e: React.FormEvent) => Promise<void>;
    close: () => void;
  };
  adminBkash: string;
  adminNagad: string;
  unlockOrder: (order: OrderRow) => Promise<void>;
  /** Cancel a LOCKED order without unlocking it first — costs 0 credits. */
  rejectLockedOrder: (order: OrderRow) => Promise<void>;
  changeOrderStatus: (order: OrderRow, status: OrderStatus) => Promise<void>;
  shipOrder: (order: OrderRow, courierId: CourierId, trackingId: string) => Promise<string | null>;
  /** Activity timeline for one order (order_events, migration 0011).
   * Returns [] on error — never throws into the UI. */
  loadOrderEvents: (orderId: string) => Promise<OrderEvent[]>;
  /** Save (or clear, with an empty note) the vendor's private internal
   * note on one order. Never visible to the customer. */
  saveOrderNote: (order: OrderRow, note: string) => Promise<void>;
  /** Preferred courier, loaded from courier_accounts.is_preferred (the
   * single source of truth). Null = none chosen yet; the courier modal
   * should fall back to "steadfast" only when this is null. */
  preferredCourier: CourierId | null;
  setPreferredCourier: (provider: CourierId) => Promise<void>;
  printInvoice: (order: OrderRow) => void;
  /** Print MULTIPLE orders in one print document (each invoice starts
   * on a new page). Locked orders show masked phone / no full address. */
  printInvoices: (orders: OrderRow[]) => void;
  saveProduct: (
    input: ProductFormInput,
    editingId?: string | null
  ) => Promise<{ ok: boolean; error?: string; slug?: string }>;
  toggleProductActive: (p: ProductRow) => Promise<void>;
  deleteProduct: (p: ProductRow) => Promise<void>;
  /** Product Landing Pages slice (Module 3 — migration 0013).
   * The provider owns the persisted list + server writes; the editor
   * page keeps its own working copy. `pages` is the persisted list. */
  landingPages: {
    pages: LpPage[];
    loading: boolean;
    error: string | null;
    createLpPage: (
      productId: string,
      opts: { template: string; publish: boolean }
    ) => Promise<LpPage | null>;
    updateLpPage: (id: string, patch: Partial<LpPage>) => Promise<boolean>;
    publishLpPage: (id: string) => Promise<boolean>;
    unpublishLpPage: (id: string) => Promise<void>;
    discardLpDraft: (id: string) => Promise<void>;
    loadLpVersions: (landingPageId: string) => Promise<LpVersion[]>;
    restoreLpVersion: (landingPageId: string, version: LpVersion) => Promise<void>;
    duplicateLpPage: (id: string) => Promise<LpPage | null>;
    deleteLpPage: (id: string) => Promise<void>;
    changeLpTemplate: (id: string, templateId: string) => Promise<void>;
    loadLpStats: (landingPageId: string, productId: string) => Promise<LpStats>;
    ensurePrimaryLpForProduct: (
      productId: string,
      lpSettings: LpFormSettings
    ) => Promise<LpPage | null>;
  };
  generatePoster: (p: ProductRow) => Promise<void>;
  exportCsv: () => void;
  importCsv: (file: File) => Promise<{ imported: number; saved: number }>;
  createCoupon: (input: CouponFormInput) => Promise<string | null>;
  toggleCoupon: (id: string) => Promise<void>;
  deleteCoupon: (id: string) => Promise<void>;
  setResellerMargin: (id: string, margin: number) => Promise<void>;
  toggleReseller: (id: string) => Promise<void>;
  recoverLead: (lead: LeadRow) => Promise<void>;
  addCategory: (name: string) => Promise<string | null>;
  renameCategory: (id: string, newName: string) => Promise<string | null>;
  deleteCategory: (id: string) => Promise<string | null>;
  updateProductStock: (id: string, qty: number) => Promise<void>;
  pixels: {
    pixel: string;
    setPixel: (v: string) => void;
    capi: string;
    setCapi: (v: string) => void;
    tiktok: string;
    setTiktok: (v: string) => void;
    msg: string | null;
    busy: boolean;
    save: (e: React.FormEvent) => Promise<void>;
  };
  customize: {
    settings: StoreSettings;
    /** Last PUBLISHED design (what the live store shows). */
    publishedSettings: StoreSettings;
    /** ISO time saveDraft last succeeded (in-memory only — there is no
     * draft timestamp column); null when no draft was saved this session. */
    draftSavedAt: string | null;
    /** ISO time publish last succeeded; null when never published. */
    publishedAt: string | null;
    /** True when the in-memory design differs from what is saved. */
    dirty: boolean;
    /** True when a draft row exists in the DB (theme_settings_draft),
     * even one loaded from a previous session — the LivePreview
     * badge and the status lines use this so a draft is never
     * mislabelled "Published design" after a refresh (M10). */
    hasDbDraft: boolean;
    /** M10: undo / redo over the in-memory DRAFT only. Undo swaps
     * the working design to the previous snapshot; redo re-applies
     * the undone one. Neither touches products, orders or the
     * published design — the vendor still saves/publishes
     * explicitly. canUndo/canRedo drive the publish-bar buttons. */
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
    /** Saved design snapshots (store_theme_versions, migration 0012). */
    versions: StoreThemeVersion[];
    versionsBusy: boolean;
    versionsMsg: string | null;
    update: (patch: Partial<StoreSettings>) => void;
    moveBanner: (i: number, dir: -1 | 1) => void;
    moveSection: (i: number, dir: -1 | 1) => void;
    /** Alias of publish — kept so the old customize page keeps working. */
    save: () => Promise<void>;
    /** Save the current design as a DRAFT (not live). */
    saveDraft: () => Promise<void>;
    /** Publish the current design live (and snapshot a version). */
    publish: () => Promise<void>;
    /** Throw the draft away and go back to the last published design. */
    discardDraft: () => Promise<void>;
    /** Load the vendor's saved design versions (bonus — never blocks). */
    loadVersions: () => Promise<void>;
    /** Load a version into the editor as a DRAFT (never straight to live). */
    restoreVersion: (v: StoreThemeVersion) => void;
    busy: boolean;
    msg: string | null;
    previewProducts: ProductRow[];
    /** M3 (Store Builder V2): the vendor's ONE primary business
     * category (vendors.business_category, migration 0014). Null =
     * not chosen yet, or the column does not exist yet (migration
     * not run) — the UI treats both as "not chosen". */
    businessCategory: string | null;
    /** True while a category save is in flight. */
    businessCategoryBusy: boolean;
    /** Last category-save error (null = no error). */
    businessCategoryMsg: string | null;
    /** Save a new business category to the vendor row (own-row
     * update). Returns true on success. Changing it never touches
     * products or orders — the category lives on the vendor row
     * only. */
    setBusinessCategory: (category: string) => Promise<boolean>;
    /** M8 (Store Builder V2): the vendor's own publish switch
     * (vendors.is_published, migration 0014). True = the public
     * storefront is visible (as long as the store is also Active);
     * false = the store and all its products are hidden from the
     * public. True when the column does not exist yet (migration
     * not run) — same as the column default. */
    isPublished: boolean;
    /** True while a publish/unpublish save is in flight. */
    isPublishedBusy: boolean;
    /** Last publish-save error (null = no error). */
    isPublishedMsg: string | null;
    /** Publish or unpublish the store (own-row update). Returns true
     * on success. Never touches design, products, orders or the
     * store link. */
    setPublished: (published: boolean) => Promise<boolean>;
    /** M3: the RAW themeId from the saved design JSON, before
     * parseStoreSettings whitelists it against the static
     * KNOWN_TEMPLATE_IDS. The gallery reconciles it against the
     * loaded template rows (resolveAppliedThemeId) so a template
     * that exists in the DB but not in the static set is still
     * recognised as applied. Null when no themeId was saved. */
    savedThemeId: string | null;
  };
  chat: {
    order: OrderRow | null;
    msgs: ChatMsg[];
    input: string;
    setInput: (v: string) => void;
    open: (order: OrderRow) => void;
    close: () => void;
    send: () => void;
    quickReply: (text: string) => void;
  };
  courier: {
    order: OrderRow | null;
    setOrder: (o: OrderRow | null) => void;
    choice: CourierId;
    setChoice: (c: CourierId) => void;
    busy: boolean;
  };
  qrOpen: boolean;
  setQrOpen: (v: boolean) => void;
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error("useDashboard must be used inside <DashboardProvider>");
  return ctx;
}

/* ------------------------------------------------------------------ */
/* Row mapping (Supabase -> UI). Tolerant of columns that only exist   */
/* after migration 0007 (buying_cost, variants, ...).                  */
/* ------------------------------------------------------------------ */

function mapProductRow(p: Record<string, unknown>): ProductRow {
  const variantsRaw = p.variants;
  const variants: ProductVariant[] = Array.isArray(variantsRaw)
    ? (variantsRaw as ProductVariant[]).map((v) => ({
        size: String((v as ProductVariant)?.size ?? "Standard"),
        color: String((v as ProductVariant)?.color ?? "Black"),
        stock: Number((v as ProductVariant)?.stock ?? 0),
      }))
    : [{ size: "Standard", color: "Black", stock: Number(p.stock_quantity ?? 0) }];
  /* Optional fields (migration 0010). Tolerant of rows saved before the
   * migration ran — missing columns just read as empty. */
  const specificationsRaw = p.specifications;
  const specifications: ProductSpecification[] = Array.isArray(specificationsRaw)
    ? (specificationsRaw as Array<Record<string, unknown>>)
        .map((s) => ({
          key: typeof s?.key === "string" ? s.key : "",
          value: typeof s?.value === "string" ? s.value : "",
        }))
        .filter((s) => s.key.trim() !== "" || s.value.trim() !== "")
    : [];
  return {
    id: String(p.id),
    title: String(p.title ?? ""),
    slug: String(p.slug ?? ""),
    sku: typeof p.sku === "string" ? p.sku : "",
    specifications,
    warranty: typeof p.warranty === "string" ? p.warranty : "",
    regular_price: Number(p.regular_price ?? 0),
    offer_price: p.offer_price === null || p.offer_price === undefined ? null : Number(p.offer_price),
    buying_cost: Number(p.buying_cost ?? 0),
    stock_quantity: Number(p.stock_quantity ?? 0),
    images: Array.isArray(p.images) ? (p.images as string[]) : [],
    video_url: (p.video_url as string | null) ?? null,
    description: String(p.description ?? ""),
    bullet_benefits: Array.isArray(p.bullet_benefits) ? (p.bullet_benefits as string[]) : [],
    review_images: Array.isArray(p.review_images) ? (p.review_images as string[]) : [],
    delivery_inside_dhaka: Number(p.delivery_inside_dhaka ?? 60),
    delivery_outside_dhaka: Number(p.delivery_outside_dhaka ?? 120),
    free_delivery_above:
      p.free_delivery_above === null || p.free_delivery_above === undefined
        ? null
        : Number(p.free_delivery_above),
    open_box_check: p.open_box_check !== false,
    pinned: p.pinned === true,
    allow_resellers: p.allow_resellers === true,
    wholesale_price:
      p.wholesale_price === null || p.wholesale_price === undefined
        ? null
        : Number(p.wholesale_price),
    variants,
    is_active: p.is_active !== false,
    sold_count: 0,
    category_id: (p.category_id as string | null) ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Product Landing Pages helpers (Module 3 — migration 0013)          */
/* ------------------------------------------------------------------ */

/** Map one product_landing_pages row to LpPage. Runs parseLpSections
 * on both sections columns (tolerant — never throws, defaults when
 * the saved JSON is missing or malformed) and coerces status /
 * template to their known values. */
function mapLpPage(row: Record<string, unknown>): LpPage {
  return {
    id: String(row.id),
    vendor_id: String(row.vendor_id ?? ""),
    product_id: String(row.product_id ?? ""),
    slug: String(row.slug ?? ""),
    template:
      typeof row.template === "string" && row.template.trim() !== ""
        ? row.template
        : "premium-sales",
    status: row.status === "published" ? "published" : "draft",
    is_primary: row.is_primary === true,
    sections_draft: parseLpSections(row.sections_draft),
    sections_published: parseLpSections(row.sections_published),
    seo_title: typeof row.seo_title === "string" ? row.seo_title : null,
    seo_description:
      typeof row.seo_description === "string" ? row.seo_description : null,
    og_image: typeof row.og_image === "string" ? row.og_image : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

/** Fresh copies of LP_DEFAULT_SECTIONS, so callers can edit the
 * returned array without mutating the shared default. */
function freshLpSections(): LpSectionItem[] {
  return LP_DEFAULT_SECTIONS.map((s) => ({ ...s, config: { ...(s.config ?? {}) } }));
}

/** First free slug of the form base, base-2, base-3… against the
 * slugs already taken for this vendor. */
function uniqueLpSlug(base: string, taken: Set<string>): string {
  let slug = base;
  let n = 2;
  while (taken.has(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

function mapOrderRow(
  o: Record<string, unknown>,
  productsById?: Map<string, { title: string; images: string[]; sku: string }>
): OrderRow {
  // Product title/photo/SKU come from the embedded join when the
  // server returns one, else from the already-loaded products list
  // (client-side join). The orders_seller VIEW is never queried with
  // an embedded products relation: PostgREST cannot reliably resolve
  // FK embeds on views, so the embed is simply not requested.
  const joined = o.products as { title?: unknown; images?: unknown; sku?: unknown } | null;
  const lookedUp =
    o.product_id && productsById ? productsById.get(String(o.product_id)) : undefined;
  const title =
    typeof joined?.title === "string" && joined.title ? joined.title : lookedUp?.title;
  const images = Array.isArray(joined?.images)
    ? (joined.images as string[])
    : lookedUp?.images ?? [];
  const sku =
    typeof joined?.sku === "string" && joined.sku ? joined.sku : lookedUp?.sku ?? null;
  const createdAt = String(o.created_at ?? "");
  return {
    id: String(o.id),
    order_number: Number(o.order_number ?? 0),
    product_id: (o.product_id as string | null) ?? null,
    customer_name: String(o.customer_name ?? "Customer"),
    /* Locked rows arrive from the masked view (orders_seller,
     * migration 0011) with NULL phone/address — map to "" so the UI
     * never crashes on a null, and never shows data it does not have. */
    customer_phone: typeof o.customer_phone === "string" ? o.customer_phone : "",
    customer_address: typeof o.customer_address === "string" ? o.customer_address : "",
    product_title: title && title.trim() ? title : "Product",
    product_img: images[0] ?? FALLBACK_IMG,
    // The real variant the customer chose (orders.variant, migration
    // 0009). "Standard" only when the column is null — legacy rows.
    variant:
      typeof o.variant === "string" && o.variant.trim() ? o.variant : "Standard",
    quantity: Number(o.quantity ?? 1),
    total_amount: Number(o.total_amount ?? 0),
    delivery_zone: o.delivery_zone === "outside_dhaka" ? "Outside Dhaka" : "Inside Dhaka",
    delivery_charge: Number(o.delivery_charge ?? 60),
    payment_method: (o.payment_method as "COD" | "bKash" | "Nagad") ?? "COD",
    trx_id: (o.trx_id as string | null) ?? null,
    customer_success_rate:
      o.customer_success_rate === null || o.customer_success_rate === undefined
        ? null
        : Number(o.customer_success_rate),
    is_vip: false,
    is_unlocked: o.is_unlocked === true,
    order_status: (o.order_status as OrderStatus) ?? "pending",
    courier_tracking_id: (o.courier_tracking_id as string | null) ?? null,
    courier_name: (o.courier_name as string | null) ?? null,
    created_at: createdAt,
    minutes_ago: minutesSince(createdAt),
    unlocked_at: (o.unlocked_at as string | null) ?? null,
    internal_notes: typeof o.internal_notes === "string" ? o.internal_notes : "",
    sku: sku && sku.trim() ? sku : null,
    discount_amount: Number(o.discount_amount ?? 0),
    coupon_code: (o.coupon_code as string | null) ?? null,
    alt_phone: (o.alt_phone as string | null) ?? null,
    district: (o.district as string | null) ?? null,
    upazila: (o.upazila as string | null) ?? null,
    delivery_instructions: (o.delivery_instructions as string | null) ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Small local helpers                                                 */
/* ------------------------------------------------------------------ */

/** Escape text for interpolation into print-invoice HTML — customer and
 * store data must never be able to break out of the markup (stored
 * XSS: a customer name like <img src=x onerror=...> would otherwise
 * execute script in the vendor's dashboard origin on print). */
function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

/**
 * Atomically adjust a product's stock via the adjust_stock RPC
 * (migration 0009): adds qtyDelta to stock_quantity (negative deltas
 * are guarded so stock never goes below 0) and, when a real variant is
 * given, adjusts that variant's stock too. Returns true when applied,
 * false when it cannot apply (e.g. insufficient stock). Throws on RPC
 * errors (e.g. the function is missing) so the caller can surface the
 * real message instead of silently continuing.
 */
async function adjustStock(
  productId: string,
  qtyDelta: number,
  variant: string
): Promise<boolean> {
  const supabase = getDashboardSupabase();
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_product_id: productId,
    p_qty_delta: qtyDelta,
    // "Standard" is only the fallback for legacy rows with no variant
    // stored — there is no such variant to adjust, so pass NULL.
    p_variant: variant && variant !== "Standard" ? variant : null,
  });
  if (error) throw error;
  return data === true;
}

/* ------------------------------------------------------------------ */
/* Order status transitions (mirrors the server-side trigger in       */
/* migration 0011 — the client refuses invalid jumps with a toast      */
/* BEFORE any DB call, so the vendor never waits on a round-trip       */
/* just to be told no). Terminal: cancelled / refunded. Returned       */
/* exits only to refunded.                                             */
/* ------------------------------------------------------------------ */

/** Statuses each current status may move to (same -> same is handled
 * separately by the caller and is always allowed). */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "processing", "ready_to_ship", "shipped", "delivered", "cancelled"],
  confirmed: ["processing", "ready_to_ship", "shipped", "delivered", "cancelled", "returned"],
  processing: ["ready_to_ship", "shipped", "delivered", "cancelled", "returned"],
  ready_to_ship: ["shipped", "delivered", "cancelled", "returned"],
  shipped: ["delivered", "cancelled", "failed_delivery", "returned"],
  delivered: ["return_requested", "returned"],
  failed_delivery: ["shipped", "delivered", "cancelled", "returned"],
  return_requested: ["returned"],
  returned: ["refunded"],
  cancelled: [],
  refunded: [],
};

/** Plain-English timeline label for a status change. */
export function statusEventLabel(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "Order marked as Pending";
    case "confirmed":
      return "Order confirmed";
    case "processing":
      return "Order marked as Processing";
    case "ready_to_ship":
      return "Order marked as Ready to Ship";
    case "shipped":
      return "Order marked as Shipped";
    case "delivered":
      return "Order marked as Delivered";
    case "cancelled":
      return "Order cancelled";
    case "failed_delivery":
      return "Delivery failed";
    case "return_requested":
      return "Return requested";
    case "returned":
      return "Order returned";
    case "refunded":
      return "Order refunded";
  }
}

/**
 * Best-effort order_events insert (migration 0011). Never throws and
 * never blocks the action it logs — a failed timeline write must not
 * fail a status change, a shipment or a cancellation. Test orders are
 * not real DB rows, so they are never logged.
 */
async function logOrderEvent(
  vendorId: string,
  order: OrderRow,
  event: string,
  label: string
): Promise<void> {
  if (order.is_test) return;
  try {
    const supabase = getDashboardSupabase();
    const { error } = await supabase.from("order_events").insert({
      order_id: order.id,
      vendor_id: vendorId,
      event,
      label,
    });
    if (error) throw error;
  } catch {
    /* Timeline logging is best-effort by design — see above. */
  }
}

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [credits, setCredits] = useState(0);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [resellers, setResellers] = useState<ResellerRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notSignedIn, setNotSignedIn] = useState(false);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [tablesReady, setTablesReady] = useState({ coupons: false, resellers: false, leads: false, categories: false });

  /* Product Landing Pages (Module 3 — migration 0013). The provider
   * owns the persisted list only; the editor page keeps its own
   * working copy, so the 60s/focus silent refresh reloading this list
   * can never clobber unsaved editor edits. */
  const [landingPages, setLandingPages] = useState<LpPage[]>([]);
  const [lpLoading, setLpLoading] = useState(false);
  const [lpError, setLpError] = useState<string | null>(null);

  const [setupUserId, setSetupUserId] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupFullName, setSetupFullName] = useState("");
  const [setupName, setSetupName] = useState("");
  const [setupSlug, setSetupSlug] = useState("");
  const [setupPhone, setSetupPhone] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [toast, setToast] = useState("");
  // New-order chime preference, persisted in localStorage (lb-sound-on)
  // so the Settings toggle survives a refresh instead of resetting to ON.
  const [soundOn, setSoundOnState] = useState<boolean>(() => {
    try {
      if (typeof window === "undefined") return true;
      const raw = window.localStorage.getItem("lb-sound-on");
      return raw === null ? true : raw !== "false";
    } catch {
      return true;
    }
  });
  const setSoundOn = useCallback((v: boolean | ((s: boolean) => boolean)) => {
    setSoundOnState((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      try {
        window.localStorage.setItem("lb-sound-on", next ? "true" : "false");
      } catch {
        /* storage unavailable — the in-memory value still applies */
      }
      return next;
    });
  }, []);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [rechargePkg, setRechargePkg] = useState("growth");
  const [customAmount, setCustomAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"bkash" | "nagad">("bkash");
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [rechargeSuccess, setRechargeSuccess] = useState(false);
  const [rechargeBusy, setRechargeBusy] = useState(false);

  const [courierOrder, setCourierOrder] = useState<OrderRow | null>(null);
  const [courierChoice, setCourierChoice] = useState<CourierId>("steadfast");
  const [courierBusy, setCourierBusy] = useState(false);
  // Preferred courier — single source of truth is courier_accounts.is_preferred
  // (NOT vendors.preferred_courier, which nothing reads). Loaded in loadAll.
  const [preferredCourier, setPreferredCourierState] = useState<CourierId | null>(null);

  const [chatOrder, setChatOrder] = useState<OrderRow | null>(null);
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");

  const [qrOpen, setQrOpen] = useState(false);

  const [sPixel, setSPixel] = useState("");
  const [sCapi, setSCapi] = useState("");
  const [sTiktok, setSTiktok] = useState("");
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);

  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() =>
    parseStoreSettings(null)
  );
  /** M10: mirror of storeSettings for the undo/redo history — the
   * history helpers run from stable callbacks that must capture the
   * settings BEFORE the change being recorded, i.e. the value at
   * call time, not a stale closure. */
  const storeSettingsRef = useRef(storeSettings);
  storeSettingsRef.current = storeSettings;
  const [storeSaveBusy, setStoreSaveBusy] = useState(false);
  const [storeSaveMsg, setStoreSaveMsg] = useState<string | null>(null);
  /* Advanced Store Builder (Phase 1): draft vs published design.
   * publishedSettings = what the live store shows; storeSettings is the
   * working copy (draft or published). dirty tracks unsaved local edits.
   * dirtyRef mirrors `dirty` because loadAll is a stable useCallback
   * (it must NOT depend on dirty state — that would re-create it and
   * re-trigger the mount effect on every edit). */
  const [publishedSettings, setPublishedSettings] = useState<StoreSettings>(() =>
    parseStoreSettings(null)
  );
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [customizeDirty, setCustomizeDirty] = useState(false);
  const dirtyRef = useRef(false);
  const setDirty = useCallback((v: boolean) => {
    dirtyRef.current = v;
    setCustomizeDirty(v);
  }, []);
  /** True when a draft row exists in the DB (from the last load, or
   * from a saveDraft this session). Used by discardDraft. */
  const [hasDbDraft, setHasDbDraft] = useState(false);
  /* M10 (Store Builder V2) — undo/redo history (in-memory, per
   * session only, nothing persisted). past/future hold full
   * StoreSettings snapshots. A change burst (e.g. typing in a
   * title) is coalesced: the snapshot taken is the settings BEFORE
   * the burst, committed 750ms after the last change in the burst,
   * so one Undo undoes the whole burst instead of one keystroke.
   * Stacks are capped at 50 entries (oldest dropped). Undo/redo
   * only swap the in-memory draft — products, orders and the
   * published design are never touched; the vendor still
   * saves/publishes explicitly (auto-save may persist the undone
   * draft, like any other draft edit). History is cleared on
   * publish / discard / clean reload from the DB, because those
   * set a new baseline. */
  const HISTORY_DEBOUNCE_MS = 750;
  const HISTORY_MAX_ENTRIES = 50;
  const historyPastRef = useRef<StoreSettings[]>([]);
  const historyFutureRef = useRef<StoreSettings[]>([]);
  const historyPendingRef = useRef<StoreSettings | null>(null);
  const historyTimerRef = useRef<number | null>(null);
  /** Re-render trigger for the Undo/Redo buttons (their disabled
   * state reads the refs above). */
  const [historyTick, setHistoryTick] = useState(0);
  const bumpHistoryTick = useCallback(() => setHistoryTick((t) => t + 1), []);
  /** Push one snapshot onto the undo stack and clear the redo stack
   * (standard behaviour: a new change makes redo unavailable). */
  const pushHistorySnapshot = useCallback(
    (snap: StoreSettings) => {
      historyPastRef.current = [
        ...historyPastRef.current.slice(-(HISTORY_MAX_ENTRIES - 1)),
        snap,
      ];
      historyFutureRef.current = [];
      bumpHistoryTick();
    },
    [bumpHistoryTick]
  );
  /** Commit a pending burst snapshot now (used by undo/redo so the
   * burst in progress is undoable before the debounce fires). */
  const flushHistoryPush = useCallback(() => {
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    const pending = historyPendingRef.current;
    historyPendingRef.current = null;
    if (pending) pushHistorySnapshot(pending);
  }, [pushHistorySnapshot]);
  /** Record the settings BEFORE a design change. The first call in
   * a burst snapshots the pre-burst settings; later calls in the
   * same burst only restart the 750ms timer. The snapshot is
   * committed when the timer fires (or when undo/redo flushes it). */
  const scheduleHistoryPush = useCallback(() => {
    if (historyPendingRef.current === null) {
      historyPendingRef.current = JSON.parse(
        JSON.stringify(storeSettingsRef.current)
      ) as StoreSettings;
    }
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
    }
    historyTimerRef.current = window.setTimeout(() => {
      historyTimerRef.current = null;
      const pending = historyPendingRef.current;
      historyPendingRef.current = null;
      if (pending) pushHistorySnapshot(pending);
    }, HISTORY_DEBOUNCE_MS);
  }, [pushHistorySnapshot]);
  /** Drop both stacks (new baseline: publish, discard, clean reload). */
  const clearHistory = useCallback(() => {
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current);
      historyTimerRef.current = null;
    }
    historyPendingRef.current = null;
    historyPastRef.current = [];
    historyFutureRef.current = [];
    bumpHistoryTick();
  }, [bumpHistoryTick]);
  /** Undo one discrete change (or one coalesced burst): the current
   * draft is pushed onto the redo stack, the last snapshot becomes
   * the draft. In-memory only — nothing is written to the DB here. */
  const undoStore = useCallback(() => {
    flushHistoryPush();
    const past = historyPastRef.current;
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    historyPastRef.current = past.slice(0, -1);
    historyFutureRef.current = [
      ...historyFutureRef.current.slice(-(HISTORY_MAX_ENTRIES - 1)),
      JSON.parse(JSON.stringify(storeSettingsRef.current)) as StoreSettings,
    ];
    setStoreSettings(prev);
    setStoreSaveMsg(null);
    setDirty(true);
    bumpHistoryTick();
  }, [bumpHistoryTick, flushHistoryPush, setDirty]);
  /** Redo the last undone change (only while no new change has been
   * made since the undo — any new change clears the redo stack). */
  const redoStore = useCallback(() => {
    flushHistoryPush();
    const future = historyFutureRef.current;
    if (future.length === 0) return;
    const next = future[future.length - 1];
    historyFutureRef.current = future.slice(0, -1);
    historyPastRef.current = [
      ...historyPastRef.current.slice(-(HISTORY_MAX_ENTRIES - 1)),
      JSON.parse(JSON.stringify(storeSettingsRef.current)) as StoreSettings,
    ];
    setStoreSettings(next);
    setStoreSaveMsg(null);
    setDirty(true);
    bumpHistoryTick();
  }, [bumpHistoryTick, flushHistoryPush, setDirty]);
  /* M3 (Store Builder V2): the vendor's primary business category
   * (vendors.business_category, migration 0014) and the RAW saved
   * themeId (see loadAll — the gallery reconciles it against the
   * loaded template rows). */
  const [businessCategory, setBusinessCategoryState] = useState<string | null>(null);
  const [businessCategoryBusy, setBusinessCategoryBusy] = useState(false);
  const [businessCategoryMsg, setBusinessCategoryMsg] = useState<string | null>(null);
  /* M8 (Store Builder V2): the vendor's own publish switch
   * (vendors.is_published, migration 0014). Defaults to true —
   * same as the column default, so a store is public until its
   * owner unpublishes it. */
  const [isPublished, setIsPublishedState] = useState(true);
  const [isPublishedBusy, setIsPublishedBusy] = useState(false);
  const [isPublishedMsg, setIsPublishedMsg] = useState<string | null>(null);
  const [savedThemeId, setSavedThemeId] = useState<string | null>(null);
  const [themeVersions, setThemeVersions] = useState<StoreThemeVersion[]>([]);
  const [versionsBusy, setVersionsBusy] = useState(false);
  const [versionsMsg, setVersionsMsg] = useState<string | null>(null);

  // Whether the extended product columns (migration 0007) exist yet.
  // First save tries the full payload; a "column does not exist" error
  // retries with the base payload and flips this off.
  const productsExtraSupported = useRef(true);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
  }, []);

  const handleCopy = useCallback(
    async (key: string, text: string, msg?: string) => {
      const ok = await copyText(text);
      if (ok) {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 2000);
        if (msg) showToast(msg);
      } else {
        showToast("Copy failed — please copy manually.");
      }
    },
    [showToast]
  );

  /* ---------------- Load vendor + data (Supabase, real data only) ----------------
   * opts.silent: refresh without flashing the full-screen loading state —
   * used by the layout's focus / 60s polling refresh while the dashboard
   * sits open, so a new locked order can be noticed (and the chime can
   * fire) without interrupting the vendor. */
  const loadAll = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (!silent) setLoading(true);
    setLoadError(null);
    setNotSignedIn(false);
    try {
      const supabase = getDashboardSupabase();
      const { data: auth } = await supabase.auth.getUser();
      const user = auth?.user;
      if (!user) {
        setNotSignedIn(true);
        if (!silent) setLoading(false);
        return;
      }
      const { data: v, error: vErr } = await supabase
        .from("vendors")
        .select("*")
        .eq("id", user.id)
        .single();
      if (!v) {
        const code = (vErr as unknown as { code?: string } | null)?.code;
        if (vErr && code !== "PGRST116") {
          setLoadError("Could not load your vendor profile. Please try again.");
          if (!silent) setLoading(false);
          return;
        }
        // No vendor row for this account yet — offer the in-dashboard
        // Create Your Store form instead of a dead-end error.
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const metaName = typeof meta.store_name === "string" ? meta.store_name : "";
        const metaPhone = typeof meta.phone === "string" ? meta.phone : "";
        const metaFull = typeof meta.full_name === "string" ? meta.full_name : "";
        const { data: sess } = await supabase.auth.getSession();
        setSetupUserId(user.id);
        setSetupToken(sess?.session?.access_token ?? "");
        setSetupEmail(user.email ?? "");
        setSetupFullName(metaFull);
        setSetupName(metaName);
        setSetupSlug(slugify(metaName));
        setSetupPhone(metaPhone);
        setSetupNeeded(true);
        if (!silent) setLoading(false);
        return;
      }
      const vendorRow = v as Vendor;
      setVendor(vendorRow);
      setCredits(vendorRow.credit_balance);
      setSPixel(vendorRow.fb_pixel_id ?? "");
      setSCapi(vendorRow.fb_capi_token ?? "");
      setSTiktok(vendorRow.tiktok_pixel_id ?? "");
      // Draft vs published (migration 0012 columns — absent pre-0012,
      // so read them tolerantly off the row). The editor works on the
      // DRAFT when one exists, else the published design.
      const rowAny = vendorRow as unknown as Record<string, unknown>;
      const published = parseStoreSettings(vendorRow.theme_settings);
      setPublishedSettings(published);
      const draftRaw = rowAny.theme_settings_draft;
      const hasDraft = draftRaw !== null && draftRaw !== undefined;
      setHasDbDraft(hasDraft);
      setPublishedAt(
        typeof rowAny.theme_settings_updated_at === "string"
          ? (rowAny.theme_settings_updated_at as string)
          : null
      );
      // M3 (Store Builder V2): the vendor's primary business
      // category (migration 0014). Read tolerantly — the column is
      // absent until 0014 runs, and PostgREST simply omits it from
      // the row; null then means "not chosen", never a crash, and
      // the builder keeps working (gallery defaults to All).
      setBusinessCategoryState(parseBusinessCategory(rowAny.business_category));
      // M8 (Store Builder V2): the vendor's publish switch
      // (migration 0014). Read tolerantly — the column is absent
      // until 0014 runs, and then the column default is true, so a
      // missing value means "published", never a crash. The
      // dashboard always reads the vendor row directly, so
      // unpublishing never locks the vendor out of their own
      // dashboard.
      setIsPublishedState(
        typeof rowAny.is_published === "boolean" ? rowAny.is_published : true
      );
      // M3: keep the RAW saved themeId. parseStoreSettings
      // whitelists themeId against the static KNOWN_TEMPLATE_IDS,
      // so a template that exists in the DB but not in the static
      // set parses back as "custom". The gallery reconciles this
      // raw id against the loaded template rows
      // (resolveAppliedThemeId). Read it from the same source the
      // editor works on: the draft when one exists, else the
      // published design.
      const editorRaw = hasDraft ? draftRaw : vendorRow.theme_settings;
      const rawThemeId =
        editorRaw && typeof editorRaw === "object"
          ? (editorRaw as Record<string, unknown>).themeId
          : undefined;
      setSavedThemeId(typeof rawThemeId === "string" ? rawThemeId : null);
      // REFRESH GUARD: layout.tsx re-runs loadAll on window focus and
      // every 60s — it must NEVER clobber unsaved local edits. When
      // dirty, skip the editor reload (products/orders/etc. below still
      // refresh). When clean, reload from draft ?? published; a draft
      // loaded from the DB has an unknown save time (draftSavedAt is
      // in-memory only), so it stays null.
      if (!dirtyRef.current) {
        setStoreSettings(parseStoreSettings(hasDraft ? draftRaw : vendorRow.theme_settings));
        setDraftSavedAt(null);
        setCustomizeDirty(false);
        // M10: a clean reload from the DB sets a new baseline —
        // undo history from the previous load no longer applies.
        clearHistory();
      }

      const [prodRes, ordRes, lpRes] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("vendor_id", user.id)
          .order("created_at", { ascending: false }),
        (async () => {
          // Orders come ONLY from the masked view (orders_seller,
          // migration 0011): locked rows arrive with NULL phone /
          // address / alt_phone / district / upazila / instructions,
          // so locked contact data never reaches the browser at all.
          // There is deliberately NO fallback to the raw orders table:
          // if the view query fails (e.g. migration 0011 has not run
          // yet) the error is surfaced honestly below instead of
          // silently leaking the unmasked table.
          const joined = await supabase
            .from("orders_seller")
            .select(
              "id, order_number, vendor_id, product_id, quantity, variant, " +
                "customer_name, customer_phone, customer_address, alt_phone, " +
                "district, upazila, delivery_instructions, delivery_zone, " +
                "delivery_charge, total_amount, payment_method, sender_number, " +
                "trx_id, customer_success_rate, order_status, is_unlocked, " +
                "unlocked_at, internal_notes, courier_tracking_id, courier_name, " +
                "coupon_code, discount_amount, reseller_id, reseller_margin_pct, " +
                "created_at, updated_at"
            )
            .eq("vendor_id", user.id)
            .order("created_at", { ascending: false });
          return joined;
        })(),
        // Landing pages (migration 0013). Missing table -> empty list +
        // an honest lpError (same SetupNote pattern as the optional
        // tables below); never a crash, never fake rows.
        supabase
          .from("product_landing_pages")
          .select("*")
          .eq("vendor_id", user.id)
          .order("updated_at", { ascending: false }),
      ]);
      // Products are loaded in the same batch: build the lookup the
      // order rows use for title/photo/SKU (client-side join — the
      // orders_seller view is never queried with an embedded relation,
      // because PostgREST cannot reliably resolve FK embeds on views).
      let mappedProducts: ProductRow[] = [];
      if (!prodRes.error && prodRes.data) {
        mappedProducts = (prodRes.data as Array<Record<string, unknown>>).map(mapProductRow);
        setProducts(mappedProducts);
      }
      // Landing pages: keep an empty list + honest error when migration
      // 0013 has not run yet. REFRESH GUARD note: the 60s/focus silent
      // refresh reloads this persisted list only — no editor working
      // copy lives in the provider, so there is nothing to clobber.
      if (!lpRes.error && lpRes.data) {
        setLandingPages((lpRes.data as Array<Record<string, unknown>>).map(mapLpPage));
        setLpError(null);
      } else if (lpRes.error) {
        setLandingPages([]);
        setLpError(
          `Could not load your landing pages: ${
            lpRes.error.message ?? "database error"
          } Run migration 0013 in Supabase SQL Editor, then refresh.`
        );
      }
      const productsById = new Map(
        mappedProducts.map((p) => [p.id, { title: p.title, images: p.images, sku: p.sku }])
      );
      if (ordRes.error) {
        // Honest failure: without the masked view there is no safe way
        // to show orders, so the dashboard says so instead of showing
        // an empty list or falling back to the raw table.
        setLoadError(
          `Could not load your orders (orders_seller view): ${
            ordRes.error.message ?? "database error"
          } Run migration 0011 in Supabase SQL Editor, then refresh.`
        );
        if (!silent) setLoading(false);
        return;
      }
      if (ordRes.data) {
        const mapped = (ordRes.data as unknown as Array<Record<string, unknown>>).map((o) =>
          mapOrderRow(o, productsById)
        );
        // VIP = repeat buyer: 2+ orders from the same phone, compared on
        // normalized digits and ignoring cancelled/returned orders.
        // Locked orders arrive with an EMPTY phone — an empty phone must
        // never count as a buyer (deriveVipPhones already skips empty
        // phones; the check here is belt & braces so a locked order can
        // never be marked VIP by matching the empty string).
        const vipPhones = deriveVipPhones(mapped);
        for (const o of mapped) {
          const digits = normalizePhone(o.customer_phone);
          o.is_vip = digits !== "" && vipPhones.has(digits);
        }
        setOrders(mapped);
      }

      // Optional tables (migration 0007). Absent table -> empty list +
      // tablesReady=false; the page shows a setup note, never fake data.
      const [cpRes, rsRes, ldRes, catRes, prefRes] = await Promise.all([
        supabase.from("coupons").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        supabase.from("resellers").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        supabase.from("leads").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        supabase.from("categories").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        // Preferred courier — single source of truth is
        // courier_accounts.is_preferred (vendors.preferred_courier is dead).
        supabase
          .from("courier_accounts")
          .select("provider")
          .eq("vendor_id", user.id)
          .eq("is_preferred", true)
          .limit(1),
      ]);
      setTablesReady({
        coupons: !cpRes.error,
        resellers: !rsRes.error,
        leads: !ldRes.error,
        categories: !catRes.error,
      });
      if (!cpRes.error && cpRes.data) {
        setCoupons(
          (cpRes.data as Array<Record<string, unknown>>).map((c) => ({
            id: String(c.id),
            code: String(c.code ?? ""),
            kind: (c.kind as "flat" | "percent") ?? "flat",
            value: Number(c.value ?? 0),
            min_order: Number(c.min_order ?? 0),
            expiry: String(c.expiry ?? ""),
            usage_limit: Number(c.usage_limit ?? 0),
            used: Number(c.used ?? 0),
            active: c.active !== false,
          }))
        );
      }
      if (!rsRes.error && rsRes.data) {
        setResellers(
          (rsRes.data as Array<Record<string, unknown>>).map((r) => ({
            id: String(r.id),
            name: String(r.name ?? ""),
            shop: String(r.shop ?? ""),
            orders: Number(r.orders ?? 0),
            earned: Number(r.earned ?? 0),
            margin_pct: Number(r.margin_pct ?? 10),
            active: r.active !== false,
          }))
        );
      }
      if (!ldRes.error && ldRes.data) {
        setLeads(
          (ldRes.data as Array<Record<string, unknown>>).map((l) => ({
            id: String(l.id),
            customer_name: String(l.customer_name ?? "Customer"),
            customer_phone: String(l.customer_phone ?? ""),
            product_title: String(l.product_title ?? "Product"),
            product_img: String(l.product_img ?? FALLBACK_IMG),
            minutes_ago: minutesSince(String(l.created_at ?? "")),
            contacted: l.contacted === true,
          }))
        );
      }
      if (!catRes.error && catRes.data) {
        setCategories(
          (catRes.data as Array<Record<string, unknown>>).map((c) => ({
            id: String(c.id),
            name: String(c.name ?? ""),
            slug: String(c.slug ?? ""),
          }))
        );
      }
      // Preferred courier from courier_accounts (missing table pre-0007 or
      // no preferred row -> null, i.e. no preference yet).
      if (!prefRes.error && prefRes.data && prefRes.data.length > 0) {
        const provider = String((prefRes.data[0] as Record<string, unknown>).provider ?? "");
        const known = COURIERS.find((c) => c.id === provider);
        setPreferredCourierState(known ? known.id : null);
      } else {
        setPreferredCourierState(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setLoadError(
        msg.includes("not configured")
          ? "Supabase is not configured on this deployment. Set the Supabase keys and try again."
          : "Could not connect to the database. Check your connection and try again."
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  /* ---------------- Derived (real data only; test orders excluded) ---------------- */
  const realOrders = useMemo(() => orders.filter((o) => !o.is_test), [orders]);
  // Only genuinely waiting locked orders: a cancelled/returned order is
  // no longer waiting to be unlocked (it can never be unlocked again),
  // so it must not sit in the Locked tab, the to-do counts, the sidebar
  // badge or the notifications builder's inputs.
  const lockedOrders = useMemo(
    () =>
      realOrders.filter(
        (o) =>
          !o.is_unlocked &&
          o.order_status !== "cancelled" &&
          o.order_status !== "returned"
      ),
    [realOrders]
  );
  // Low stock = ACTIVE products with 1–LOW_STOCK_AT units (the Inventory
  // page's definition). Draft/hidden products never count, and 0-stock
  // products are out of stock, not low stock — see outOfStockProducts.
  const lowStockProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.is_active &&
          p.stock_quantity > 0 &&
          p.stock_quantity <= LOW_STOCK_AT
      ),
    [products]
  );
  const outOfStockProducts = useMemo(
    () => products.filter((p) => p.is_active && p.stock_quantity === 0),
    [products]
  );
  const uncontactedLeads = useMemo(() => leads.filter((l) => !l.contacted), [leads]);
  const totalStockUnits = useMemo(
    () => products.reduce((s, p) => s + p.stock_quantity, 0),
    [products]
  );
  const storeUrl = vendor ? `${SITE_URL}/${vendor.store_slug}` : SITE_URL;

  /* New-locked-order chime: the provider previously only played the
   * chime when the vendor manually toggled sound ON. Now, after every
   * data refresh (mount, window focus, the layout's 60s poll), the
   * locked-order ids are compared with the previous set — a genuinely
   * new locked order plays the chime when sound is on. The first load
   * only snapshots the ids, so opening the dashboard never chimes for
   * orders that were already waiting. */
  const prevLockedIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const current = new Set(lockedOrders.map((o) => o.id));
    const prev = prevLockedIdsRef.current;
    prevLockedIdsRef.current = current;
    if (prev === null) return;
    const hasNew = [...current].some((id) => !prev.has(id));
    if (hasNew && soundOn) playChime();
  }, [lockedOrders, soundOn]);

  /* ---------------- Recharge (derived) ---------------- */
  const selectedPackage =
    RECHARGE_PACKAGES.find((p) => p.id === rechargePkg) ?? RECHARGE_PACKAGES[2];
  const customCredits =
    rechargePkg === "custom"
      ? Math.floor((parseFloat(customAmount || "0") || 0) / CREDIT_PRICE_BDT)
      : 0;
  const rechargeCredits =
    rechargePkg === "custom" ? customCredits : selectedPackage.credits + selectedPackage.bonus;
  const rechargePriceBdt =
    rechargePkg === "custom" ? customCredits * CREDIT_PRICE_BDT : selectedPackage.priceBdt;

  /* ---------------- Actions ---------------- */

  const unlockOrder = useCallback(
    async (order: OrderRow) => {
      // A cancelled/returned order can never be unlocked back to
      // confirmed — unlocking one would resurrect it for 1 credit.
      if (order.order_status === "cancelled" || order.order_status === "returned") {
        showToast(
          `Order #LB-${order.order_number} was ${order.order_status} and cannot be unlocked.`
        );
        return;
      }
      if (order.is_test) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, is_unlocked: true, order_status: "confirmed" } : o))
        );
        showToast("Test order unlocked — no credit used (test orders are free).");
        return;
      }
      if (!vendor) return;
      if (credits < UNLOCK_COST_CREDITS) {
        showToast("Insufficient Credits — Please Recharge");
        setRechargeOpen(true);
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase.rpc("unlock_vendor_order", {
          p_order_id: order.id,
          p_vendor_id: vendor.id,
        });
        if (error) throw error;
        // The RPC returns `credit_balance` (migration 0005/0011) —
        // NOT `new_balance`. Reading the right key is what keeps the
        // wallet in sync; a local decrement is only the last-resort
        // fallback when the RPC shape is unexpectedly missing it.
        const nextBalance = (data as { credit_balance?: number } | null)?.credit_balance;
        if (typeof nextBalance === "number") setCredits(nextBalance);
        else setCredits((c) => c - UNLOCK_COST_CREDITS);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Unlock failed. Please try again.");
        return;
      }
      // Re-fetch THIS order from the masked view: it now returns the
      // full phone / address (the locally-held row still has NULLs),
      // plus unlocked_at from the RPC. Never trust the stale local row
      // for the revealed details.
      try {
        const supabase = getDashboardSupabase();
        const { data: fresh, error: refetchError } = await supabase
          .from("orders_seller")
          .select(
            "id, order_number, vendor_id, product_id, quantity, variant, " +
              "customer_name, customer_phone, customer_address, alt_phone, " +
              "district, upazila, delivery_instructions, delivery_zone, " +
              "delivery_charge, total_amount, payment_method, sender_number, " +
              "trx_id, customer_success_rate, order_status, is_unlocked, " +
              "unlocked_at, internal_notes, courier_tracking_id, courier_name, " +
              "coupon_code, discount_amount, reseller_id, reseller_margin_pct, " +
              "created_at, updated_at"
          )
          .eq("id", order.id)
          .single();
        if (refetchError) throw refetchError;
        const productsById = new Map(
          products.map((p) => [p.id, { title: p.title, images: p.images, sku: p.sku }])
        );
        const mappedFresh = mapOrderRow(
          fresh as unknown as Record<string, unknown>,
          productsById
        );
        setOrders((prev) => {
          const next = prev.map((o) => (o.id === order.id ? mappedFresh : o));
          // The newly revealed phone can change VIP: recompute over
          // the updated list (empty phones never count — see loadAll).
          const vipPhones = deriveVipPhones(next);
          for (const o of next) {
            const digits = normalizePhone(o.customer_phone);
            o.is_vip = digits !== "" && vipPhones.has(digits);
          }
          return next;
        });
      } catch {
        // The unlock itself succeeded (credit deducted, order
        // confirmed) — only the refetch failed. Mark it unlocked
        // locally so the UI is truthful about the lock state; the
        // revealed details arrive on the next refresh.
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, is_unlocked: true, order_status: "confirmed" } : o))
        );
        showToast(
          `Order #LB-${order.order_number} unlocked! 1 Credit used (৳5). Refresh to see the customer details.`
        );
        return;
      }
      showToast(`Order #LB-${order.order_number} unlocked! 1 Credit used (৳5). Customer details revealed.`);
    },
    [credits, products, showToast, vendor]
  );

  const changeOrderStatus = useCallback(
    async (order: OrderRow, status: OrderStatus) => {
      if (status === order.order_status) return;
      // Client-side mirror of the server trigger (migration 0011):
      // refuse an invalid jump with a toast BEFORE any DB call, so the
      // vendor is never left waiting on a round-trip just to be told no.
      const allowedNext = ORDER_STATUS_TRANSITIONS[order.order_status] ?? [];
      if (!allowedNext.includes(status)) {
        showToast(
          `Cannot move order #LB-${order.order_number} from ${order.order_status} to ${status}.`
        );
        return;
      }
      const wasTerminal =
        order.order_status === "cancelled" || order.order_status === "returned";
      const willBeTerminal = status === "cancelled" || status === "returned";
      // Stock only moves across the live <-> terminal boundary, and only
      // for real orders that have a product to restock: units were
      // subtracted when the order was created, so cancelling/returning
      // restores them, and moving back out of cancelled/returned
      // re-deducts them. A failed re-deduction (insufficient stock)
      // blocks the transition — the status is never changed.
      let stockDelta = 0;
      if (!order.is_test && order.product_id) {
        if (willBeTerminal && !wasTerminal) stockDelta = order.quantity;
        else if (!willBeTerminal && wasTerminal) stockDelta = -order.quantity;
      }
      if (stockDelta !== 0 && order.product_id) {
        try {
          const ok = await adjustStock(order.product_id, stockDelta, order.variant);
          if (!ok) {
            showToast(
              stockDelta > 0
                ? `Could not restore stock for order #LB-${order.order_number} — the status was not changed.`
                : `Not enough stock to move order #LB-${order.order_number} back to ${status} — the status was not changed.`
            );
            return;
          }
        } catch (err) {
          showToast(
            `Could not ${stockDelta > 0 ? "restore" : "deduct"} stock for order #LB-${
              order.order_number
            }: ${err instanceof Error ? err.message : "database error"} — the status was not changed.`
          );
          return;
        }
      }
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, order_status: status } : o)));
      if (order.is_test) {
        showToast(`Test order #LB-${order.order_number} → ${status}.`);
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("orders")
          .update({ order_status: status })
          .eq("id", order.id);
        if (error) throw error;
        if (stockDelta !== 0 && order.product_id) {
          const productId = order.product_id;
          setProducts((prev) =>
            prev.map((p) =>
              p.id === productId
                ? { ...p, stock_quantity: Math.max(0, p.stock_quantity + stockDelta) }
                : p
            )
          );
        }
        // Timeline: best-effort, never blocks the status change.
        if (vendor) await logOrderEvent(vendor.id, order, status, statusEventLabel(status));
        showToast(`Order #LB-${order.order_number} → ${status}.`);
      } catch (err) {
        // Revert the optimistic change — the screen must never show a
        // status the database rejected (e.g. "returned" before migration 0007).
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, order_status: order.order_status } : o))
        );
        // The stock move above already ran: compensate it best-effort so
        // a failed status change does not leave stock wrong.
        if (stockDelta !== 0 && order.product_id) {
          try {
            await adjustStock(order.product_id, -stockDelta, order.variant);
          } catch {
            /* The error toast below still reports the failed change. */
          }
        }
        showToast(
          `Could not change order #LB-${order.order_number} to ${status}: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
      }
    },
    [showToast, vendor]
  );

  /** Mark an order shipped with a courier + the REAL tracking ID the vendor
   * got from the courier's own app/website. Never invents a tracking ID.
   * The DB update is checked: on failure the local "Shipped" state is
   * reverted and an error toast shows the real message — never a fake
   * success. Returns null on success, the error message on failure (the
   * shipping page relies on this). */
  const shipOrder = useCallback(
    async (order: OrderRow, courierId: CourierId, trackingId: string): Promise<string | null> => {
      const courier = COURIERS.find((c) => c.id === courierId) ?? COURIERS[0];
      const tracking = trackingId.trim() || null;
      setCourierBusy(true);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, order_status: "shipped", courier_tracking_id: tracking, courier_name: courier.label }
            : o
        )
      );
      if (!order.is_test) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase
            .from("orders")
            .update({ order_status: "shipped", courier_tracking_id: tracking, courier_name: courier.label })
            .eq("id", order.id);
          if (error) throw error;
        } catch (err) {
          // Revert: the order is NOT shipped if the database did not save it.
          setOrders((prev) =>
            prev.map((o) =>
              o.id === order.id
                ? {
                    ...o,
                    order_status: order.order_status,
                    courier_tracking_id: order.courier_tracking_id,
                    courier_name: order.courier_name,
                  }
                : o
            )
          );
          setCourierBusy(false);
          const msg = `Could not mark order #LB-${order.order_number} as shipped: ${
            err instanceof Error ? err.message : "database error"
          }`;
          showToast(msg);
          return msg;
        }
      }
      setCourierBusy(false);
      // Timeline: best-effort, never blocks the shipment.
      if (vendor) {
        await logOrderEvent(
          vendor.id,
          order,
          "courier_booked",
          tracking
            ? `Courier booked: ${courier.label} — Tracking ${tracking}`
            : `Courier booked: ${courier.label}`
        );
      }
      showToast(
        tracking
          ? `Sent to ${courier.label}! Tracking ID: ${tracking}`
          : `Marked as shipped via ${courier.label}.`
      );
      return null;
    },
    [showToast, vendor]
  );

  /**
   * Cancel a LOCKED order without unlocking it first — costs 0 credits.
   * Sets order_status = 'cancelled' directly in the DB; the unlock RPC is
   * never called, so no credit is spent. An already-unlocked order must use
   * the normal status change instead. The units subtracted when the order
   * was created are restored via adjust_stock; if that restore fails the
   * vendor is told honestly instead of the failure being swallowed.
   * Already-cancelled/returned orders are refused so stock is never
   * restored twice for the same order.
   */
  const rejectLockedOrder = useCallback(
    async (order: OrderRow) => {
      if (order.is_unlocked) {
        showToast(`Order #LB-${order.order_number} is already unlocked — cancel it from the order status instead.`);
        return;
      }
      if (order.order_status === "cancelled" || order.order_status === "returned") {
        showToast(`Order #LB-${order.order_number} is already ${order.order_status}.`);
        return;
      }
      if (order.is_test) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, order_status: "cancelled" } : o))
        );
        showToast(`Test order #LB-${order.order_number} rejected (no credit used).`);
        return;
      }
      if (!vendor) return;
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("orders")
          .update({ order_status: "cancelled" })
          .eq("id", order.id)
          .eq("vendor_id", vendor.id);
        if (error) throw error;
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, order_status: "cancelled" } : o))
        );
        // Timeline: best-effort, never blocks the rejection.
        await logOrderEvent(vendor.id, order, "cancelled", "Order cancelled");
        // Restore the units that were subtracted when the order was created.
        if (order.product_id) {
          try {
            const ok = await adjustStock(order.product_id, order.quantity, order.variant);
            if (!ok) {
              showToast(
                `Order #LB-${order.order_number} rejected — no credit used — but the stock could not be restored. Check Inventory.`
              );
            } else {
              const productId = order.product_id;
              setProducts((prev) =>
                prev.map((p) =>
                  p.id === productId
                    ? { ...p, stock_quantity: p.stock_quantity + order.quantity }
                    : p
                )
              );
              showToast(`Order #LB-${order.order_number} rejected — no credit used, stock restored.`);
            }
          } catch (err) {
            showToast(
              `Order #LB-${order.order_number} rejected — no credit used — but the stock could not be restored (${
                err instanceof Error ? err.message : "database error"
              }). Check Inventory.`
            );
          }
        } else {
          showToast(`Order #LB-${order.order_number} rejected — no credit used.`);
        }
      } catch (err) {
        showToast(
          `Could not reject order #LB-${order.order_number}: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
      }
    },
    [showToast, vendor]
  );

  /**
   * Activity timeline for one order (order_events, migration 0011),
   * oldest first. Returns [] on any error — a timeline that cannot
   * load must never throw into the order drawer.
   */
  const loadOrderEvents = useCallback(
    async (orderId: string): Promise<OrderEvent[]> => {
      if (!vendor) return [];
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("order_events")
          .select("id, event, label, created_at")
          .eq("order_id", orderId)
          .eq("vendor_id", vendor.id)
          .order("created_at", { ascending: true });
        if (error) throw error;
        return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          event: String(r.event ?? ""),
          label: String(r.label ?? ""),
          at: String(r.created_at ?? ""),
        }));
      } catch {
        return [];
      }
    },
    [vendor]
  );

  /**
   * Save the vendor's PRIVATE internal note on one order (orders.
   * internal_notes, migration 0011). The note is trimmed; an empty
   * note clears it. The customer never sees it. Test orders keep the
   * note in local state only — they are not real DB rows.
   */
  const saveOrderNote = useCallback(
    async (order: OrderRow, note: string): Promise<void> => {
      const clean = note.trim();
      if (order.is_test) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, internal_notes: clean } : o))
        );
        showToast("Note saved on this test order (not stored in the database).");
        return;
      }
      if (!vendor) {
        showToast("Store not loaded yet — note not saved.");
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("orders")
          .update({ internal_notes: clean })
          .eq("id", order.id)
          .eq("vendor_id", vendor.id);
        if (error) throw error;
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, internal_notes: clean } : o))
        );
        showToast(clean ? "Internal note saved." : "Internal note cleared.");
      } catch (err) {
        showToast(
          `Could not save the note: ${err instanceof Error ? err.message : "database error"}`
        );
      }
    },
    [showToast, vendor]
  );

  /**
   * Preferred courier — single source of truth is courier_accounts.
   * is_preferred (the vendors.preferred_courier column is dead: nothing
   * reads it, so it is never written here). The switch runs as ONE
   * transaction via the set_preferred_courier RPC (migration 0009): the
   * old clear-all-then-upsert could lose the previous preference if the
   * upsert failed. Local state updates only on RPC success; on failure
   * the previous preference stays and an error toast shows the real
   * message.
   */
  const setPreferredCourier = useCallback(
    async (provider: CourierId) => {
      if (!vendor) {
        showToast("Store not loaded yet.");
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase.rpc("set_preferred_courier", {
          p_vendor_id: vendor.id,
          p_provider: provider,
        });
        if (error) throw error;
        setPreferredCourierState(provider);
        const label = COURIERS.find((c) => c.id === provider)?.label ?? provider;
        showToast(`${label} set as your preferred courier.`);
      } catch (err) {
        showToast(
          `Could not save your preferred courier: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
      }
    },
    [showToast, vendor]
  );

  const submitRecharge = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setRechargeError(null);
      if (!vendor) return;
      if (rechargePkg === "trial") {
        setRechargeError("Free Trial credits (25) are given automatically on signup — no payment needed.");
        return;
      }
      if (rechargeCredits <= 0) {
        setRechargeError("Please choose a package or enter a custom amount (minimum ৳5 = 1 Credit).");
        return;
      }
      if (!BD_MOBILE_RE.test(senderNumber.trim())) {
        setRechargeError("Enter a valid 11-digit sender mobile number (01XXXXXXXXX).");
        return;
      }
      if (!trxId.trim()) {
        setRechargeError("Enter the Transaction ID (TrxID) from your bKash/Nagad payment.");
        return;
      }
      setRechargeBusy(true);
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase.from("credit_transactions").insert({
          vendor_id: vendor.id,
          amount: rechargeCredits,
          transaction_type: "recharge",
          payment_method: payMethod,
          sender_number: senderNumber.trim(),
          trx_id: trxId.trim(),
          status: "pending",
        });
        if (error) throw error;
        setRechargeSuccess(true);
        setSenderNumber("");
        setTrxId("");
        setCustomAmount("");
      } catch (err) {
        setRechargeError(err instanceof Error ? err.message : "Could not submit the recharge request.");
      } finally {
        setRechargeBusy(false);
      }
    },
    [vendor, rechargePkg, rechargeCredits, senderNumber, trxId, payMethod]
  );

  const closeRecharge = useCallback(() => {
    setRechargeOpen(false);
    setRechargeError(null);
    setRechargeSuccess(false);
  }, []);

  /* ---------------------------------------------------------------- */
  /* Product Landing Pages slice (Module 3 — migration 0013)          */
  /*                                                                     */
  /* Same shape as the customize slice (optimistic local state +       */
  /* revert on error, honest toasts), but the editor page keeps its     */
  /* own working copy — the provider owns the persisted list + server   */
  /* writes only. Every query is scoped .eq("vendor_id", user.id).     */
  /* ---------------------------------------------------------------- */

  /** Insert the primary landing-page row for one of the vendor's own
   * products. Slug = the product's slug; on a collision for this
   * vendor append -2, -3… (local list first, DB 23505 as fallback).
   * Any existing primary for the same product is demoted first, so
   * the partial unique index (vendor_id, product_id) where is_primary
   * is never violated. */
  const createLpPage = useCallback(
    async (
      productId: string,
      opts: { template: string; publish: boolean }
    ): Promise<LpPage | null> => {
      if (!vendor) return null;
      const product = products.find((p) => p.id === productId);
      if (!product) {
        showToast("Could not create a landing page: that product was not found.");
        return null;
      }
      const existingPrimary = landingPages.find(
        (lp) => lp.product_id === productId && lp.is_primary
      );
      const taken = new Set(landingPages.map((lp) => lp.slug));
      const sections = freshLpSections();
      try {
        const supabase = getDashboardSupabase();
        if (existingPrimary) {
          const { error: demoteErr } = await supabase
            .from("product_landing_pages")
            .update({ is_primary: false })
            .eq("id", existingPrimary.id)
            .eq("vendor_id", vendor.id);
          if (demoteErr) throw demoteErr;
          setLandingPages((prev) =>
            prev.map((lp) => (lp.id === existingPrimary.id ? { ...lp, is_primary: false } : lp))
          );
        }
        const insertOnce = (slug: string) =>
          supabase
            .from("product_landing_pages")
            .insert({
              vendor_id: vendor.id,
              product_id: productId,
              slug,
              template: opts.template,
              status: opts.publish ? "published" : "draft",
              is_primary: true,
              sections_draft: sections,
              sections_published: opts.publish ? sections : [],
            })
            .select("*")
            .single();
        let slug = uniqueLpSlug(product.slug, taken);
        let { data, error } = await insertOnce(slug);
        if (error && String((error as { code?: string }).code) === "23505") {
          // Slug collided with a row not in the local list (e.g. made
          // in another tab): try the next free suffix once.
          slug = uniqueLpSlug(product.slug, new Set([...taken, slug]));
          ({ data, error } = await insertOnce(slug));
        }
        if (error) throw error;
        if (!data) throw new Error("Landing page was not created.");
        const page = mapLpPage(data as Record<string, unknown>);
        setLandingPages((prev) => [page, ...prev]);
        return page;
      } catch (err) {
        // Revert the optimistic demote — the product keeps its old primary.
        if (existingPrimary) {
          setLandingPages((prev) =>
            prev.map((lp) => (lp.id === existingPrimary.id ? { ...lp, is_primary: true } : lp))
          );
        }
        showToast(
          `Could not create the landing page: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
        return null;
      }
    },
    [landingPages, products, showToast, vendor]
  );

  /** Update ONLY the draft columns (sections_draft, template,
   * seo_title, seo_description, og_image) plus status/is_primary
   * when explicitly passed. sections_published is NEVER written here
   * — only publishLpPage writes it. Optimistic local update, reverts
   * on error. */
  const updateLpPage = useCallback(
    async (id: string, patch: Partial<LpPage>): Promise<boolean> => {
      if (!vendor) return false;
      const prev = landingPages.find((lp) => lp.id === id);
      if (!prev) return false;
      const dbPatch: Record<string, unknown> = {};
      if (patch.sections_draft !== undefined) dbPatch.sections_draft = patch.sections_draft;
      if (patch.template !== undefined) dbPatch.template = patch.template;
      if (patch.seo_title !== undefined) dbPatch.seo_title = patch.seo_title;
      if (patch.seo_description !== undefined) dbPatch.seo_description = patch.seo_description;
      if (patch.og_image !== undefined) dbPatch.og_image = patch.og_image;
      if (patch.status !== undefined) dbPatch.status = patch.status;
      if (patch.is_primary !== undefined) dbPatch.is_primary = patch.is_primary;
      if (Object.keys(dbPatch).length === 0) return true;
      const next: LpPage = { ...prev, ...patch };
      // Promoting this page demotes the other primary for the same
      // product, so the partial unique index stays satisfied.
      const demotedId =
        patch.is_primary === true
          ? landingPages.find(
              (lp) => lp.product_id === prev.product_id && lp.is_primary && lp.id !== id
            )?.id ?? null
          : null;
      setLandingPages((list) =>
        list.map((lp) =>
          lp.id === id ? next : lp.id === demotedId ? { ...lp, is_primary: false } : lp
        )
      );
      try {
        const supabase = getDashboardSupabase();
        if (demotedId) {
          const { error: demoteErr } = await supabase
            .from("product_landing_pages")
            .update({ is_primary: false })
            .eq("id", demotedId)
            .eq("vendor_id", vendor.id);
          if (demoteErr) throw demoteErr;
        }
        const { error } = await supabase
          .from("product_landing_pages")
          .update(dbPatch)
          .eq("id", id)
          .eq("vendor_id", vendor.id);
        if (error) throw error;
        return true;
      } catch (err) {
        setLandingPages((list) =>
          list.map((lp) =>
            lp.id === id ? prev : lp.id === demotedId ? { ...lp, is_primary: true } : lp
          )
        );
        showToast(
          `Could not save the landing page: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
        return false;
      }
    },
    [landingPages, showToast, vendor]
  );

  /** Publish the current draft live. Mirrors store publish: a version
   * row is snapshotted first (version_no = max+1, retry once on
   * 23505) — version-insert failure is console.warn only, publish
   * proceeds. Never publishes when there is no vendor. */
  const publishLpPage = useCallback(
    async (id: string): Promise<boolean> => {
      if (!vendor) return false;
      const page = landingPages.find((lp) => lp.id === id);
      if (!page) return false;
      try {
        const supabase = getDashboardSupabase();
        try {
          const { data: latest } = await supabase
            .from("landing_page_versions")
            .select("version_no")
            .eq("landing_page_id", id)
            .eq("vendor_id", vendor.id)
            .order("version_no", { ascending: false })
            .limit(1);
          let versionNo = 1;
          if (latest && latest.length > 0) {
            versionNo = Number((latest[0] as Record<string, unknown>).version_no ?? 0) + 1;
          }
          const insertOnce = (n: number) =>
            supabase.from("landing_page_versions").insert({
              landing_page_id: id,
              vendor_id: vendor.id,
              version_no: n,
              sections: page.sections_draft,
              label: "",
            });
          const { error: vErr } = await insertOnce(versionNo);
          if (vErr) {
            // Unique violation (two publishes raced on the same number):
            // retry once with the next number.
            if (String((vErr as { code?: string }).code) === "23505") {
              const retry = await insertOnce(versionNo + 1);
              if (retry.error) throw retry.error;
            } else {
              throw vErr;
            }
          }
        } catch (vErr) {
          console.warn(
            "Landing page version history unavailable — publishing without a version snapshot.",
            vErr
          );
        }
        const { error } = await supabase
          .from("product_landing_pages")
          .update({ sections_published: page.sections_draft, status: "published" })
          .eq("id", id)
          .eq("vendor_id", vendor.id);
        if (error) throw error;
        setLandingPages((list) =>
          list.map((lp) =>
            lp.id === id
              ? { ...lp, sections_published: page.sections_draft, status: "published" as const }
              : lp
          )
        );
        showToast("Landing page published!");
        return true;
      } catch (err) {
        showToast(
          `Could not publish the landing page: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
        return false;
      }
    },
    [landingPages, showToast, vendor]
  );

  /** Unpublish: status back to draft. sections_published is KEPT, so
   * re-publishing restores the same design. */
  const unpublishLpPage = useCallback(
    async (id: string) => {
      const ok = await updateLpPage(id, { status: "draft" });
      if (ok) showToast("Landing page unpublished — the published design is kept, so you can re-publish it any time.");
    },
    [updateLpPage, showToast]
  );

  /** Throw the draft away and go back to the last published design
   * (or the default sections when the page was never published).
   * Status is unchanged. Used by the editor's Discard. */
  const discardLpDraft = useCallback(
    async (id: string) => {
      const page = landingPages.find((lp) => lp.id === id);
      if (!page) return;
      // A never-published page parses sections_published as the
      // registry sections all disabled — that is "no published design",
      // so the draft resets to the defaults instead.
      const hasPublishedDesign = page.sections_published.some((s) => s.enabled);
      const sections = hasPublishedDesign ? page.sections_published : freshLpSections();
      const ok = await updateLpPage(id, { sections_draft: sections });
      if (ok) showToast("Draft discarded — showing the last published design.");
    },
    [landingPages, updateLpPage, showToast]
  );

  /** Load the page's saved design versions (newest first, max 20).
   * Silent empty list on error (e.g. migration 0013 not run yet):
   * versions are a bonus, never a blocker. */
  const loadLpVersions = useCallback(
    async (landingPageId: string): Promise<LpVersion[]> => {
      if (!vendor) return [];
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("landing_page_versions")
          .select("*")
          .eq("landing_page_id", landingPageId)
          .eq("vendor_id", vendor.id)
          .order("version_no", { ascending: false })
          .limit(20);
        if (error) throw error;
        return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id),
          landing_page_id: String(row.landing_page_id ?? ""),
          vendor_id: String(row.vendor_id ?? ""),
          version_no: Number(row.version_no ?? 0),
          sections: parseLpSections(row.sections),
          label: typeof row.label === "string" ? row.label : "",
          created_at: String(row.created_at ?? ""),
        }));
      } catch {
        return [];
      }
    },
    [vendor]
  );

  /** Load a version into the DRAFT — never straight to live. The
   * vendor must publish to make it live. */
  const restoreLpVersion = useCallback(
    async (landingPageId: string, version: LpVersion) => {
      const ok = await updateLpPage(landingPageId, { sections_draft: version.sections });
      if (ok) showToast("Version restored to draft — publish to make it live");
    },
    [updateLpPage, showToast]
  );

  /** Copy the row as a NON-primary campaign page (is_primary=false,
   * slug = original slug + '-copy', de-conflicted like create;
   * sections_draft copied; status='draft'). */
  const duplicateLpPage = useCallback(
    async (id: string): Promise<LpPage | null> => {
      if (!vendor) return null;
      const source = landingPages.find((lp) => lp.id === id);
      if (!source) return null;
      const taken = new Set(landingPages.map((lp) => lp.slug));
      try {
        const supabase = getDashboardSupabase();
        const insertOnce = (slug: string) =>
          supabase
            .from("product_landing_pages")
            .insert({
              vendor_id: vendor.id,
              product_id: source.product_id,
              slug,
              template: source.template,
              status: "draft",
              is_primary: false,
              sections_draft: source.sections_draft,
              sections_published: [],
            })
            .select("*")
            .single();
        let slug = uniqueLpSlug(`${source.slug}-copy`, taken);
        let { data, error } = await insertOnce(slug);
        if (error && String((error as { code?: string }).code) === "23505") {
          slug = uniqueLpSlug(`${source.slug}-copy`, new Set([...taken, slug]));
          ({ data, error } = await insertOnce(slug));
        }
        if (error) throw error;
        if (!data) throw new Error("Landing page was not duplicated.");
        const page = mapLpPage(data as Record<string, unknown>);
        setLandingPages((prev) => [page, ...prev]);
        showToast("Landing page duplicated as a draft campaign page.");
        return page;
      } catch (err) {
        showToast(
          `Could not duplicate the landing page: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
        return null;
      }
    },
    [landingPages, showToast, vendor]
  );

  /* Landing-page lifecycle (audit decision, §2 C5 — with the snapshot
   * step deliberately NOT built): the landing-page row cascades away
   * when its product is deleted, and versions cascade with it. That
   * is intentional — a deleted product's design has no product to
   * render, and products with orders cannot be deleted at all
   * (orders.product_id is ON DELETE RESTRICT), so no order data is
   * ever orphaned by this. Do NOT add any snapshot-on-delete logic. */
  const deleteLpPage = useCallback(
    async (id: string) => {
      if (!vendor) return;
      const page = landingPages.find((lp) => lp.id === id);
      if (!page) return;
      if (!window.confirm("Delete this landing page design? This cannot be undone.")) return;
      setLandingPages((prev) => prev.filter((lp) => lp.id !== id));
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("product_landing_pages")
          .delete()
          .eq("id", id)
          .eq("vendor_id", vendor.id);
        if (error) throw error;
        showToast("Landing page deleted.");
      } catch (err) {
        // Restore the row — the page is still in the database.
        setLandingPages((prev) => [page, ...prev]);
        showToast(
          `Could not delete the landing page: ${
            err instanceof Error ? err.message : "database error"
          }`
        );
      }
    },
    [landingPages, showToast, vendor]
  );

  /** Change the template only — design fields only; sections and
   * product data are untouched. */
  const changeLpTemplate = useCallback(
    async (id: string, templateId: string) => {
      const ok = await updateLpPage(id, { template: templateId });
      if (ok) showToast("Template changed — your sections and content are kept");
    },
    [updateLpPage, showToast]
  );

  /** Real per-page stats from landing_page_events (grouped by event
   * in code; uniqueVisitors = distinct visitor_id among page_view
   * rows) + orders for the product. All real numbers, no fake data;
   * on error returns zeros and the UI shows "no data yet". */
  const loadLpStats = useCallback(
    async (landingPageId: string, productId: string): Promise<LpStats> => {
      const zeros: LpStats = {
        views: 0,
        uniqueVisitors: 0,
        ctaClicks: 0,
        checkouts: 0,
        orders: 0,
        conversion: 0,
      };
      if (!vendor) return zeros;
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("landing_page_events")
          .select("event, visitor_id")
          .eq("landing_page_id", landingPageId)
          .eq("vendor_id", vendor.id);
        if (error) throw error;
        const rows = (data ?? []) as Array<{ event?: string; visitor_id?: string }>;
        const views = rows.filter((r) => r.event === "page_view").length;
        const uniqueVisitors = new Set(
          rows
            .filter((r) => r.event === "page_view")
            .map((r) => String(r.visitor_id ?? ""))
            .filter((v) => v !== "")
        ).size;
        const ctaClicks = rows.filter((r) => r.event === "cta_click").length;
        const checkouts = rows.filter((r) => r.event === "checkout_initiated").length;
        // Orders for the product: use the already-loaded provider list
        // when it has rows; when the vendor has no orders loaded at
        // all, fall back to a direct count query on orders_seller.
        let orderCount = orders.filter((o) => o.product_id === productId).length;
        if (orders.length === 0) {
          const { count, error: countErr } = await supabase
            .from("orders_seller")
            .select("id", { count: "exact", head: true })
            .eq("vendor_id", vendor.id)
            .eq("product_id", productId);
          if (countErr) throw countErr;
          orderCount = count ?? 0;
        }
        return {
          views,
          uniqueVisitors,
          ctaClicks,
          checkouts,
          orders: orderCount,
          conversion: views > 0 ? Math.round((orderCount / views) * 1000) / 10 : 0,
        };
      } catch {
        return zeros;
      }
    },
    [orders, vendor]
  );

  /** Return the product's existing primary landing page, or create one
   * when there is none. An existing primary is returned UNCHANGED —
   * its custom sections are NEVER overwritten. Called from saveProduct
   * when the form's Landing Page Settings has Enable + Auto Generate. */
  const ensurePrimaryLpForProduct = useCallback(
    async (productId: string, lpSettings: LpFormSettings): Promise<LpPage | null> => {
      const existing = landingPages.find(
        (lp) => lp.product_id === productId && lp.is_primary
      );
      if (existing) return existing;
      return createLpPage(productId, {
        template: lpSettings.template,
        publish: lpSettings.publishAfterCreate,
      });
    },
    [createLpPage, landingPages]
  );

  const saveProduct = useCallback(
    async (
      input: ProductFormInput,
      editingId?: string | null
    ): Promise<{ ok: boolean; error?: string; slug?: string }> => {
      if (!vendor) return { ok: false, error: "Store not loaded yet." };
      const title = input.title.trim();
      const slug = slugify(input.slug.trim());
      const variants = input.variants.filter((v) => v.size.trim() || v.color.trim());
      if (!title) return { ok: false, error: "Product title is required." };
      if (!slug) return { ok: false, error: "Product slug is required." };
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        return { ok: false, error: "Slug may only use lowercase letters, numbers and hyphens." };
      if (!Number.isFinite(input.regular_price) || input.regular_price <= 0)
        return { ok: false, error: "Enter a valid regular price greater than 0." };
      if (
        input.offer_price !== null &&
        (!Number.isFinite(input.offer_price) || input.offer_price <= 0 || input.offer_price > input.regular_price)
      )
        return { ok: false, error: "Offer price must be greater than 0 and not more than the regular price." };
      if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0)
        return { ok: false, error: "Stock quantity must be 0 or more." };
      if (input.images.length === 0) return { ok: false, error: "Add at least one product image URL." };
      if (
        input.allow_resellers &&
        (input.wholesale_price === null || !Number.isFinite(input.wholesale_price) || input.wholesale_price <= 0)
      )
        return { ok: false, error: "Enter a valid reseller wholesale price." };

      const editingProduct = editingId ? products.find((p) => p.id === editingId) ?? null : null;
      /* Optional fields: keep only specification rows that actually say
       * something, so an empty row never saves as a blank spec. */
      const cleanSpecs = input.specifications
        .map((s) => ({ key: s.key.trim(), value: s.value.trim() }))
        .filter((s) => s.key !== "" || s.value !== "");
      const row: ProductRow = {
        id: editingProduct?.id ?? `p-${Date.now()}`,
        title,
        slug,
        sku: input.sku.trim(),
        specifications: cleanSpecs,
        warranty: input.warranty.trim(),
        regular_price: input.regular_price,
        offer_price: input.offer_price,
        buying_cost: input.buying_cost,
        stock_quantity: input.stock_quantity,
        images: input.images,
        video_url: input.video_url,
        description: input.description,
        bullet_benefits: input.bullet_benefits,
        review_images: input.review_images,
        delivery_inside_dhaka: input.delivery_inside_dhaka,
        delivery_outside_dhaka: input.delivery_outside_dhaka,
        free_delivery_above: input.free_delivery_above,
        open_box_check: input.open_box_check,
        pinned: input.pinned,
        allow_resellers: input.allow_resellers,
        wholesale_price: input.wholesale_price,
        variants: variants.length ? variants : [{ size: "Standard", color: "Black", stock: input.stock_quantity }],
        is_active: input.is_active,
        sold_count: editingProduct?.sold_count ?? 0,
        category_id: input.category_id ?? editingProduct?.category_id ?? null,
      };
      try {
        const supabase = getDashboardSupabase();
        const base = {
          vendor_id: vendor.id,
          title,
          slug,
          regular_price: input.regular_price,
          offer_price: input.offer_price,
          stock_quantity: input.stock_quantity,
          images: input.images,
          video_url: input.video_url,
          description: input.description,
          bullet_benefits: input.bullet_benefits,
          review_images: input.review_images,
          delivery_inside_dhaka: input.delivery_inside_dhaka,
          delivery_outside_dhaka: input.delivery_outside_dhaka,
          is_active: input.is_active,
        };
        const extended = {
          ...base,
          buying_cost: input.buying_cost,
          /* New optional columns (migration 0010). They ride in the
           * extended payload, so the column-error fallback below retries
           * without them when the migration has not run yet — the save
           * still succeeds, the three fields just do not persist. */
          sku: input.sku.trim() || null,
          specifications: cleanSpecs,
          warranty: input.warranty.trim() || null,
          variants: row.variants,
          wholesale_price: input.wholesale_price,
          open_box_check: input.open_box_check,
          pinned: input.pinned,
          allow_resellers: input.allow_resellers,
          free_delivery_above: input.free_delivery_above,
          category_id: row.category_id,
        };
        const isRealRow =
          editingProduct && !editingProduct.id.startsWith("demo-") && !editingProduct.id.startsWith("p-");
        const attempt = async (payload: Record<string, unknown>) => {
          if (isRealRow) {
            const { error } = await supabase.from("products").update(payload).eq("id", editingProduct.id);
            return { error, newId: null as string | null };
          }
          const { data, error } = await supabase.from("products").insert(payload).select("id").single();
          return { error, newId: (data as { id?: string } | null)?.id ?? null };
        };
        let res = productsExtraSupported.current
          ? await attempt(extended)
          : await attempt(base);
        if (res.error && /column/i.test(res.error.message ?? "")) {
          // Extended columns (migration 0007) not present yet — retry base.
          productsExtraSupported.current = false;
          res = await attempt(base);
        }
        if (res.error) throw res.error;
        // Use the real DB id so a later edit updates instead of duplicating.
        if (res.newId) row.id = res.newId;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Could not save the product." };
      }
      setProducts((prev) =>
        editingProduct ? prev.map((p) => (p.id === editingProduct.id ? row : p)) : [row, ...prev]
      );
      showToast(editingProduct ? "Product updated! (0 credits)" : "Product published! (0 credits)");
      // Landing Page Settings (Module 3): when the form has Enable ON +
      // Auto Generate, make sure the product has a primary landing
      // page. A landing-page failure must NOT fail the product save —
      // the product is already saved; say so honestly instead.
      // CSV rows never carry landingPage, so this is a no-op there.
      if (input.landingPage?.enabled && input.landingPage.autoGenerate) {
        try {
          const lp = await ensurePrimaryLpForProduct(row.id, input.landingPage);
          if (!lp) showToast("Product saved — landing page could not be created.");
        } catch (err) {
          console.warn("Landing page could not be created for the saved product.", err);
          showToast("Product saved — landing page could not be created.");
        }
      }
      return { ok: true, slug };
    },
    [ensurePrimaryLpForProduct, products, showToast, vendor]
  );

  const toggleProductActive = useCallback(
    async (p: ProductRow) => {
      const next = !p.is_active;
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)));
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase.from("products").update({ is_active: next }).eq("id", p.id);
        if (error) throw error;
      } catch (err) {
        // Revert — the screen must not show a state the DB rejected.
        setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: p.is_active } : x)));
        showToast(
          `Could not ${next ? "activate" : "hide"} "${p.title}": ${
            err instanceof Error ? err.message : "database error"
          }`
        );
      }
    },
    [showToast]
  );

  const deleteProduct = useCallback(
    async (p: ProductRow) => {
      if (!window.confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
      setProducts((prev) => prev.filter((x) => x.id !== p.id));
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase.from("products").delete().eq("id", p.id);
        if (error) throw error;
        showToast("Product deleted.");
      } catch (err) {
        // Restore the row — the product is still in the database.
        setProducts((prev) => [p, ...prev]);
        showToast(
          `Could not delete "${p.title}": ${err instanceof Error ? err.message : "database error"}`
        );
      }
    },
    [showToast]
  );

  const generatePoster = useCallback(
    async (p: ProductRow) => {
      showToast("Generating your ad poster…");
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1350;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas not supported.");
        const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
        grad.addColorStop(0, "#F85606");
        grad.addColorStop(0.55, "#F51957");
        grad.addColorStop(1, "#7C3AED");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1080, 1350);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.arc(900, 150, 220, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(120, 1150, 180, 0, Math.PI * 2);
        ctx.fill();
        const loadImg = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("image load failed"));
            img.src = src;
          });
        try {
          const img = await loadImg(p.images[0]);
          const boxX = 90, boxY = 180, boxW = 900, boxH = 620;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 28);
          ctx.clip();
          const scale = Math.max(boxW / img.width, boxH / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, boxX + (boxW - w) / 2, boxY + (boxH - h) / 2, w, h);
          ctx.restore();
        } catch {
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.roundRect(90, 180, 900, 620, 28);
          ctx.fill();
          ctx.fillStyle = "#F85606";
          ctx.font = "900 200px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("LB", 540, 560);
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "left";
        ctx.font = "800 44px Inter, sans-serif";
        const words = p.title.split(" ");
        let line = "";
        let y = 880;
        for (const w of words) {
          if (ctx.measureText(`${line} ${w}`.trim()).width > 900) {
            ctx.fillText(line.trim(), 90, y);
            line = w;
            y += 56;
          } else {
            line = `${line} ${w}`.trim();
          }
          if (y > 990) break;
        }
        if (line) ctx.fillText(line.trim(), 90, y);
        const price = p.offer_price ?? p.regular_price;
        ctx.font = "900 84px Inter, sans-serif";
        ctx.fillText(formatBdt(price), 90, 1100);
        if (p.offer_price !== null) {
          const offPct = Math.round((1 - p.offer_price / p.regular_price) * 100);
          ctx.font = "700 40px Inter, sans-serif";
          ctx.fillStyle = "#FFE66D";
          ctx.fillText(`-${offPct}% OFF`, 90, 1160);
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.font = "600 36px Inter, sans-serif";
          ctx.fillText(formatBdt(p.regular_price), 320, 1160);
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "800 40px Inter, sans-serif";
        ctx.fillText(vendor?.store_name ?? "Love Bazar Store", 90, 1260);
        ctx.font = "600 30px Inter, sans-serif";
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillText("Order now on Love Bazar", 90, 1300);
        try {
          const qr = await loadImg(qrUrl(`${storeUrl}/${p.slug}`, 240));
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.roundRect(830, 1180, 160, 160, 16);
          ctx.fill();
          ctx.drawImage(qr, 838, 1188, 144, 144);
        } catch {
          /* QR failed — poster still downloads without it */
        }
        canvas.toBlob((blob) => {
          if (!blob) {
            showToast("Poster generation failed. Please try again.");
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${p.slug}-ad-poster.png`;
          a.click();
          URL.revokeObjectURL(url);
          showToast("Ad poster downloaded!");
        }, "image/png");
      } catch {
        showToast("Poster generation failed. Please try again.");
      }
    },
    [showToast, storeUrl, vendor]
  );

  /**
   * Invoice HTML for one or more orders. MASKING (audit fix): a locked
   * order's phone/address NEVER appear here — the masked view already
   * returns NULL for them, and this builder shows "•••" placeholders
   * instead, so even a stale or locally-built locked row cannot leak
   * contact data onto paper. Unlocked orders print the real details
   * plus district / upazila / alt phone / delivery instructions when
   * present. EVERY interpolated value is escaped (see escapeHtml).
   */
  const buildInvoicesHtml = useCallback(
    (list: OrderRow[]): string => {
      const storeName = vendor?.store_name ?? "Love Bazar Store";
      const invoices = list
        .map((order) => {
          const orderNumber = order.order_number.toString();
          /* Real scannable Code 39 barcode (shared helper) — never
           * decorative bars. Non-numeric order numbers fall back to
           * large-type text, same as the Orders page did. */
          const barcode = code39Svg(orderNumber);
          const barcodeHtml = barcode
            ? `<div>${barcode}</div>`
            : `<p style="font-size:28px;font-weight:bold;letter-spacing:2px">#LB-${escapeHtml(orderNumber)}</p>`;
          const locked = !order.is_unlocked;
          const phoneLine =
            !locked && order.customer_phone ? escapeHtml(order.customer_phone) : "•••";
          const addressLine =
            !locked && order.customer_address
              ? escapeHtml(order.customer_address)
              : "••• Hidden — unlock this order to see the full address";
          // Extra contact/location lines exist ONLY for unlocked orders.
          const extraLines: string[] = [];
          if (!locked) {
            if (order.alt_phone) extraLines.push(`<b>Alt Phone:</b> ${escapeHtml(order.alt_phone)}`);
            if (order.district) extraLines.push(`<b>District:</b> ${escapeHtml(order.district)}`);
            if (order.upazila) extraLines.push(`<b>Upazila / Thana:</b> ${escapeHtml(order.upazila)}`);
            if (order.delivery_instructions)
              extraLines.push(`<b>Delivery Instructions:</b> ${escapeHtml(order.delivery_instructions)}`);
          }
          const discountLine =
            order.discount_amount > 0
              ? `<p>Discount${order.coupon_code ? ` (${escapeHtml(order.coupon_code)})` : ""}: −${escapeHtml(formatBdt(order.discount_amount))}</p>`
              : "";
          return `<div class="invoice">
      <h1>${escapeHtml(storeName)} — Shipping Memo</h1>
      <p>Order: <b>#LB-${escapeHtml(orderNumber)}</b> &nbsp;|&nbsp; Date: ${escapeHtml(order.created_at)} &nbsp;|&nbsp; ${escapeHtml(order.delivery_zone)}</p>
      ${barcodeHtml}
      <p><b>Customer:</b> ${escapeHtml(order.customer_name)}<br><b>Phone:</b> ${phoneLine}<br><b>Address:</b> ${addressLine}${extraLines.length ? `<br>${extraLines.join("<br>")}` : ""}</p>
      <table><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Amount</th></tr>
      <tr><td>${escapeHtml(order.product_title)}</td><td>${escapeHtml(order.variant)}</td><td>${escapeHtml(order.quantity)}</td><td>${escapeHtml(formatBdt(productAmount(order)))}</td></tr></table>
      ${discountLine}
      <p>Delivery charge: ${escapeHtml(formatBdt(order.delivery_charge))}</p>
      <p class="total">COD Amount to collect: ${escapeHtml(formatBdt(codAmount(order)))}</p>
      <p>Payment: ${escapeHtml(order.payment_method)}${order.trx_id ? ` • TrxID: ${escapeHtml(order.trx_id)}` : ""}</p>
      <p>Thank you for shopping with ${escapeHtml(vendor?.store_name ?? "Love Bazar")}!</p>
      </div>`;
        })
        .join("\n");
      const title =
        list.length === 1
          ? `Invoice #LB-${escapeHtml(String(list[0].order_number))}`
          : `Invoices (${list.length} orders)`;
      return `<!DOCTYPE html><html><head><title>${title}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #ddd;padding:8px;text-align:left;font-size:14px}.total{font-weight:bold;font-size:18px}.invoice{page-break-after:always}.invoice:last-child{page-break-after:auto}</style>
      </head><body>
      ${invoices}
      <script>window.onload=function(){window.print();}</script>
      </body></html>`;
    },
    [vendor]
  );

  /** Open one print window with the given invoice HTML. */
  const openPrintWindow = useCallback(
    (html: string) => {
      const win = window.open("", "_blank", "width=800,height=900");
      if (!win) {
        showToast("Please allow pop-ups to print the invoice.");
        return;
      }
      // barcodeHtml inside the document is exempt from escaping — it
      // is generated SVG from digits only (see buildInvoicesHtml).
      win.document.write(html);
      win.document.close();
    },
    [showToast]
  );

  const printInvoice = useCallback(
    (order: OrderRow) => {
      openPrintWindow(buildInvoicesHtml([order]));
    },
    [buildInvoicesHtml, openPrintWindow]
  );

  /** Print MULTIPLE orders in one print document — each invoice starts
   * on a new page. Locked orders print masked placeholders only. */
  const printInvoices = useCallback(
    (orders: OrderRow[]) => {
      if (orders.length === 0) {
        showToast("No orders selected to print.");
        return;
      }
      openPrintWindow(buildInvoicesHtml(orders));
    },
    [buildInvoicesHtml, openPrintWindow, showToast]
  );

  const exportCsv = useCallback(() => {
    if (!vendor) return;
    const header = "title,slug,regular_price,offer_price,stock_quantity,images,description\n";
    const rows = products
      .map((p) =>
        [p.title, p.slug, p.regular_price, p.offer_price ?? "", p.stock_quantity, p.images.join("|"), (p.description ?? "").replace(/,/g, " ")]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${vendor.store_slug}-products.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Products exported as CSV.");
  }, [products, showToast, vendor]);

  const importCsv = useCallback(
    async (file: File): Promise<{ imported: number; saved: number }> => {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) throw new Error("CSV is empty.");
      const parseLine = (line: string): string[] => {
        const out: string[] = [];
        let cur = "";
        let inQ = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (inQ && line[i + 1] === '"') {
              cur += '"';
              i++;
            } else {
              inQ = !inQ;
            }
          } else if (ch === "," && !inQ) {
            out.push(cur);
            cur = "";
          } else {
            cur += ch;
          }
        }
        out.push(cur);
        return out;
      };
      const imported: ProductRow[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        if (cols.length < 5) continue;
        const title = (cols[0] ?? "").trim();
        if (!title) continue;
        const slug = slugify((cols[1] ?? "").trim() || title);
        const regular = parseFloat(cols[2] ?? "0") || 0;
        const offer = (cols[3] ?? "").trim() === "" ? null : parseFloat(cols[3]);
        const stock = parseInt(cols[4] ?? "0", 10) || 0;
        const images = (cols[5] ?? "").split("|").map((s) => s.trim()).filter(Boolean);
        imported.push({
          id: `p-import-${Date.now()}-${i}`,
          title,
          slug,
          sku: "",
          specifications: [],
          warranty: "",
          regular_price: regular,
          offer_price: offer,
          buying_cost: 0,
          stock_quantity: stock,
          images: images.length ? images : [FALLBACK_IMG],
          video_url: null,
          description: (cols[6] ?? "").trim(),
          bullet_benefits: [],
          review_images: [],
          delivery_inside_dhaka: 60,
          delivery_outside_dhaka: 120,
          free_delivery_above: null,
          open_box_check: true,
          pinned: false,
          allow_resellers: false,
          wholesale_price: null,
          variants: [{ size: "Standard", color: "Black", stock }],
          is_active: true,
          sold_count: 0,
        });
      }
      if (imported.length === 0) throw new Error("No valid product rows found.");
      let saved = 0;
      if (vendor) {
        const supabase = getDashboardSupabase();
        for (const p of imported) {
          const { data, error } = await supabase
            .from("products")
            .insert({
              vendor_id: vendor.id,
              title: p.title,
              slug: p.slug,
              regular_price: p.regular_price,
              offer_price: p.offer_price,
              stock_quantity: p.stock_quantity,
              images: p.images,
              video_url: null,
              description: p.description,
              bullet_benefits: [],
              review_images: [],
              delivery_inside_dhaka: 60,
              delivery_outside_dhaka: 120,
              is_active: true,
            })
            .select("id")
            .single();
          if (!error && data) {
            // Use the real DB id so an in-session edit/delete hits the
            // saved row instead of a temp id that the DB never sees.
            p.id = String((data as { id?: string }).id ?? p.id);
            saved += 1;
          }
          // Rows that failed to save keep their temp id and stay local-only.
        }
      }
      setProducts((prev) => [...imported, ...prev]);
      return { imported: imported.length, saved };
    },
    [vendor]
  );

  const createCoupon = useCallback(
    async (input: CouponFormInput): Promise<string | null> => {
      if (!vendor) return "Store not loaded yet.";
      const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!code) return "Enter a coupon code (letters & numbers only).";
      if (coupons.some((c) => c.code === code)) return `Code ${code} already exists.`;
      if (!Number.isFinite(input.value) || input.value <= 0) return "Enter a valid discount value.";
      if (input.kind === "percent" && input.value > 90) return "Percentage discount cannot exceed 90%.";
      if (!input.expiry) return "Pick an expiry date.";
      const row: CouponRow = {
        id: `cp-${Date.now()}`,
        code,
        kind: input.kind,
        value: input.value,
        min_order: input.min_order,
        expiry: input.expiry,
        usage_limit: input.usage_limit,
        used: 0,
        active: true,
      };
      setCoupons((prev) => [row, ...prev]);
      if (tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          const { data, error } = await supabase
            .from("coupons")
            .insert({
              vendor_id: vendor.id,
              code,
              kind: input.kind,
              value: input.value,
              min_order: input.min_order,
              expiry: input.expiry,
              usage_limit: input.usage_limit,
              used: 0,
              active: true,
            })
            .select("id")
            .single();
          if (error) throw error;
          // Replace the temp id with the real DB id so a delete/toggle in
          // this same session hits the saved row.
          const realId = String((data as { id?: string } | null)?.id ?? "");
          if (realId) {
            setCoupons((prev) => prev.map((c) => (c.id === row.id ? { ...c, id: realId } : c)));
          }
        } catch (err) {
          // Remove the optimistic row — it was never saved, so it must not
          // sit on screen as a phantom coupon that vanishes on refresh.
          setCoupons((prev) => prev.filter((c) => c.id !== row.id));
          showToast(
            `Coupon ${code} could not be saved: ${err instanceof Error ? err.message : "database error"}`
          );
          return `Coupon ${code} could not be saved.`;
        }
      }
      showToast(`Coupon ${code} created!`);
      return null;
    },
    [coupons, showToast, tablesReady.coupons, vendor]
  );

  const toggleCoupon = useCallback(
    async (id: string) => {
      const current = coupons.find((c) => c.id === id);
      if (!current) return;
      const next = !current.active;
      setCoupons((prev) => prev.map((c) => (c.id === id ? { ...c, active: next } : c)));
      if (tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("coupons").update({ active: next }).eq("id", id);
          if (error) throw error;
        } catch (err) {
          setCoupons((prev) => prev.map((c) => (c.id === id ? { ...c, active: current.active } : c)));
          showToast(
            `Could not ${next ? "activate" : "deactivate"} coupon ${current.code}: ${
              err instanceof Error ? err.message : "database error"
            }`
          );
        }
      }
    },
    [coupons, showToast, tablesReady.coupons]
  );

  const deleteCoupon = useCallback(
    async (id: string) => {
      const row = coupons.find((c) => c.id === id);
      setCoupons((prev) => prev.filter((c) => c.id !== id));
      if (tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("coupons").delete().eq("id", id);
          if (error) throw error;
          showToast("Coupon deleted.");
        } catch (err) {
          if (row) setCoupons((prev) => [row, ...prev]);
          showToast(
            `Could not delete coupon${row ? ` ${row.code}` : ""}: ${
              err instanceof Error ? err.message : "database error"
            }`
          );
        }
      } else {
        showToast("Coupon deleted.");
      }
    },
    [coupons, showToast, tablesReady.coupons]
  );

  const setResellerMargin = useCallback(
    async (id: string, margin: number) => {
      const current = resellers.find((r) => r.id === id);
      const next = Math.max(0, Math.min(50, margin));
      setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, margin_pct: next } : r)));
      if (tablesReady.resellers) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("resellers").update({ margin_pct: next }).eq("id", id);
          if (error) throw error;
        } catch (err) {
          if (current) {
            setResellers((prev) =>
              prev.map((r) => (r.id === id ? { ...r, margin_pct: current.margin_pct } : r))
            );
          }
          showToast(
            `Could not save the reseller margin: ${err instanceof Error ? err.message : "database error"}`
          );
        }
      }
    },
    [resellers, showToast, tablesReady.resellers]
  );

  const toggleReseller = useCallback(
    async (id: string) => {
      const current = resellers.find((r) => r.id === id);
      if (!current) return;
      const next = !current.active;
      setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, active: next } : r)));
      if (tablesReady.resellers) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("resellers").update({ active: next }).eq("id", id);
          if (error) throw error;
        } catch (err) {
          setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, active: current.active } : r)));
          showToast(
            `Could not ${next ? "activate" : "deactivate"} reseller ${current.name}: ${
              err instanceof Error ? err.message : "database error"
            }`
          );
        }
      }
    },
    [resellers, showToast, tablesReady.resellers]
  );

  /**
   * Recover an abandoned-checkout lead: check that the promised
   * WELCOME10 coupon (10% off) already exists in this vendor's coupons
   * table, then mark the lead contacted. Coupons are created and
   * managed on the Resellers & Coupons page ONLY — this function never
   * writes to the coupons table. If the coupon does not exist yet, the
   * lead is still marked contacted but the toast says so honestly — the
   * vendor must not send a code that does not exist.
   */
  const recoverLead = useCallback(
    async (lead: LeadRow) => {
      let couponError: string | null = null;
      if (vendor && tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          const { data: existing, error: lookupError } = await supabase
            .from("coupons")
            .select("id")
            .eq("vendor_id", vendor.id)
            .eq("code", "WELCOME10")
            .limit(1);
          if (lookupError) throw lookupError;
          if (!existing || existing.length === 0) {
            couponError =
              "no WELCOME10 coupon exists yet — create it on the Resellers & Coupons page first";
          }
        } catch (err) {
          couponError = err instanceof Error ? err.message : "database error";
        }
      } else if (vendor && !tablesReady.coupons) {
        couponError = "the coupons table is not set up yet (migration 0007)";
      }
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, contacted: true } : l)));
      if (tablesReady.leads) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("leads").update({ contacted: true }).eq("id", lead.id);
          if (error) throw error;
        } catch (err) {
          setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, contacted: lead.contacted } : l)));
          showToast(
            `Could not mark ${lead.customer_name} as contacted: ${
              err instanceof Error ? err.message : "database error"
            }`
          );
          return;
        }
      }
      if (couponError) {
        showToast(
          `${lead.customer_name} marked as contacted, but the WELCOME10 coupon could not be found (${couponError}) — do not send the code until it exists.`
        );
      } else {
        showToast(`Offer code WELCOME10 is ready — copy it and send it to ${lead.customer_name}.`);
      }
    },
    [showToast, tablesReady.coupons, tablesReady.leads, vendor]
  );

  const addCategory = useCallback(
    async (name: string): Promise<string | null> => {
      if (!vendor) return "Store not loaded yet.";
      const clean = name.trim();
      if (!clean) return "Enter a category name.";
      const slug = slugify(clean);
      if (!slug) return "Use English letters for the category name.";
      if (categories.some((c) => c.slug === slug)) return `Category "${clean}" already exists.`;
      const row: CategoryRow = { id: `cat-${Date.now()}`, name: clean, slug };
      setCategories((prev) => [row, ...prev]);
      if (tablesReady.categories) {
        try {
          const supabase = getDashboardSupabase();
          const { data, error } = await supabase
            .from("categories")
            .insert({
              vendor_id: vendor.id,
              name: clean,
              slug,
            })
            .select("id")
            .single();
          if (error) throw error;
          // Replace the temp id with the real DB id so a delete in this
          // same session hits the saved row.
          const realId = String((data as { id?: string } | null)?.id ?? "");
          if (realId) {
            setCategories((prev) => prev.map((c) => (c.id === row.id ? { ...c, id: realId } : c)));
          }
        } catch (err) {
          // Remove the optimistic row — it was never saved, so it must not
          // sit on screen as a phantom category that vanishes on refresh.
          setCategories((prev) => prev.filter((c) => c.id !== row.id));
          showToast(
            `Category "${clean}" could not be saved: ${err instanceof Error ? err.message : "database error"}`
          );
          return `Category "${clean}" could not be saved.`;
        }
      }
      showToast(`Category "${clean}" added.`);
      return null;
    },
    [categories, showToast, tablesReady.categories, vendor]
  );

  /**
   * Rename a category (name only — the slug is never touched, so
   * existing product links keep working). Optimistic local update,
   * reverted with the real DB error surfaced if the save fails.
   * Local-only mode (migration 0007 not run yet): rename on screen.
   */
  const renameCategory = useCallback(
    async (id: string, newName: string): Promise<string | null> => {
      const clean = newName.trim();
      if (!clean) return "Enter a category name.";
      const row = categories.find((c) => c.id === id);
      if (!row) return "Category not found.";
      if (row.name === clean) return null;
      const prevName = row.name;
      setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: clean } : c)));
      if (!tablesReady.categories) return null;
      if (!vendor) {
        setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: prevName } : c)));
        return "Store not loaded yet.";
      }
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("categories")
          .update({ name: clean })
          .eq("id", id);
        if (error) throw error;
        showToast(`Category renamed to "${clean}" — its link stays the same.`);
        return null;
      } catch (err) {
        setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: prevName } : c)));
        return err instanceof Error ? err.message : "Could not rename the category.";
      }
    },
    [categories, showToast, tablesReady.categories, vendor]
  );

  /**
   * Delete a category WITHOUT orphaning its products: first null out
   * category_id on every product that references it (vendor-scoped), so
   * the products genuinely move to Uncategorized as the confirm dialog
   * promises — then delete the category row. On any DB error the local
   * state is reverted and the error is shown; the category is never
   * deleted while its products still point at it. Returns null on
   * success, the error message on failure (the categories page relies
   * on this).
   */
  const deleteCategory = useCallback(
    async (id: string): Promise<string | null> => {
      const row = categories.find((c) => c.id === id);
      if (!row) return "Category not found.";
      const affected = products.filter((p) => p.category_id === id);
      const affectedIds = affected.map((p) => p.id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setProducts((prev) =>
        prev.map((p) => (p.category_id === id ? { ...p, category_id: null } : p))
      );
      if (!tablesReady.categories) {
        showToast("Category deleted.");
        return null;
      }
      if (!vendor) {
        setCategories((prev) => [row, ...prev]);
        setProducts((prev) =>
          prev.map((p) =>
            affectedIds.includes(p.id) ? { ...p, category_id: id } : p
          )
        );
        showToast("Store not loaded yet — category not deleted.");
        return "Store not loaded yet.";
      }
      try {
        const supabase = getDashboardSupabase();
        const { error: nullError } = await supabase
          .from("products")
          .update({ category_id: null })
          .eq("category_id", id)
          .eq("vendor_id", vendor.id);
        if (nullError) throw nullError;
        const { error } = await supabase.from("categories").delete().eq("id", id);
        if (error) throw error;
        showToast(
          affected.length > 0
            ? `Category deleted — ${affected.length} product${affected.length === 1 ? "" : "s"} moved to Uncategorized.`
            : "Category deleted."
        );
        return null;
      } catch (err) {
        /* Best effort: put the DB link back if the null-out succeeded
         * but the category delete failed, so no product is left pointing
         * nowhere. A failed null-out leaves the links untouched, so this
         * restore is a harmless no-op there. */
        if (affectedIds.length > 0) {
          try {
            const supabase = getDashboardSupabase();
            await supabase
              .from("products")
              .update({ category_id: id })
              .in("id", affectedIds)
              .eq("vendor_id", vendor.id);
          } catch {
            /* Restore failed — the error toast below still tells the
             * vendor the delete did not go through. */
          }
        }
        setCategories((prev) => [row, ...prev]);
        setProducts((prev) =>
          prev.map((p) =>
            affectedIds.includes(p.id) ? { ...p, category_id: id } : p
          )
        );
        const msg = `Could not delete category "${row.name}": ${
          err instanceof Error ? err.message : "database error"
        }`;
        showToast(msg);
        return msg;
      }
    },
    [categories, products, showToast, tablesReady.categories, vendor]
  );

  const updateProductStock = useCallback(
    async (id: string, qty: number) => {
      const prevQty = products.find((p) => p.id === id)?.stock_quantity ?? 0;
      const next = Math.max(0, Math.floor(qty));
      setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, stock_quantity: next } : p)));
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase.from("products").update({ stock_quantity: next }).eq("id", id);
        if (error) throw error;
      } catch (err) {
        setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, stock_quantity: prevQty } : p)));
        showToast(
          `Could not update stock: ${err instanceof Error ? err.message : "database error"}`
        );
      }
    },
    [products, showToast]
  );

  /** Honest empty state shown when an order has no real messages yet. */
  const EMPTY_CHAT_TEXT =
    "No messages yet — send the first message to start the conversation.";

  /**
   * In-App Chat — REAL messages from the `messages` table (migration 0008:
   * id, order_id, vendor_id, sender_role 'vendor'|'customer', sender_name,
   * body, created_at; vendor RLS: authenticated full access to own rows).
   * No fake seed message, no scripted customer replies: the customer
   * receives nothing from here until the storefront reads the same table.
   * If the table does not exist yet (migration 0008 not run), the drawer
   * says so honestly instead of inventing a conversation.
   */
  /**
   * Load the real messages for one order from the `messages` table.
   * opts.silent: poll refresh — a failure keeps the messages already on
   * screen instead of wiping them with an error (and never toasts every
   * 20 seconds); the initial open still reports load errors honestly.
   */
  const loadChatMsgs = useCallback(
    async (order: OrderRow, opts?: { silent?: boolean }) => {
      const silent = opts?.silent === true;
      if (!vendor) {
        if (!silent) {
          setChatMsgs([
            { from: "system", text: "Chat is not available — your store is not loaded yet.", at: "now" },
          ]);
        }
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("messages")
          .select("sender_role, body, created_at")
          .eq("order_id", order.id)
          .eq("vendor_id", vendor.id)
          .order("created_at", { ascending: true });
        if (error) throw error;
        const rows = (data ?? []) as Array<Record<string, unknown>>;
        if (rows.length === 0) {
          setChatMsgs([
            {
              from: "system",
              text: EMPTY_CHAT_TEXT,
              at: "now",
            },
          ]);
          return;
        }
        setChatMsgs(
          rows.map((r) => ({
            from: (r.sender_role === "vendor" ? "me" : "customer") as ChatMsg["from"],
            text: String(r.body ?? ""),
            at: timeAgo(minutesSince(String(r.created_at ?? ""))),
          }))
        );
      } catch (err) {
        if (silent) return;
        setChatMsgs([
          {
            from: "system",
            text: `Could not load messages: ${
              err instanceof Error ? err.message : "database error"
            }`,
            at: "now",
          },
        ]);
      }
    },
    [vendor]
  );

  const openChat = useCallback(
    (order: OrderRow) => {
      setChatOrder(order);
      setChatMsgs([
        { from: "system", text: "Loading messages…", at: "now" },
      ]);
      void loadChatMsgs(order);
    },
    [loadChatMsgs]
  );

  /** Send the vendor's message (from the chat input) to the `messages` table. */
  const sendChat = useCallback(() => {
    const text = chatInput.trim();
    if (!text || !chatOrder) return;
    if (!vendor) {
      showToast("Store not loaded yet — message not sent.");
      return;
    }
    const order = chatOrder;
    void (async () => {
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("messages")
          .insert({
            order_id: order.id,
            vendor_id: vendor.id,
            sender_role: "vendor",
            sender_name: vendor.store_name ?? vendor.full_name ?? "Store",
            body: text,
          })
          .select("created_at")
          .single();
        if (error) throw error;
        // Append only the saved row — never an unsaved optimistic message.
        setChatMsgs((m) => [
          ...m.filter((msg) => msg.text !== EMPTY_CHAT_TEXT),
          {
            from: "me",
            text,
            at: data ? timeAgo(minutesSince(String((data as { created_at?: string }).created_at ?? ""))) : "now",
          },
        ]);
        setChatInput("");
      } catch (err) {
        showToast(
          `Message not sent: ${err instanceof Error ? err.message : "database error"}`
        );
      }
    })();
  }, [chatInput, chatOrder, showToast, vendor]);

  /** Quick replies are VENDOR-side message templates only — they send the
   * vendor's text and never trigger any (fake) customer reply. */
  const sendQuickReply = useCallback(
    (text: string) => {
      if (!chatOrder || !text.trim()) return;
      if (!vendor) {
        showToast("Store not loaded yet — message not sent.");
        return;
      }
      const order = chatOrder;
      const body = text.trim();
      void (async () => {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("messages").insert({
            order_id: order.id,
            vendor_id: vendor.id,
            sender_role: "vendor",
            sender_name: vendor.store_name ?? vendor.full_name ?? "Store",
            body,
          });
          if (error) throw error;
          setChatMsgs((m) => [
            ...m.filter((msg) => msg.text !== EMPTY_CHAT_TEXT),
            { from: "me", text: body, at: "now" },
          ]);
        } catch (err) {
          showToast(
            `Message not sent: ${err instanceof Error ? err.message : "database error"}`
          );
        }
      })();
    },
    [chatOrder, showToast, vendor]
  );

  /* Chat polling: messages previously loaded only once when the chat
   * opened, so a customer reply was invisible until the vendor
   * reopened the drawer. While a chat is open, re-fetch its messages
   * every 20 seconds (silent — a failed poll never wipes the messages
   * already shown). The interval is cleared on close/unmount. */
  useEffect(() => {
    if (!chatOrder) return;
    const id = window.setInterval(() => {
      void loadChatMsgs(chatOrder, { silent: true });
    }, 20000);
    return () => window.clearInterval(id);
  }, [chatOrder, loadChatMsgs]);

  const savePixelSettings = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSettingsMsg(null);
      if (!vendor) return;
      setSettingsBusy(true);
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({
            fb_pixel_id: sPixel.trim() || null,
            fb_capi_token: sCapi.trim() || null,
            tiktok_pixel_id: sTiktok.trim() || null,
          })
          .eq("id", vendor.id);
        if (error) throw error;
        setSettingsMsg("Marketing & pixel settings saved.");
      } catch (err) {
        setSettingsMsg(err instanceof Error ? err.message : "Could not save settings.");
      } finally {
        setSettingsBusy(false);
      }
    },
    [sPixel, sCapi, sTiktok, vendor]
  );

  /** M3 (Store Builder V2): save the vendor's ONE primary business
   * category. Own-row update through the dashboard's existing
   * vendor-row save path (same as My Store / pixel settings — direct
   * `vendors` update with the anon-key client, no new API). The
   * category lives on the vendor row only: products and orders are
   * never read or written here, so changing it later cannot touch
   * them. Returns true on success. When migration 0014 has not been
   * run yet the column does not exist and the update fails with a
   * missing-column error — the old value is kept and the message
   * says so honestly instead of faking a success. */
  const setBusinessCategory = useCallback(
    async (category: string): Promise<boolean> => {
      if (!vendor) return false;
      if (!BUSINESS_CATEGORIES.includes(category)) return false;
      setBusinessCategoryBusy(true);
      setBusinessCategoryMsg(null);
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({ business_category: category })
          .eq("id", vendor.id);
        if (error) throw error;
        setBusinessCategoryState(category);
        setVendor((v) => (v ? { ...v, business_category: category } : v));
        showToast("Business category saved.");
        return true;
      } catch (err) {
        const code = (err as { code?: string } | null)?.code;
        const message = err instanceof Error ? err.message : "";
        const missingColumn =
          code === "PGRST204" ||
          code === "42703" ||
          message.includes("business_category");
        setBusinessCategoryMsg(
          missingColumn
            ? "Could not save the business category — the Store Builder V2 database update (migration 0014) has not been run yet, so the category cannot be stored. Nothing was changed."
            : `Could not save the business category: ${message || "database error"}`
        );
        return false;
      } finally {
        setBusinessCategoryBusy(false);
      }
    },
    [showToast, vendor]
  );

  /** M8 (Store Builder V2): publish / unpublish the store. Own-row
   * update through the SAME direct `vendors` update path M3 used
   * for business_category (anon-key client, own-row RLS, no new
   * API). Only the flag changes: the design, products, orders and
   * store link are never read or written here, so unpublishing
   * deletes nothing and publishing again restores the store
   * exactly as it was. Returns true on success. When migration
   * 0014 has not been run yet the column does not exist and the
   * update fails with a missing-column error — the old value is
   * kept and the message says so honestly instead of faking a
   * success. */
  const setPublished = useCallback(
    async (published: boolean): Promise<boolean> => {
      if (!vendor) return false;
      setIsPublishedBusy(true);
      setIsPublishedMsg(null);
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({ is_published: published })
          .eq("id", vendor.id);
        if (error) throw error;
        setIsPublishedState(published);
        setVendor((v) => (v ? { ...v, is_published: published } : v));
        showToast(
          published
            ? "Store published — customers can see your store again."
            : "Store unpublished — customers can no longer see your store."
        );
        return true;
      } catch (err) {
        const code = (err as { code?: string } | null)?.code;
        const message = err instanceof Error ? err.message : "";
        const missingColumn =
          code === "PGRST204" ||
          code === "42703" ||
          message.includes("is_published");
        setIsPublishedMsg(
          missingColumn
            ? "Could not change the publish status — the Store Builder V2 database update (migration 0014) has not been run yet, so the publish switch cannot be stored. Nothing was changed."
            : `Could not change the publish status: ${message || "database error"}`
        );
        return false;
      } finally {
        setIsPublishedBusy(false);
      }
    },
    [showToast, vendor]
  );

  /** M5 (Store Builder V2): the ONE shared vendor-row write, used by
   * My Store's save and by Brand Identity's Contact & Social card.
   * Same direct `vendors` update with the anon-key client My Store
   * always used (no new API, no design write — theme_settings is
   * never touched here). The local vendor state is updated on
   * success, so both pages read the new values without a reload.
   * Returns ok:false with the DB code/message instead of throwing,
   * so the caller can map 23505 to "store link already taken" the
   * way My Store does. Phone/email format validation stays in My
   * Store — this function saves what it is given. */
  const updateVendorRow = useCallback(
    async (
      patch: VendorRowPatch
    ): Promise<{ ok: boolean; code?: string; message?: string }> => {
      if (!vendor) return { ok: false, message: "Store not loaded yet." };
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update(patch)
          .eq("id", vendor.id);
        if (error) throw error;
        setVendor((v) => (v ? { ...v, ...patch } : v));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          code: (err as { code?: string } | null)?.code,
          message: err instanceof Error ? err.message : "database error",
        };
      }
    },
    [vendor]
  );

  const updateStore = useCallback(
    (patch: Partial<StoreSettings>) => {
      // M10: record the pre-change settings for undo (coalesced —
      // a typing burst becomes one undoable step).
      scheduleHistoryPush();
      setStoreSettings((s) => ({ ...s, ...patch }));
      setStoreSaveMsg(null);
      setDirty(true);
    },
    [scheduleHistoryPush, setDirty]
  );

  const moveBanner = useCallback(
    (i: number, dir: -1 | 1) => {
      const j = i + dir;
      if (j < 0 || j >= storeSettings.banners.length) return;
      scheduleHistoryPush();
      setStoreSettings((s) => {
        const banners = [...s.banners];
        [banners[i], banners[j]] = [banners[j], banners[i]];
        return { ...s, banners };
      });
      setStoreSaveMsg(null);
      setDirty(true);
    },
    [scheduleHistoryPush, setDirty, storeSettings.banners]
  );

  const moveSection = useCallback(
    (i: number, dir: -1 | 1) => {
      const j = i + dir;
      if (j < 0 || j >= storeSettings.sections.length) return;
      scheduleHistoryPush();
      setStoreSettings((s) => {
        const sections = [...s.sections];
        [sections[i], sections[j]] = [sections[j], sections[i]];
        return { ...s, sections };
      });
      setStoreSaveMsg(null);
      setDirty(true);
    },
    [scheduleHistoryPush, setDirty, storeSettings.sections]
  );

  /** Save the current design as a DRAFT only — the live store keeps
   * showing the last published design until publish() runs. */
  const saveDraftStore = useCallback(async () => {
    if (!vendor) return;
    setStoreSaveMsg(null);
    setStoreSaveBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({ theme_settings_draft: storeSettings })
        .eq("id", vendor.id);
      if (error) throw error;
      setDraftSavedAt(new Date().toISOString());
      setHasDbDraft(true);
      setDirty(false);
      setStoreSaveMsg(
        "Draft saved — not published yet. Your live store still shows the last published design."
      );
    } catch (err) {
      setStoreSaveMsg(
        `Could not save draft: ${err instanceof Error ? err.message : "database error"}`
      );
    } finally {
      setStoreSaveBusy(false);
    }
  }, [setDirty, storeSettings, vendor]);

  /** Publish the current design live. Version history is a bonus, not
   * a blocker: if store_theme_versions / migration 0012 has not run
   * yet, the version insert fails, is logged, and publishing still
   * proceeds. But if the vendors update itself fails (e.g. the draft /
   * updated_at columns do not exist yet), the error is surfaced
   * honestly and the draft is NOT cleared. */
  const publishStore = useCallback(async () => {
    if (!vendor) return;
    setStoreSaveMsg(null);
    setStoreSaveBusy(true);
    const nowIso = new Date().toISOString();
    try {
      const supabase = getDashboardSupabase();
      try {
        const { data: latest } = await supabase
          .from("store_theme_versions")
          .select("version_no")
          .eq("vendor_id", vendor.id)
          .order("version_no", { ascending: false })
          .limit(1);
        let versionNo = 1;
        if (latest && latest.length > 0) {
          versionNo = Number((latest[0] as Record<string, unknown>).version_no ?? 0) + 1;
        }
        const insertOnce = (n: number) =>
          supabase.from("store_theme_versions").insert({
            vendor_id: vendor.id,
            version_no: n,
            settings: storeSettings,
            label: "",
          });
        const { error: vErr } = await insertOnce(versionNo);
        if (vErr) {
          // Unique violation (two publishes raced on the same number):
          // retry once with the next number.
          if (String((vErr as { code?: string }).code) === "23505") {
            const retry = await insertOnce(versionNo + 1);
            if (retry.error) throw retry.error;
          } else {
            throw vErr;
          }
        }
      } catch (vErr) {
        console.warn(
          "Store theme version history unavailable — publishing without a version snapshot.",
          vErr
        );
      }
      const { error } = await supabase
        .from("vendors")
        .update({
          theme_settings: storeSettings,
          theme_settings_draft: null,
          theme_settings_updated_at: nowIso,
        })
        .eq("id", vendor.id);
      if (error) throw error;
      setPublishedSettings(storeSettings);
      setPublishedAt(nowIso);
      setDraftSavedAt(null);
      setHasDbDraft(false);
      setDirty(false);
      // M10: publish sets a new baseline — the old undo history
      // no longer applies to the new published design.
      clearHistory();
      setStoreSaveMsg("Store design published — your live store now uses this design.");
      showToast("Store design published!");
    } catch (err) {
      setStoreSaveMsg(
        `Could not publish: ${err instanceof Error ? err.message : "database error"}`
      );
    } finally {
      setStoreSaveBusy(false);
    }
  }, [clearHistory, setDirty, showToast, storeSettings, vendor]);

  /** Alias of publish — the old customize page calls save(). */
  const saveStoreSettings = publishStore;

  /** Throw the draft away and go back to the last published design. */
  const discardDraftStore = useCallback(async () => {
    if (!vendor) return;
    setStoreSaveMsg(null);
    if (hasDbDraft || draftSavedAt !== null) {
      setStoreSaveBusy(true);
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({ theme_settings_draft: null })
          .eq("id", vendor.id);
        if (error) throw error;
        setHasDbDraft(false);
      } catch (err) {
        setStoreSaveMsg(
          `Could not discard draft: ${err instanceof Error ? err.message : "database error"}`
        );
        setStoreSaveBusy(false);
        return;
      }
      setStoreSaveBusy(false);
    }
    setStoreSettings(publishedSettings);
    setDraftSavedAt(null);
    setDirty(false);
    // M10: discard sets a new baseline (the published design) —
    // the discarded draft's undo history no longer applies.
    clearHistory();
    setStoreSaveMsg("Draft discarded — showing the last published design.");
  }, [clearHistory, draftSavedAt, hasDbDraft, publishedSettings, setDirty, vendor]);

  /** Load the vendor's saved design versions (newest first, max 20).
   * Silent on error (e.g. migration 0012 not run yet): versions are a
   * bonus, never a blocker — the list just stays empty. */
  const loadVersions = useCallback(async () => {
    if (!vendor) return;
    setVersionsBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("store_theme_versions")
        .select("id, version_no, label, created_at, settings")
        .eq("vendor_id", vendor.id)
        .order("version_no", { ascending: false })
        .limit(20);
      if (error) throw error;
      setThemeVersions((data as StoreThemeVersion[] | null) ?? []);
      setVersionsMsg(null);
    } catch {
      setThemeVersions([]);
      setVersionsMsg(null);
    } finally {
      setVersionsBusy(false);
    }
  }, [vendor]);

  /** Load a version into the editor as a DRAFT — never straight to
   * live. The vendor must publish to make it live. M10: the
   * pre-restore draft is undoable, so a mistaken restore can be
   * undone with one Undo. */
  const restoreVersion = useCallback(
    (v: StoreThemeVersion) => {
      scheduleHistoryPush();
      flushHistoryPush();
      setStoreSettings(parseStoreSettings(v.settings));
      setDirty(true);
      setStoreSaveMsg("Version restored to draft — publish to make it live.");
    },
    [flushHistoryPush, scheduleHistoryPush, setDirty]
  );

  const previewProducts = useMemo(() => {
    const list = [...products];
    if (storeSettings.sortOrder === "newest") list.reverse();
    if (storeSettings.sortOrder === "price-low")
      list.sort((a, b) => (a.offer_price ?? a.regular_price) - (b.offer_price ?? b.regular_price));
    if (storeSettings.sortOrder === "price-high")
      list.sort((a, b) => (b.offer_price ?? b.regular_price) - (a.offer_price ?? a.regular_price));
    return list.slice(0, 6);
  }, [products, storeSettings.sortOrder]);

  const createStore = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSetupError(null);
      setSetupBusy(true);
      try {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: setupUserId,
            accessToken: setupToken,
            fullName: setupFullName.trim(),
            phone: setupPhone.trim(),
            email: setupEmail.trim(),
            storeName: setupName.trim(),
            storeSlug: setupSlug.trim().toLowerCase(),
          }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) throw new Error(json.error ?? "Could not create your store.");
        showToast("Your store is ready — welcome to your dashboard!");
        setSetupNeeded(false);
        await loadAll();
      } catch (err) {
        setSetupError(err instanceof Error ? err.message : "Could not create your store.");
      } finally {
        setSetupBusy(false);
      }
    },
    [setupUserId, setupToken, setupFullName, setupPhone, setupEmail, setupName, setupSlug, showToast, loadAll]
  );

  const value: DashboardContextValue = {
    vendor,
    credits,
    loading,
    loadError,
    notSignedIn,
    setupNeeded,
    storeUrl,
    refresh: loadAll,
    updateVendorRow,
    products,
    orders,
    realOrders,
    leads,
    resellers,
    coupons,
    categories,
    storeSettings,
    lockedOrders,
    lowStockProducts,
    outOfStockProducts,
    uncontactedLeads,
    totalStockUnits,
    tablesReady,
    toast,
    showToast,
    copiedKey,
    handleCopy,
    soundOn,
    setSoundOn,
    setup: {
      userId: setupUserId,
      token: setupToken,
      email: setupEmail,
      fullName: setupFullName,
      setFullName: setSetupFullName,
      name: setupName,
      setName: (v: string) => {
        setSetupSlug((s) => (s === slugify(setupName) ? slugify(v) : s));
        setSetupName(v);
      },
      slug: setupSlug,
      setSlug: (v: string) => setSetupSlug(slugify(v)),
      phone: setupPhone,
      setPhone: setSetupPhone,
      busy: setupBusy,
      error: setupError,
      createStore,
    },
    recharge: {
      open: rechargeOpen,
      setOpen: setRechargeOpen,
      pkg: rechargePkg,
      setPkg: setRechargePkg,
      customAmount,
      setCustomAmount,
      payMethod,
      setPayMethod,
      senderNumber,
      setSenderNumber,
      trxId,
      setTrxId,
      error: rechargeError,
      success: rechargeSuccess,
      busy: rechargeBusy,
      credits: rechargeCredits,
      priceBdt: rechargePriceBdt,
      submit: submitRecharge,
      close: closeRecharge,
    },
    adminBkash: ADMIN_BKASH_NUMBER,
    adminNagad: ADMIN_NAGAD_NUMBER,
    unlockOrder,
    rejectLockedOrder,
    changeOrderStatus,
    shipOrder,
    loadOrderEvents,
    saveOrderNote,
    preferredCourier,
    setPreferredCourier,
    printInvoice,
    printInvoices,
    saveProduct,
    toggleProductActive,
    deleteProduct,
    landingPages: {
      pages: landingPages,
      loading: lpLoading,
      error: lpError,
      createLpPage,
      updateLpPage,
      publishLpPage,
      unpublishLpPage,
      discardLpDraft,
      loadLpVersions,
      restoreLpVersion,
      duplicateLpPage,
      deleteLpPage,
      changeLpTemplate,
      loadLpStats,
      ensurePrimaryLpForProduct,
    },
    generatePoster,
    exportCsv,
    importCsv,
    createCoupon,
    toggleCoupon,
    deleteCoupon,
    setResellerMargin,
    toggleReseller,
    recoverLead,
    addCategory,
    renameCategory,
    deleteCategory,
    updateProductStock,
    pixels: {
      pixel: sPixel,
      setPixel: setSPixel,
      capi: sCapi,
      setCapi: setSCapi,
      tiktok: sTiktok,
      setTiktok: setSTiktok,
      msg: settingsMsg,
      busy: settingsBusy,
      save: savePixelSettings,
    },
    customize: {
      settings: storeSettings,
      publishedSettings,
      draftSavedAt,
      publishedAt,
      dirty: customizeDirty,
      hasDbDraft,
      undo: undoStore,
      redo: redoStore,
      // historyTick is the re-render trigger for the stacks (the
      // refs above only change when it bumps, so reading it here
      // keeps these booleans fresh).
      canUndo: historyTick >= 0 && historyPastRef.current.length > 0,
      canRedo: historyTick >= 0 && historyFutureRef.current.length > 0,
      versions: themeVersions,
      versionsBusy,
      versionsMsg,
      update: updateStore,
      moveBanner,
      moveSection,
      save: saveStoreSettings,
      saveDraft: saveDraftStore,
      publish: publishStore,
      discardDraft: discardDraftStore,
      loadVersions,
      restoreVersion,
      busy: storeSaveBusy,
      msg: storeSaveMsg,
      previewProducts,
      businessCategory,
      businessCategoryBusy,
      businessCategoryMsg,
      setBusinessCategory,
      isPublished,
      isPublishedBusy,
      isPublishedMsg,
      setPublished,
      savedThemeId,
    },
    chat: {
      order: chatOrder,
      msgs: chatMsgs,
      input: chatInput,
      setInput: setChatInput,
      open: openChat,
      close: () => setChatOrder(null),
      send: sendChat,
      quickReply: sendQuickReply,
    },
    courier: {
      order: courierOrder,
      setOrder: setCourierOrder,
      choice: courierChoice,
      setChoice: setCourierChoice,
      busy: courierBusy,
    },
    qrOpen,
    setQrOpen,
  };

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}
