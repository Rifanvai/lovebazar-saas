"use client";

/**
 * Love Bazar Seller Dashboard — Products.
 * Route: app/dashboard/products/page.tsx
 *
 * Product catalogue for the vendor's own store: search + filter chips,
 * product cards (price, discount, stock, active toggle, edit/delete,
 * copy links, ad poster), a full Add/Edit product modal, and CSV
 * import/export.
 *
 * M2 (Product System): the Add/Edit form is the new 6-section form —
 * (1) Product Information, (2) Images & Video, (3) Pricing & Stock,
 * (4) Variants & Specifications, (5) Delivery Charge, (6) SEO
 * Settings. Sections 1–2 are fully rebuilt (prompt §3A/§3B); section 4
 * is fully rebuilt in M5 (variant axes + combos on lib/variants.ts,
 * prompt §3E/§3F); section 5 is fully rebuilt in M6 (delivery details,
 * return / refund / warranty, prompt §3G/§3H); section 6 is fully
 * rebuilt in M6 (slug + SEO fields + Draft / Published + Preview,
 * prompt §3I/§3J). Section 3 still renders the OLD pricing UI under
 * the new heading (M4 replaces it). Removed from the form in
 * M2 (per Md's direction — the DB columns stay, stored values are
 * preserved, the save payload just stops writing them): reseller /
 * wholesale price, open-box check, pin-to-top, review-image upload.
 * Buying cost stays (private to the seller). Landing Page Settings
 * was also removed in M2 but RESTORED in M10 (per Md's confirmed
 * decision 2026-12-11 ~15:18): it is the last section of the form,
 * below SEO Settings and before the Publish button (placement
 * confirmed ~15:19), and saving auto-generates a landing page from
 * the product info when enabled — exactly as the old form did.
 *
 * All persistence lives in the shared provider (_lib/data.tsx):
 * saveProduct validates + saves (and updates when an id is supplied),
 * toggleProductActive / deleteProduct / generatePoster do the work.
 * CSV import/export live in this page: the import is validated here
 * (shared validator below) and saved row by row through saveProduct,
 * so a failed row never appears in the local list. Import is an
 * UPSERT — a row whose slug already exists for this vendor updates
 * that product instead of being skipped, and blank cells keep the
 * product's current values.
 * This page owns only the form state and passes a plain
 * ProductFormInput object. Real data only — no seeded or invented
 * products.
 */

import { useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ArrowLeft,
  Copy,
  Download,
  Edit,
  Eye,
  Image as ImageIcon,
  Package,
  Pin,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import { getDashboardSupabase, useDashboard, type ProductFormInput } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Toggle,
  inputCls,
} from "../_lib/ui";
import {
  DEFAULT_LP_FORM_SETTINGS,
  FALLBACK_IMG,
  getLpTemplate,
  LP_TEMPLATES,
  LOW_STOCK_AT,
  type CategoryRow,
  type LpFormSettings,
  type ProductRow,
  type ProductSpecification,
  type ProductVariant,
} from "../_lib/types";
import { formatBdt, formatDate } from "../_lib/helpers";
import { MediaUploadButton } from "../_lib/upload";
import { slugify } from "../../../lib/utils/slugify";
import { cn } from "../../../lib/utils/cn";
/** M5 (Product System §3E): variant axes + combos are built on the
 * shared helpers in lib/variants.ts — one variant model for the
 * form, the data layer, the product page and the order route. */
import {
  hasRealVariants,
  normalizeVariantCombo,
  variantAxesOf,
  variantStringOf,
  variantValuesOf,
} from "../../../lib/variants";

/* ------------------------------------------------------------------ */
/* Form state                                                          */
/* ------------------------------------------------------------------ */

/** M5 (Product System §3E): one variant option axis — a name
 * (Size / Color / Material / Model / a custom name such as
 * "Storage") and its values. The combos in FormState.variants are
 * the cartesian product of these axes; no axes = no variants. */
type VariantAxis = { name: string; values: string[] };

/** Preset option axes (prompt §3E). "Other" is the custom-axis
 * input below the presets — the seller types the axis name. */
const PRESET_VARIANT_AXES = ["Color", "Size", "Package", "Model", "Material"];

/** Preset sizes (owner request 2026-12-12): like the district list
 * in checkout, common sizes are already inside the form — the
 * seller taps to select instead of typing. Groups are ordered by
 * the chosen category (Footwear → Shoes first, Clothing →
 * Clothing first); custom typed sizes still work as before. */
const PRESET_SIZE_GROUPS: { label: string; sizes: string[] }[] = [
  { label: "Clothing", sizes: ["S", "M", "L", "XL", "XXL", "3XL"] },
  { label: "Shoes", sizes: ["39", "40", "41", "42", "43", "44", "45"] },
  { label: "Pants / Waist", sizes: ["28", "30", "32", "34", "36", "38"] },
  {
    label: "Kids",
    sizes: ["2-3 Years", "4-5 Years", "6-7 Years", "8-9 Years", "10-11 Years"],
  },
];

/** Preset categories (owner request 2026-12-12): like preset sizes,
 * common categories are already inside the form — a new store with
 * no categories created yet still has real options to select, never
 * an empty "Select a category" dropdown. Selecting a preset that
 * the store does not have yet creates it through the normal
 * category create path and selects it at once. */
const PRESET_CATEGORIES = [
  "Clothing",
  "Footwear",
  "Electronics",
  "Accessories",
  "Home Appliances",
  "Beauty & Personal Care",
  "Sports & Fitness",
  "Toys & Games",
  "Grocery",
  "Health",
  "Automotive",
  "Other",
];

/** M5 (§3E): axis names are case-normalized — first letter capital,
 * rest as typed ("storage" → "Storage"). */
function normalizeAxisName(raw: string): string {
  const name = raw.trim();
  return name === "" ? "" : name.charAt(0).toUpperCase() + name.slice(1);
}

/** M5 (§3E): cartesian product of the axes' values — one combo per
 * combination. Each combo carries its stock / price / SKU / image
 * forward from the previous combos (matched by the canonical
 * variant string), so editing axes never wipes per-combo data.
 * An axis with no values, or no axes at all, yields no combos —
 * that is the honest "no variants" state, not an error. */
function buildVariantCombos(axes: VariantAxis[], prev: ProductVariant[]): ProductVariant[] {
  if (axes.length === 0) return [];
  if (axes.some((a) => a.values.length === 0)) return [];
  const prevByKey = new Map(prev.map((c) => [variantStringOf(c.options), c]));
  const combos: ProductVariant[] = [];
  const walk = (i: number, options: Record<string, string>) => {
    if (i === axes.length) {
      const old = prevByKey.get(variantStringOf(options));
      combos.push({
        options: { ...options },
        stock: old?.stock ?? 0,
        ...(old?.price !== null && old?.price !== undefined ? { price: old.price } : {}),
        ...(old?.sku ? { sku: old.sku } : {}),
        ...(old?.image ? { image: old.image } : {}),
      });
      return;
    }
    for (const value of axes[i].values) {
      walk(i + 1, { ...options, [axes[i].name]: value });
    }
  };
  walk(0, {});
  return combos;
}

type FormState = {
  title: string;
  slug: string;
  /** M6 (Product System §3I): SEO fields. The slug input moved here
   * from Product Information in M6; seo_title is capped at 70 chars,
   * meta_description at 160, seo_keywords at 500. */
  seoTitle: string;
  metaDescription: string;
  seoKeywords: string;
  /** Optional seller stock-keeping code (migration 0010). M2 moves it
   * into Pricing & Stock (§3D) — it lives there from M2. */
  sku: string;
  categoryId: string;
  /** Subcategory: the id of a CHILD category of categoryId (migration
   * 0023, categories.parent_id). "" = none. Saved as the product's
   * category_id (child wins over parent). */
  subcategoryId: string;
  /** M2 (Product System §3A): short description shown on cards. */
  shortDescription: string;
  description: string;
  /** M2 (§3A). */
  brand: string;
  productType: string;
  tags: string[];
  features: string[];
  usageInstructions: string;
  regular: string;
  offer: string;
  /** M4 (Product System §3C): short offer note, e.g. "Buy 2 Get 1
   * Free". Saved as `offer_info` (migration 0023). */
  offerInfo: string;
  buying: string;
  stock: string;
  /** M4 (Product System §3D): per-product low-stock threshold, as
   * typed. "" = platform default LOW_STOCK_AT. Saved as
   * `low_stock_threshold` (migration 0023, number | null). */
  lowStockThreshold: string;
  images: string[];
  /** M3 (Product System §3B): alt text per image, INDEX-ALIGNED with
   * `images` — every reorder / remove / replace moves the matching alt
   * text with its image. Saved as `image_alt_texts` (migration 0023). */
  imageAlts: string[];
  video: string;
  /** Optional seller-entered specification rows (migration 0010). */
  specifications: ProductSpecification[];
  /** Optional seller-entered warranty text (migration 0010). */
  warranty: string;
  /** Benefits — the old bullet-benefit rows, now a chip input (§3A). */
  bullets: string[];
  delIn: string;
  delOut: string;
  freeAbove: string;
  /** M6 (Product System §3G/§3H): delivery & policy fields, as
   * typed. Weight / dimensions "" = unset (saved as null); all
   * policy / warranty texts are free text capped at 500 chars.
   * Saved as weight_kg / package_*_cm / processing_time /
   * delivery_info / return_policy / return_period / refund_policy /
   * replacement_policy / warranty_duration / warranty_details
   * (migration 0023). */
  weightKg: string;
  packageLengthCm: string;
  packageWidthCm: string;
  packageHeightCm: string;
  processingTime: string;
  deliveryInfo: string;
  returnPolicy: string;
  returnPeriod: string;
  refundPolicy: string;
  replacementPolicy: string;
  warrantyDuration: string;
  warrantyDetails: string;
  /** M5 (§3E): the variant option axes (Size / Color / Material /
   * Model / custom). The combos in `variants` are rebuilt from
   * these axes on every change — see buildVariantCombos above. */
  variantAxes: VariantAxis[];
  /** M5 (§3E): one combo per axis-value combination, each with its
   * own stock / price / SKU / image. EMPTY means the product has
   * no variants — the save writes the single placeholder combo
   * { options: { Size: "Standard", Color: "Black" }, stock } for
   * it (see saveProduct). Never force variants on a product that
   * does not need them. */
  variants: ProductVariant[];
  isActive: boolean;
  /** Landing Page Settings (Module 4): passed through to saveProduct
   * so a new product can get an auto-generated landing page. */
  landingPage: LpFormSettings;
};

function emptyForm(): FormState {
  return {
    title: "",
    slug: "",
    seoTitle: "",
    metaDescription: "",
    seoKeywords: "",
    sku: "",
    categoryId: "",
    subcategoryId: "",
    shortDescription: "",
    description: "",
    brand: "",
    productType: "",
    tags: [],
    features: [],
    usageInstructions: "",
    regular: "",
    offer: "",
    offerInfo: "",
    buying: "",
    stock: "10",
    lowStockThreshold: "",
    images: [],
    imageAlts: [],
    video: "",
    specifications: [{ key: "", value: "" }],
    warranty: "",
    bullets: [],
    delIn: "60",
    delOut: "130",
    freeAbove: "",
    weightKg: "",
    packageLengthCm: "",
    packageWidthCm: "",
    packageHeightCm: "",
    processingTime: "",
    deliveryInfo: "",
    returnPolicy: "",
    returnPeriod: "",
    refundPolicy: "",
    replacementPolicy: "",
    warrantyDuration: "",
    warrantyDetails: "",
    /* M5 (§3E): a new product starts with NO variants — no axes,
     * no combos. The save writes the placeholder combo for it. */
    variantAxes: [],
    variants: [],
    isActive: true,
    landingPage: { ...DEFAULT_LP_FORM_SETTINGS },
  };
}

function formFromProduct(p: ProductRow, categories: CategoryRow[]): FormState {
  /* The stored category_id may point at a SUBCATEGORY (a child row):
   * the form splits it back into parent category + subcategory so
   * both selects show the right values. A top-level category (or a
   * category row that no longer exists) lands in categoryId with an
   * empty subcategory. */
  const catRow = categories.find((c) => c.id === p.category_id);
  const categoryId = catRow?.parent_id ?? p.category_id ?? "";
  const subcategoryId = catRow?.parent_id ? catRow.id : "";
  return {
    title: p.title,
    slug: p.slug,
    seoTitle: p.seo_title ?? "",
    metaDescription: p.meta_description ?? "",
    seoKeywords: p.seo_keywords ?? "",
    sku: p.sku ?? "",
    categoryId,
    subcategoryId,
    shortDescription: p.short_description ?? "",
    description: p.description,
    brand: p.brand ?? "",
    productType: p.product_type ?? "",
    tags: [...(p.tags ?? [])],
    features: [...(p.features ?? [])],
    usageInstructions: p.usage_instructions ?? "",
    regular: String(p.regular_price),
    offer: p.offer_price === null ? "" : String(p.offer_price),
    offerInfo: p.offer_info ?? "",
    buying: p.buying_cost ? String(p.buying_cost) : "",
    stock: String(p.stock_quantity),
    lowStockThreshold:
      p.low_stock_threshold === null || p.low_stock_threshold === undefined
        ? ""
        : String(p.low_stock_threshold),
    images: [...p.images],
    /* M3 (§3B): alt texts load index-aligned with the images; a
     * stored image with no alt text gets an empty string so the two
     * arrays stay the same length. */
    imageAlts: p.images.map((_, i) => p.image_alt_texts?.[i] ?? ""),
    video: p.video_url ?? "",
    specifications:
      p.specifications.length > 0
        ? p.specifications.map((s) => ({ ...s }))
        : [{ key: "", value: "" }],
    warranty: p.warranty ?? "",
    bullets: [...p.bullet_benefits],
    delIn: String(p.delivery_inside_dhaka),
    delOut: String(p.delivery_outside_dhaka),
    freeAbove: p.free_delivery_above === null ? "" : String(p.free_delivery_above),
    /* M6 (§3G/§3H): a stored null weight / dimension loads as ""
     * (unset); stored policy / warranty texts load as-is. */
    weightKg:
      p.weight_kg === null || p.weight_kg === undefined ? "" : String(p.weight_kg),
    packageLengthCm:
      p.package_length_cm === null || p.package_length_cm === undefined
        ? ""
        : String(p.package_length_cm),
    packageWidthCm:
      p.package_width_cm === null || p.package_width_cm === undefined
        ? ""
        : String(p.package_width_cm),
    packageHeightCm:
      p.package_height_cm === null || p.package_height_cm === undefined
        ? ""
        : String(p.package_height_cm),
    processingTime: p.processing_time ?? "",
    deliveryInfo: p.delivery_info ?? "",
    returnPolicy: p.return_policy ?? "",
    returnPeriod: p.return_period ?? "",
    refundPolicy: p.refund_policy ?? "",
    replacementPolicy: p.replacement_policy ?? "",
    warrantyDuration: p.warranty_duration ?? "",
    warrantyDetails: p.warranty_details ?? "",
    /* M5 (§3E): the stored placeholder combo { Size: "Standard",
     * Color: "Black" } means "no variants" — it loads as NO axes
     * and NO combos, so the editor shows the honest empty state
     * instead of fake Size/Color options. Real combos load their
     * axes (in canonical order) and their per-combo data. */
    variantAxes: hasRealVariants(p.variants)
      ? variantAxesOf(p.variants).map((axis) => ({
          name: axis,
          values: variantValuesOf(p.variants, axis),
        }))
      : [],
    variants: hasRealVariants(p.variants)
      ? p.variants.map((v) => ({ ...v, options: { ...v.options } }))
      : [],
    isActive: p.is_active,
    /* Landing Page Settings are prefilled by openEdit (from the
     * product's existing primary landing page, when it has one) —
     * a plain product row carries no landing-page data. */
    landingPage: { ...DEFAULT_LP_FORM_SETTINGS },
  };
}

type FilterId = "all" | "active" | "draft" | "out" | "low";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "out", label: "Out of Stock" },
  { id: "low", label: "Low Stock" },
];

/* ------------------------------------------------------------------ */
/* Shared product validation (form + CSV import use the same rules)    */
/* ------------------------------------------------------------------ */

const EMPTY_SLUG_MESSAGE =
  "Use English letters for the product link (e.g. 'blue-shirt') — a Bengali title can't make a link by itself.";
const SLUG_TAKEN_MESSAGE =
  "This link is already used by another product — choose a different link.";

/** M3 (Product System §3B): at most 5 product images (1 main + 4
 * additional). Enforced in the UI and in validateProductInput below. */
const MAX_PRODUCT_IMAGES = 5;

type ProductValidationInput = {
  title: string;
  slug: string;
  /** M2 (Product System §3A): full description and category are
   * required now, same as the form enforces them. */
  description: string;
  category_id: string | null;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  /** M4 (§3D): per-product low-stock threshold. undefined = the
   * caller has no threshold to check (CSV import has no such
   * column); null = platform default. */
  low_stock_threshold?: number | null;
  /** M5 (§3E): variant combos to check (stock whole >= 0, price
   * >= 0 when set). undefined = the caller has no variants to
   * check (CSV import passes no variants). */
  variants?: ProductVariant[];
  images: string[];
  /** M3 (§3B): the product video — an uploaded file URL or an
   * external YouTube/Facebook link. Optional. */
  video?: string;
  /** M6 (Product System §3G): weight / package dimensions, as saved
   * (null = unset). undefined = the caller has no delivery fields
   * to check (CSV import passes none). */
  weight_kg?: number | null;
  package_length_cm?: number | null;
  package_width_cm?: number | null;
  package_height_cm?: number | null;
  /** M6 (§3G/§3H): delivery / policy / warranty free text, capped
   * at 500 characters each. undefined = the caller has none. */
  processing_time?: string;
  delivery_info?: string;
  return_policy?: string;
  return_period?: string;
  refund_policy?: string;
  replacement_policy?: string;
  warranty_duration?: string;
  warranty_details?: string;
  /** M6 (§3I): SEO caps — title 70, meta description 160,
   * keywords 500. undefined = the caller has none. */
  seo_title?: string;
  meta_description?: string;
  seo_keywords?: string;
};

/** Every rule the form enforces, in one place, so the CSV import runs
 * the exact same checks before inserting anything. Returns a list of
 * human-readable problems (empty = valid). */
function validateProductInput(input: ProductValidationInput): string[] {
  const errors: string[] = [];
  if (!input.title.trim()) errors.push("Product title is required.");
  if (!input.slug) {
    errors.push(EMPTY_SLUG_MESSAGE);
  } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    errors.push("Product link may only use lowercase letters, numbers and hyphens.");
  }
  if (!input.description.trim()) errors.push("Product description is required.");
  if (!input.category_id) errors.push("Choose a product category.");
  if (!Number.isFinite(input.regular_price) || input.regular_price <= 0)
    errors.push("price must be greater than ৳0.");
  if (input.offer_price !== null) {
    if (!Number.isFinite(input.offer_price) || input.offer_price <= 0)
      errors.push("offer price must be greater than ৳0.");
    /* M4 (§3C): a sale price must be LOWER than the regular price —
     * equal to it is not a sale (the old rule allowed equal, which
     * rendered a "-0%" badge on the list). */
    else if (input.offer_price >= input.regular_price)
      errors.push("sale price must be lower than the regular price.");
  }
  /* M5 (§3E): every variant combo needs a whole-number stock >= 0
   * and a price >= 0 when set. Checked BEFORE the stock line below,
   * so a bad combo stock reports as a variant error (and the
   * jump-to-section opens Variants) instead of surfacing as a
   * Pricing stock error on the summed total. */
  if (input.variants) {
    if (input.variants.some((v) => !Number.isInteger(v.stock) || v.stock < 0))
      errors.push("Variant stock must be a whole number of 0 or more.");
    if (
      input.variants.some(
        (v) =>
          v.price !== null &&
          v.price !== undefined &&
          (!Number.isFinite(v.price) || v.price < 0)
      )
    )
      errors.push("Variant prices must be 0 or more.");
  }
  if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0)
    errors.push("stock must be 0 or more.");
  /* M4 (§3D): a set threshold must be a whole number >= 0. */
  if (
    input.low_stock_threshold !== null &&
    input.low_stock_threshold !== undefined &&
    (!Number.isInteger(input.low_stock_threshold) || input.low_stock_threshold < 0)
  )
    errors.push("low stock alert must be 0 or more.");
  if (input.images.length === 0) errors.push("Add at least one product image.");
  /* M6 (§3G): a set weight / package dimension must be 0 or more. */
  const m6Numerics: [number | null | undefined, string][] = [
    [input.weight_kg, "Product weight"],
    [input.package_length_cm, "Package length"],
    [input.package_width_cm, "Package width"],
    [input.package_height_cm, "Package height"],
  ];
  for (const [value, label] of m6Numerics) {
    if (value !== null && value !== undefined && (!Number.isFinite(value) || value < 0))
      errors.push(`${label} must be 0 or more.`);
  }
  /* M6 (§3G/§3H): delivery / policy / warranty texts are free text,
   * capped at 500 characters each. */
  const m6Texts: [string | undefined, string][] = [
    [input.processing_time, "Processing time"],
    [input.delivery_info, "Delivery information"],
    [input.return_policy, "Return policy"],
    [input.return_period, "Return period"],
    [input.refund_policy, "Refund policy"],
    [input.replacement_policy, "Replacement policy"],
    [input.warranty_duration, "Warranty duration"],
    [input.warranty_details, "Warranty details"],
  ];
  for (const [value, label] of m6Texts) {
    if (value !== undefined && value.length > 500)
      errors.push(`${label} must be 500 characters or less.`);
  }
  /* M6 (§3I): SEO caps — title 70, meta description 160, keywords 500. */
  if (input.seo_title !== undefined && input.seo_title.length > 70)
    errors.push("SEO title must be 70 characters or less.");
  if (input.meta_description !== undefined && input.meta_description.length > 160)
    errors.push("Meta description must be 160 characters or less.");
  if (input.seo_keywords !== undefined && input.seo_keywords.length > 500)
    errors.push("SEO keywords must be 500 characters or less.");
  /* M3 (§3B): the 5-image cap is enforced on save as well as in the
   * UI, so a CSV row or any other caller cannot sneak in a 6th image. */
  if (input.images.length > MAX_PRODUCT_IMAGES)
    errors.push(`You can add up to ${MAX_PRODUCT_IMAGES} product images.`);
  if (input.video !== undefined && input.video.trim() !== "" && !/^https?:\/\//i.test(input.video.trim()))
    errors.push("Enter a valid video link starting with https://, or upload a video file.");
  return errors;
}

/** Map a save failure to the friendly message vendors see. A DB
 * unique-violation (23505) means the slug is taken. */
function friendlySaveError(error?: string): string {
  if (!error) return "Could not save the product.";
  if (error.includes("23505") || /duplicate key/i.test(error)) return SLUG_TAKEN_MESSAGE;
  return error;
}

/* ------------------------------------------------------------------ */
/* Add Product premium open-card form                                  */
/* Every section is visible as a white card on a light-grey page, in   */
/* the owner-approved demo order. The save validates ALL sections.     */
/* ------------------------------------------------------------------ */
/* M2 (Product System §4): the new 6-section structure. Section 3
 * still renders the OLD pricing UI under the new heading (M4 replaces
 * it); section 4 was rebuilt in M5 (variant axes + combos, prompt
 * §3E/§3F); sections 5 and 6 were rebuilt in M6 (delivery & policies,
 * prompt §3G/§3H; SEO + publishing, prompt §3I/§3J).
 * ------------------------------------------------------------------ */

type FormSectionId = "basic" | "media" | "pricing" | "variants" | "details" | "delivery" | "seo" | "landing";

/** Which section holds the first failing field, so a save error can
 * auto-open that section instead of failing silently inside a
 * collapsed one. Mirrors validateProductInput's checks. */
function firstErrorSection(input: ProductFormInput): FormSectionId | null {
  if (!input.title.trim()) return "basic";
  /* M6 (§3I): the slug input moved from Product Information to SEO
   * Settings, so a bad slug opens that section now. */
  if (!input.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) return "seo";
  if (!input.description.trim()) return "basic";
  if (!input.category_id) return "basic";
  /* M5 (§3E): a bad combo stock / price belongs to Variants — check
   * it BEFORE the stock_quantity line below, which is derived from
   * the summed combo stocks and would otherwise mis-route the
   * error to Pricing. */
  if (
    input.variants.some(
      (v) =>
        !Number.isInteger(v.stock) ||
        v.stock < 0 ||
        (v.price !== null &&
          v.price !== undefined &&
          (!Number.isFinite(v.price) || v.price < 0))
    )
  )
    return "variants";
  if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0) return "pricing";
  if (!Number.isFinite(input.regular_price) || input.regular_price <= 0) return "pricing";
  if (
    input.offer_price !== null &&
    (!Number.isFinite(input.offer_price) ||
      input.offer_price <= 0 ||
      input.offer_price >= input.regular_price)
  )
    return "pricing";
  if (
    input.low_stock_threshold !== null &&
    input.low_stock_threshold !== undefined &&
    (!Number.isInteger(input.low_stock_threshold) || input.low_stock_threshold < 0)
  )
    return "pricing";
  if (input.images.length === 0 || input.images.length > MAX_PRODUCT_IMAGES) return "media";
  if (input.video_url !== null && input.video_url.trim() !== "" && !/^https?:\/\//i.test(input.video_url.trim()))
    return "media";
  /* M6 (§3G/§3H): a bad weight / dimension or an over-long policy /
   * warranty text belongs to Delivery Charge. */
  if (
    [input.weight_kg, input.package_length_cm, input.package_width_cm, input.package_height_cm].some(
      (v) => v !== null && v !== undefined && (!Number.isFinite(v) || v < 0)
    )
  )
    return "delivery";
  if (
    [
      input.processing_time,
      input.delivery_info,
      input.return_policy,
      input.return_period,
      input.refund_policy,
      input.replacement_policy,
    ].some((v) => v !== undefined && v.length > 500)
  )
    return "delivery";
  if (
    [input.warranty_duration, input.warranty_details].some(
      (v) => v !== undefined && v.length > 500
    )
  )
    return "details";
  /* M6 (§3I): an over-long SEO field belongs to SEO Settings. */
  if (
    (input.seo_title !== undefined && input.seo_title.length > 70) ||
    (input.meta_description !== undefined && input.meta_description.length > 160) ||
    (input.seo_keywords !== undefined && input.seo_keywords.length > 500)
  )
    return "seo";
  return null;
}

/** True when the value is a playable video FILE url (.mp4 / .webm) —
 * as opposed to an external YouTube/Facebook link saved earlier. */
function isVideoFileUrl(value: string): boolean {
  return /^\s*https?:\/\/[^\s]+\.(mp4|webm)(\?[^\s]*)?\s*$/i.test(value);
}

/** Professional input styling for the Add/Edit Product form only
 * (presentation upgrade 2026-12-12): larger tap targets and text
 * than the dashboard-wide inputCls, clear focus ring. */
const proInput =
  "h-12 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-[14px] text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#F85606] focus:ring-4 focus:ring-[#F85606]/10";
const proTextarea =
  "w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3 text-[14px] leading-relaxed text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#F85606] focus:ring-4 focus:ring-[#F85606]/10";

function FormSection({
  id,
  title,
  subtitle,
  optional,
  children,
}: {
  id: FormSectionId;
  title: string;
  subtitle: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={`product-form-${id}`}
      className="scroll-mt-4 rounded-[18px] border border-gray-200 bg-white p-4 shadow-[0_2px_10px_rgba(16,24,40,0.06)] sm:p-5"
    >
      <div className="mb-4">
        <h3 className="flex flex-wrap items-center gap-2 text-[19px] font-extrabold tracking-tight text-gray-900">
          {title}
          {optional && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">
              Optional
            </span>
          )}
        </h3>
        <p className="mt-0.5 text-[13px] leading-relaxed text-gray-500">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

/** Multi-value chip input (M2 §3A: tags / features / benefits).
 * Type a value and press Enter or a comma to add it; click × to
 * remove it. Stored as a string array (text[] in the DB). Enter never
 * submits the form — it adds the chip instead. */
function ChipInput({
  values,
  onChange,
  placeholder,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  const addDraft = (raw: string) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const fresh = parts.filter((p) => !values.includes(p));
    if (fresh.length > 0) onChange([...values, ...fresh]);
  };
  return (
    <div className="flex min-h-[48px] flex-wrap items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-2 transition focus-within:border-[#F85606] focus-within:ring-4 focus-within:ring-[#F85606]/10">
      {values.map((v) => (
        <span
          key={v}
          className="flex items-center gap-1 rounded-full bg-orange-50 py-1.5 pl-3 pr-1.5 text-[13px] font-bold text-gray-800 ring-1 ring-orange-100"
        >
          {v}
          <button
            type="button"
            onClick={() => onChange(values.filter((x) => x !== v))}
            aria-label={`Remove ${v}`}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-gray-500 ring-1 ring-gray-200 transition hover:bg-gray-100"
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(",")) {
            addDraft(v);
            setDraft("");
          } else {
            setDraft(v);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addDraft(draft);
            setDraft("");
          }
        }}
        onBlur={() => {
          if (draft.trim()) {
            addDraft(draft);
            setDraft("");
          }
        }}
        placeholder={values.length === 0 ? placeholder : ""}
        className="min-w-[140px] flex-1 bg-transparent py-1 text-[14px] outline-none placeholder:text-gray-400"
      />
    </div>
  );
}

/** Minimal CSV line parser: handles quoted fields and "" escapes. */
function parseCsvLine(line: string): string[] {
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
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ProductsPage() {
  const d = useDashboard();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [savedLinks, setSavedLinks] = useState<{ landing: string; store: string; adText: string } | null>(null);
  /** Landing-page info for the success panel, set only when a NEW
   * product was saved with Enable + Auto Generate. The editor link
   * appears only once the new primary page is found in the provider
   * state — never a broken link. */
  const [savedLp, setSavedLp] = useState<{ slug: string; status: "Draft" | "Published" } | null>(null);

  /* ---- Subcategory (M2 §3A): the new subcategory name being typed,
   * its save state, and its error line. ---- */
  const [newSubName, setNewSubName] = useState("");
  const [subBusy, setSubBusy] = useState(false);
  const [subMsg, setSubMsg] = useState<string | null>(null);

  /* ---- Category presets: the custom category name being typed,
   * the preset/custom name currently being created (chip busy
   * state), and its error line. ---- */
  const [newCatName, setNewCatName] = useState("");
  const [catBusyName, setCatBusyName] = useState<string | null>(null);
  const [catMsg, setCatMsg] = useState<string | null>(null);

  /* ---- Custom variant axis (M5 §3E): the "Other" axis name being
   * typed (e.g. "Storage"). ---- */
  const [newAxisName, setNewAxisName] = useState("");

  /* Premium open-card form: every section is visible. A save error
   * scrolls to the section containing the first problem. */
  const saveAsRef = useRef<boolean | null>(null);
  const openSection = (id: FormSectionId) => {
    document
      .getElementById(`product-form-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const resetSections = () => {};
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const [csvMsgWarn, setCsvMsgWarn] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /* Last silent categories refresh (see the Category select). */
  const lastCategoryRefreshRef = useRef(0);

  /* Variant stock reconciliation: when variants exist, total stock is
   * the sum of the variant stocks (shown read-only in the form). */
  const variantTotal = useMemo(
    () => form.variants.reduce((s, v) => s + (Number.isFinite(v.stock) ? v.stock : 0), 0),
    [form.variants]
  );
  /* M5 (§3E): "has variants" means REAL variants — the placeholder
   * combo never counts. form.variants is empty for a no-variant
   * product, so this is false until the seller defines an axis. */
  const hasVariants = hasRealVariants(form.variants);

  /* ---- Form helpers ---------------------------------------------- */
  const filledImages = form.images.filter((s) => s.trim() !== "");
  /* M2 (§3A): only TOP-level categories (parent_id null) are offered
   * as the Category; children of the chosen one are the Subcategory
   * options. Until migration 0023 runs every category is top-level. */
  const topCategories = useMemo(
    () => d.categories.filter((c) => !c.parent_id),
    [d.categories]
  );
  const subcategories = useMemo(
    () => (form.categoryId ? d.categories.filter((c) => c.parent_id === form.categoryId) : []),
    [d.categories, form.categoryId]
  );
  /* Category choices for the dropdown + chips: every preset (so a
   * store with no categories yet still has options to select) merged
   * with the store's own top-level categories, de-duplicated
   * case-insensitively. `id` is null for a preset the store does not
   * have yet — selecting it creates it first. Store categories that
   * are not presets keep their own chips after the presets. */
  const categoryChoices = useMemo(() => {
    const byName = new Map(
      topCategories.map((c) => [c.name.trim().toLowerCase(), c] as const)
    );
    const choices: { name: string; id: string | null }[] = PRESET_CATEGORIES.map(
      (name) => ({ name, id: byName.get(name.toLowerCase())?.id ?? null })
    );
    const presetNames = new Set(PRESET_CATEGORIES.map((n) => n.toLowerCase()));
    for (const c of topCategories) {
      if (!presetNames.has(c.name.trim().toLowerCase()))
        choices.push({ name: c.name, id: c.id });
    }
    return choices;
  }, [topCategories]);
  /* Preset size groups, most relevant first for the chosen
   * category (Footwear → Shoes, Clothing → Clothing, Kids → Kids).
   * All groups stay visible — ordering only. */
  const presetSizeGroups = useMemo(() => {
    const names = [form.categoryId, form.subcategoryId]
      .map((id) => d.categories.find((c) => c.id === id)?.name ?? "")
      .join(" ")
      .toLowerCase();
    const first = /footwear|shoe|sneaker|sandal/.test(names)
      ? "Shoes"
      : /kid|child|baby|boy|girl/.test(names)
        ? "Kids"
        : /pant|trouser|jeans/.test(names)
          ? "Pants / Waist"
          : "Clothing";
    return [
      ...PRESET_SIZE_GROUPS.filter((g) => g.label === first),
      ...PRESET_SIZE_GROUPS.filter((g) => g.label !== first),
    ];
  }, [d.categories, form.categoryId, form.subcategoryId]);
  const selectedSizes = useMemo(
    () =>
      form.variantAxes.find((a) => a.name.toLowerCase() === "size")?.values ?? [],
    [form.variantAxes]
  );
  /* M4 (Product System §3C): the discount is COMPUTED from
   * regular/sale, never stored. discountPct is the whole-number %
   * off, or null when there is no real sale; saleTooHigh is the live
   * inline error (sale price set but not lower than regular). */
  const discountPct = useMemo(() => {
    const r = parseFloat(form.regular);
    const o = parseFloat(form.offer);
    if (Number.isFinite(r) && r > 0 && Number.isFinite(o) && o > 0 && o < r)
      return Math.round((1 - o / r) * 100);
    return null;
  }, [form.regular, form.offer]);
  const saleTooHigh = useMemo(() => {
    const r = parseFloat(form.regular);
    const o = parseFloat(form.offer);
    return (
      form.offer.trim() !== "" &&
      Number.isFinite(r) &&
      r > 0 &&
      Number.isFinite(o) &&
      o >= r
    );
  }, [form.regular, form.offer]);
  /* M5 (§3E): "2 options · 6 variants · Total stock 24", or "No
   * variants" when the seller defined no axes. */
  /* ---- Landing Page Settings (Module 4) -------------------------- */
  /** The product being edited already has a primary landing page —
   * in that case the section shows its status card instead of the
   * create controls. */
  const editingPrimaryLp = useMemo(
    () =>
      editingId
        ? (d.landingPages.pages.find((lp) => lp.product_id === editingId && lp.is_primary) ?? null)
        : null,
    [editingId, d.landingPages.pages]
  );
  /** The primary landing page created for the just-saved new product
   * (found after save via the product slug → id). Null until the
   * provider state carries it, so the success panel never links to a
   * page that does not exist yet. */
  const savedLpPage = useMemo(() => {
    if (!savedLp) return null;
    const product = d.products.find((p) => p.slug === savedLp.slug);
    if (!product) return null;
    return (
      d.landingPages.pages.find((lp) => lp.product_id === product.id && lp.is_primary) ?? null
    );
  }, [savedLp, d.products, d.landingPages.pages]);
  /* M6 (§3J): the Preview button opens the product's SAVED public
   * URL — the slug as stored, not the edited slug (an unsaved slug
   * change has no page yet). A new unsaved product has no preview
   * until its first save, when savedLinks carries the live URL. */
  const savedProductSlug = editingId
    ? (d.products.find((p) => p.id === editingId)?.slug ?? null)
    : null;
  const previewUrl =
    savedLinks?.landing ?? (savedProductSlug ? `${d.storeUrl}/${savedProductSlug}` : null);

  /* ---- Counts + filtering ---------------------------------------- */
  const counts = useMemo(() => {
    const c: Record<FilterId, number> = { all: d.products.length, active: 0, draft: 0, out: 0, low: 0 };
    for (const p of d.products) {
      if (p.is_active) c.active += 1;
      else c.draft += 1;
      if (p.stock_quantity === 0) c.out += 1;
      /* M4 (§3D): low stock is 1–threshold, where the threshold is
       * the product's own low_stock_threshold when set, else the
       * platform default LOW_STOCK_AT. 0 is "Out of Stock", not low
       * stock. */
      const lowAt = p.low_stock_threshold ?? LOW_STOCK_AT;
      if (p.stock_quantity > 0 && p.stock_quantity <= lowAt) c.low += 1;
    }
    return c;
  }, [d.products]);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return d.products.filter((p) => {
      if (q && !p.title.toLowerCase().includes(q) && !p.slug.toLowerCase().includes(q)) return false;
      switch (filter) {
        case "active":
          return p.is_active;
        case "draft":
          return !p.is_active;
        case "out":
          return p.stock_quantity === 0;
        case "low":
          return p.stock_quantity > 0 && p.stock_quantity <= (p.low_stock_threshold ?? LOW_STOCK_AT);
        default:
          return true;
      }
    });
  }, [d.products, search, filter]);

  /* ---- Modal open / close ---------------------------------------- */
  function openAdd() {
    setForm(emptyForm());
    setEditingId(null);
    setSlugTouched(false);
    setSaveError(null);
    setSavedLinks(null);
    setSavedLp(null);
    setNewSubName("");
    setSubMsg(null);
    setNewCatName("");
    setCatMsg(null);
    resetSections();
    setModalOpen(true);
  }

  function openEdit(p: ProductRow) {
    /* Prefill Landing Page Settings from the product's existing
     * primary landing page when it has one: enabled, its template,
     * nothing to auto-generate (it already exists), never publish
     * after create. A product without one starts from the defaults
     * (disabled). */
    const primaryLp = d.landingPages.pages.find(
      (lp) => lp.product_id === p.id && lp.is_primary
    );
    setForm({
      ...formFromProduct(p, d.categories),
      landingPage: primaryLp
        ? {
            enabled: true,
            template: primaryLp.template,
            autoGenerate: false,
            publishAfterCreate: false,
          }
        : { ...DEFAULT_LP_FORM_SETTINGS },
    });
    setEditingId(p.id);
    setSlugTouched(true);
    setSaveError(null);
    setSavedLinks(null);
    setSavedLp(null);
    setNewSubName("");
    setSubMsg(null);
    setNewCatName("");
    setCatMsg(null);
    resetSections();
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setSavedLinks(null);
    setSavedLp(null);
    setSaveError(null);
  }

  /* ---- Image gallery helpers (M3 §3B) ---------------------------- */
  /* `images` and `imageAlts` are ALWAYS edited together, as a pair:
   * every reorder / remove / replace / set-as-main moves the alt text
   * with its image, so the two arrays can never drift apart. */
  function updateImageAt(i: number, value: string) {
    setForm((f) => ({ ...f, images: f.images.map((x, j) => (j === i ? value : x)) }));
  }

  function updateAltAt(i: number, value: string) {
    setForm((f) => ({
      ...f,
      imageAlts: f.images.map((_, j) => (j === i ? value : (f.imageAlts[j] ?? ""))),
    }));
  }

  function removeImage(i: number) {
    setForm((f) => ({
      ...f,
      images: f.images.filter((_, j) => j !== i),
      imageAlts: f.images.map((_, j) => f.imageAlts[j] ?? "").filter((_, j) => j !== i),
    }));
  }

  /** Move image `i` one slot up (dir -1) or down (dir +1), alt text
   * travelling with it. */
  function moveImage(i: number, dir: -1 | 1) {
    const j = i + dir;
    setForm((f) => {
      if (j < 0 || j >= f.images.length) return f;
      const images = [...f.images];
      const imageAlts = f.images.map((_, k) => f.imageAlts[k] ?? "");
      [images[i], images[j]] = [images[j], images[i]];
      [imageAlts[i], imageAlts[j]] = [imageAlts[j], imageAlts[i]];
      return { ...f, images, imageAlts };
    });
  }

  /** Make image `i` the main image (index 0); the rest keep their
   * order. Alt texts move with their images. */
  function setMainImage(i: number) {
    setForm((f) => {
      if (i <= 0 || i >= f.images.length) return f;
      const images = [f.images[i], ...f.images.filter((_, j) => j !== i)];
      const imageAlts = f.images.map((_, k) => f.imageAlts[k] ?? "");
      const alts = [imageAlts[i], ...imageAlts.filter((_, j) => j !== i)];
      return { ...f, images, imageAlts: alts };
    });
  }

  /** Append an empty URL row (only while under the 5-image cap). */
  function addImageUrlRow() {
    setForm((f) => {
      if (f.images.filter((s) => s.trim() !== "").length >= MAX_PRODUCT_IMAGES) return f;
      return { ...f, images: [...f.images, ""], imageAlts: [...f.images.map((_, k) => f.imageAlts[k] ?? ""), ""] };
    });
  }

  /** An upload fills the first empty row when there is one, otherwise
   * it appends — never past the 5-image cap. */
  function addUploadedImage(url: string) {
    setForm((f) => {
      const emptyIdx = f.images.findIndex((s) => s.trim() === "");
      if (emptyIdx >= 0) {
        return { ...f, images: f.images.map((x, j) => (j === emptyIdx ? url : x)) };
      }
      if (f.images.length >= MAX_PRODUCT_IMAGES) return f;
      return {
        ...f,
        images: [...f.images, url],
        imageAlts: [...f.images.map((_, k) => f.imageAlts[k] ?? ""), ""],
      };
    });
  }

  /* ---- Specification rows (label + value) ------------------------ */
  function updateSpec(i: number, field: "key" | "value", value: string) {
    setForm((f) => ({
      ...f,
      specifications: f.specifications.map((s, j) => (j === i ? { ...s, [field]: value } : s)),
    }));
  }

  function removeSpec(i: number) {
    setForm((f) => ({ ...f, specifications: f.specifications.filter((_, j) => j !== i) }));
  }

  function addSpec() {
    setForm((f) => ({ ...f, specifications: [...f.specifications, { key: "", value: "" }] }));
  }

  /* ---- Variant axes + combos (M5 §3E) --------------------------- */
  /** Every axes change rebuilds the combos from the axes (cartesian
   * product) via buildVariantCombos, which carries each combo's
   * stock / price / SKU / image forward — removing an axis drops
   * its combos, adding a value creates new combos at stock 0. */
  function updateVariantAxes(updater: (axes: VariantAxis[]) => VariantAxis[]) {
    setForm((f) => {
      const next = updater(f.variantAxes);
      return { ...f, variantAxes: next, variants: buildVariantCombos(next, f.variants) };
    });
  }

  /** Add an axis by name (preset button or the custom "Other"
   * input). Names are case-normalized and must be unique
   * (case-insensitive) — "size" and "Size" would be two different
   * option keys, so the second add is ignored. */
  function addVariantAxis(rawName: string) {
    const name = normalizeAxisName(rawName);
    if (!name) return;
    updateVariantAxes((axes) =>
      axes.some((a) => a.name.toLowerCase() === name.toLowerCase())
        ? axes
        : [...axes, { name, values: [] }]
    );
  }

  function removeVariantAxis(name: string) {
    updateVariantAxes((axes) => axes.filter((a) => a.name !== name));
  }

  function setAxisValues(name: string, values: string[]) {
    updateVariantAxes((axes) => axes.map((a) => (a.name === name ? { ...a, values } : a)));
  }

  /** Preset size chips: tapping a size adds it to the Size axis
   * (creating the axis if needed) through the same updateVariantAxes
   * path as typing + Enter, so combos rebuild identically; tapping
   * a selected size removes it. Matching is case-insensitive so a
   * typed "m" and the preset "M" never duplicate. */
  function togglePresetSize(size: string) {
    updateVariantAxes((axes) => {
      const sizeAxis = axes.find((a) => a.name.toLowerCase() === "size");
      if (!sizeAxis) return [...axes, { name: "Size", values: [size] }];
      const existing = sizeAxis.values.find(
        (v) => v.toLowerCase() === size.toLowerCase()
      );
      const values = existing
        ? sizeAxis.values.filter((v) => v !== existing)
        : [...sizeAxis.values, size];
      return axes.map((a) => (a === sizeAxis ? { ...a, values } : a));
    });
  }

  /** Patch one combo (matched by its canonical variant string).
   * Combos only exist for the current axes, so a missing key is a
   * no-op — it can only happen with a stale render. */
  function updateCombo(key: string, patch: Partial<ProductVariant>) {
    setForm((f) => {
      const idx = f.variants.findIndex((c) => variantStringOf(c.options) === key);
      if (idx === -1) return f;
      return {
        ...f,
        variants: f.variants.map((c, j) => (j === idx ? { ...c, ...patch } : c)),
      };
    });
  }

  /* ---- Add subcategory (M2 §3A) ----------------------------------- */
  /** Creates a child category under the chosen parent and selects it
   * at once. Requires a chosen parent category; the provider toasts
   * the specific reason on failure. */
  async function handleAddSubcategory() {
    const name = newSubName.trim();
    if (!form.categoryId || !name) return;
    setSubBusy(true);
    setSubMsg(null);
    const id = await d.addSubcategory(name, form.categoryId);
    setSubBusy(false);
    if (!id) {
      setSubMsg("Could not add the subcategory — try again.");
      return;
    }
    setNewSubName("");
    setForm((f) => ({ ...f, subcategoryId: id }));
  }

  /* ---- Select / add category (presets + custom) ------------------- */
  /** Select a category by name: an existing top-level category is
   * selected at once; a preset (or custom name) the store does not
   * have yet is created through the normal category create path and
   * then selected. On failure the form is left exactly as it was
   * and a clear error shows under the category field. */
  async function selectCategoryByName(name: string) {
    const clean = name.trim();
    if (!clean || catBusyName) return;
    const existing = topCategories.find(
      (c) => c.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      setCatMsg(null);
      setForm((f) => ({ ...f, categoryId: existing.id, subcategoryId: "" }));
      return;
    }
    setCatBusyName(clean);
    setCatMsg(null);
    const { id, error } = await d.addCategoryWithId(clean);
    setCatBusyName(null);
    if (!id) {
      setCatMsg(error ?? `Could not add the category "${clean}" — try again.`);
      return;
    }
    setNewCatName("");
    setForm((f) => ({ ...f, categoryId: id, subcategoryId: "" }));
  }

  /* ---- Slug uniqueness (DB check before saving) ------------------- */
  async function isSlugTaken(slug: string, excludeId: string | null): Promise<boolean> {
    if (!d.vendor) return false;
    try {
      const supabase = getDashboardSupabase();
      let query = supabase
        .from("products")
        .select("id")
        .eq("vendor_id", d.vendor.id)
        .eq("slug", slug)
        .limit(1);
      if (excludeId) query = query.neq("id", excludeId);
      const { data, error } = await query;
      // On a lookup failure, fall through to the DB unique constraint
      // (23505) backstop in handleSave instead of blocking the save.
      if (error) return false;
      return (data?.length ?? 0) > 0;
    } catch {
      return false;
    }
  }

  /* ---- Submit ------------------------------------------------------ */
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveBusy(true);
    /* M5 (§3E): every defined option axis needs at least one value —
     * an axis with no values makes no combos at all, which is never
     * what the seller meant when they added the axis. */
    const emptyAxis = form.variantAxes.find((a) => a.values.length === 0);
    if (emptyAxis) {
      setSaveBusy(false);
      openSection("variants");
      setSaveError(`Add at least one value for the “${emptyAxis.name}” option — or remove the option.`);
      return;
    }
    const input: ProductFormInput = {
      title: form.title.trim(),
      slug: slugify(form.slug.trim()) || slugify(form.title.trim()),
      sku: form.sku.trim(),
      /* M2 (§3A): the new Product Information fields. */
      short_description: form.shortDescription.trim(),
      brand: form.brand.trim(),
      product_type: form.productType.trim(),
      tags: form.tags.map((s) => s.trim()).filter(Boolean),
      features: form.features.map((s) => s.trim()).filter(Boolean),
      usage_instructions: form.usageInstructions.trim(),
      specifications: form.specifications
        .map((s) => ({ key: s.key.trim(), value: s.value.trim() }))
        .filter((s) => s.key !== "" || s.value !== ""),
      warranty: form.warranty.trim(),
      regular_price: parseFloat(form.regular) || 0,
      offer_price: form.offer.trim() === "" ? null : parseFloat(form.offer) || 0,
      /* M4 (§3C/§3D): the offer note and the per-product low-stock
       * threshold. Empty threshold = platform default (null). */
      offer_info: form.offerInfo.trim(),
      buying_cost: parseFloat(form.buying) || 0,
      stock_quantity: hasVariants ? variantTotal : parseInt(form.stock, 10) || 0,
      low_stock_threshold:
        form.lowStockThreshold.trim() === "" ? null : parseInt(form.lowStockThreshold, 10) || 0,
      /* M3 (§3B): images and alt texts are paired up and blank URL
       * rows dropped together, so `image_alt_texts` stays
       * index-aligned with `images` in the save payload. */
      images: form.images
        .map((url, i) => ({ url: url.trim(), alt: (form.imageAlts[i] ?? "").trim() }))
        .filter((p) => p.url !== "")
        .map((p) => p.url),
      image_alt_texts: form.images
        .map((url, i) => ({ url: url.trim(), alt: (form.imageAlts[i] ?? "").trim() }))
        .filter((p) => p.url !== "")
        .map((p) => p.alt),
      video_url: form.video.trim() || null,
      description: form.description.trim(),
      bullet_benefits: form.bullets.map((s) => s.trim()).filter(Boolean),
      delivery_inside_dhaka: parseInt(form.delIn, 10) || 0,
      delivery_outside_dhaka: parseInt(form.delOut, 10) || 0,
      free_delivery_above: form.freeAbove.trim() === "" ? null : parseInt(form.freeAbove, 10) || 0,
      /* M6 (§3G/§3H): delivery & policy fields. An empty weight /
       * dimension saves as null (unset); policy / warranty texts
       * save trimmed (empty = not stated). All are already in
       * ProductFormInput and resolved by saveProduct. */
      weight_kg: form.weightKg.trim() === "" ? null : parseFloat(form.weightKg) || 0,
      package_length_cm:
        form.packageLengthCm.trim() === "" ? null : parseFloat(form.packageLengthCm) || 0,
      package_width_cm:
        form.packageWidthCm.trim() === "" ? null : parseFloat(form.packageWidthCm) || 0,
      package_height_cm:
        form.packageHeightCm.trim() === "" ? null : parseFloat(form.packageHeightCm) || 0,
      processing_time: form.processingTime.trim(),
      delivery_info: form.deliveryInfo.trim(),
      return_policy: form.returnPolicy.trim(),
      return_period: form.returnPeriod.trim(),
      refund_policy: form.refundPolicy.trim(),
      replacement_policy: form.replacementPolicy.trim(),
      warranty_duration: form.warrantyDuration.trim(),
      warranty_details: form.warrantyDetails.trim(),
      /* M6 (§3I): SEO fields. */
      seo_title: form.seoTitle.trim(),
      meta_description: form.metaDescription.trim(),
      seo_keywords: form.seoKeywords.trim(),
      /* M5 (§3E): combos are saved in the new shape (normalised
       * again here, so a stray legacy row can never be written).
       * An empty list means "no variants" — saveProduct writes the
       * single placeholder combo for it. */
      variants: form.variants
        .map((v) => normalizeVariantCombo(v))
        .filter((v): v is ProductVariant => v !== null),
      is_active: saveAsRef.current ?? form.isActive,
      /* Subcategory wins: the stored category_id points at the child
       * row when one is chosen, else at the top-level category. */
      category_id: form.subcategoryId || form.categoryId || null,
      /* M10 (Landing Page Settings, restored per Md's confirmed
       * decision 2026-12-11): saveProduct creates the primary
       * landing page only when enabled + autoGenerate; a product
       * that already has one is never overwritten. */
      landingPage: form.landingPage,
    };
    // Same validation as the CSV import — before any save attempt.
    const errors = validateProductInput({
      title: input.title,
      slug: input.slug,
      description: input.description,
      category_id: input.category_id ?? null,
      regular_price: input.regular_price,
      offer_price: input.offer_price,
      stock_quantity: input.stock_quantity,
      low_stock_threshold: input.low_stock_threshold,
      images: input.images,
      video: form.video,
      /* M5 (§3E): validate the combo stocks / prices too. */
      variants: input.variants,
      /* M6 (§3G/§3H/§3I): validate the delivery, policy, warranty
       * and SEO fields too (same caps the CSV import shares). */
      weight_kg: input.weight_kg,
      package_length_cm: input.package_length_cm,
      package_width_cm: input.package_width_cm,
      package_height_cm: input.package_height_cm,
      processing_time: input.processing_time,
      delivery_info: input.delivery_info,
      return_policy: input.return_policy,
      return_period: input.return_period,
      refund_policy: input.refund_policy,
      replacement_policy: input.replacement_policy,
      warranty_duration: input.warranty_duration,
      warranty_details: input.warranty_details,
      seo_title: input.seo_title,
      meta_description: input.meta_description,
      seo_keywords: input.seo_keywords,
    });
    if (errors.length > 0) {
      setSaveBusy(false);
      // Scroll to the section that holds the first problem.
      const section = firstErrorSection(input);
      if (section) openSection(section);
      setSaveError(errors[0]);
      return;
    }
    // Slug uniqueness: no other product of this vendor may use the link.
    if (await isSlugTaken(input.slug, editingId)) {
      setSaveBusy(false);
      openSection("seo");
      setSaveError(SLUG_TAKEN_MESSAGE);
      return;
    }
    const res = await d.saveProduct(input, editingId);
    setSaveBusy(false);
    if (!res.ok) {
      setSaveError(friendlySaveError(res.error));
      return;
    }
    const slug = res.slug ?? input.slug;
    const landing = `${d.storeUrl}/${slug}`;
    const priceLine =
      input.offer_price !== null
        ? `Price: ${formatBdt(input.offer_price)} (Regular: ${formatBdt(input.regular_price)})`
        : `Price: ${formatBdt(input.regular_price)}`;
    setSavedLinks({
      landing,
      store: d.storeUrl,
      adText: `${input.title}\n${priceLine}\nOrder now: ${landing}`,
    });
    /* New product + landing page enabled + auto-generate: the success
     * panel gets a landing-page line (the editor link appears once
     * the new primary page is found in the provider state). */
    if (!editingId && form.landingPage.enabled && form.landingPage.autoGenerate) {
      setSavedLp({
        slug,
        status: form.landingPage.publishAfterCreate ? "Published" : "Draft",
      });
    }
  }

  /* ---- CSV --------------------------------------------------------- */

  /** Columns the export writes (and the import understands), in order.
   * The first seven are the original export columns; the rest are
   * appended so older exports still import. The import is
   * header-driven: a column is used when its header name is present.
   * M2 (Product System): wholesale_price is GONE (resellers removed
   * from the form); the new §3A columns are added instead (tags /
   * features / benefits are "|" separated, like images). Columns the
   * import no longer knows (e.g. wholesale_price in an old export)
   * are ignored, never written. */
  const CSV_COLUMNS = [
    "title",
    "slug",
    "regular_price",
    "offer_price",
    "stock_quantity",
    "images",
    "description",
    "is_active",
    "buying_cost",
    "delivery_inside_dhaka",
    "delivery_outside_dhaka",
    "free_delivery_above",
    "category",
    "subcategory",
    "sku",
    "brand",
    "short_description",
    "product_type",
    "tags",
    "features",
    "benefits",
    "usage_instructions",
  ] as const;

  function csvCell(value: string): string {
    return `"${value.replace(/"/g, '""')}"`;
  }

  /** Export all products with the full round-trip columns, so an
   * exported file re-imports to the same products (see
   * handleImportFile). The provider's exportCsv only writes the
   * first seven columns, so this page exports locally. */
  function handleExportCsv() {
    if (!d.vendor) return;
    const header = `${CSV_COLUMNS.join(",")}\n`;
    const rows = d.products
      .map((p) => {
        /* The stored category_id may point at a subcategory (child
         * row): export the parent's name as category and the child's
         * name as subcategory, so the pair round-trips on import. */
        const catRow = d.categories.find((c) => c.id === p.category_id);
        const categoryName = catRow?.parent_id
          ? (d.categories.find((c) => c.id === catRow.parent_id)?.name ?? "")
          : (catRow?.name ?? "");
        const subcategoryName = catRow?.parent_id ? catRow.name : "";
        const values: Record<string, string> = {
          title: p.title,
          slug: p.slug,
          regular_price: String(p.regular_price),
          offer_price: p.offer_price === null ? "" : String(p.offer_price),
          stock_quantity: String(p.stock_quantity),
          images: p.images.join("|"),
          description: p.description ?? "",
          is_active: p.is_active ? "true" : "false",
          buying_cost: p.buying_cost ? String(p.buying_cost) : "",
          delivery_inside_dhaka: String(p.delivery_inside_dhaka),
          delivery_outside_dhaka: String(p.delivery_outside_dhaka),
          free_delivery_above:
            p.free_delivery_above === null ? "" : String(p.free_delivery_above),
          category: categoryName,
          subcategory: subcategoryName,
          sku: p.sku ?? "",
          brand: p.brand ?? "",
          short_description: p.short_description ?? "",
          product_type: p.product_type ?? "",
          tags: (p.tags ?? []).join("|"),
          features: (p.features ?? []).join("|"),
          benefits: (p.bullet_benefits ?? []).join("|"),
          usage_instructions: p.usage_instructions ?? "",
        };
        return CSV_COLUMNS.map((col) => csvCell(values[col])).join(",");
      })
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${d.vendor.store_slug}-products.csv`;
    a.click();
    URL.revokeObjectURL(url);
    d.showToast("Products exported as CSV.");
  }

  /** Parse an optional boolean cell ("true"/"false"/"1"/"0"/"yes"/"no").
   * Null = column missing or cell blank (caller keeps the current value). */
  function parseCsvBool(raw: string | null): boolean | null {
    if (raw === null) return null;
    const v = raw.trim().toLowerCase();
    if (v === "") return null;
    if (v === "true" || v === "1" || v === "yes" || v === "y") return true;
    if (v === "false" || v === "0" || v === "no" || v === "n") return false;
    return null;
  }

  /** Parse an optional number cell. Null = column missing, cell blank,
   * or not a number (caller keeps the current value). */
  function parseCsvNum(raw: string | null): number | null {
    if (raw === null) return null;
    const v = raw.trim();
    if (v === "") return null;
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }

  /** UPSERT import: a row whose slug already exists for this vendor
   * UPDATES that product (saveProduct with its id); a new slug
   * creates a product. Optional columns (is_active, buying cost,
   * delivery charges, free_delivery_above, category, subcategory,
   * brand, short description, product type, tags, features, benefits,
   * usage instructions) are taken from the CSV when the column exists
   * and the cell has a value — otherwise the product's current value
   * is kept, so bulk price/stock edits never silently reset anything.
   * Fields the CSV has no column for (video, review images,
   * specifications, warranty, variants, and the M3–M6 fields:
   * weight/dimensions, policies, SEO, low-stock threshold, alt texts)
   * are always kept as-is via saveProduct's fallback. M2: the
   * wholesale_price column (and the removed reseller/open-box/pin
   * options) is no longer read — an old export's wholesale_price
   * column is ignored. */
  async function handleImportFile(file: File) {
    setCsvBusy(true);
    setCsvMsg(null);
    setCsvMsgWarn(false);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        setCsvMsg("CSV is empty — add at least one product row under the header.");
        setCsvMsgWarn(true);
        return;
      }
      // Header-driven columns: the export writes a header row, and a
      // column is honoured when its name appears in it. Files without
      // a recognisable header fall back to the original fixed order.
      const headerCells = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
      const colIndex = new Map<string, number>();
      headerCells.forEach((h, i) => {
        if (!colIndex.has(h)) colIndex.set(h, i);
      });
      const headerDriven = colIndex.has("title") && colIndex.has("slug");
      const col = (name: string, fallback: number): number | null => {
        if (headerDriven) {
          const idx = colIndex.get(name);
          return idx === undefined ? null : idx;
        }
        return fallback < 0 ? null : fallback;
      };
      const titleIdx = col("title", 0);
      const slugIdx = col("slug", 1);
      const regularIdx = col("regular_price", 2);
      const offerIdx = col("offer_price", 3);
      const stockIdx = col("stock_quantity", 4);
      const imagesIdx = col("images", 5);
      const descIdx = col("description", 6);
      const isActiveIdx = col("is_active", -1);
      const buyingIdx = col("buying_cost", -1);
      const delInIdx = col("delivery_inside_dhaka", -1);
      const delOutIdx = col("delivery_outside_dhaka", -1);
      const freeAboveIdx = col("free_delivery_above", -1);
      const categoryIdx = col("category", -1);
      const subcategoryIdx = col("subcategory", -1);
      const skuIdx = col("sku", -1);
      /* M2 (§3A): the new Product Information columns. */
      const brandIdx = col("brand", -1);
      const shortDescIdx = col("short_description", -1);
      const productTypeIdx = col("product_type", -1);
      const tagsIdx = col("tags", -1);
      const featuresIdx = col("features", -1);
      const benefitsIdx = col("benefits", -1);
      const usageIdx = col("usage_instructions", -1);
      const cell = (cols: string[], idx: number | null): string | null =>
        idx === null || idx >= cols.length ? null : cols[idx];
      /** Parse a "|" separated list cell. Null = column missing or
       * cell blank (caller keeps the current value). */
      const csvList = (cols: string[], idx: number | null): string[] | null => {
        const raw = cell(cols, idx);
        if (raw === null || raw.trim() === "") return null;
        return raw
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean);
      };
      // Products already in the store, by slug — the update target for
      // rows that re-import an existing product.
      const existingBySlug = new Map<string, ProductRow>(
        d.products.map((p) => [p.slug, p])
      );
      // Slugs already in use (DB is the source of truth; the local list
      // is the fallback if the lookup fails).
      const existingSlugs = new Set<string>(d.products.map((p) => p.slug));
      if (d.vendor) {
        try {
          const supabase = getDashboardSupabase();
          const { data, error } = await supabase
            .from("products")
            .select("slug")
            .eq("vendor_id", d.vendor.id);
          if (!error && data) {
            for (const row of data as Array<{ slug?: unknown }>) {
              if (typeof row.slug === "string") existingSlugs.add(row.slug);
            }
          }
        } catch {
          /* keep the local-list fallback */
        }
      }
      const seenInFile = new Set<string>();
      const skipped: string[] = [];
      let created = 0;
      let updated = 0;
      for (let i = 1; i < lines.length; i++) {
        const rowNum = i + 1; // header is row 1
        const cols = parseCsvLine(lines[i]);
        if (cols.length < 5) {
          skipped.push(
            `row ${rowNum}: not enough columns (need title, slug, regular_price, offer_price, stock_quantity)`
          );
          continue;
        }
        const title = (cell(cols, titleIdx) ?? "").trim();
        const slug = slugify((cell(cols, slugIdx) ?? "").trim() || title);
        const regular = parseFloat(cell(cols, regularIdx) ?? "") || 0;
        const offerRaw = (cell(cols, offerIdx) ?? "").trim();
        const offer = offerRaw === "" ? null : parseFloat(offerRaw);
        const stockText = (cell(cols, stockIdx) ?? "").trim();
        const stockParsed = parseInt(stockText, 10);
        const stock = Number.isFinite(stockParsed) ? stockParsed : 0;
        const csvImages = (cell(cols, imagesIdx) ?? "")
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean);
        const existing = existingBySlug.get(slug) ?? null;
        // Description: the CSV cell wins, else the product's current
        // description (a new product still needs one — validation
        // below enforces it).
        const description = (cell(cols, descIdx) ?? "").trim() || existing?.description || "";

        // Optional columns: keep the current value when the column is
        // missing or the cell is blank.
        const isActive = parseCsvBool(cell(cols, isActiveIdx)) ?? existing?.is_active ?? true;
        const buying = parseCsvNum(cell(cols, buyingIdx)) ?? existing?.buying_cost ?? 0;
        const delIn = parseCsvNum(cell(cols, delInIdx));
        const delInVal =
          delIn === null ? (existing?.delivery_inside_dhaka ?? 60) : Math.trunc(delIn);
        const delOut = parseCsvNum(cell(cols, delOutIdx));
        const delOutVal =
          delOut === null ? (existing?.delivery_outside_dhaka ?? 130) : Math.trunc(delOut);
        const freeAbove =
          parseCsvNum(cell(cols, freeAboveIdx)) ?? existing?.free_delivery_above ?? null;
        // SKU is optional: take it from the CSV when the column exists
        // and the cell has a value, otherwise keep the current value.
        const sku = (cell(cols, skuIdx) ?? "").trim() || existing?.sku || "";
        /* M2 (§3A): the new Product Information columns — same
         * keep-current-value rule as the other optional columns. */
        const brand = (cell(cols, brandIdx) ?? "").trim() || existing?.brand || "";
        const shortDescription =
          (cell(cols, shortDescIdx) ?? "").trim() || existing?.short_description || "";
        const productType =
          (cell(cols, productTypeIdx) ?? "").trim() || existing?.product_type || "";
        const tags = csvList(cols, tagsIdx) ?? existing?.tags ?? [];
        const features = csvList(cols, featuresIdx) ?? existing?.features ?? [];
        const benefits = csvList(cols, benefitsIdx) ?? existing?.bullet_benefits ?? [];
        const usageInstructions =
          (cell(cols, usageIdx) ?? "").trim() || existing?.usage_instructions || "";
        // Category is matched by name (case-insensitive). An unknown
        // name keeps the existing category instead of guessing.
        const categoryRaw = (cell(cols, categoryIdx) ?? "").trim();
        const subcategoryRaw = (cell(cols, subcategoryIdx) ?? "").trim();
        let categoryId: string | null = existing?.category_id ?? null;
        if (categoryRaw !== "") {
          const match = d.categories.find(
            (c) => c.name.trim().toLowerCase() === categoryRaw.toLowerCase()
          );
          if (match) categoryId = match.id;
        }
        if (subcategoryRaw !== "") {
          /* A subcategory of the resolved category wins; without a
           * resolved category, any child category with that name. */
          const subMatch =
            d.categories.find(
              (c) =>
                c.parent_id === categoryId &&
                c.name.trim().toLowerCase() === subcategoryRaw.toLowerCase()
            ) ??
            d.categories.find(
              (c) =>
                c.parent_id !== null &&
                c.parent_id !== undefined &&
                c.name.trim().toLowerCase() === subcategoryRaw.toLowerCase()
            );
          if (subMatch) categoryId = subMatch.id;
        }
        // An empty images cell on an update keeps the product's images;
        // a new product still needs at least one (validation below).
        const images = csvImages.length > 0 ? csvImages : (existing?.images ?? []);

        // Same validation as the form — before any insert/update.
        const errors = validateProductInput({
          title,
          slug,
          description,
          category_id: categoryId,
          regular_price: regular,
          offer_price: offer,
          stock_quantity: stock,
          images,
        });
        if (stockText !== "" && !/^-?\d+$/.test(stockText)) errors.push("stock must be a whole number.");
        if (errors.length > 0) {
          skipped.push(`row ${rowNum}: ${errors.join("; ")}`);
          continue;
        }
        if (seenInFile.has(slug)) {
          skipped.push(`row ${rowNum}: link "${slug}" is already used by an earlier row in this file`);
          continue;
        }
        if (!existing && existingSlugs.has(slug)) {
          // In the DB but not in the loaded list (e.g. added in
          // another tab) — reload the page and import again to update it.
          skipped.push(
            `row ${rowNum}: link "${slug}" already exists — reload the page and import again to update it`
          );
          continue;
        }
        seenInFile.add(slug);
        // saveProduct updates when an id is supplied, and only adds the
        // row locally on a successful save (with the real DB id) —
        // a failed row never appears in the local list.
        const res = await d.saveProduct(
          {
            title,
            slug,
            sku,
            /* M2 (§3A): the new Product Information columns from this
             * row (or the product's current values). */
            short_description: shortDescription,
            brand,
            product_type: productType,
            tags,
            features,
            usage_instructions: usageInstructions,
            specifications: existing?.specifications?.length
              ? existing.specifications.map((s) => ({ ...s }))
              : [],
            warranty: existing?.warranty ?? "",
            regular_price: regular,
            offer_price: offer,
            buying_cost: buying,
            stock_quantity: stock,
            images,
            /* M3 (§3B): a CSV row has no alt-text column, so keep the
             * stored alt texts — trimmed to the new image count so
             * they stay index-aligned with `images` instead of
             * drifting when the image list changes. */
            image_alt_texts: (existing?.image_alt_texts ?? []).slice(0, images.length),
            video_url: existing?.video_url ?? null,
            description,
            bullet_benefits: benefits,
            delivery_inside_dhaka: delInVal,
            delivery_outside_dhaka: delOutVal,
            free_delivery_above: freeAbove,
            variants: existing?.variants?.length
              ? existing.variants.map((v) => ({ ...v, options: { ...v.options } }))
              : [{ options: { Size: "Standard", Color: "Black" }, stock }],
            is_active: isActive,
            category_id: categoryId,
          },
          existing ? existing.id : null
        );
        if (!res.ok) {
          skipped.push(`row ${rowNum}: ${friendlySaveError(res.error)}`);
          continue;
        }
        if (existing) {
          updated += 1;
        } else {
          created += 1;
          existingSlugs.add(slug);
        }
      }
      const total = created + updated;
      const skippedCount = skipped.length;
      setCsvMsg(
        `Imported ${total} (${created} created, ${updated} updated), skipped ${skippedCount}${
          skippedCount > 0
            ? ` — ${skipped.slice(0, 10).join("; ")}${skipped.length > 10 ? `; …and ${skipped.length - 10} more` : ""}`
            : "."
        }`
      );
      setCsvMsgWarn(skippedCount > 0);
    } catch (err) {
      setCsvMsg(err instanceof Error ? err.message : "Import failed. Please check the file and try again.");
      setCsvMsgWarn(true);
    } finally {
      setCsvBusy(false);
    }
  }

  const productUrl = (p: ProductRow) => `${d.storeUrl}/${p.slug}`;

  /** Ready-to-post ad text: title + price + offer + store product link.
   * (Unlike "Copy Product Link", this copies more than the bare URL.) */
  function adTextForProduct(p: ProductRow): string {
    const url = productUrl(p);
    const priceLine =
      p.offer_price !== null
        ? `Price: ${formatBdt(p.offer_price)} (Regular: ${formatBdt(p.regular_price)})`
        : `Price: ${formatBdt(p.regular_price)}`;
    return `${p.title}\n${priceLine}\nOrder now: ${url}`;
  }

  /* ---- Render ------------------------------------------------------ */
  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Products"
        subtitle="Manage everything you sell — add products for free (0 credits), set prices and stock, and share each product's landing page in your ads."
        actions={
          <>
            <BtnOutline
              onClick={() => {
                setCsvMsg(null);
                setCsvMsgWarn(false);
                setCsvOpen(true);
              }}
            >
              <Upload size={15} /> Import CSV
            </BtnOutline>
            <BtnOutline onClick={() => handleExportCsv()}>
              <Download size={15} /> Export CSV
            </BtnOutline>
            <BtnPrimary onClick={openAdd}>
              <Plus size={16} /> Add Product
            </BtnPrimary>
          </>
        }
      />

      {/* Search + filter chips */}
      <div className="space-y-3">
        <div className="flex h-11 items-center rounded-xl border border-gray-200 bg-white px-3">
          <Search size={15} className="mr-2 shrink-0 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product title or slug…"
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-gray-400"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-2 text-[12px] font-bold transition active:scale-[0.98]",
                filter === f.id ? "bg-[#F85606] text-white shadow-sm" : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              )}
            >
              {f.label}{" "}
              <span
                className={cn(
                  "ml-1 rounded-full px-1.5 py-0.5 text-[11px] font-extrabold",
                  filter === f.id ? "bg-white/25 text-white" : "bg-gray-100 text-gray-600"
                )}
              >
                {counts[f.id]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Product grid / empty states */}
      {d.products.length === 0 ? (
        <EmptyState
          icon={<Package size={26} />}
          title="No products yet"
          body="No products yet — add your first product. It's free (0 credits)."
          action={
            <BtnPrimary onClick={openAdd}>
              <Plus size={16} /> Add Your First Product
            </BtnPrimary>
          }
        />
      ) : visibleProducts.length === 0 ? (
        <Card className="px-6 py-10 text-center">
          <Package size={28} className="mx-auto text-gray-300" />
          <p className="mt-3 text-[14px] font-extrabold text-gray-900">No products match this filter</p>
          <p className="mt-1 text-[13px] text-gray-500">
            Try a different search or filter — or add a new product.
          </p>
          <div className="mt-4">
            <BtnPrimary onClick={openAdd}>
              <Plus size={16} /> Add Product
            </BtnPrimary>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleProducts.map((p) => {
            const price = p.offer_price ?? p.regular_price;
            /* No badge when the offer equals the regular price — that
             * used to render a "-0%" badge. */
            const hasDiscount =
              p.offer_price !== null && p.offer_price < p.regular_price;
            const offPct =
              p.offer_price !== null && p.offer_price < p.regular_price
                ? Math.round((1 - p.offer_price / p.regular_price) * 100)
                : 0;
            /* M4 (§3D): the badge uses the product's own threshold
             * when set, else the platform default. */
            const lowStock =
              p.stock_quantity > 0 &&
              p.stock_quantity <= (p.low_stock_threshold ?? LOW_STOCK_AT);
            const outOfStock = p.stock_quantity === 0;
            const url = productUrl(p);
            return (
              <Card key={p.id} className="flex flex-col overflow-hidden transition hover:shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.images[0] ?? FALLBACK_IMG}
                  alt={p.title}
                  className="h-44 w-full object-cover"
                />
                <div className="flex min-w-0 flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 min-w-0 flex-1 text-[14px] font-extrabold leading-snug text-gray-900">
                      {p.title}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold",
                        p.is_active ? "bg-emerald-50 text-[#008B74]" : "bg-gray-100 text-gray-500"
                      )}
                    >
                      {p.is_active ? "Active" : "Draft"}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] font-semibold text-gray-400">
                    {d.storeUrl}/{p.slug}
                  </p>

                  <p className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[17px] font-extrabold text-[#F85606]">{formatBdt(price)}</span>
                    {hasDiscount && (
                      <>
                        <span className="text-[12px] text-gray-400 line-through">
                          {formatBdt(p.regular_price)}
                        </span>
                        <span className="rounded bg-[#FFE66D] px-1.5 py-0.5 text-[11px] font-extrabold text-gray-900">
                          -{offPct}%
                        </span>
                      </>
                    )}
                  </p>

                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 font-bold",
                        outOfStock
                          ? "bg-red-50 text-red-600"
                          : lowStock
                            ? "bg-amber-50 text-amber-700"
                            : "bg-gray-100 text-gray-600"
                      )}
                    >
                      {outOfStock ? "Out of Stock" : lowStock ? "Low Stock" : "Stock"}: {p.stock_quantity}
                    </span>
                    {p.pinned && (
                      <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-700">
                        <Pin size={11} /> Pinned
                      </span>
                    )}
                    {p.open_box_check && (
                      <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-[#008B74]">
                        <Eye size={11} /> Open Box
                      </span>
                    )}
                    {p.allow_resellers && (
                      <span className="flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-600">
                        <Users size={11} /> Resellers
                      </span>
                    )}
                  </p>

                  {/* M5 (§3E): real variants only — the placeholder
                      combo never shows. One line per combo, in the
                      canonical "Size: M, Color: Red" form. */}
                  {hasRealVariants(p.variants) && (
                    <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                      Variants:{" "}
                      {p.variants
                        .map((v) => `${variantStringOf(v.options)} (${v.stock})`)
                        .join("  |  ")}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                    <span className="flex items-center gap-2 text-[12px] font-bold text-gray-600">
                      <Toggle
                        checked={p.is_active}
                        onChange={() => void d.toggleProductActive(p)}
                        label={p.is_active ? "Deactivate product" : "Activate product"}
                      />
                      {p.is_active ? "Active" : "Draft"}
                    </span>
                    <span className="flex items-center gap-1">
                      <button
                        onClick={() => openEdit(p)}
                        className="flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-200"
                      >
                        <Edit size={13} /> Edit
                      </button>
                      <button
                        onClick={() => void d.deleteProduct(p)}
                        className="flex items-center justify-center rounded-full bg-red-50 p-2 text-red-500 transition hover:bg-red-100"
                        aria-label={`Delete ${p.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button
                      title="Copies ready-to-post ad text: title, price and product link"
                      onClick={() =>
                        void d.handleCopy(`ad-${p.id}`, adTextForProduct(p), "Ad text copied — paste it into your Facebook/TikTok ad!")
                      }
                      className="flex items-center justify-center gap-1 rounded-full bg-[#F85606] px-2 py-2 text-[11px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
                    >
                      {d.copiedKey === `ad-${p.id}` ? <Check size={13} /> : <Zap size={13} />}
                      Copy Ad Text
                    </button>
                    <button
                      title="Copies just the product link"
                      onClick={() => void d.handleCopy(`link-${p.id}`, url, "Product link copied!")}
                      className="flex items-center justify-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-2 text-[11px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                    >
                      {d.copiedKey === `link-${p.id}` ? <Check size={13} /> : <Copy size={13} />}
                      Copy Product Link
                    </button>
                    <button
                      onClick={() => void d.generatePoster(p)}
                      className="flex items-center justify-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-2 text-[11px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                    >
                      <ImageIcon size={13} /> Ad Poster
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit product modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-6">
          <div className="flex h-[100dvh] w-full max-w-3xl flex-col overflow-hidden bg-gray-100 shadow-2xl sm:h-[94vh] sm:rounded-3xl">
            <div className="flex shrink-0 items-center gap-3 bg-[#111827] px-4 py-3.5 text-white sm:px-5">
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition hover:bg-white/10"
              >
                <ArrowLeft size={22} />
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[19px] font-extrabold tracking-tight">
                  {editingId ? "Edit Product" : "Add Product"}
                </h2>
                <p className="truncate text-[12.5px] text-gray-400">Love Bazar Seller Center</p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full bg-[#1F2937] px-3.5 py-1.5 text-[12.5px] font-extrabold",
                  form.isActive ? "text-emerald-400" : "text-amber-400"
                )}
              >
                ● {form.isActive ? "Published" : "Draft"}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 sm:px-5 sm:pt-5">
          {savedLinks ? (
            <div className="rounded-2xl bg-emerald-50 p-4" style={{ border: "1px solid #A7F3D0" }}>
              <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                <CheckCircle2 size={17} className="text-[#008B74]" /> Product saved!
              </p>
              <p className="mt-1 text-[12px] text-gray-600">
                Your product is saved — share it in your Facebook/TikTok ads.
              </p>
              <div className="mt-3 space-y-2">
                {/* Each row displays exactly what its button copies. */}
                <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                    {savedLinks.landing}
                  </span>
                  <button
                    type="button"
                    onClick={() => void d.handleCopy("saved-landing", savedLinks.landing, "Product link copied!")}
                    className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    {d.copiedKey === "saved-landing" ? "Copied!" : "Copy Link"}
                  </button>
                </div>
                {/* Landing page created with this product (Module 4):
                    status + product link always; the editor link only
                    once the new primary page is found in the provider
                    state — never a broken link. */}
                {savedLp && (
                  <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                      Landing page: {savedLp.status} — {d.storeUrl}/{savedLp.slug}/landing
                    </span>
                    {savedLpPage && (
                      <Link
                        href={`/dashboard/landing-pages/${savedLpPage.id}`}
                        className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white"
                      >
                        Edit landing page
                      </Link>
                    )}
                  </div>
                )}
                <div className="flex items-start gap-2 rounded-xl bg-white px-3 py-2.5">
                  <span className="min-w-0 flex-1 whitespace-pre-line break-words text-[12px] font-semibold leading-relaxed text-gray-700">
                    {savedLinks.adText}
                  </span>
                  <button
                    type="button"
                    onClick={() => void d.handleCopy("saved-adtext", savedLinks.adText, "Ad text copied — paste it into your Facebook/TikTok ad!")}
                    className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    {d.copiedKey === "saved-adtext" ? "Copied!" : "Copy Ad Text"}
                  </button>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                    {savedLinks.store}
                  </span>
                  <button
                    type="button"
                    onClick={() => void d.handleCopy("saved-store", savedLinks.store, "Store link copied!")}
                    className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-gray-700 shadow-sm"
                  >
                    {d.copiedKey === "saved-store" ? "Copied!" : "Copy Store Link"}
                  </button>
                </div>
              </div>
              <BtnPrimary onClick={closeModal} className="mt-3 w-full bg-[#008B74] hover:bg-[#007a66]">
                Done
              </BtnPrimary>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4 [&_label>span>span:first-child]:text-[13px] [&_label>span>span:first-child]:font-extrabold [&_label>span>span:first-child]:text-gray-900">
              {/* Product Information — the only section open at first.
                  M2 (§3A): fully rebuilt. M6 moved the slug input to
                  SEO Settings. SKU and stock moved to Pricing &
                  Inventory (§3D). */}
              <FormSection
                id="basic"
                title="Product Information"
                subtitle="Name, category and description customers see"
              >
                <div className="space-y-4">
                  <Field
                    label="Product Name *"
                    hint="Write a clear name with keywords — customers search by this name. The product link is set in SEO & Publishing below."
                  >
                    <input
                      value={form.title}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((f) => ({ ...f, title: v, slug: slugTouched ? f.slug : slugify(v) }));
                      }}
                      placeholder="e.g. Women's Embroidered Kurti Dress — Maroon"
                      className={proInput}
                    />
                  </Field>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Category *">
                      <select
                        value={form.categoryId}
                        onFocus={() => {
                          /* A category created in another tab/page
                             appears without reopening the form. Silent
                             refresh only — form state is local and is
                             never touched. Throttled to once / 10s. */
                          const now = Date.now();
                          if (now - lastCategoryRefreshRef.current > 10_000) {
                            lastCategoryRefreshRef.current = now;
                            void d.refresh({ silent: true });
                          }
                        }}
                        onChange={(e) => {
                          const v = e.target.value;
                          /* A preset the store does not have yet is
                             created, then selected. */
                          if (v.startsWith("preset:")) {
                            void selectCategoryByName(v.slice("preset:".length));
                            return;
                          }
                          setCatMsg(null);
                          setForm((f) => ({ ...f, categoryId: v, subcategoryId: "" }));
                        }}
                        className={proInput}
                      >
                        <option value="">Select a category</option>
                        {categoryChoices.map((c) => (
                          <option
                            key={c.name}
                            value={c.id ?? `preset:${c.name}`}
                          >
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Brand">
                      <input
                        value={form.brand}
                        onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
                        placeholder="e.g. Samsung"
                        className={proInput}
                      />
                    </Field>
                  </div>
                  {/* Preset categories: tap to select, like preset
                      sizes — a new store always has categories to
                      choose from. Selecting one the store does not
                      have yet creates it and selects it. */}
                  <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3.5">
                    <p className="text-[14px] font-extrabold text-gray-900">
                      Select Category{" "}
                      <span className="text-[12px] font-semibold text-gray-400">
                        — tap a category to choose it
                      </span>
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {categoryChoices.map((c) => {
                        const selected = c.id !== null && form.categoryId === c.id;
                        const busy = catBusyName === c.name;
                        return (
                          <button
                            key={c.name}
                            type="button"
                            aria-pressed={selected}
                            disabled={catBusyName !== null}
                            onClick={() => void selectCategoryByName(c.name)}
                            className={cn(
                              "flex min-h-[44px] items-center gap-1 rounded-full px-4 py-2.5 text-[13px] font-bold transition disabled:opacity-60",
                              selected
                                ? "border border-[#EA580C] bg-orange-100 text-[#EA580C]"
                                : "border border-gray-200 bg-white text-gray-800 hover:border-[#EA580C] hover:text-[#EA580C]"
                            )}
                          >
                            {selected && <Check size={14} />}
                            {busy ? "Adding…" : c.name}
                          </button>
                        );
                      })}
                    </div>
                    {/* Custom category, created and selected at once. */}
                    <div className="mt-3 flex items-center gap-2">
                      <input
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void selectCategoryByName(newCatName);
                          }
                        }}
                        disabled={catBusyName !== null}
                        placeholder="New category name, e.g. Baby Products"
                        aria-label="New category name"
                        className={cn(proInput, "h-11 bg-white")}
                      />
                      <button
                        type="button"
                        disabled={catBusyName !== null || !newCatName.trim()}
                        onClick={() => void selectCategoryByName(newCatName)}
                        className="min-h-[44px] shrink-0 whitespace-nowrap rounded-full bg-gray-900 px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-gray-800 disabled:opacity-40"
                      >
                        + Add Category
                      </button>
                    </div>
                    {catMsg && (
                      <p className="mt-2 text-[12px] font-bold text-red-600">{catMsg}</p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field
                      label="Subcategory"
                      hint={
                        !form.categoryId
                          ? "Choose a category first."
                          : subcategories.length === 0
                            ? "No subcategories for this category."
                            : undefined
                      }
                    >
                      <select
                        value={form.subcategoryId}
                        disabled={subcategories.length === 0}
                        onChange={(e) => setForm((f) => ({ ...f, subcategoryId: e.target.value }))}
                        className={cn(proInput, subcategories.length === 0 && "bg-gray-50 text-gray-400")}
                      >
                        <option value="">No subcategory</option>
                        {subcategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Product Type">
                      <input
                        value={form.productType}
                        onChange={(e) => setForm((f) => ({ ...f, productType: e.target.value }))}
                        placeholder="e.g. Smartphone"
                        className={proInput}
                      />
                    </Field>
                  </div>
                  {/* Add a subcategory under the chosen category. */}
                  <div className="flex items-center gap-2">
                    <input
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAddSubcategory();
                        }
                      }}
                      disabled={!form.categoryId || subBusy}
                      placeholder={
                        form.categoryId
                          ? "New subcategory name, e.g. Running Shoes"
                          : "Choose a category first to add a subcategory"
                      }
                      className={cn(proInput, "h-11")}
                    />
                    <button
                      type="button"
                      disabled={!form.categoryId || subBusy || !newSubName.trim()}
                      onClick={() => void handleAddSubcategory()}
                      className="shrink-0 rounded-full bg-gray-100 px-3 py-2 text-[12px] font-bold text-gray-700 transition hover:bg-gray-200 disabled:opacity-50"
                    >
                      {subBusy ? "Adding…" : "+ Add"}
                    </button>
                  </div>
                  {subMsg && <p className="text-[12px] font-bold text-red-600">{subMsg}</p>}
                  <Field label="Short Description">
                    <textarea
                      value={form.shortDescription}
                      onChange={(e) => setForm((f) => ({ ...f, shortDescription: e.target.value }))}
                      rows={2}
                      placeholder="One or two lines for product cards and search results…"
                      className={proTextarea}
                    />
                  </Field>
                  <Field label="Full Description (with keywords) *">
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      rows={4}
                      placeholder="Describe the product, its quality, and why customers will love it…"
                      className={proTextarea}
                    />
                  </Field>
                </div>
              </FormSection>

              {/* Images & Video — M3 (Product System §3B) gallery
                  editor: up to 5 images (first = main), thumbnail
                  preview, per-row replace / reorder / set-as-main /
                  remove, alt text per image (index-aligned), and one
                  optional video slot (upload or external link). */}
              <FormSection
                id="media"
                title="Images & Video"
                subtitle="First image is the main image · max 5 images"
              >
                <p className="text-[12px] text-gray-500">
                  The first image is the main photo — shown on product cards and the product
                  page. Up to {MAX_PRODUCT_IMAGES} images (1 main + {MAX_PRODUCT_IMAGES - 1} additional).
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
                  {form.images.length === 0 && (
                    <p className="rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50 px-3 py-8 text-center text-[12.5px] font-semibold text-gray-500 min-[480px]:col-span-2">
                      No photos yet — add your first product image below.
                    </p>
                  )}
                  {form.images.map((img, i) => {
                    const url = img.trim();
                    const isMain = i === 0;
                    return (
                      <div key={i} className="rounded-2xl border border-gray-200 bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
                        <div className="space-y-2.5">
                          {url !== "" ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={url}
                              alt={form.imageAlts[i]?.trim() || `Product image ${i + 1}`}
                              loading="lazy"
                              className={cn("h-40 w-full rounded-xl border bg-gray-50 object-cover", isMain ? "border-2 border-[#EA580C]" : "border-gray-200")}
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : (
                            <span className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 text-gray-400">
                              <ImageIcon size={24} /><span className="text-[10px] font-bold">No image</span>
                            </span>
                          )}
                          <div className="min-w-0 flex-1 space-y-2">
                            <span
                              className={cn(
                                "inline-block rounded-full px-2 py-0.5 text-[10px] font-bold",
                                isMain ? "bg-[#F85606] text-white" : "bg-gray-100 text-gray-600",
                              )}
                            >
                              {isMain ? "MAIN" : `Image ${i + 1}`}
                            </span>
                            <input
                              value={img}
                              onChange={(e) => updateImageAt(i, e.target.value)}
                              placeholder={isMain ? "Main image URL — https://…" : "Image URL — https://…"}
                              className={cn(proInput, "h-11")}
                            />
                            {url !== "" && (
                              <input
                                value={form.imageAlts[i] ?? ""}
                                onChange={(e) => updateAltAt(i, e.target.value)}
                                placeholder="Alt text — describe this image (optional)"
                                aria-label={`Alt text for image ${i + 1}`}
                                className={cn(proInput, "h-11")}
                              />
                            )}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <MediaUploadButton
                                kind="image"
                                vendorId={d.vendor?.id}
                                label={url !== "" ? "Change picture" : "Add picture"}
                                onUploaded={(newUrl) => updateImageAt(i, newUrl)}
                              />
                              {!isMain && (
                                <button
                                  type="button"
                                  onClick={() => setMainImage(i)}
                                  className="min-h-[40px] rounded-full bg-gray-100 px-3.5 py-2 text-[12px] font-bold text-gray-700 transition hover:bg-gray-200"
                                >
                                  Set as Main
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => moveImage(i, -1)}
                                disabled={i === 0}
                                aria-label={`Move image ${i + 1} up`}
                                className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-700 transition hover:bg-gray-200 disabled:opacity-40"
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveImage(i, 1)}
                                disabled={i === form.images.length - 1}
                                aria-label={`Move image ${i + 1} down`}
                                className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-700 transition hover:bg-gray-200 disabled:opacity-40"
                              >
                                <ArrowDown size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeImage(i)}
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-500 transition hover:bg-red-100"
                                aria-label={`Remove image ${i + 1}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50 px-4 py-5">
                  {filledImages.length < MAX_PRODUCT_IMAGES ? (
                    <MediaUploadButton
                      kind="image"
                      label="+ Add Image"
                      vendorId={d.vendor?.id}
                      onUploaded={(url) => addUploadedImage(url)}
                    />
                  ) : (
                    <span className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-400">
                      Upload image
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={addImageUrlRow}
                    disabled={
                      filledImages.length >= MAX_PRODUCT_IMAGES ||
                      (form.images.length > 0 && form.images[form.images.length - 1].trim() === "")
                    }
                    className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-200 disabled:opacity-40"
                  >
                    + Add Image URL
                  </button>
                </div>
                {filledImages.length >= MAX_PRODUCT_IMAGES ? (
                  <p className="mt-1 text-[11px] font-bold leading-relaxed text-gray-500">
                    Maximum {MAX_PRODUCT_IMAGES} images — remove one to add another.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
                    JPG, PNG or WebP, under 5 MB each. Photos wider than 1600px are resized
                    automatically before upload. {filledImages.length} of {MAX_PRODUCT_IMAGES} images used.
                  </p>
                )}
                <div className="mt-4 border-t border-gray-100 pt-3">
                  <p className="text-[12px] font-bold text-gray-600">
                    Product Video <span className="font-normal text-gray-400">(Optional)</span>
                  </p>
                  {/* An external video link saved earlier (YouTube /
                      Facebook) keeps working and is never wiped by an
                      edit — it shows here until the seller removes it
                      or uploads a replacement video. One video slot:
                      an upload replaces a link and a link replaces an
                      upload. */}
                  {form.video.trim() !== "" && !isVideoFileUrl(form.video) && (
                    <div className="mt-2 flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2.5">
                      <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                        Current video: {form.video.trim()}
                      </span>
                      <a
                        href={form.video.trim()}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 rounded-full bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-gray-700"
                      >
                        Open
                      </a>
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, video: "" }))}
                        className="shrink-0 rounded-full bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-500"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  {form.video.trim() !== "" && isVideoFileUrl(form.video) && (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <video
                      src={form.video.trim()}
                      controls
                      className="mt-2 max-h-44 w-full rounded-xl bg-black"
                    />
                  )}
                  <input
                    value={form.video}
                    onChange={(e) => setForm((f) => ({ ...f, video: e.target.value }))}
                    placeholder="Video link — YouTube or Facebook URL (optional)"
                    className={cn(proInput, "mt-2 h-10")}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <MediaUploadButton
                      kind="video"
                      vendorId={d.vendor?.id}
                      onUploaded={(url) => setForm((f) => ({ ...f, video: url }))}
                    />
                    {form.video.trim() !== "" && (
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, video: "" }))}
                        className="rounded-full bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-500"
                      >
                        Remove video
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
                    Upload a video file — MP4 or WebM, under 50 MB — or paste a YouTube /
                    Facebook link. Uploading a new video replaces the current one, and pasting
                    a link replaces an uploaded video.
                  </p>
                </div>
              </FormSection>

              {/* Pricing & Stock — M4 (prompt §3C/§3D): regular /
                  sale with live auto-discount, offer note, buying cost
                  (seller-private), SKU, stock, derived availability,
                  per-product low-stock threshold. */}
              <FormSection
                id="pricing"
                title="Pricing & Stock"
                subtitle="Sale price, regular price and available stock"
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field
                    label="Sale Price (Tk)"
                    hint="Optional — leave empty for no sale."
                    action={
                      discountPct !== null ? (
                        <span className="rounded bg-[#FFE66D] px-1.5 py-0.5 text-[11px] font-extrabold text-gray-900">
                          −{discountPct}% off
                        </span>
                      ) : undefined
                    }
                  >
                    <input
                      type="number"
                      min={1}
                      value={form.offer}
                      onChange={(e) => setForm((f) => ({ ...f, offer: e.target.value }))}
                      placeholder="e.g. 1,250"
                      className={cn(proInput, saleTooHigh && "border-red-400 focus:border-red-500 focus:ring-red-500/15")}
                    />
                    {saleTooHigh && (
                      <span className="mt-1 block text-[11px] font-bold leading-relaxed text-red-600">
                        Sale price must be lower than the regular price.
                      </span>
                    )}
                  </Field>
                  <Field label="Regular Price (Tk) *">
                    <input
                      type="number"
                      min={1}
                      value={form.regular}
                      onChange={(e) => setForm((f) => ({ ...f, regular: e.target.value }))}
                      placeholder="e.g. 2,200"
                      className={proInput}
                    />
                  </Field>
                  </div>
                  {discountPct !== null && (
                    <p className="rounded-xl bg-emerald-50 px-4 py-3 text-[13px] font-extrabold text-emerald-700">
                      {discountPct}% OFF · Customers save Tk{" "}
                      {Math.max(0, (parseFloat(form.regular) || 0) - (parseFloat(form.offer) || 0)).toLocaleString("en-IN")}
                    </p>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field
                    label="Buying Cost (Tk) — private"
                    hint="Only you can see this — customers never see it."
                  >
                    <input
                      type="number"
                      min={0}
                      value={form.buying}
                      onChange={(e) => setForm((f) => ({ ...f, buying: e.target.value }))}
                      placeholder="e.g. 800"
                      className={proInput}
                    />
                  </Field>
                  <Field
                    label="Stock Quantity *"
                    hint={hasVariants ? "Total stock is the sum of variant stocks." : undefined}
                  >
                    <input
                      type="number"
                      min={0}
                      value={hasVariants ? String(variantTotal) : form.stock}
                      readOnly={hasVariants}
                      onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                      placeholder="10"
                      className={cn(proInput, hasVariants && "bg-gray-50 text-gray-500")}
                    />
                  </Field>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field
                    label="SKU (Optional)"
                    hint="Your own stock-keeping code, e.g. CAM-001. Shown on the product page only when filled."
                  >
                    <input
                      value={form.sku}
                      onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                      placeholder="e.g. CAM-001"
                      className={proInput}
                    />
                  </Field>
                  <Field label="Stock Availability">
                    {/* Derived, read-only — computed from stock, never
                        stored. With variants it follows the summed
                        variant stock. */}
                    <p
                      className={cn(
                        "flex h-11 items-center rounded-xl border px-3 text-[13px] font-bold",
                        (hasVariants ? variantTotal : parseInt(form.stock, 10) || 0) > 0
                          ? "border-emerald-100 bg-emerald-50 text-[#008B74]"
                          : "border-red-100 bg-red-50 text-red-600"
                      )}
                    >
                      {(hasVariants ? variantTotal : parseInt(form.stock, 10) || 0) > 0
                        ? "In Stock"
                        : "Out of Stock"}
                    </p>
                  </Field>
                  </div>
                  <Field
                    label="Offer Information (Optional)"
                    hint="Short offer note, e.g. “Buy 2 Get 1 Free”. Shown on the product page under the price."
                  >
                    <input
                      value={form.offerInfo}
                      onChange={(e) => setForm((f) => ({ ...f, offerInfo: e.target.value }))}
                      placeholder="e.g. Buy 2 Get 1 Free"
                      className={proInput}
                    />
                  </Field>
                  <Field
                    label="Low Stock Alert (Optional)"
                    hint={`Alert when stock falls to this number. Leave empty to use the platform default (${LOW_STOCK_AT}).`}
                  >
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={form.lowStockThreshold}
                      onChange={(e) => setForm((f) => ({ ...f, lowStockThreshold: e.target.value }))}
                      placeholder={String(LOW_STOCK_AT)}
                      className={proInput}
                    />
                  </Field>
                </div>
              </FormSection>

              {/* M5 (Product System §3E/§3F): variant axes + per-combo
                  grid, then the specifications editor below it. */}
              <FormSection
                id="variants"
                title="Variant Options"
                subtitle="Color and size customers can choose"
                optional
              >
                <div className="space-y-3">
                  <p className="text-[13px] leading-relaxed text-gray-500">
                    Add the options this product comes in — Color, Size, Package,
                    Model, or your own custom option. Every combination gets its
                    own <span className="font-bold text-gray-700">picture, stock, price and SKU</span>.
                    Set a separate picture for each color: when the customer taps
                    Buy Now, each color shows with its own picture and each size
                    shows as a button. Leave this empty if the product has no
                    variants — it keeps one price and one stock level.
                  </p>
                  {/* Option axes: presets + a custom "Other" axis. */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PRESET_VARIANT_AXES.map((name) => {
                      const added = form.variantAxes.some((a) => a.name === name);
                      return (
                        <button
                          key={name}
                          type="button"
                          disabled={added}
                          onClick={() => addVariantAxis(name)}
                          className={cn(
                            "flex min-h-[44px] items-center gap-1 rounded-full px-4 py-2.5 text-[13px] font-bold transition",
                            added
                              ? "border border-[#EA580C] bg-orange-100 text-[#EA580C]"
                              : "border border-gray-200 bg-white text-gray-800 hover:border-[#EA580C] hover:text-[#EA580C]"
                          )}
                        >
                          {added ? <Check size={14} /> : "+"} {name}
                        </button>
                      );
                    })}
                    <span className="flex flex-wrap items-center gap-1.5">
                      <input
                        value={newAxisName}
                        onChange={(e) => setNewAxisName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addVariantAxis(newAxisName);
                            setNewAxisName("");
                          }
                        }}
                        placeholder="Custom option — e.g. Storage"
                        aria-label="Custom option name"
                        className={cn(proInput, "h-11 w-44 px-3 text-[13px]")}
                      />
                      <button
                        type="button"
                        disabled={normalizeAxisName(newAxisName) === ""}
                        onClick={() => {
                          addVariantAxis(newAxisName);
                          setNewAxisName("");
                        }}
                        className="min-h-[44px] shrink-0 whitespace-nowrap rounded-full bg-gray-900 px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-gray-800 disabled:opacity-40"
                      >
                        + Add Option
                      </button>
                    </span>
                  </div>
                  {/* Preset sizes: tap to select, like choosing a
                      district in checkout — no typing needed. */}
                  <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3.5">
                    <p className="text-[14px] font-extrabold text-gray-900">
                      Select Sizes{" "}
                      <span className="text-[12px] font-semibold text-gray-400">
                        — tap a size to add it, tap again to remove
                      </span>
                    </p>
                    <div className="mt-2.5 space-y-3">
                      {presetSizeGroups.map((group) => (
                        <div key={group.label}>
                          <p className="text-[12px] font-bold uppercase tracking-wide text-gray-500">
                            {group.label}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {group.sizes.map((size) => {
                              const selected = selectedSizes.some(
                                (v) => v.toLowerCase() === size.toLowerCase()
                              );
                              return (
                                <button
                                  key={size}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => togglePresetSize(size)}
                                  className={cn(
                                    "flex min-h-[44px] items-center gap-1 rounded-full px-4 py-2.5 text-[13px] font-bold transition",
                                    selected
                                      ? "border border-[#EA580C] bg-orange-100 text-[#EA580C]"
                                      : "border border-gray-200 bg-white text-gray-800 hover:border-[#EA580C] hover:text-[#EA580C]"
                                  )}
                                >
                                  {selected && <Check size={14} />}
                                  {size}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2.5 text-[12px] font-semibold text-gray-400">
                      Need a different size? Add the Size option above and type
                      your own size — e.g. 46, Free Size.
                    </p>
                  </div>
                  {/* One chip input per axis. */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {form.variantAxes.map((axis) => (
                    <div
                      key={axis.name}
                      className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[14px] font-extrabold text-gray-900">{axis.name === "Color" ? "Colors" : axis.name === "Size" ? "Sizes" : axis.name} <span className="text-[12px] font-semibold text-gray-400">— add every value this product comes in</span></p>
                        <button
                          type="button"
                          onClick={() => removeVariantAxis(axis.name)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-500 transition hover:bg-red-100"
                          aria-label={`Remove ${axis.name} option`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div className="mt-2">
                        <ChipInput
                          values={axis.values}
                          onChange={(values) => setAxisValues(axis.name, values)}
                          placeholder={`Add ${axis.name.toLowerCase()} values — press Enter`}
                        />
                      </div>
                      {axis.values.length === 0 && (
                        <p className="mt-1.5 text-[12px] font-semibold text-gray-400">
                          {axis.name === "Size"
                            ? "Tap sizes above to select, or type your own and press Enter — e.g. 46, Free Size."
                            : `Type a value and press Enter — e.g. ${axis.name === "Color" ? "Maroon, Green" : "your values"}.`}
                        </p>
                      )}
                    </div>
                  ))}
                  </div>
                  <p className="text-[14px] font-extrabold text-gray-900">
                    Stock, price &amp; picture per variant
                  </p>
                  {/* Per-combination grid: one card per combo. */}
                  {form.variantAxes.length === 0 ? (
                    <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-[12px] text-gray-500">
                      No variants — this product has one price and one stock level
                      (set in Pricing &amp; Stock).
                    </p>
                  ) : form.variantAxes.some((a) => a.values.length === 0) ? (
                    <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-[12px] text-gray-500">
                      Add values to every option above to see the variant combinations.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {form.variants.map((c) => {
                        const key = variantStringOf(c.options);
                        const stockBad = !Number.isInteger(c.stock) || c.stock < 0;
                        const priceBad =
                          c.price !== null &&
                          c.price !== undefined &&
                          (!Number.isFinite(c.price) || c.price < 0);
                        const colorValue =
                          c.options.Color ?? c.options.Color ?? c.options.color ?? null;
                        return (
                          <div
                            key={key}
                            className="rounded-2xl border border-gray-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.05)]"
                          >
                            <div className="flex items-start gap-3">
                              {/* The picture for THIS combination — for a
                                  color variant this is the color's own
                                  picture, shown to the customer in the
                                  Buy Now panel. */}
                              {c.image ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={c.image}
                                  alt={colorValue ? `${colorValue} color picture` : `${key} picture`}
                                  className="h-20 w-20 shrink-0 rounded-xl border-2 border-[#F85606]/50 bg-gray-50 object-cover"
                                />
                              ) : (
                                <span className="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-1 text-center text-gray-400">
                                  <ImageIcon size={22} />
                                  <span className="text-[10px] font-bold leading-tight">
                                    No picture yet
                                  </span>
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <p className="break-words text-[14.5px] font-extrabold text-gray-900">
                                    {key}
                                  </p>
                                  <p className="shrink-0 text-[14.5px] font-extrabold text-[#EA580C]">
                                    Tk {(c.price ?? (parseFloat(form.offer) || parseFloat(form.regular) || 0)).toLocaleString("en-IN")}
                                  </p>
                                </div>
                                <p className="text-[12px] font-semibold text-gray-500">
                                  Stock {c.stock}
                                </p>
                                <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">
                                  {colorValue
                                    ? c.image
                                      ? `This is the ${colorValue} color picture customers will see.`
                                      : `Add the ${colorValue} color picture — customers see it when they choose this color.`
                                    : c.image
                                      ? "Picture for this variant."
                                      : "Add a picture for this variant (optional)."}
                                </p>
                                <div className="mt-2">
                                  <MediaUploadButton
                                    kind="image"
                                    vendorId={d.vendor?.id}
                                    label={c.image ? "Change picture" : "Add picture"}
                                    onUploaded={(url) => updateCombo(key, { image: url })}
                                  />
                                </div>
                              </div>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                              <Field label="Stock *">
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={c.stock}
                                  onChange={(e) =>
                                    updateCombo(key, {
                                      stock: parseInt(e.target.value || "0", 10) || 0,
                                    })
                                  }
                                  aria-label={`Stock for ${key}`}
                                  className={cn(
                                    inputCls,
                                    "h-10 px-2 text-center",
                                    stockBad && "border-red-400"
                                  )}
                                />
                              </Field>
                              <Field label="Price (Tk, optional)">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={c.price ?? ""}
                                  onChange={(e) =>
                                    updateCombo(key, {
                                      price:
                                        e.target.value.trim() === ""
                                          ? undefined
                                          : parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  placeholder="Base price"
                                  aria-label={`Price for ${key}`}
                                  className={cn(proInput, "h-10 px-2", priceBad && "border-red-400")}
                                />
                              </Field>
                              <Field label="SKU (optional)">
                                <input
                                  value={c.sku ?? ""}
                                  onChange={(e) =>
                                    updateCombo(key, { sku: e.target.value || undefined })
                                  }
                                  placeholder="SKU"
                                  aria-label={`SKU for ${key}`}
                                  className={cn(proInput, "h-11")}
                                />
                              </Field>
                            </div>
                            <div className="mt-2.5">
                              <Field label="Picture link (optional — or use Add picture above)">
                                <input
                                  value={c.image ?? ""}
                                  onChange={(e) =>
                                    updateCombo(key, {
                                      image: e.target.value.trim() || undefined,
                                    })
                                  }
                                  placeholder="Paste image URL"
                                  aria-label={`Image URL for ${key}`}
                                  className={cn(proInput, "h-11")}
                                />
                              </Field>
                            </div>
                            {(stockBad || priceBad) && (
                              <p className="mt-1.5 text-[12px] font-bold text-red-500">
                                {stockBad
                                  ? "Stock must be a whole number of 0 or more."
                                  : "Price must be 0 or more."}
                              </p>
                            )}
                          </div>
                        );
                      })}
                      <p className="text-[12px] font-bold text-gray-600">
                        Total stock: {variantTotal} unit{variantTotal === 1 ? "" : "s"} (sum of
                        variant stocks)
                      </p>
                    </div>
                  )}
                </div>
              </FormSection>
              <FormSection
                id="details"
                title="Product Details"
                subtitle="Highlights, benefits, warranty and specifications"
              >
                <div className="space-y-4">
                  <Field label="Highlights" hint="Up to 4 short highlights shown on the product page (e.g. Digital Display, Lightweight Design).">
                    <ChipInput
                      values={form.features}
                      onChange={(features) => setForm((f) => ({ ...f, features }))}
                      placeholder="e.g. Digital Display"
                    />
                  </Field>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Benefits" hint="Press Enter or a comma to add a benefit.">
                    <ChipInput
                      values={form.bullets}
                      onChange={(bullets) => setForm((f) => ({ ...f, bullets }))}
                      placeholder="e.g. Free delivery inside Dhaka"
                    />
                  </Field>
                      <Field
                        label="Warranty (Optional)"
                        hint="Shown on the product page only when filled. Leave empty for no warranty."
                      >
                        <input
                          value={form.warranty}
                          maxLength={500}
                          onChange={(e) => setForm((f) => ({ ...f, warranty: e.target.value }))}
                          placeholder="e.g. 7-day replacement"
                          className={proInput}
                        />
                      </Field>
                  </div>
                    

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <Field label="Warranty Duration">
                          <input
                            value={form.warrantyDuration}
                            maxLength={500}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, warrantyDuration: e.target.value }))
                            }
                            placeholder="e.g. 1 year"
                            className={proInput}
                          />
                        </Field>
                        <Field label="Warranty Details">
                          <input
                            value={form.warrantyDetails}
                            maxLength={500}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, warrantyDetails: e.target.value }))
                            }
                            placeholder="e.g. Covers manufacturing defects only"
                            className={proInput}
                          />
                        </Field>
                      </div>
                    
                  <Field label="Product Tags" hint="Press Enter or a comma to add a tag.">
                    <ChipInput
                      values={form.tags}
                      onChange={(tags) => setForm((f) => ({ ...f, tags }))}
                      placeholder="e.g. wireless, waterproof"
                    />
                  </Field>
                  <Field
                    label="Usage Instructions"
                    hint="Optional — only when the product needs it."
                  >
                    <textarea
                      value={form.usageInstructions}
                      onChange={(e) => setForm((f) => ({ ...f, usageInstructions: e.target.value }))}
                      rows={2}
                      placeholder="How to use the product…"
                      className={proTextarea}
                    />
                  </Field>
                <div className="border-t border-gray-100 pt-4">
                  <p className="text-[14px] font-extrabold text-gray-900">Specifications</p>
                  <p className="mt-0.5 text-[12px] text-gray-500">
                    Add label + value rows (e.g. Material — Cotton). They show in the
                    Specifications table on the product page. Leave empty for no
                    specifications.
                  </p>
                  <div className="mt-3 space-y-2">
                    {form.specifications.map((s, i) => (
                      <div
                        key={i}
                        className="space-y-2 rounded-xl bg-gray-50 p-2 sm:flex sm:items-center sm:gap-2 sm:bg-transparent sm:p-0"
                      >
                        <input
                          value={s.key}
                          onChange={(e) => updateSpec(i, "key", e.target.value)}
                          placeholder="Label — e.g. Material"
                          className={cn(proInput, "h-10 min-w-0 flex-1")}
                        />
                        <input
                          value={s.value}
                          onChange={(e) => updateSpec(i, "value", e.target.value)}
                          placeholder="Value — e.g. Cotton"
                          className={cn(proInput, "h-10 min-w-0 flex-1")}
                        />
                        <button
                          type="button"
                          onClick={() => removeSpec(i)}
                          className="shrink-0 self-start rounded-full bg-red-50 p-2 text-red-500 sm:self-auto"
                          aria-label="Remove specification"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addSpec}
                      className="min-h-[44px] rounded-full border border-dashed border-gray-300 bg-white px-4 py-2.5 text-[13px] font-bold text-gray-700 transition hover:border-[#F85606] hover:text-[#F85606]"
                    >
                      + Add Specification
                    </button>
                  </div>
                </div>
                </div>
              </FormSection>

              {/* Delivery Charge — M6 rebuilt this section
                  (prompt §3G/§3H): weight, package dimensions,
                  processing time, delivery info, return / refund /
                  replacement policies, warranty + duration + details.
                  The per-product delivery charges are kept exactly as
                  they were — they are the only shipping settings. */}
              <FormSection
                id="delivery"
                title="Delivery Charge"
                subtitle="Cash on delivery, all over Bangladesh"
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Inside Dhaka (Tk)">
                      <input
                        type="number"
                        min={0}
                        value={form.delIn}
                        onChange={(e) => setForm((f) => ({ ...f, delIn: e.target.value }))}
                        className={proInput}
                      />
                    </Field>
                    <Field label="Outside Dhaka (Tk)">
                      <input
                        type="number"
                        min={0}
                        value={form.delOut}
                        onChange={(e) => setForm((f) => ({ ...f, delOut: e.target.value }))}
                        className={proInput}
                      />
                    </Field>
                    <Field label="Free Delivery Above (Tk, optional)">
                      <input
                        type="number"
                        min={0}
                        value={form.freeAbove}
                        onChange={(e) => setForm((f) => ({ ...f, freeAbove: e.target.value }))}
                        placeholder="500"
                        className={proInput}
                      />
                    </Field>
                  </div>
                  {/* Delivery details (§3G): weight, package size,
                      processing time, delivery notes. No shipping
                      class — Love Bazar has no shipping-class system;
                      the charges above are the only shipping settings. */}
                  <div className="border-t border-gray-100 pt-3">
                    <p className="text-[14px] font-extrabold text-gray-900">Delivery Details</p>
                    <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <Field label="Product Weight (kg)">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={form.weightKg}
                          onChange={(e) => setForm((f) => ({ ...f, weightKg: e.target.value }))}
                          placeholder="0.5"
                          className={proInput}
                        />
                      </Field>
                      <Field label="Package Length (cm)">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={form.packageLengthCm}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, packageLengthCm: e.target.value }))
                          }
                          placeholder="20"
                          className={proInput}
                        />
                      </Field>
                      <Field label="Package Width (cm)">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={form.packageWidthCm}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, packageWidthCm: e.target.value }))
                          }
                          placeholder="15"
                          className={proInput}
                        />
                      </Field>
                      <Field label="Package Height (cm)">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={form.packageHeightCm}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, packageHeightCm: e.target.value }))
                          }
                          placeholder="10"
                          className={proInput}
                        />
                      </Field>
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field label="Processing Time" hint='e.g. "1–2 business days"'>
                        <input
                          value={form.processingTime}
                          maxLength={500}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, processingTime: e.target.value }))
                          }
                          placeholder="e.g. 1–2 business days"
                          className={proInput}
                        />
                      </Field>
                      <Field label="Delivery Information" hint="Conditions or notes for the buyer.">
                        <input
                          value={form.deliveryInfo}
                          maxLength={500}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, deliveryInfo: e.target.value }))
                          }
                          placeholder="e.g. Delivered in 2–3 days inside Dhaka"
                          className={proInput}
                        />
                      </Field>
                    </div>
                  </div>
                  {/* Return, refund & warranty (§3H): all optional.
                      Only the policies filled in here are shown on the
                      product page (M8); an empty warranty section means
                      no warranty is stated — there is no separate
                      warranty toggle. */}
                  <div className="border-t border-gray-100 pt-3">
                    <p className="text-[14px] font-extrabold text-gray-900">Return &amp; Refund</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">
                      Only the policies you fill in are shown on the product page.
                    </p>
                    <div className="mt-2 space-y-2.5">
                      <Field label="Return Policy">
                        <textarea
                          value={form.returnPolicy}
                          maxLength={500}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, returnPolicy: e.target.value }))
                          }
                          rows={2}
                          placeholder="e.g. Returns accepted within 7 days if the product is unused and in its original packaging."
                          className={proTextarea}
                        />
                      </Field>
                      <Field
                        label="Return Period"
                        hint="Leave empty to use the platform default of 7 days."
                      >
                        <input
                          value={form.returnPeriod}
                          maxLength={500}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, returnPeriod: e.target.value }))
                          }
                          placeholder="e.g. 7 days"
                          className={proInput}
                        />
                      </Field>
                      <Field label="Refund Policy">
                        <textarea
                          value={form.refundPolicy}
                          maxLength={500}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, refundPolicy: e.target.value }))
                          }
                          rows={2}
                          placeholder="e.g. Full refund after the returned product is received and checked."
                          className={proTextarea}
                        />
                      </Field>
                      <Field label="Replacement Policy">
                        <textarea
                          value={form.replacementPolicy}
                          maxLength={500}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, replacementPolicy: e.target.value }))
                          }
                          rows={2}
                          placeholder="e.g. Damaged or wrong items are replaced free of charge."
                          className={proTextarea}
                        />
                      </Field>
                    </div>
                  </div>
                </div>
              </FormSection>

              {/* SEO Settings — M6 (prompt §3I/§3J): the slug input
                  moved here from Product Information, plus SEO title /
                  meta description / keywords, the public link + Copy
                  button, and the Publishing area (Draft / Published
                  + Preview). Search tags are the Tags from Basic
                  Information — there is no second tags input. Image
                  alt text lives per photo in Images & Video. */}
              <FormSection
                id="seo"
                title="SEO & Publishing"
                subtitle="Product link, search settings and draft / published"
              >
                <div className="space-y-3">
                  <Field
                    label="Product Link (auto-generated, editable)"
                    hint={`Product link: ${d.storeUrl}/${form.slug || "your-product"}`}
                  >
                    <input
                      value={form.slug}
                      onChange={(e) => {
                        setForm((f) => ({ ...f, slug: e.target.value }));
                        setSlugTouched(true);
                      }}
                      placeholder="e.g. embroidered-kurti-dress"
                      className={proInput}
                    />
                  </Field>
                  <Field
                    label="SEO Title"
                    hint={`Shown as the page title in search results. ${form.seoTitle.length}/70 characters.`}
                  >
                    <input
                      value={form.seoTitle}
                      maxLength={70}
                      onChange={(e) => setForm((f) => ({ ...f, seoTitle: e.target.value }))}
                      placeholder="e.g. Embroidered Kurti Dress — Buy Online in Bangladesh"
                      className={proInput}
                    />
                  </Field>
                  <Field
                    label="Meta Description"
                    hint={`Shown under the title in search results. ${form.metaDescription.length}/160 characters.`}
                  >
                    <textarea
                      value={form.metaDescription}
                      maxLength={160}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, metaDescription: e.target.value }))
                      }
                      rows={3}
                      placeholder="A short summary of the product for search results…"
                      className={proTextarea}
                    />
                  </Field>
                  <Field label="SEO Keywords" hint="Comma-separated keywords for search.">
                    <input
                      value={form.seoKeywords}
                      maxLength={500}
                      onChange={(e) => setForm((f) => ({ ...f, seoKeywords: e.target.value }))}
                      placeholder="e.g. kurti dress, women dress, kurti price in bangladesh"
                      className={proInput}
                    />
                  </Field>
                  <div className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                      {d.storeUrl}/{form.slug || "your-product"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void d.handleCopy(
                          "seo-url",
                          `${d.storeUrl}/${form.slug || "your-product"}`,
                          "Product link copied!"
                        )
                      }
                      className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      {d.copiedKey === "seo-url" ? "Copied!" : "Copy Link"}
                    </button>
                  </div>
                  {/* Publishing (§3J): Draft / Published only — no
                      approval workflow exists, so there is no Pending
                      Approval / Rejected status. Preview opens the
                      saved product's public page in a new tab; a new
                      unsaved product has no preview until it is saved. */}
                  <div className="border-t border-gray-100 pt-3">
                    <p className="text-[14px] font-extrabold text-gray-900">Publishing</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <div
                        className="flex rounded-full bg-gray-100 p-1"
                        role="group"
                        aria-label="Publishing status"
                      >
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, isActive: false }))}
                          aria-pressed={!form.isActive}
                          className={cn(
                            "min-h-[44px] rounded-full px-5 py-2.5 text-[13px] font-bold transition",
                            !form.isActive ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
                          )}
                        >
                          Draft
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, isActive: true }))}
                          aria-pressed={form.isActive}
                          className={cn(
                            "min-h-[44px] rounded-full px-5 py-2.5 text-[13px] font-bold transition",
                            form.isActive ? "bg-[#F85606] text-white shadow-sm" : "text-gray-500"
                          )}
                        >
                          Published
                        </button>
                      </div>
                      {previewUrl ? (
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3 py-2 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
                        >
                          <Eye size={14} /> Preview Product
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="flex items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3 py-2 text-[12px] font-bold text-gray-400"
                        >
                          <Eye size={14} /> Preview Product
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
                      Draft is hidden from customers; Published is live in your store.
                      {!previewUrl && " Save the product first to preview it."}
                    </p>
                  </div>
                </div>
              </FormSection>

              {/* Landing Page Settings — M10: restored per Md's
                  confirmed decision (2026-12-11 ~15:18); the LAST
                  section of the form, below SEO Settings and before
                  the Publish button (placement confirmed ~15:19).
                  Controls + save wiring exactly as the old form. */}
              {/* Landing Page Settings (Module 4, Optional) */}
              <FormSection
                id="landing"
                title="Landing Page Settings"
                subtitle="Optional landing page built from this product"
                optional
              >
                {editingPrimaryLp ? (
                  /* This product already has a primary landing page:
                     show its status — never the create controls. The
                     page is never disabled or deleted from here;
                     deleting is only from the Product Landing Pages
                     manager. */
                  <div className="space-y-3 rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold text-gray-900">
                        {getLpTemplate(editingPrimaryLp.template).name}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold",
                          editingPrimaryLp.status === "published"
                            ? "bg-emerald-50 text-[#008B74]"
                            : "bg-gray-100 text-gray-500"
                        )}
                      >
                        {editingPrimaryLp.status === "published" ? "Published" : "Draft"}
                      </span>
                    </div>
                    <p className="text-[12px] text-gray-500">
                      Last updated {formatDate(editingPrimaryLp.updated_at)}
                    </p>
                    <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                      <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                        {d.storeUrl}/{form.slug || "your-product"}/landing
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void d.handleCopy(
                            "lp-product-link",
                            `${d.storeUrl}/${form.slug || "your-product"}/landing`,
                            "Landing page link copied!"
                          )
                        }
                        className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white"
                      >
                        {d.copiedKey === "lp-product-link" ? "Copied!" : "Copy Link"}
                      </button>
                    </div>
                    <Link
                      href={`/dashboard/landing-pages/${editingPrimaryLp.id}`}
                      className="flex items-center justify-center rounded-full bg-[#F85606] px-3 py-2.5 text-[12px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
                    >
                      Edit landing page
                    </Link>
                    <Field
                      label="Change template"
                      hint="Changing the template only changes the design — your sections and product data stay exactly as they are."
                    >
                      <select
                        value={editingPrimaryLp.template}
                        onChange={(e) =>
                          void d.landingPages.changeLpTemplate(editingPrimaryLp.id, e.target.value)
                        }
                        className={proInput}
                      >
                        {LP_TEMPLATES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} — {t.tagline}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <p className="text-[11px] leading-relaxed text-gray-400">
                      To remove this landing page, delete it from the Product Landing Pages manager.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] font-semibold text-gray-700">Enable Landing Page</span>
                      <Toggle
                        checked={form.landingPage.enabled}
                        onChange={(v) =>
                          setForm((f) => ({ ...f, landingPage: { ...f.landingPage, enabled: v } }))
                        }
                        label="Enable Landing Page"
                      />
                    </div>
                    <Field label="Template">
                      <select
                        value={form.landingPage.template}
                        disabled={!form.landingPage.enabled}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, landingPage: { ...f.landingPage, template: e.target.value } }))
                        }
                        className={cn(proInput, !form.landingPage.enabled && "bg-gray-50 text-gray-400")}
                      >
                        {LP_TEMPLATES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} — {t.tagline}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {form.landingPage.enabled && (
                      <>
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={form.landingPage.autoGenerate}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                landingPage: { ...f.landingPage, autoGenerate: e.target.checked },
                              }))
                            }
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[#F85606]"
                          />
                          <span>
                            <span className="block text-[13px] font-semibold text-gray-700">
                              Auto Generate
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-relaxed text-gray-400">
                              Creates the landing page automatically when you save the product — you
                              never re-enter product info.
                            </span>
                          </span>
                        </label>
                        {form.landingPage.autoGenerate && (
                          <div className="space-y-2">
                            <p className="text-[12px] font-bold text-gray-600">Publish After Creation</p>
                            <label className="flex cursor-pointer items-center gap-2.5">
                              <input
                                type="radio"
                                name="lp-publish"
                                checked={!form.landingPage.publishAfterCreate}
                                onChange={() =>
                                  setForm((f) => ({
                                    ...f,
                                    landingPage: { ...f.landingPage, publishAfterCreate: false },
                                  }))
                                }
                                className="h-4 w-4 shrink-0 accent-[#F85606]"
                              />
                              <span className="text-[13px] font-semibold text-gray-700">Save as Draft</span>
                            </label>
                            <label className="flex cursor-pointer items-center gap-2.5">
                              <input
                                type="radio"
                                name="lp-publish"
                                checked={form.landingPage.publishAfterCreate}
                                onChange={() =>
                                  setForm((f) => ({
                                    ...f,
                                    landingPage: { ...f.landingPage, publishAfterCreate: true },
                                  }))
                                }
                                className="h-4 w-4 shrink-0 accent-[#F85606]"
                              />
                              <span className="text-[13px] font-semibold text-gray-700">
                                Publish After Creation
                              </span>
                            </label>
                          </div>
                        )}
                      </>
                    )}
                    {!form.landingPage.enabled && (
                      <p className="text-[11px] leading-relaxed text-gray-400">
                        Turn this on to create a dedicated landing page for this product when you
                        save it — built automatically from the product info above.
                      </p>
                    )}
                  </div>
                )}
              </FormSection>

              {saveError && (
                <p className="rounded-xl bg-red-50 px-4 py-3 text-[13px] font-bold text-red-600">
                  {saveError}
                </p>
              )}
              <div className="sticky bottom-0 -mx-3 border-t border-gray-200 bg-white px-3 py-3 sm:-mx-5 sm:px-5">
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={saveBusy}
                    onClick={() => {
                      saveAsRef.current = false;
                      setForm((f) => ({ ...f, isActive: false }));
                    }}
                    className="min-h-[52px] flex-1 rounded-2xl border-2 border-[#EA580C] bg-white px-4 py-3 text-[15px] font-extrabold text-[#EA580C] transition hover:bg-orange-50 disabled:opacity-50"
                  >
                    {saveBusy ? "Saving…" : "Save Draft"}
                  </button>
                  <button
                    type="submit"
                    disabled={saveBusy}
                    onClick={() => {
                      saveAsRef.current = true;
                      setForm((f) => ({ ...f, isActive: true }));
                    }}
                    className="min-h-[52px] flex-1 rounded-2xl bg-[#EA580C] px-4 py-3 text-[15px] font-extrabold text-white shadow-sm transition hover:bg-[#C2410C] disabled:opacity-50"
                  >
                    {saveBusy ? "Saving…" : "Publish Product"}
                  </button>
                </div>
                <p className="mt-1.5 text-center text-[11px] font-semibold text-gray-400">
                  Adding and editing products is free — 0 credits.
                </p>
              </div>
            </form>
          )}
            </div>
          </div>
        </div>
      )}

      {/* CSV modal */}
      {csvOpen && (
        <Modal
          title="Bulk CSV Import / Export"
          subtitle="Export all your products, edit them in Excel/Sheets, then import the file back. A row whose link (slug) already exists updates that product; a new link creates a product. Blank cells keep the product's current value. CSV columns: title, slug, regular_price, offer_price, stock_quantity, images, description, is_active, buying_cost, delivery_inside_dhaka, delivery_outside_dhaka, free_delivery_above, category, subcategory, sku, brand, short_description, product_type, tags, features, benefits, usage_instructions. Tags, features and benefits use | between values."
          onClose={() => setCsvOpen(false)}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = "";
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <BtnPrimary onClick={() => handleExportCsv()}>
              <Download size={15} /> Export CSV
            </BtnPrimary>
            <BtnOutline
              disabled={csvBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} /> {csvBusy ? "Importing…" : "Import CSV"}
            </BtnOutline>
          </div>
          {csvMsg && (
            <p
              className={cn(
                "mt-3 text-[12px] font-bold leading-relaxed",
                csvMsgWarn ? "text-amber-700" : "text-[#008B74]"
              )}
            >
              {csvMsg}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
