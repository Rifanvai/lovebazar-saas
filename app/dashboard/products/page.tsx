"use client";

/**
 * Love Bazar Seller Dashboard — Products.
 * Route: app/dashboard/products/page.tsx
 *
 * Product catalogue for the vendor's own store: search + filter chips,
 * product cards (price, discount, stock, active toggle, edit/delete,
 * copy links, ad poster), a full Add/Edit product modal, CSV
 * import/export, and Marketing & Pixel settings at the bottom.
 *
 * All persistence lives in the shared provider (_lib/data.tsx):
 * saveProduct validates + saves, toggleProductActive / deleteProduct /
 * generatePoster / exportCsv / importCsv do the work. This page owns
 * only the form state and passes a plain ProductFormInput object.
 * Real data only — no seeded or invented products.
 */

import { useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit,
  Eye,
  Image as ImageIcon,
  Megaphone,
  Package,
  Pin,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import { useDashboard, type ProductFormInput } from "../_lib/data";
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
import { FALLBACK_IMG, LOW_STOCK_AT, type ProductRow, type ProductVariant } from "../_lib/types";
import { formatBdt } from "../_lib/helpers";
import { slugify } from "../../../lib/utils/slugify";
import { cn } from "../../../lib/utils/cn";

/* ------------------------------------------------------------------ */
/* Form state                                                          */
/* ------------------------------------------------------------------ */

type FormState = {
  title: string;
  slug: string;
  categoryId: string;
  description: string;
  regular: string;
  offer: string;
  buying: string;
  stock: string;
  images: string[];
  video: string;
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
};

function emptyForm(): FormState {
  return {
    title: "",
    slug: "",
    categoryId: "",
    description: "",
    regular: "",
    offer: "",
    buying: "",
    stock: "10",
    images: [""],
    video: "",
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
  };
}

function formFromProduct(p: ProductRow): FormState {
  return {
    title: p.title,
    slug: p.slug,
    categoryId: p.category_id ?? "",
    description: p.description,
    regular: String(p.regular_price),
    offer: p.offer_price === null ? "" : String(p.offer_price),
    buying: p.buying_cost ? String(p.buying_cost) : "",
    stock: String(p.stock_quantity),
    images: p.images.length ? [...p.images] : [""],
    video: p.video_url ?? "",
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
  const [savedLinks, setSavedLinks] = useState<{ landing: string; store: string } | null>(null);

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ---- Counts + filtering ---------------------------------------- */
  const counts = useMemo(() => {
    const c: Record<FilterId, number> = { all: d.products.length, active: 0, draft: 0, out: 0, low: 0 };
    for (const p of d.products) {
      if (p.is_active) c.active += 1;
      else c.draft += 1;
      if (p.stock_quantity === 0) c.out += 1;
      if (p.stock_quantity <= LOW_STOCK_AT) c.low += 1;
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
          return p.stock_quantity <= LOW_STOCK_AT;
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
    setModalOpen(true);
  }

  function openEdit(p: ProductRow) {
    setForm(formFromProduct(p));
    setEditingId(p.id);
    setSlugTouched(true);
    setSaveError(null);
    setSavedLinks(null);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setSavedLinks(null);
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

  /* ---- Submit ------------------------------------------------------ */
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveBusy(true);
    const input: ProductFormInput = {
      title: form.title.trim(),
      slug: slugify(form.slug.trim()) || slugify(form.title.trim()),
      regular_price: parseFloat(form.regular) || 0,
      offer_price: form.offer.trim() === "" ? null : parseFloat(form.offer) || 0,
      buying_cost: parseFloat(form.buying) || 0,
      stock_quantity: parseInt(form.stock, 10) || 0,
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
    };
    const res = await d.saveProduct(input, editingId);
    setSaveBusy(false);
    if (!res.ok) {
      setSaveError(res.error ?? "Could not save the product.");
      return;
    }
    const slug = res.slug ?? input.slug;
    setSavedLinks({ landing: `${d.storeUrl}/${slug}`, store: d.storeUrl });
  }

  /* ---- CSV --------------------------------------------------------- */
  async function handleImportFile(file: File) {
    setCsvBusy(true);
    setCsvMsg(null);
    try {
      const res = await d.importCsv(file);
      setCsvMsg(`Imported ${res.imported} products (${res.saved} saved to your store).`);
    } catch (err) {
      setCsvMsg(err instanceof Error ? err.message : "Import failed. Please check the file and try again.");
    } finally {
      setCsvBusy(false);
    }
  }

  const productUrl = (p: ProductRow) => `${d.storeUrl}/${p.slug}`;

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
                setCsvOpen(true);
              }}
            >
              <Upload size={15} /> Import CSV
            </BtnOutline>
            <BtnOutline onClick={() => d.exportCsv()}>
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
            const offPct =
              p.offer_price !== null && p.regular_price > 0
                ? Math.round((1 - p.offer_price / p.regular_price) * 100)
                : 0;
            const lowStock = p.stock_quantity <= LOW_STOCK_AT;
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
                    {p.offer_price !== null && (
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
                      onClick={() => void d.handleCopy(`ad-${p.id}`, url, "Ad landing page link copied!")}
                      className="flex items-center justify-center gap-1 rounded-full bg-[#F85606] px-2 py-2 text-[11px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
                    >
                      {d.copiedKey === `ad-${p.id}` ? <Check size={13} /> : <Zap size={13} />}
                      Ad Landing Page
                    </button>
                    <button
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

      {/* Marketing & Pixel settings */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <Megaphone size={16} style={{ color: "#F85606" }} /> Marketing &amp; Pixel Settings
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Connect your ad pixels so Facebook and TikTok can track sales from your store and landing
          pages.
        </p>
        <form onSubmit={(e) => void d.pixels.save(e)} className="mt-4 space-y-3">
          <Field label="Facebook Pixel ID">
            <input
              value={d.pixels.pixel}
              onChange={(e) => d.pixels.setPixel(e.target.value)}
              placeholder="e.g. 123456789012345"
              className={inputCls}
            />
          </Field>
          <Field label="Facebook CAPI Token">
            <input
              value={d.pixels.capi}
              onChange={(e) => d.pixels.setCapi(e.target.value)}
              placeholder="Paste your CAPI access token"
              type="password"
              autoComplete="off"
              className={inputCls}
            />
          </Field>
          <Field label="TikTok Pixel ID">
            <input
              value={d.pixels.tiktok}
              onChange={(e) => d.pixels.setTiktok(e.target.value)}
              placeholder="e.g. C1234567890"
              className={inputCls}
            />
          </Field>
          {d.pixels.msg && <p className="text-[12px] font-bold text-[#008B74]">{d.pixels.msg}</p>}
          <BtnPrimary type="submit" disabled={d.pixels.busy} className="w-full sm:w-auto">
            {d.pixels.busy ? "Saving…" : "Save Settings"}
          </BtnPrimary>
        </form>
      </Card>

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
                <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">
                    {savedLinks.landing}
                  </span>
                  <button
                    type="button"
                    onClick={() => void d.handleCopy("saved-landing", savedLinks.landing, "Landing page link copied!")}
                    className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    {d.copiedKey === "saved-landing" ? "Copied!" : "Copy Ad Link"}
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
            <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
              {/* Basic */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Basic Information</p>
                <div className="mt-3 space-y-3">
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
                    <Field label="Stock Quantity *">
                      <input
                        type="number"
                        min={0}
                        value={form.stock}
                        onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                        placeholder="10"
                        className={inputCls}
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
              </section>

              {/* Pricing */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Pricing</p>
                <div className="mt-3 grid grid-cols-3 gap-2.5">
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
                    hint="Hidden from customers. Saved permanently once migration 0007 runs; until then kept with the product on this device."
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
              </section>

              {/* Images */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Images &amp; Video</p>
                <p className="mt-1 text-[12px] text-gray-500">The first image is the cover photo.</p>
                <div className="mt-3 space-y-2">
                  {form.images.map((img, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={img}
                        onChange={(e) => updateList("images", i, e.target.value)}
                        placeholder={i === 0 ? "Cover image URL — https://…" : "Image URL — https://…"}
                        className={cn(inputCls, "h-10")}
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
                </div>
                <div className="mt-3">
                  <Field label="Demo Video URL (YouTube / Facebook)">
                    <input
                      value={form.video}
                      onChange={(e) => setForm((f) => ({ ...f, video: e.target.value }))}
                      placeholder="https://youtube.com/…"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </section>

              {/* Details */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Details</p>
                <div className="mt-3 space-y-4">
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
              </section>

              {/* Delivery */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Delivery</p>
                <div className="mt-3 grid grid-cols-3 gap-2.5">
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
              </section>

              {/* Variants */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Variants (Size × Color)</p>
                <div className="mt-3 space-y-2">
                  {form.variants.map((v, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={v.size}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            variants: f.variants.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)),
                          }))
                        }
                        placeholder="Size (M / L / XL)"
                        className={cn(inputCls, "h-10 min-w-0 flex-1")}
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
                        className={cn(inputCls, "h-10 min-w-0 flex-1")}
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
                </div>
              </section>

              {/* Options */}
              <section>
                <p className="text-[15px] font-extrabold text-gray-900">Options</p>
                <div className="mt-3 space-y-3 rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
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
              </section>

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
          subtitle="Export all your products, edit them in Excel/Sheets, then import the file back. CSV columns: title, slug, regular_price, offer_price, stock_quantity, images, description."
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
            <BtnPrimary onClick={() => d.exportCsv()}>
              <Download size={15} /> Export CSV
            </BtnPrimary>
            <BtnOutline
              disabled={csvBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} /> {csvBusy ? "Importing…" : "Import CSV"}
            </BtnOutline>
          </div>
          {csvMsg && <p className="mt-3 text-[12px] font-bold text-[#008B74]">{csvMsg}</p>}
        </Modal>
      )}
    </div>
  );
}
