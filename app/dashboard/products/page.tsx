"use client";

/**
 * Love Bazar Seller Dashboard — Products.
 * Route: app/dashboard/products/page.tsx
 *
 * Product catalogue for the vendor's own store: search + filter chips,
 * product cards (price, discount, stock, active toggle, edit/delete,
 * copy links, ad poster), a full Add/Edit product modal, and CSV
 * import/export. Marketing & Pixel settings live in Settings.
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
  Check,
  CheckCircle2,
  ChevronDown,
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
  type LpFormSettings,
  type ProductRow,
  type ProductSpecification,
  type ProductVariant,
} from "../_lib/types";
import { formatBdt, formatDate } from "../_lib/helpers";
import { MediaUploadButton } from "../_lib/upload";
import { slugify } from "../../../lib/utils/slugify";
import { cn } from "../../../lib/utils/cn";

/* ------------------------------------------------------------------ */
/* Form state                                                          */
/* ------------------------------------------------------------------ */

type FormState = {
  title: string;
  slug: string;
  /** Optional seller stock-keeping code (migration 0010). */
  sku: string;
  categoryId: string;
  description: string;
  regular: string;
  offer: string;
  buying: string;
  stock: string;
  images: string[];
  video: string;
  /** Optional seller-entered specification rows (migration 0010). */
  specifications: ProductSpecification[];
  /** Optional seller-entered warranty text (migration 0010). */
  warranty: string;
  bullets: string[];
  reviewImages: string[];
  delIn: string;
  delOut: string;
  freeAbove: string;
  openBox: boolean;
  pinned: boolean;
  allowResellers: boolean;
  wholesale: string;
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
    sku: "",
    categoryId: "",
    description: "",
    regular: "",
    offer: "",
    buying: "",
    stock: "10",
    images: [""],
    video: "",
    specifications: [{ key: "", value: "" }],
    warranty: "",
    bullets: [""],
    reviewImages: [""],
    delIn: "60",
    delOut: "120",
    freeAbove: "",
    openBox: true,
    pinned: false,
    allowResellers: false,
    wholesale: "",
    variants: [{ size: "Standard", color: "Black", stock: 10 }],
    isActive: true,
    landingPage: { ...DEFAULT_LP_FORM_SETTINGS },
  };
}

function formFromProduct(p: ProductRow): FormState {
  return {
    title: p.title,
    slug: p.slug,
    sku: p.sku ?? "",
    categoryId: p.category_id ?? "",
    description: p.description,
    regular: String(p.regular_price),
    offer: p.offer_price === null ? "" : String(p.offer_price),
    buying: p.buying_cost ? String(p.buying_cost) : "",
    stock: String(p.stock_quantity),
    images: p.images.length ? [...p.images] : [""],
    video: p.video_url ?? "",
    specifications:
      p.specifications.length > 0
        ? p.specifications.map((s) => ({ ...s }))
        : [{ key: "", value: "" }],
    warranty: p.warranty ?? "",
    bullets: p.bullet_benefits.length ? [...p.bullet_benefits] : [""],
    reviewImages: p.review_images.length ? [...p.review_images] : [""],
    delIn: String(p.delivery_inside_dhaka),
    delOut: String(p.delivery_outside_dhaka),
    freeAbove: p.free_delivery_above === null ? "" : String(p.free_delivery_above),
    openBox: p.open_box_check,
    pinned: p.pinned,
    allowResellers: p.allow_resellers,
    wholesale: p.wholesale_price === null ? "" : String(p.wholesale_price),
    variants:
      p.variants.length > 0
        ? p.variants.map((v) => ({ ...v }))
        : [{ size: "Standard", color: "Black", stock: p.stock_quantity }],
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

type ProductValidationInput = {
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[];
  allow_resellers: boolean;
  wholesale_price: number | null;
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
  if (!Number.isFinite(input.regular_price) || input.regular_price <= 0)
    errors.push("price must be greater than ৳0.");
  if (input.offer_price !== null) {
    if (!Number.isFinite(input.offer_price) || input.offer_price <= 0)
      errors.push("offer price must be greater than ৳0.");
    else if (input.offer_price > input.regular_price)
      errors.push("offer price must not be more than the regular price.");
  }
  if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0)
    errors.push("stock must be 0 or more.");
  if (input.images.length === 0) errors.push("Add at least one product image.");
  if (
    input.allow_resellers &&
    (input.wholesale_price === null ||
      !Number.isFinite(input.wholesale_price) ||
      input.wholesale_price <= 0)
  )
    errors.push("Enter a valid reseller wholesale price.");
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
/* Add Product accordion                                               */
/*                                                                     */
/* The form opens with ONLY Basic Information expanded; every section  */
/* below it starts collapsed and shows a one-line summary of what is   */
/* inside. Tapping a header opens/closes that section. Collapsing      */
/* never removes anything — every field stays in the form and the      */
/* save validates ALL sections, including collapsed ones.              */
/* ------------------------------------------------------------------ */

type FormSectionId =
  | "basic"
  | "pricing"
  | "media"
  | "specs"
  | "warranty"
  | "details"
  | "delivery"
  | "variants"
  | "options"
  | "landing";

/** Which section holds the first failing field, so a save error can
 * auto-open that section instead of failing silently inside a
 * collapsed one. Mirrors validateProductInput's checks. */
function firstErrorSection(input: ProductFormInput): FormSectionId | null {
  if (!input.title.trim()) return "basic";
  if (!input.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) return "basic";
  if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0) return "basic";
  if (!Number.isFinite(input.regular_price) || input.regular_price <= 0) return "pricing";
  if (
    input.offer_price !== null &&
    (!Number.isFinite(input.offer_price) ||
      input.offer_price <= 0 ||
      input.offer_price > input.regular_price)
  )
    return "pricing";
  if (input.images.length === 0) return "media";
  if (
    input.allow_resellers &&
    (input.wholesale_price === null ||
      !Number.isFinite(input.wholesale_price) ||
      input.wholesale_price <= 0)
  )
    return "options";
  return null;
}

/** True when the value is a playable video FILE url (.mp4 / .webm) —
 * as opposed to an external YouTube/Facebook link saved earlier. */
function isVideoFileUrl(value: string): boolean {
  return /^\s*https?:\/\/[^\s]+\.(mp4|webm)(\?[^\s]*)?\s*$/i.test(value);
}

function FormSection({
  title,
  optional,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  optional?: boolean;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-[15px] font-extrabold text-gray-900">
            {title}
            {optional && (
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500">
                Optional
              </span>
            )}
          </span>
          {!open && summary && (
            <span className="mt-0.5 block truncate text-[12px] text-gray-500">{summary}</span>
          )}
        </span>
        <ChevronDown
          size={18}
          className={cn("shrink-0 text-gray-400 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && <div className="border-t border-gray-100 px-3 py-3">{children}</div>}
    </section>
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

  /* ---- Add Product accordion: only Basic Information starts open;
   * every section below it starts collapsed. Collapsing never removes
   * a field — the save still validates all sections. ---- */
  const [openSections, setOpenSections] = useState<Set<FormSectionId>>(new Set(["basic"]));
  const toggleSection = (id: FormSectionId) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const openSection = (id: FormSectionId) =>
    setOpenSections((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const resetSections = () => setOpenSections(new Set(["basic"]));

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const [csvMsgWarn, setCsvMsgWarn] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* Variant stock reconciliation: when variants exist, total stock is
   * the sum of the variant stocks (shown read-only in the form). */
  const variantTotal = useMemo(
    () => form.variants.reduce((s, v) => s + (Number.isFinite(v.stock) ? v.stock : 0), 0),
    [form.variants]
  );
  const hasVariants = form.variants.length > 0;

  /* ---- Collapsed-section summaries (one line each) --------------- */
  const filledImages = form.images.filter((s) => s.trim() !== "");
  const filledBullets = form.bullets.filter((s) => s.trim() !== "");
  const filledReviewImages = form.reviewImages.filter((s) => s.trim() !== "");
  const filledSpecs = form.specifications.filter(
    (s) => s.key.trim() !== "" || s.value.trim() !== ""
  );
  const pricingSummary = [
    form.regular.trim() !== "" ? `Regular ৳${form.regular.trim()}` : null,
    form.offer.trim() !== "" ? `Offer ৳${form.offer.trim()}` : null,
    form.buying.trim() !== "" ? "Buying cost set" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const mediaSummary = [
    filledImages.length > 0 ? `${filledImages.length} photo${filledImages.length === 1 ? "" : "s"}` : null,
    form.video.trim() !== "" ? "Video added" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const specsSummary =
    filledSpecs.length > 0
      ? `${filledSpecs[0].key.trim() || "Spec"}: ${filledSpecs[0].value.trim()}${
          filledSpecs.length > 1 ? ` +${filledSpecs.length - 1} more` : ""
        }`
      : "No specifications yet";
  const detailsSummary = [
    filledBullets.length > 0
      ? `${filledBullets.length} benefit${filledBullets.length === 1 ? "" : "s"}`
      : null,
    filledReviewImages.length > 0
      ? `${filledReviewImages.length} review photo${filledReviewImages.length === 1 ? "" : "s"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const deliverySummary = [
    form.delIn.trim() !== "" ? `Inside ৳${form.delIn.trim()}` : null,
    form.delOut.trim() !== "" ? `Outside ৳${form.delOut.trim()}` : null,
    form.freeAbove.trim() !== "" ? `Free above ৳${form.freeAbove.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const variantsSummary = hasVariants
    ? `${form.variants.length} variant${form.variants.length === 1 ? "" : "s"} · Total stock ${variantTotal}`
    : "No variants";
  const optionsSummary = [
    form.isActive ? "Active" : "Draft",
    form.pinned ? "Pinned" : null,
    form.openBox ? "Open box check" : null,
    form.allowResellers ? "Resellers allowed" : null,
  ]
    .filter(Boolean)
    .join(" · ");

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
  const landingSummary = editingPrimaryLp
    ? `Landing page: ${getLpTemplate(editingPrimaryLp.template).name} · ${
        editingPrimaryLp.status === "published" ? "Published" : "Draft"
      }`
    : form.landingPage.enabled
      ? `Landing page: ${getLpTemplate(form.landingPage.template).name} · ${
          form.landingPage.publishAfterCreate ? "Publish after creation" : "Save as draft"
        }`
      : "No landing page yet";

  /* ---- Counts + filtering ---------------------------------------- */
  const counts = useMemo(() => {
    const c: Record<FilterId, number> = { all: d.products.length, active: 0, draft: 0, out: 0, low: 0 };
    for (const p of d.products) {
      if (p.is_active) c.active += 1;
      else c.draft += 1;
      if (p.stock_quantity === 0) c.out += 1;
      /* Low stock is 1–5, same as the Overview card and the Inventory
       * page — 0 is "Out of Stock", not low stock. */
      if (p.stock_quantity > 0 && p.stock_quantity <= LOW_STOCK_AT) c.low += 1;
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
          return p.stock_quantity > 0 && p.stock_quantity <= LOW_STOCK_AT;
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
      ...formFromProduct(p),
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
    resetSections();
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setSavedLinks(null);
    setSavedLp(null);
    setSaveError(null);
  }

  /* ---- List helpers (string lists: images / bullets / reviews) --- */
  function updateList(key: "images" | "bullets" | "reviewImages", i: number, value: string) {
    setForm((f) => ({ ...f, [key]: f[key].map((x, j) => (j === i ? value : x)) }));
  }

  function removeListItem(key: "images" | "bullets" | "reviewImages", i: number) {
    setForm((f) => ({ ...f, [key]: f[key].filter((_, j) => j !== i) }));
  }

  function addListItem(key: "images" | "bullets" | "reviewImages") {
    setForm((f) => ({ ...f, [key]: [...f[key], ""] }));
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
    const input: ProductFormInput = {
      title: form.title.trim(),
      slug: slugify(form.slug.trim()) || slugify(form.title.trim()),
      sku: form.sku.trim(),
      specifications: form.specifications
        .map((s) => ({ key: s.key.trim(), value: s.value.trim() }))
        .filter((s) => s.key !== "" || s.value !== ""),
      warranty: form.warranty.trim(),
      regular_price: parseFloat(form.regular) || 0,
      offer_price: form.offer.trim() === "" ? null : parseFloat(form.offer) || 0,
      buying_cost: parseFloat(form.buying) || 0,
      stock_quantity: hasVariants ? variantTotal : parseInt(form.stock, 10) || 0,
      images: form.images.map((s) => s.trim()).filter(Boolean),
      video_url: form.video.trim() || null,
      description: form.description.trim(),
      bullet_benefits: form.bullets.map((s) => s.trim()).filter(Boolean),
      review_images: form.reviewImages.map((s) => s.trim()).filter(Boolean),
      delivery_inside_dhaka: parseInt(form.delIn, 10) || 0,
      delivery_outside_dhaka: parseInt(form.delOut, 10) || 0,
      free_delivery_above: form.freeAbove.trim() === "" ? null : parseInt(form.freeAbove, 10) || 0,
      open_box_check: form.openBox,
      pinned: form.pinned,
      allow_resellers: form.allowResellers,
      wholesale_price:
        form.allowResellers && form.wholesale.trim() !== "" ? parseFloat(form.wholesale) || 0 : null,
      variants: form.variants.map((v) => ({
        size: v.size.trim() || "Standard",
        color: v.color.trim() || "Black",
        stock: Number.isFinite(v.stock) ? v.stock : 0,
      })),
      is_active: form.isActive,
      category_id: form.categoryId || null,
      /* Landing Page Settings (Module 4): saveProduct creates the
       * primary landing page only when enabled + autoGenerate; a
       * product that already has one is never overwritten. */
      landingPage: form.landingPage,
    };
    // Same validation as the CSV import — before any save attempt.
    const errors = validateProductInput({
      title: input.title,
      slug: input.slug,
      regular_price: input.regular_price,
      offer_price: input.offer_price,
      stock_quantity: input.stock_quantity,
      images: input.images,
      allow_resellers: input.allow_resellers,
      wholesale_price: input.wholesale_price,
    });
    if (errors.length > 0) {
      setSaveBusy(false);
      // Never fail silently inside a collapsed section — open the
      // section that holds the first problem and show the error there.
      const section = firstErrorSection(input);
      if (section) openSection(section);
      setSaveError(errors[0]);
      return;
    }
    // Slug uniqueness: no other product of this vendor may use the link.
    if (await isSlugTaken(input.slug, editingId)) {
      setSaveBusy(false);
      openSection("basic");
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
   * header-driven: a column is used when its header name is present. */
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
    "wholesale_price",
    "category",
    "sku",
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
        const categoryName =
          d.categories.find((c) => c.id === p.category_id)?.name ?? "";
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
          wholesale_price:
            p.wholesale_price === null ? "" : String(p.wholesale_price),
          category: categoryName,
          sku: p.sku ?? "",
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
   * delivery charges, free_delivery_above, wholesale price,
   * category) are taken from the CSV when the column exists and the
   * cell has a value — otherwise the product's current value is
   * kept, so bulk price/stock edits never silently reset anything.
   * Fields the CSV has no column for (video, bullets, review images,
   * specifications, warranty, options, variants, reseller flag) are
   * always kept as-is. */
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
      const wholesaleIdx = col("wholesale_price", -1);
      const categoryIdx = col("category", -1);
      const skuIdx = col("sku", -1);
      const cell = (cols: string[], idx: number | null): string | null =>
        idx === null || idx >= cols.length ? null : cols[idx];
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
        const description = (cell(cols, descIdx) ?? "").trim();

        const existing = existingBySlug.get(slug) ?? null;
        // Optional columns: keep the current value when the column is
        // missing or the cell is blank.
        const isActive = parseCsvBool(cell(cols, isActiveIdx)) ?? existing?.is_active ?? true;
        const buying = parseCsvNum(cell(cols, buyingIdx)) ?? existing?.buying_cost ?? 0;
        const delIn = parseCsvNum(cell(cols, delInIdx));
        const delInVal =
          delIn === null ? (existing?.delivery_inside_dhaka ?? 60) : Math.trunc(delIn);
        const delOut = parseCsvNum(cell(cols, delOutIdx));
        const delOutVal =
          delOut === null ? (existing?.delivery_outside_dhaka ?? 120) : Math.trunc(delOut);
        const freeAbove =
          parseCsvNum(cell(cols, freeAboveIdx)) ?? existing?.free_delivery_above ?? null;
        const wholesale =
          parseCsvNum(cell(cols, wholesaleIdx)) ?? existing?.wholesale_price ?? null;
        // SKU is optional: take it from the CSV when the column exists
        // and the cell has a value, otherwise keep the current value.
        const sku = (cell(cols, skuIdx) ?? "").trim() || existing?.sku || "";
        // Category is matched by name (case-insensitive). An unknown
        // name keeps the existing category instead of guessing.
        const categoryRaw = (cell(cols, categoryIdx) ?? "").trim();
        let categoryId: string | null = existing?.category_id ?? null;
        if (categoryRaw !== "") {
          const match = d.categories.find(
            (c) => c.name.trim().toLowerCase() === categoryRaw.toLowerCase()
          );
          if (match) categoryId = match.id;
        }
        // An empty images cell on an update keeps the product's images;
        // a new product still needs at least one (validation below).
        const images = csvImages.length > 0 ? csvImages : (existing?.images ?? []);

        // Same validation as the form — before any insert/update.
        // allow_resellers/wholesale come from the existing product on
        // update, so a reseller product keeps its valid wholesale price.
        const errors = validateProductInput({
          title,
          slug,
          regular_price: regular,
          offer_price: offer,
          stock_quantity: stock,
          images,
          allow_resellers: existing?.allow_resellers ?? false,
          wholesale_price: wholesale,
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
            specifications: existing?.specifications?.length
              ? existing.specifications.map((s) => ({ ...s }))
              : [],
            warranty: existing?.warranty ?? "",
            regular_price: regular,
            offer_price: offer,
            buying_cost: buying,
            stock_quantity: stock,
            images,
            video_url: existing?.video_url ?? null,
            description,
            bullet_benefits: existing?.bullet_benefits ?? [],
            review_images: existing?.review_images ?? [],
            delivery_inside_dhaka: delInVal,
            delivery_outside_dhaka: delOutVal,
            free_delivery_above: freeAbove,
            open_box_check: existing?.open_box_check ?? true,
            pinned: existing?.pinned ?? false,
            allow_resellers: existing?.allow_resellers ?? false,
            wholesale_price: wholesale,
            variants: existing?.variants?.length
              ? existing.variants.map((v) => ({ ...v }))
              : [{ size: "Standard", color: "Black", stock }],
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
            const lowStock = p.stock_quantity > 0 && p.stock_quantity <= LOW_STOCK_AT;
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

                  {p.variants.length > 1 && (
                    <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                      Variants: {p.variants.map((v) => `${v.size} • ${v.color} (${v.stock})`).join("  |  ")}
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
        <Modal
          wide
          title={editingId ? "Edit Product" : "Add Product"}
          subtitle="Adding and editing products is free — 0 credits."
          onClose={closeModal}
        >
          {savedLinks ? (
            <div className="rounded-2xl bg-emerald-50 p-4" style={{ border: "1px solid #A7F3D0" }}>
              <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                <CheckCircle2 size={17} className="text-[#008B74]" /> Product saved!
              </p>
              <p className="mt-1 text-[12px] text-gray-600">
                Your landing page is live — share it in your Facebook/TikTok ads.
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
                      Landing page: {savedLp.status} — {d.storeUrl}/{savedLp.slug}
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
            <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
              {/* Basic Information — the only section open at first. */}
              <FormSection
                title="Basic Information"
                summary={form.title.trim() || "Title, link, stock, description"}
                open={openSections.has("basic")}
                onToggle={() => toggleSection("basic")}
              >
                <div className="space-y-3">
                  <Field label="Product Title *">
                    <input
                      value={form.title}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((f) => ({ ...f, title: v, slug: slugTouched ? f.slug : slugify(v) }));
                      }}
                      placeholder="e.g. Dual Lens Mini PTZ WiFi IP Camera"
                      className={inputCls}
                    />
                  </Field>
                  <Field
                    label="Slug (auto-generated, editable)"
                    hint={`Landing page: ${d.storeUrl}/${form.slug || "your-product"}`}
                  >
                    <input
                      value={form.slug}
                      onChange={(e) => {
                        setForm((f) => ({ ...f, slug: e.target.value }));
                        setSlugTouched(true);
                      }}
                      placeholder="dual-lens-mini-ptz-wifi-ip-camera"
                      className={inputCls}
                    />
                  </Field>
                  <Field
                    label="SKU (Optional)"
                    hint="Your own stock-keeping code, e.g. CAM-001. Shown on the product page only when filled."
                  >
                    <input
                      value={form.sku}
                      onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                      placeholder="e.g. CAM-001"
                      className={inputCls}
                    />
                  </Field>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Category">
                      <select
                        value={form.categoryId}
                        onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
                        className={inputCls}
                      >
                        <option value="">No category</option>
                        {d.categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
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
                        className={cn(inputCls, hasVariants && "bg-gray-50 text-gray-500")}
                      />
                    </Field>
                  </div>
                  <Field label="Description">
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      rows={3}
                      placeholder="Describe the product, its quality, and why customers will love it…"
                      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
                    />
                  </Field>
                </div>
              </FormSection>

              {/* Pricing */}
              <FormSection
                title="Pricing"
                summary={pricingSummary || "Set your prices"}
                open={openSections.has("pricing")}
                onToggle={() => toggleSection("pricing")}
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <Field label="Regular Price ৳ *">
                    <input
                      type="number"
                      min={1}
                      value={form.regular}
                      onChange={(e) => setForm((f) => ({ ...f, regular: e.target.value }))}
                      placeholder="4476"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Offer Price ৳">
                    <input
                      type="number"
                      min={1}
                      value={form.offer}
                      onChange={(e) => setForm((f) => ({ ...f, offer: e.target.value }))}
                      placeholder="2462"
                      className={inputCls}
                    />
                  </Field>
                  <Field
                    label="Buying Cost ৳ (hidden)"
                    hint="Only you can see this — customers never see it."
                  >
                    <input
                      type="number"
                      min={0}
                      value={form.buying}
                      onChange={(e) => setForm((f) => ({ ...f, buying: e.target.value }))}
                      placeholder="1850"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </FormSection>

              {/* Images & Video — image upload on every row; video is upload-only. */}
              <FormSection
                title="Images & Video"
                summary={mediaSummary || "No photos yet"}
                open={openSections.has("media")}
                onToggle={() => toggleSection("media")}
              >
                <p className="text-[12px] text-gray-500">The first image is the cover photo.</p>
                <div className="mt-3 space-y-2">
                  {form.images.map((img, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={img}
                        onChange={(e) => updateList("images", i, e.target.value)}
                        placeholder={i === 0 ? "Cover image URL — https://…" : "Image URL — https://…"}
                        className={cn(inputCls, "h-10")}
                      />
                      <MediaUploadButton
                        kind="image"
                        compact
                        vendorId={d.vendor?.id}
                        label={i === 0 ? "Upload cover image" : "Upload image"}
                        onUploaded={(url) => updateList("images", i, url)}
                      />
                      <button
                        type="button"
                        onClick={() => removeListItem("images", i)}
                        className="shrink-0 rounded-full bg-red-50 p-2 text-red-500"
                        aria-label="Remove image"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addListItem("images")}
                    className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700"
                  >
                    + Add Image URL
                  </button>
                  <div className="pt-1">
                    <MediaUploadButton
                      kind="image"
                      vendorId={d.vendor?.id}
                      onUploaded={(url) =>
                        setForm((f) => ({
                          ...f,
                          images:
                            f.images.length === 1 && f.images[0].trim() === ""
                              ? [url]
                              : [url, ...f.images],
                        }))
                      }
                    />
                    <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
                      JPG, PNG or WebP, under 5 MB. The uploaded image becomes the cover photo.
                    </p>
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-[12px] font-bold text-gray-600">
                    Demo Video <span className="font-normal text-gray-400">(Optional — upload only)</span>
                  </p>
                  {/* An external video link saved earlier (YouTube /
                      Facebook) keeps working and is never wiped by an
                      edit — it shows here until the seller removes it
                      or uploads a replacement video. */}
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
                  <div className="mt-2">
                    <MediaUploadButton
                      kind="video"
                      vendorId={d.vendor?.id}
                      onUploaded={(url) => setForm((f) => ({ ...f, video: url }))}
                    />
                    <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
                      Upload a video file — MP4 or WebM, under 50 MB.
                      {form.video.trim() !== "" &&
                        " Uploading a new video replaces the current one."}
                    </p>
                  </div>
                </div>
              </FormSection>

              {/* Specifications (Optional) */}
              <FormSection
                title="Specifications"
                optional
                summary={specsSummary}
                open={openSections.has("specs")}
                onToggle={() => toggleSection("specs")}
              >
                <p className="text-[12px] text-gray-500">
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
                        className={cn(inputCls, "h-10 min-w-0 flex-1")}
                      />
                      <input
                        value={s.value}
                        onChange={(e) => updateSpec(i, "value", e.target.value)}
                        placeholder="Value — e.g. Cotton"
                        className={cn(inputCls, "h-10 min-w-0 flex-1")}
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
                    className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700"
                  >
                    + Add Specification
                  </button>
                </div>
              </FormSection>

              {/* Warranty (Optional) */}
              <FormSection
                title="Warranty"
                optional
                summary={form.warranty.trim() || "No warranty added"}
                open={openSections.has("warranty")}
                onToggle={() => toggleSection("warranty")}
              >
                <Field
                  label="Warranty (Optional)"
                  hint="Shown on the product page only when filled. Leave empty for no warranty."
                >
                  <input
                    value={form.warranty}
                    onChange={(e) => setForm((f) => ({ ...f, warranty: e.target.value }))}
                    placeholder="e.g. 7-day replacement"
                    className={inputCls}
                  />
                </Field>
              </FormSection>

              {/* Details */}
              <FormSection
                title="Details"
                summary={detailsSummary || "Nothing added yet"}
                open={openSections.has("details")}
                onToggle={() => toggleSection("details")}
              >
                <div className="space-y-4">
                  <div>
                    <p className="text-[12px] font-bold text-gray-600">Bullet Benefits</p>
                    <div className="mt-1.5 space-y-2">
                      {form.bullets.map((b, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input
                            value={b}
                            onChange={(e) => updateList("bullets", i, e.target.value)}
                            placeholder="e.g. 360° pan + tilt"
                            className={cn(inputCls, "h-10")}
                          />
                          <button
                            type="button"
                            onClick={() => removeListItem("bullets", i)}
                            className="shrink-0 rounded-full bg-red-50 p-2 text-red-500"
                            aria-label="Remove benefit"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addListItem("bullets")}
                        className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700"
                      >
                        + Add Benefit
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-[12px] font-bold text-gray-600">Review Image URLs</p>
                    <div className="mt-1.5 space-y-2">
                      {form.reviewImages.map((img, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input
                            value={img}
                            onChange={(e) => updateList("reviewImages", i, e.target.value)}
                            placeholder="https://…"
                            className={cn(inputCls, "h-10")}
                          />
                          <MediaUploadButton
                            kind="image"
                            compact
                            vendorId={d.vendor?.id}
                            label="Upload review image"
                            onUploaded={(url) => updateList("reviewImages", i, url)}
                          />
                          <button
                            type="button"
                            onClick={() => removeListItem("reviewImages", i)}
                            className="shrink-0 rounded-full bg-red-50 p-2 text-red-500"
                            aria-label="Remove review image"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addListItem("reviewImages")}
                        className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700"
                      >
                        + Add Review Image
                      </button>
                    </div>
                  </div>
                </div>
              </FormSection>

              {/* Delivery */}
              <FormSection
                title="Delivery"
                summary={deliverySummary || "Set delivery charges"}
                open={openSections.has("delivery")}
                onToggle={() => toggleSection("delivery")}
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <Field label="Inside Dhaka ৳">
                    <input
                      type="number"
                      min={0}
                      value={form.delIn}
                      onChange={(e) => setForm((f) => ({ ...f, delIn: e.target.value }))}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Outside Dhaka ৳">
                    <input
                      type="number"
                      min={0}
                      value={form.delOut}
                      onChange={(e) => setForm((f) => ({ ...f, delOut: e.target.value }))}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Free above ৳ (optional)">
                    <input
                      type="number"
                      min={0}
                      value={form.freeAbove}
                      onChange={(e) => setForm((f) => ({ ...f, freeAbove: e.target.value }))}
                      placeholder="500"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </FormSection>

              {/* Variations (Optional) */}
              <FormSection
                title="Variations (Size × Color)"
                optional
                summary={variantsSummary}
                open={openSections.has("variants")}
                onToggle={() => toggleSection("variants")}
              >
                <div className="space-y-2">
                  {form.variants.map((v, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <input
                        value={v.size}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            variants: f.variants.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)),
                          }))
                        }
                        placeholder="Size (M / L / XL)"
                        className={cn(inputCls, "h-10 min-w-0 basis-[calc(50%-4px)] sm:basis-0 sm:flex-1")}
                      />
                      <input
                        value={v.color}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            variants: f.variants.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)),
                          }))
                        }
                        placeholder="Color"
                        className={cn(inputCls, "h-10 min-w-0 basis-[calc(50%-4px)] sm:basis-0 sm:flex-1")}
                      />
                      <input
                        type="number"
                        min={0}
                        value={v.stock}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            variants: f.variants.map((x, j) =>
                              j === i ? { ...x, stock: parseInt(e.target.value || "0", 10) || 0 } : x
                            ),
                          }))
                        }
                        placeholder="Stock"
                        className={cn(inputCls, "h-10 w-20 shrink-0 px-2 text-center")}
                      />
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, j) => j !== i) }))}
                        className="shrink-0 rounded-full bg-red-50 p-2 text-red-500"
                        aria-label="Remove variant"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({ ...f, variants: [...f.variants, { size: "", color: "", stock: 0 }] }))
                    }
                    className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700"
                  >
                    + Add Variant
                  </button>
                  {hasVariants && (
                    <p className="text-[12px] font-bold text-gray-600">
                      Total stock: {variantTotal} unit{variantTotal === 1 ? "" : "s"} (sum of
                      variant stocks)
                    </p>
                  )}
                </div>
              </FormSection>

              {/* Options */}
              <FormSection
                title="Options"
                summary={optionsSummary}
                open={openSections.has("options")}
                onToggle={() => toggleSection("options")}
              >
                <div className="space-y-3 rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-gray-700">Open Box Delivery Check</span>
                    <Toggle
                      checked={form.openBox}
                      onChange={(v) => setForm((f) => ({ ...f, openBox: v }))}
                      label="Open Box Delivery Check"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-gray-700">Pin Product to Top of Store</span>
                    <Toggle
                      checked={form.pinned}
                      onChange={(v) => setForm((f) => ({ ...f, pinned: v }))}
                      label="Pin Product to Top of Store"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-gray-700">Allow Resellers</span>
                    <Toggle
                      checked={form.allowResellers}
                      onChange={(v) => setForm((f) => ({ ...f, allowResellers: v }))}
                      label="Allow Resellers"
                    />
                  </div>
                  {form.allowResellers && (
                    <Field label="Reseller Wholesale Price ৳ *">
                      <input
                        type="number"
                        min={1}
                        value={form.wholesale}
                        onChange={(e) => setForm((f) => ({ ...f, wholesale: e.target.value }))}
                        placeholder="2100"
                        className={cn(inputCls, "bg-white")}
                      />
                    </Field>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-gray-700">
                      Product Active (visible in store)
                    </span>
                    <Toggle
                      checked={form.isActive}
                      onChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
                      label="Product Active"
                    />
                  </div>
                </div>
              </FormSection>

              {/* Landing Page Settings (Module 4, Optional) */}
              <FormSection
                title="Landing Page Settings"
                optional
                summary={landingSummary}
                open={openSections.has("landing")}
                onToggle={() => toggleSection("landing")}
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
                        {d.storeUrl}/{form.slug || "your-product"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void d.handleCopy(
                            "lp-product-link",
                            `${d.storeUrl}/${form.slug || "your-product"}`,
                            "Product link copied!"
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
                        className={inputCls}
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
                        className={cn(inputCls, !form.landingPage.enabled && "bg-gray-50 text-gray-400")}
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

              {saveError && <p className="text-[12px] font-bold text-red-600">{saveError}</p>}
              <BtnPrimary type="submit" disabled={saveBusy} className="w-full py-3 text-[14px]">
                {saveBusy ? "Saving…" : editingId ? "Update Product (Free)" : "Publish Product (Free)"}
              </BtnPrimary>
            </form>
          )}
        </Modal>
      )}

      {/* CSV modal */}
      {csvOpen && (
        <Modal
          title="Bulk CSV Import / Export"
          subtitle="Export all your products, edit them in Excel/Sheets, then import the file back. A row whose link (slug) already exists updates that product; a new link creates a product. Blank cells keep the product's current value. CSV columns: title, slug, regular_price, offer_price, stock_quantity, images, description, is_active, buying_cost, delivery_inside_dhaka, delivery_outside_dhaka, free_delivery_above, wholesale_price, category, sku."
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
