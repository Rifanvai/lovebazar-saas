"use client";

/**
 * Love Bazar SaaS — Product Landing Page Builder: shared section renderer.
 *
 * Renders a product landing page's sections (in saved order) from the
 * REAL product row — product data is always read live and is the single
 * source of truth; the design (template + per-section config) never
 * overwrites product data.
 *
 * Rules (from the audit + plan):
 * - Live mode: a section with no real data renders NOTHING (not even an
 *   empty box). Preview mode: the same section renders a small dashed
 *   placeholder saying what is missing, so the seller understands.
 * - No fake data, no invented prices/claims, no WhatsApp, no emoji
 *   (Lucide icons only where an icon is needed).
 * - The purchase flow stays the public page's: the live purchase block
 *   (variant picker + COD form) arrives as `purchaseSlot` and is rendered
 *   inside the pricing section (or, if pricing is disabled, as a
 *   standalone block after the sections so it is never lost). In preview
 *   mode the slot is empty.
 * - The only purchase CTA is "Order Now" -> the inline COD order form
 *   (#order-form). There is no cart and no Buy Now button.
 */

import { useEffect, useState, type ReactNode } from "react";
import {
  Banknote,
  Check,
  Clock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Star,
  Truck,
  Undo2,
} from "lucide-react";
import { sanitizeHtml } from "@/app/dashboard/_lib/sanitize";
/** M5 (Product System §3E): variant reads go through the shared
 * helpers — the comparison section renders the new combo shape.
 * (Aliased: this file already has a local hasRealVariants(p).)
 * M7 (§5D): variantAxesOf generalises the comparison table to all
 * axes (was Size/Color-only). */
import {
  hasRealVariants as checkRealVariants,
  normalizeVariantCombo,
  variantAxesOf,
  type VariantCombo,
} from "./variants";
import {
  FONT_OPTIONS,
  LP_SECTION_DEFINITIONS,
  LOW_STOCK_AT,
  RETURN_POLICY_DAYS,
  type LpSectionConfig,
  type LpSectionItem,
  type LpTemplate,
  type ProductRow,
} from "@/app/dashboard/_lib/types";

/* ------------------------------------------------------------------ */
/* Constants mirrored from the public product page                     */
/* ------------------------------------------------------------------ */

/** Stock bar scale on the public product page
 * (app/[store_slug]/[product_slug]/page.tsx). */
const STOCK_BAR_MAX = 50;

const BRAND_FALLBACK = "#F85606";

/* ------------------------------------------------------------------ */
/* Small helpers (mirroring the storefront / product page)             */
/* ------------------------------------------------------------------ */

function fmt(n: number): string {
  return `৳${Number(n).toLocaleString("en-US")}`;
}

/** 6-digit hex colour or null (invalid / blank). Mirrors `validHex` in
 * app/[store_slug]/page.tsx — a bad value can never break the page. */
function validHex(value: string | undefined | null): string | null {
  const v = (value ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
}

function clampRadius(value: number | undefined | null): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 12;
  return Math.min(24, Math.max(0, Math.round(n)));
}

/** Clamp a section's item limit to 1–12 (default 6 when unset). */
function clampLimit(value: number | undefined | null): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 6;
  return Math.min(12, Math.max(1, Math.round(value)));
}

/** FONT_OPTIONS id -> font stack, same mapping the storefront uses. */
function fontStackFor(id: string | undefined | null): string {
  return (
    FONT_OPTIONS.find((f) => f.id === id)?.stack ?? FONT_OPTIONS[0].stack
  );
}

/** Button corner radius from the template's buttonStyle. Mirrors
 * `buttonRadiusClass` in app/[store_slug]/page.tsx. */
function buttonRadiusClass(style: LpTemplate["buttonStyle"]): string {
  return style === "pill"
    ? "rounded-full"
    : style === "square"
      ? "rounded-none"
      : "rounded-xl";
}

/** Card shadow from the template's shadowStyle. Mirrors
 * `cardShadowClass` in app/[store_slug]/page.tsx. */
function cardShadowClass(style: LpTemplate["shadowStyle"]): string {
  return style === "none"
    ? "shadow-none"
    : style === "strong"
      ? "shadow-lg"
      : "shadow-sm";
}

/** Vertical padding from a section's spacing config. */
function spacingCls(spacing: LpSectionConfig["spacing"]): string {
  if (spacing === "compact") return "py-1.5";
  if (spacing === "roomy") return "py-4";
  return "py-2.5";
}

/**
 * A button link is only rendered as a real link when it is a safe URL
 * (absolute http(s) or site-relative). Anything else — including a
 * javascript: URL — renders as a plain span, never as a link.
 * Mirrors `safeBannerLink` in app/[store_slug]/page.tsx.
 */
function safeLink(link: string | undefined | null): string | null {
  const l = (link ?? "").trim();
  if (
    l.startsWith("http://") ||
    l.startsWith("https://") ||
    l.startsWith("/")
  ) {
    return l;
  }
  return null;
}

function hasDiscount(p: ProductRow): boolean {
  return p.offer_price !== null && p.offer_price < p.regular_price;
}

function effectivePrice(p: ProductRow): number {
  return p.offer_price ?? p.regular_price;
}

function savingsPct(p: ProductRow): number {
  if (!hasDiscount(p)) return 0;
  return Math.max(
    1,
    Math.round((1 - (p.offer_price as number) / p.regular_price) * 100),
  );
}

/**
 * Real variants, with the same rule as the public product page: a
 * single { options: { Size: "Standard", Color: "Black" } } combo is
 * the dashboard's "no variants" placeholder — that means "no
 * variants", not a real choice. (M5 §3E: combos are normalised to
 * the new shape here, so legacy { size, color } rows render exactly
 * like new { options } rows.)
 */
function realVariants(p: ProductRow): ProductRow["variants"] {
  const combos = (p.variants ?? [])
    .map((v) => normalizeVariantCombo(v))
    .filter(
      (v): v is VariantCombo =>
        v !== null && Object.keys(v.options).length > 0
    );
  return checkRealVariants(combos) ? combos : [];
}

function hasRealVariants(p: ProductRow): boolean {
  return realVariants(p).length > 0;
}

/** True when the URL points at an uploaded video file (MP4/WebM),
 * as opposed to a YouTube/Facebook link. Query strings are ignored. */
function isUploadedVideo(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.trim().split(/[?#]/)[0].toLowerCase();
  return clean.endsWith(".mp4") || clean.endsWith(".webm");
}

type VideoEmbed = { kind: "youtube" | "facebook"; src: string } | null;

/**
 * Convert a YouTube or Facebook video URL into an embeddable URL.
 * Copied from `toVideoEmbed` in
 * app/[store_slug]/[product_slug]/page.tsx (same regexes, same embed
 * URLs) — not imported, because that file is a page component.
 */
function toVideoEmbed(raw: string | null | undefined): VideoEmbed {
  if (!raw) return null;
  const url = raw.trim();
  if (!url) return null;
  const yt = url.match(
    /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  if (yt) {
    return { kind: "youtube", src: `https://www.youtube.com/embed/${yt[1]}` };
  }
  if (/facebook\.com|fb\.watch/.test(url)) {
    return {
      kind: "facebook",
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        url,
      )}&show_text=false&width=560`,
    };
  }
  return null;
}

function defaultTitleFor(kind: string): string {
  return (
    LP_SECTION_DEFINITIONS.find((d) => d.id === kind)?.defaultTitle ?? kind
  );
}

/* ------------------------------------------------------------------ */
/* Emptiness — the single source of truth for "does this section      */
/* have real content", shared by the renderer and (later) the editor  */
/* preview so both agree.                                             */
/* ------------------------------------------------------------------ */

export type LpReview = {
  customer_name: string;
  rating: number;
  comment: string;
};

/**
 * Whether a section kind has real content to render for this product.
 * `config` is optional: config-driven sections (promotional, custom
 * HTML) can only be judged with their config — without it they are
 * treated as empty, because seller copy is their only content.
 */
export function lpSectionHasContent(
  kind: string,
  product: ProductRow,
  reviews?: LpReview[],
  related?: ProductRow[],
  config?: LpSectionConfig,
): boolean {
  const images = (product.images ?? []).filter(Boolean);
  const benefits = (product.bullet_benefits ?? []).filter(Boolean);
  const filledSpecs = (product.specifications ?? []).filter(
    (s) => s && (s.key?.trim() !== "" || s.value?.trim() !== ""),
  );
  switch (kind) {
    case "hero":
    case "pricing":
    case "shipping":
    case "return-policy":
    case "trust-badges":
    case "cta":
    case "footer":
      // Always backed by real product/store data (title, price,
      // delivery charges, return policy, store name).
      return true;
    case "gallery":
      return images.length > 0;
    case "introduction":
      // M8 (§5F): description OR features OR usage instructions.
      return (
        product.description.trim() !== "" ||
        (product.features ?? []).filter(Boolean).length > 0 ||
        (product.usage_instructions ?? "").trim() !== ""
      );
    case "features":
      // M8 (§5F): the product's own features list wins; bullet
      // benefits are the fallback (products saved before M2 have
      // features only in bullet_benefits).
      return (
        (product.features ?? []).filter(Boolean).length > 0 ||
        benefits.length > 0
      );
    case "benefits":
      return benefits.length > 0;
    case "specifications":
      // The table always has real base rows (price, stock, delivery,
      // payment, return); seller rows are added only when filled.
      return true;
    case "video":
      return !!product.video_url && product.video_url.trim() !== "";
    case "comparison":
      return hasRealVariants(product);
    case "discount-banner":
      return hasDiscount(product);
    case "promotional":
      return (
        !!config?.heading?.trim() ||
        !!config?.body?.trim() ||
        !!config?.buttonText?.trim() ||
        !!config?.image?.trim()
      );
    case "reviews":
      return (reviews ?? []).length > 0;
    case "faq":
      // Built from real policies (delivery, COD, return) — always
      // answerable, even before the seller adds custom lines.
      return true;
    case "related":
      return (related ?? []).length > 0;
    case "custom-html":
      return !!config?.customHtml?.trim();
    default:
      return false;
  }
}

/* ------------------------------------------------------------------ */
/* Props                                                               */
/* ------------------------------------------------------------------ */

export type LpSectionsProps = {
  product: ProductRow;
  sections: LpSectionItem[];
  template: LpTemplate;
  vendor: { store_name: string; store_slug: string; phone?: string | null };
  reviews?: LpReview[];
  related?: ProductRow[];
  /** M8 (§5B): category / subcategory names for the hero overview
   * (the page resolves them; ProductRow only carries the id). */
  categoryName?: string | null;
  subcategoryName?: string | null;
  mode: "live" | "preview";
  /** The live purchase block (variant picker + COD form area),
   * rendered by the public page. Empty in preview mode. */
  purchaseSlot?: ReactNode;
  /** Live mode only: scrolls to #order-form. */
  onOrderNow?: () => void;
};

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function LpSections({
  product,
  sections,
  template,
  vendor,
  reviews = [],
  related = [],
  categoryName = null,
  subcategoryName = null,
  mode,
  purchaseSlot,
  onOrderNow,
}: LpSectionsProps) {
  const [galleryIdx, setGalleryIdx] = useState(0);
  /* M7 (§5A): fullscreen gallery preview — null = closed, otherwise
   * the index into `images`. Esc / backdrop / ✕ close. */
  const [galleryZoom, setGalleryZoom] = useState<number | null>(null);
  /* Premium LP (2026-12-12): the sticky Order Now bar hides while the
   * order form itself is on screen, so it never covers form fields. */
  const [orderFormVisible, setOrderFormVisible] = useState(false);
  useEffect(() => {
    if (mode !== "live") return;
    const el = document.getElementById("order-form");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => setOrderFormVisible(entries.some((e) => e.isIntersecting)),
      { rootMargin: "-15% 0px -15% 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [mode]);
  useEffect(() => {
    if (galleryZoom === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGalleryZoom(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [galleryZoom]);

  /* ---- Template design (validated, with fallbacks) ---- */
  const primary = validHex(template.primaryColor) ?? BRAND_FALLBACK;
  const accent = validHex(template.accentColor) ?? "#FF6A00";
  const pageBg = validHex(template.backgroundColor) ?? "#FFFFFF";
  const pageText = validHex(template.textColor) ?? "#111827";
  const headingFont = fontStackFor(template.headingFont);
  const bodyFont = fontStackFor(template.bodyFont);
  const radius = clampRadius(template.borderRadius);
  const btnRadius = buttonRadiusClass(template.buttonStyle);
  const cardShadow = cardShadowClass(template.shadowStyle);

  const images = (product.images ?? []).filter(Boolean);
  const benefits = (product.bullet_benefits ?? []).filter(Boolean);
  /* M8 (§5F): the product's own features list (migration 0023). */
  const features = (product.features ?? []).filter(Boolean);
  const discount = hasDiscount(product);
  const savePct = savingsPct(product);
  const unitPrice = effectivePrice(product);
  const inStock = product.stock_quantity > 0;
  /* M8 (§5B): the product's own low-stock threshold wins when the
   * seller set a positive one; otherwise the platform default. */
  const lowStockAt =
    typeof product.low_stock_threshold === "number" &&
    product.low_stock_threshold > 0
      ? product.low_stock_threshold
      : LOW_STOCK_AT;
  const isLowStock =
    product.stock_quantity > 0 && product.stock_quantity <= lowStockAt;
  const stockPct = Math.max(
    4,
    Math.min(100, Math.round((product.stock_quantity / STOCK_BAR_MAX) * 100)),
  );
  const variants = realVariants(product);
  const videoEmbed = toVideoEmbed(product.video_url);
  const safeReviews = reviews.slice(0, 12);
  /* M8 (§5J): average + breakdown from ALL approved reviews, not
   * just the 12 shown — the list below stays capped, the numbers
   * stay honest. */
  const avgRating =
    reviews.length > 0
      ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) /
        reviews.length
      : 0;
  const ratingBreakdown = [0, 0, 0, 0, 0];
  for (const r of reviews) {
    const n = Math.round(Number(r.rating) || 0);
    if (n >= 1 && n <= 5) ratingBreakdown[n - 1] += 1;
  }

  /* ---- Small shared pieces ---- */

  function Stars({ rating }: { rating: number }) {
    const filled = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return (
      <span
        className="inline-flex items-center gap-0.5"
        aria-label={`${filled} out of 5 stars`}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            size={14}
            className={n <= filled ? "text-amber-500" : "text-gray-300"}
            fill={n <= filled ? "currentColor" : "none"}
          />
        ))}
      </span>
    );
  }

  function PriceLine({ large = false }: { large?: boolean }) {
    return (
      <>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={`${large ? "text-3xl" : "text-2xl"} font-extrabold`}
            style={{ color: primary }}
          >
            {fmt(unitPrice)}
          </span>
          {discount && (
            <>
              <span
                className={`${large ? "text-lg" : "text-base"} text-gray-400 line-through`}
              >
                {fmt(product.regular_price)}
              </span>
              <span className="rounded-md bg-red-600 px-2 py-1 text-xs font-extrabold text-white">
                {`${savePct}% OFF`}
              </span>
              <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-600">
                {`Save ${fmt(product.regular_price - (product.offer_price as number))}`}
              </span>
            </>
          )}
        </div>
        {/* M7 (§5C): the seller's offer note, verbatim, under the price
            — hidden when empty. (The % above is always computed from
            regular vs the price actually paid, never stored.) */}
        {product.offer_info?.trim() && (
          <p className="mt-2 inline-flex items-center rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700">
            {product.offer_info.trim()}
          </p>
        )}
      </>
    );
  }

  /** Order Now CTA. Live: calls onOrderNow (scrolls to #order-form),
   * or falls back to an anchor to #order-form. Preview: a disabled
   * button with a tiny "preview only" note. */
  function OrderNowButton({
    label = "Order Now",
    large = false,
  }: {
    label?: string;
    large?: boolean;
  }) {
    if (mode === "preview") {
      return (
        <span className="block">
          <button
            type="button"
            disabled
            className={`${btnRadius} ${large ? "min-h-[54px] w-full px-6 py-4 text-lg" : "min-h-[48px] px-6 py-3 text-base"} font-extrabold text-white shadow-md opacity-60`}
            style={{ backgroundColor: primary }}
          >
            {label}
          </button>
          <span className="mt-1 block text-[11px] text-gray-500">
            Preview only — customers tap this to order.
          </span>
        </span>
      );
    }
    if (onOrderNow) {
      return (
        <button
          type="button"
          onClick={onOrderNow}
          className={`${btnRadius} ${large ? "min-h-[54px] w-full px-6 py-4 text-lg" : "min-h-[48px] px-6 py-3 text-base"} font-extrabold text-white shadow-md transition hover:brightness-110 active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-200`}
          style={{ backgroundColor: primary }}
        >
          {label}
        </button>
      );
    }
    return (
      <a
        href="#order-form"
        className={`${btnRadius} ${large ? "flex min-h-[54px] w-full items-center justify-center px-6 py-4 text-center text-lg" : "inline-flex min-h-[48px] items-center px-6 py-3 text-base"} font-extrabold text-white shadow-md transition hover:brightness-110 active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-200`}
        style={{ backgroundColor: primary }}
      >
        {label}
      </a>
    );
  }

  /** A seller-configured button: a real link only for safe http(s) /
   * site-relative URLs, otherwise a plain span (mirrors the
   * storefront's safeBannerLink behaviour). */
  function ConfigButton({ config }: { config: LpSectionConfig | undefined }) {
    const text = config?.buttonText?.trim();
    if (!text) return null;
    const href = safeLink(config?.buttonLink);
    const cls = `${btnRadius} inline-block px-5 py-2.5 text-sm font-bold text-white`;
    if (href) {
      return (
        <a href={href} className={cls} style={{ backgroundColor: primary }}>
          {text}
        </a>
      );
    }
    return (
      <span className={cls} style={{ backgroundColor: primary }}>
        {text}
      </span>
    );
  }

  /** Preview-only placeholder for a section with no real data yet. */
  function EmptyNote({ message }: { message: string }) {
    return (
      <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-3 text-sm text-gray-500">
        {message}
      </p>
    );
  }

  /** Sanitized seller HTML (config.customHtml), rendered inside the
   * section wrapper. Empty / unsafe input renders nothing. */
  function CustomHtmlBlock({ config }: { config: LpSectionConfig | undefined }) {
    const raw = config?.customHtml?.trim();
    if (!raw) return null;
    const clean = sanitizeHtml(raw);
    if (!clean) return null;
    return (
      <div
        className="mt-3 overflow-hidden"
        dangerouslySetInnerHTML={{ __html: clean }}
      />
    );
  }

  function SectionHeader({
    item,
    config,
  }: {
    item: LpSectionItem;
    config: LpSectionConfig | undefined;
  }) {
    const heading =
      config?.heading?.trim() || item.title?.trim() || defaultTitleFor(item.id);
    const sub = config?.subheading?.trim();
    return (
      <div className="mb-4">
        {sub && (
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: accent }}>
            {sub}
          </p>
        )}
        <h2
          className="flex items-center gap-2.5 text-xl font-extrabold leading-snug tracking-tight sm:text-2xl"
          style={{ fontFamily: headingFont }}
        >
          <span
            aria-hidden="true"
            className="h-6 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: primary }}
          />
          <span>{heading}</span>
        </h2>
      </div>
    );
  }

  /** Premium trust row (hero + pricing): real platform promises only —
   * COD, the standard return window, nationwide delivery. */
  function TrustRow() {
    const items = [
      { icon: <Banknote size={18} />, label: "Cash on Delivery" },
      { icon: <Undo2 size={18} />, label: `${RETURN_POLICY_DAYS}-day easy return` },
      { icon: <MapPin size={18} />, label: "Delivery all over Bangladesh" },
    ];
    return (
      <div className="mt-4 grid grid-cols-3 gap-2">
        {items.map((it) => (
          <div
            key={it.label}
            className="flex flex-col items-center gap-1.5 rounded-xl bg-gray-50 px-2 py-3 text-center"
          >
            <span style={{ color: primary }}>{it.icon}</span>
            <span className="text-[11px] font-bold leading-tight text-gray-800">
              {it.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  /* ---- One section ---- */

  function renderSection(item: LpSectionItem): ReactNode {
    const kind = item.id;
    const config = item.config ?? {};
    const hasContent = lpSectionHasContent(
      kind,
      product,
      reviews,
      related,
      config,
    );

    // Live: no real data -> render nothing at all (not even a box).
    if (mode === "live" && !hasContent) return null;

    const bg = validHex(config.background);
    const alignCls = config.align === "center" ? "text-center" : "text-left";
    const heading =
      config.heading?.trim() || item.title?.trim() || defaultTitleFor(kind);
    const limit = clampLimit(config.limit);

    // Preview: same section, but an honest placeholder saying what is
    // missing, so the seller understands what to add in the editor.
    const previewEmpty = (message: string) => (
      <section
        key={item.id}
        className={`${spacingCls(config.spacing)} px-3 sm:px-4 ${alignCls}`}
      >
        <div
          className="border border-gray-200/80 bg-white p-4 sm:p-6"
          style={{ borderRadius: Math.max(radius, 16), ...(bg ? { backgroundColor: bg } : {}) }}
        >
        <SectionHeader item={item} config={config} />
        <EmptyNote message={message} />
        <CustomHtmlBlock config={config} />
        </div>
      </section>
    );

    /* Premium LP: every section is a clean white card on the template
     * background — consistent padding, border, radius and shadow.
     * Hero/gallery/pricing keep the same card so the whole page reads
     * as one professional system at 360px and up. */
    const wrap = (inner: ReactNode) => (
      <section
        key={item.id}
        className={`${spacingCls(config.spacing)} px-3 sm:px-4 ${alignCls}`}
      >
        <div
          className={`border border-gray-200/80 bg-white p-4 sm:p-6 ${cardShadow}`}
          style={{
            borderRadius: Math.max(radius, 16),
            ...(bg ? { backgroundColor: bg } : {}),
          }}
        >
          {inner}
          <CustomHtmlBlock config={config} />
        </div>
      </section>
    );

    switch (kind) {
      case "hero": {
        // A section image set by the seller overrides the banner;
        // otherwise the first product photo is the hero image.
        const firstImg = config.image?.trim() || images[0];
        return wrap(
          <>
            {firstImg && (
              <div className="relative -mx-4 -mt-4 sm:-mx-6 sm:-mt-6">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={firstImg}
                  alt={product.title}
                  className="aspect-[4/3] w-full object-cover sm:aspect-[16/9]"
                  style={{
                    borderTopLeftRadius: Math.max(radius, 16),
                    borderTopRightRadius: Math.max(radius, 16),
                  }}
                />
                {discount && (
                  <span className="absolute left-3 top-3 rounded-md bg-red-600 px-2.5 py-1 text-sm font-extrabold text-white shadow">
                    {`${savePct}% OFF`}
                  </span>
                )}
                <span
                  className={`absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-white shadow ${inStock ? "bg-green-600" : "bg-red-600"}`}
                >
                  <PackageCheck size={13} />
                  {inStock ? "In Stock" : "Out of Stock"}
                </span>
              </div>
            )}
            {config.subheading?.trim() && (
              <p
                className="mt-4 text-xs font-bold uppercase tracking-wide"
                style={{ color: accent }}
              >
                {config.subheading.trim()}
              </p>
            )}
            <h1
              className="mt-1 text-2xl font-extrabold leading-snug sm:text-3xl"
              style={{ fontFamily: headingFont }}
            >
              {product.title}
            </h1>
            {/* M8 (§5B): short description + brand + category in LP
                mode — the same overview the non-LP page shows. Each
                line renders only when filled. */}
            {product.short_description?.trim() && (
              <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
                {product.short_description.trim()}
              </p>
            )}
            {(product.brand?.trim() || categoryName || subcategoryName) && (
              <p className="mt-2 text-sm text-gray-600">
                {[
                  product.brand?.trim()
                    ? `Brand: ${product.brand.trim()}`
                    : "",
                  categoryName ?? "",
                  subcategoryName ?? "",
                ]
                  .filter(Boolean)
                  .join("  ·  ")}
              </p>
            )}
            {reviews.length > 0 && (
              <p className="mt-2 flex items-center gap-2 text-sm font-bold text-gray-800">
                <Stars rating={avgRating} />
                {`${avgRating.toFixed(1)} (${reviews.length} ${reviews.length === 1 ? "review" : "reviews"})`}
              </p>
            )}
            <PriceLine large />
            <TrustRow />
            <div className="mt-4">
              <OrderNowButton large />
            </div>
          </>,
        );
      }

      case "gallery": {
        if (!hasContent) return previewEmpty("No product images yet — add images in the editor.");
        const selected = images[Math.min(galleryIdx, images.length - 1)];
        /* M7 (§5A): alt text per image, index-aligned (M3); fall back
         * to the product title. */
        const altFor = (i: number) =>
          product.image_alt_texts?.[i]?.trim() ||
          (images.length > 1 ? `${product.title} ${i + 1}` : product.title);
        const zoomSrc =
          galleryZoom === null
            ? ""
            : images[Math.min(galleryZoom, images.length - 1)] ?? "";
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            {/* M7 (§5A): tap the main image for a fullscreen preview. */}
            <button
              type="button"
              onClick={() => setGalleryZoom(galleryIdx)}
              aria-label="View image fullscreen"
              className="relative block aspect-square w-full cursor-zoom-in"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selected}
                alt={altFor(Math.min(galleryIdx, images.length - 1))}
                className="aspect-square w-full object-cover"
                style={{ borderRadius: radius }}
              />
              {images.length > 1 && (
                <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white">
                  {`${Math.min(galleryIdx + 1, images.length)} / ${images.length}`}
                </span>
              )}
            </button>
            {images.length > 1 && (
              <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
                {images.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setGalleryIdx(i)}
                    aria-label={`Show image ${i + 1}`}
                    className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border-2"
                    style={{
                      borderColor: i === galleryIdx ? primary : "transparent",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={altFor(i)}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
            {/* M7 (§5A): fullscreen preview — prev/next to browse,
                Esc / backdrop / ✕ to close. Mobile-friendly: full-screen
                dark overlay, big touch targets, image fits viewport. */}
            {galleryZoom !== null && (
              <div
                className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4"
                onClick={() => setGalleryZoom(null)}
                role="dialog"
                aria-modal="true"
                aria-label="Product image fullscreen preview"
              >
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={(e) => {
                    e.stopPropagation();
                    setGalleryZoom(null);
                  }}
                  className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-xl font-bold text-gray-800 shadow"
                >
                  ✕
                </button>
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous image"
                      onClick={(e) => {
                        e.stopPropagation();
                        setGalleryZoom((i) =>
                          i === null
                            ? 0
                            : (i - 1 + images.length) % images.length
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
                        setGalleryZoom((i) =>
                          i === null ? 0 : (i + 1) % images.length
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
                  alt={altFor(Math.min(galleryZoom, images.length - 1))}
                  className="max-h-[85vh] max-w-full object-contain"
                  onClick={(e) => e.stopPropagation()}
                />
                {images.length > 1 && (
                  <span className="absolute bottom-4 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">
                    {Math.min(galleryZoom + 1, images.length)} / {images.length}
                  </span>
                )}
              </div>
            )}
          </>,
        );
      }

      case "introduction": {
        if (!hasContent)
          return previewEmpty("No product description yet — add one in the editor.");
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            {config.image?.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={config.image.trim()}
                alt={item.title}
                className="mb-3 aspect-[16/9] w-full object-cover"
                style={{ borderRadius: radius }}
              />
            )}
            {product.description.trim() !== "" && (
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                {product.description}
              </p>
            )}
            {/* Usage instructions only when filled. Features and
                benefits have their own sections below and are NOT
                repeated here (duplicate-list fix, 2026-12-12). */}
            {product.usage_instructions && product.usage_instructions.trim() !== "" && (
              <>
                <h3
                  className="mt-4 text-base font-extrabold"
                  style={{ fontFamily: headingFont }}
                >
                  Usage Instructions
                </h3>
                <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                  {product.usage_instructions.trim()}
                </p>
              </>
            )}
          </>,
        );
      }

      case "features": {
        if (!hasContent)
          return previewEmpty("No key features yet — add bullet benefits in the editor.");
        /* M8 (§5F): the product's own features list wins; bullet
           benefits are the fallback for products saved before M2. */
        /* No duplicates: when the Benefits section is also on the page
           and features would only repeat the same bullet list, this
           section renders nothing live (preview keeps its note). */
        const benefitsAlsoShown = (sections ?? []).some(
          (x) => x && x.enabled && x.id === "benefits",
        );
        const list =
          features.length > 0 ? features : benefitsAlsoShown ? [] : benefits;
        if (list.length === 0) {
          if (mode === "live") return null;
          return previewEmpty("Key features will appear here — add features or bullet benefits in the editor.");
        }
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <ul className="space-y-2.5">
              {list.map((b, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-gray-800">
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: primary }}
                  >
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </>,
        );
      }

      case "benefits": {
        if (!hasContent)
          return previewEmpty("No benefits yet — add bullet benefits in the editor.");
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <ul className="grid gap-2 sm:grid-cols-2">
              {benefits.map((b, i) => (
                <li key={i} className="flex items-start gap-2.5 rounded-xl bg-gray-50 px-3.5 py-3 text-[15px] leading-relaxed text-gray-800">
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: primary }}
                  >
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </>,
        );
      }

      case "specifications": {
        const filledSpecs = (product.specifications ?? []).filter(
          (s) => s && (s.key?.trim() !== "" || s.value?.trim() !== ""),
        );
        let rowIdx = 0;
        const row = (label: string, value: ReactNode, key: string) => {
          const stripe = rowIdx++ % 2 === 1;
          return (
            <tr key={key} className={stripe ? "bg-gray-50" : "bg-white"}>
              <td className="w-[42%] px-3 py-2.5 align-top font-bold text-gray-500">{label}</td>
              <td className="px-3 py-2.5 align-top font-semibold text-gray-800">{value}</td>
            </tr>
          );
        };
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <div className="overflow-hidden rounded-xl border border-gray-200">
            <table className="w-full border-collapse text-sm">
              <tbody>
                {row("Product", product.title, "product")}
                {row("Price", <>{fmt(unitPrice)}{discount && <span className="ml-2 text-gray-400 line-through">{fmt(product.regular_price)}</span>}</>, "price")}
                {row("Stock", inStock ? `${product.stock_quantity} in stock` : "Out of stock", "stock")}
                {row("Delivery Inside Dhaka", fmt(product.delivery_inside_dhaka), "inside")}
                {row("Delivery Outside Dhaka", fmt(product.delivery_outside_dhaka), "outside")}
                {product.free_delivery_above !== null &&
                  product.free_delivery_above !== undefined &&
                  row("Free Delivery", `FREE on orders of ${fmt(Number(product.free_delivery_above))} or more`, "free")}
                {row("Payment", "Cash on Delivery (COD)", "payment")}
                {row("Return", `${RETURN_POLICY_DAYS}-day return policy`, "return")}
                {product.sku?.trim() !== "" &&
                  row("SKU", product.sku.trim(), "sku")}
                {filledSpecs.map((s, i) =>
                  row(
                    s.key?.trim() !== "" ? s.key.trim() : "Specification",
                    s.value?.trim() ?? "",
                    `spec-${i}`,
                  ),
                )}
                {product.warranty && product.warranty.trim() !== "" &&
                  row("Warranty", product.warranty.trim(), "warranty")}
                {/* M8 (§5G/§5I): warranty duration + details — only
                    when the seller filled them. Weight / package
                    dimensions are delivery fields and are NOT
                    duplicated into specifications. */}
                {product.warranty_duration && product.warranty_duration.trim() !== "" &&
                  row("Warranty Duration", product.warranty_duration.trim(), "warranty-duration")}
                {product.warranty_details && product.warranty_details.trim() !== "" &&
                  row("Warranty Details", product.warranty_details.trim(), "warranty-details")}
              </tbody>
            </table>
            </div>
          </>,
        );
      }

      case "video": {
        if (!hasContent)
          return previewEmpty("No video added yet — add one in the editor.");
        if (isUploadedVideo(product.video_url)) {
          return wrap(
            <>
              <SectionHeader item={item} config={config} />
              <video
                src={product.video_url as string}
                controls
                preload="none"
                className="aspect-video w-full bg-black"
                style={{ borderRadius: radius }}
              />
            </>,
          );
        }
        if (videoEmbed) {
          return wrap(
            <>
              <SectionHeader item={item} config={config} />
              <div
                className="overflow-hidden bg-black"
                style={{ borderRadius: radius }}
              >
                <iframe
                  src={videoEmbed.src}
                  title="Product video"
                  className="aspect-video w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </>,
          );
        }
        // A video_url that is neither an uploaded file nor a
        // YouTube/Facebook link cannot be played — live renders nothing.
        if (mode === "live") return null;
        return previewEmpty("This video link cannot be played — upload an MP4/WebM file or use a YouTube/Facebook link.");
      }

      case "comparison": {
        if (!hasContent)
          return previewEmpty("No variants yet — add product variants in the editor to compare them.");
        /* M7 (§5D): one column per variant axis, in canonical order —
           the old Size/Color-only columns hid Material/Model axes.
           Each row shows that variant's OWN price when the seller set
           a positive one, else the product price — the old "All
           variants are [base price]" line was wrong for priced
           variants, so it is removed, not reworded. */
        const cmpAxes = variantAxesOf(variants);
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-gray-500">
                    {cmpAxes.map((a) => (
                      <th key={a} className="py-2 pr-2">
                        {a}
                      </th>
                    ))}
                    <th className="py-2 pr-2">Stock</th>
                    <th className="py-2">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {variants.slice(0, limit).map((v, i) => (
                    <tr key={i} className="border-b border-gray-100">
                      {cmpAxes.map((a) => (
                        <td key={a} className="py-2 pr-2 text-gray-800">
                          {v.options[a] || "—"}
                        </td>
                      ))}
                      <td className="py-2 pr-2 text-gray-800">
                        {v.stock > 0 ? `${v.stock} in stock` : "Out of stock"}
                      </td>
                      <td className="py-2 text-gray-800">
                        {fmt(
                          typeof v.price === "number" && v.price > 0
                            ? v.price
                            : unitPrice
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>,
        );
      }

      case "pricing": {
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <PriceLine large />
            <p
              className={`mt-3 text-sm font-bold ${isLowStock ? "text-red-600" : "text-gray-700"}`}
            >
              {!inStock
                ? "Out of stock"
                : isLowStock
                  ? `Only ${product.stock_quantity} items left in stock!`
                  : `In stock — ${product.stock_quantity} available`}
            </p>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-gray-200">
              <div
                className={`h-full rounded-full ${isLowStock || !inStock ? "bg-red-500" : "bg-green-500"}`}
                style={{ width: `${inStock ? stockPct : 4}%` }}
              />
            </div>
            {product.free_delivery_above !== null &&
              product.free_delivery_above !== undefined && (
                <p className="mt-3 inline-flex items-center rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">
                  FREE delivery on orders of{" "}
                  {fmt(Number(product.free_delivery_above))} or more
                </p>
              )}
            <TrustRow />
            {purchaseSlot && <div className="mt-4">{purchaseSlot}</div>}
          </>,
        );
      }

      case "discount-banner": {
        if (!hasContent)
          return previewEmpty("No discount yet — set an offer price on the product to show this banner.");
        return wrap(
          <div
            className="rounded-2xl p-5 text-white"
            style={{ backgroundColor: primary, borderRadius: radius }}
          >
            <h3
              className="text-xl font-extrabold"
              style={{ fontFamily: headingFont }}
            >
              {heading === defaultTitleFor(kind)
                ? `Save ${savePct}% Today!`
                : heading}
            </h3>
            <p className="mt-1 text-sm text-white/90">
              {config.body?.trim()
                ? config.body.trim()
                : `Now ${fmt(unitPrice)} instead of ${fmt(product.regular_price)} — you save ${fmt(product.regular_price - (product.offer_price as number))}.`}
            </p>
            <div className="mt-3">
              <OrderNowButton label={config.buttonText?.trim() || "Order Now"} />
            </div>
          </div>
        );
      }

      case "promotional": {
        if (!hasContent)
          return previewEmpty("No promotional offer yet — add a heading, text or button in the editor.");
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            {config.image?.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={config.image.trim()}
                alt={config.heading?.trim() || item.title}
                className="mb-3 aspect-[16/9] w-full object-cover"
                style={{ borderRadius: radius }}
              />
            )}
            {config.body?.trim() && (
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                {config.body.trim()}
              </p>
            )}
            <div className="mt-3">
              <ConfigButton config={config} />
            </div>
          </>,
        );
      }

      case "reviews": {
        if (!hasContent)
          return previewEmpty("No customer reviews yet — reviews will appear here once customers leave them.");
        const shown = safeReviews.slice(0, limit);
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <p className="text-sm font-bold text-gray-800">
              {avgRating.toFixed(1)} out of 5 ({reviews.length}{" "}
              {reviews.length === 1 ? "review" : "reviews"})
            </p>
            {/* M8 (§5J): star breakdown from all approved reviews.
                No "Verified Purchase" label here either — the
                reviews table has no order link (see the product
                page's reviews section). */}
            <div className="mt-3 space-y-1.5" aria-label="Rating breakdown">
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = ratingBreakdown[stars - 1];
                const pct =
                  reviews.length > 0
                    ? Math.round((count / reviews.length) * 100)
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
              {shown.map((r, i) => (
                <li
                  key={i}
                  className={`rounded-xl border border-gray-100 bg-gray-50 p-3.5 ${cardShadow}`}
                  style={{ borderRadius: radius }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-gray-800">
                      {r.customer_name}
                    </span>
                    <Stars rating={r.rating} />
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm text-gray-700">
                    {r.comment}
                  </p>
                </li>
              ))}
            </ul>
          </>,
        );
      }

      case "faq": {
        const customLines = (config.body ?? "")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const qa: Array<{ q: string; a: string }> = [
          {
            q: "How much is delivery?",
            a: `Inside Dhaka ${fmt(product.delivery_inside_dhaka)}, outside Dhaka ${fmt(product.delivery_outside_dhaka)}.${product.free_delivery_above !== null && product.free_delivery_above !== undefined ? ` Delivery is FREE on orders of ${fmt(Number(product.free_delivery_above))} or more.` : ""}`,
          },
          {
            q: "How do I pay?",
            a: "Cash on Delivery — pay when you receive the product.",
          },
          {
            q: "What is the return policy?",
            a: product.return_period?.trim()
              ? `You can return the product within ${product.return_period.trim()}.`
              : `You can return the product within ${RETURN_POLICY_DAYS} days of delivery.`,
          },
        ];
        /* M8 (§5I): warranty answer covers duration + details too —
           only when the seller filled at least one warranty field. */
        const warrantyBits = [
          product.warranty?.trim(),
          product.warranty_duration?.trim(),
          product.warranty_details?.trim(),
        ].filter(Boolean);
        if (warrantyBits.length > 0) {
          qa.push({ q: "Is there a warranty?", a: warrantyBits.join(" — ") });
        }
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <div className="space-y-2">
              {qa.map((item2, i) => (
                <details
                  key={i}
                  className={`rounded-xl border border-gray-200 bg-white px-4 py-3 ${cardShadow}`}
                  style={{ borderRadius: radius }}
                >
                  <summary className="flex min-h-[44px] cursor-pointer items-center text-[15px] font-bold text-gray-800">
                    {item2.q}
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-gray-700">
                    {item2.a}
                  </p>
                </details>
              ))}
            </div>
            {customLines.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {customLines.map((line, i) => (
                  <p key={i} className="text-sm leading-relaxed text-gray-700">
                    {line}
                  </p>
                ))}
              </div>
            )}
          </>,
        );
      }

      case "shipping": {
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <ul className="space-y-2 text-[15px] text-gray-800">
              <li className="flex items-start gap-2.5">
                <Truck size={18} className="mt-0.5 shrink-0" style={{ color: primary }} />
                <span>{`Delivery inside Dhaka — ${fmt(product.delivery_inside_dhaka)}`}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Truck size={18} className="mt-0.5 shrink-0" style={{ color: primary }} />
                <span>Delivery outside Dhaka — {fmt(product.delivery_outside_dhaka)}</span>
              </li>
              {product.free_delivery_above !== null &&
                product.free_delivery_above !== undefined && (
                  <li className="flex items-start gap-2.5">
                    <Check size={18} className="mt-0.5 shrink-0 text-green-600" />
                    <span>
                      FREE delivery on orders of{" "}
                      {fmt(Number(product.free_delivery_above))} or more
                    </span>
                  </li>
                )}
              {/* M8 (§5H): processing time + delivery conditions —
                  only when the seller filled them. */}
              {product.processing_time && product.processing_time.trim() !== "" && (
                <li className="flex items-start gap-2.5">
                  <Clock size={18} className="mt-0.5 shrink-0" style={{ color: primary }} />
                  <span>Processing time — {product.processing_time.trim()}</span>
                </li>
              )}
              {product.delivery_info && product.delivery_info.trim() !== "" && (
                <li className="flex items-start gap-2.5">
                  <Truck size={18} className="mt-0.5 shrink-0" style={{ color: primary }} />
                  <span className="whitespace-pre-line">{product.delivery_info.trim()}</span>
                </li>
              )}
              <li className="flex items-start gap-2.5">
                <Banknote size={18} className="mt-0.5 shrink-0" style={{ color: primary }} />
                <span>Cash on Delivery — pay when you receive the product.</span>
              </li>
            </ul>
          </>,
        );
      }

      case "return-policy": {
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            {/* M8 (§5I): the seller's own policies, line by line —
                each only when filled. Return Period falls back to the
                platform default and is labelled as such, never as
                the seller's own policy. */}
            {product.return_policy && product.return_policy.trim() !== "" && (
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                {product.return_policy.trim()}
              </p>
            )}
            <p className="mt-2 text-[15px] leading-relaxed text-gray-700">
              {`Return period: ${product.return_period?.trim() || `${RETURN_POLICY_DAYS} days (platform default)`}.`}
            </p>
            {product.refund_policy && product.refund_policy.trim() !== "" && (
              <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                Refund policy: {product.refund_policy.trim()}
              </p>
            )}
            {product.replacement_policy && product.replacement_policy.trim() !== "" && (
              <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                Replacement policy: {product.replacement_policy.trim()}
              </p>
            )}
            {product.warranty && product.warranty.trim() !== "" && (
              <p className="mt-2 text-[15px] leading-relaxed text-gray-700">
                Warranty: {product.warranty.trim()}
              </p>
            )}
            {product.warranty_duration && product.warranty_duration.trim() !== "" && (
              <p className="mt-2 text-[15px] leading-relaxed text-gray-700">
                Warranty duration: {product.warranty_duration.trim()}
              </p>
            )}
            {product.warranty_details && product.warranty_details.trim() !== "" && (
              <p className="mt-2 text-[15px] leading-relaxed text-gray-700">
                Warranty details: {product.warranty_details.trim()}
              </p>
            )}
          </>,
        );
      }

      case "trust-badges": {
        const badges = [
          {
            icon: <Banknote size={20} style={{ color: primary }} />,
            label: "Cash on Delivery",
          },
          {
            icon: <Truck size={20} style={{ color: primary }} />,
            label: "Delivery across Bangladesh",
          },
          {
            icon: <Undo2 size={20} style={{ color: primary }} />,
            label: `${RETURN_POLICY_DAYS}-day easy return`,
          },
        ];
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <div className="grid grid-cols-3 gap-2">
              {badges.map((b, i) => (
                <div
                  key={i}
                  className={`flex flex-col items-center gap-2 border border-gray-200 bg-gray-50 px-2 py-4 text-center ${cardShadow}`}
                  style={{ borderRadius: radius }}
                >
                  {b.icon}
                  <span className="text-[11px] font-bold leading-tight text-gray-800">
                    {b.label}
                  </span>
                </div>
              ))}
            </div>
          </>,
        );
      }

      case "cta": {
        return wrap(
          <div className="text-center">
            <h2
              className="text-2xl font-extrabold leading-snug"
              style={{ fontFamily: headingFont }}
            >
              {heading}
            </h2>
            {config.subheading?.trim() && (
              <p className="mt-1 text-sm text-gray-600">{config.subheading.trim()}</p>
            )}
            <p className="mt-2 text-sm text-gray-700">
              {`${product.title} — now ${fmt(unitPrice)}`}
              {discount && (
                <span className="text-gray-400 line-through">
                  {" "}
                  {fmt(product.regular_price)}
                </span>
              )}
            </p>
            <div className="mx-auto mt-4 max-w-xs">
              <OrderNowButton large />
            </div>
            <div className="mt-3 flex items-center justify-center gap-1.5 text-xs font-bold text-gray-600">
              <ShieldCheck size={14} style={{ color: primary }} />
              Cash on Delivery
            </div>
          </div>
        );
      }

      case "related": {
        if (!hasContent)
          return previewEmpty("No related products yet — other products from this store will appear here.");
        const shown = (related ?? []).slice(0, limit);
        return wrap(
          <>
            <SectionHeader item={item} config={config} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {shown.map((r) => {
                const rImg = (r.images ?? []).filter(Boolean)[0];
                const rDiscount =
                  r.offer_price !== null && r.offer_price < r.regular_price;
                return (
                  <a
                    key={r.id}
                    href={`/${vendor.store_slug}/${r.slug}`}
                    className={`flex flex-col overflow-hidden border border-gray-200 bg-white ${cardShadow}`}
                    style={{ borderRadius: radius }}
                  >
                    {rImg ? (
                      <span className="relative block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={rImg}
                          alt={r.title}
                          loading="lazy"
                          className="aspect-square w-full object-cover"
                        />
                        {rDiscount && (
                          <span className="absolute left-2 top-2 rounded-md bg-red-600 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
                            {`${Math.max(1, Math.round((1 - (r.offer_price as number) / r.regular_price) * 100))}% OFF`}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-xs text-gray-500">
                        No image
                      </span>
                    )}
                    <span className="line-clamp-2 px-2.5 pt-2 text-left text-[13px] font-bold leading-snug text-gray-900">
                      {r.title}
                    </span>
                    <span className="px-2.5 pb-2.5 pt-1 text-left text-sm font-extrabold" style={{ color: primary }}>
                      {fmt(r.offer_price ?? r.regular_price)}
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
          </>,
        );
      }

      case "footer": {
        const year = new Date().getFullYear();
        return wrap(
          <div className="border-t border-gray-200 pt-4 text-center">
            <a
              href={`/${vendor.store_slug}`}
              className="text-base font-extrabold"
              style={{ color: primary }}
            >
              {vendor.store_name}
            </a>
            <p className="mt-1 text-xs text-gray-500">
              {`© ${year} ${vendor.store_name}`}
            </p>
          </div>
        );
      }

      case "custom-html": {
        // No registry id for this kind — content is the sanitized
        // customHtml on the section config, rendered in its wrapper.
        if (!hasContent)
          return previewEmpty("No custom HTML yet — add HTML in the editor.");
        return wrap(null);
      }

      default: {
        // Unknown section id: never invent content for it.
        if (mode === "live") return null;
        return previewEmpty(`Unknown section “${kind}” — it has no content to show.`);
      }
    }
  }

  /* No duplicate sections: a saved page listing the same section id
   * twice renders it once (first occurrence wins). */
  const seenIds = new Set<string>();
  const enabledSections = (sections ?? []).filter((s) => {
    if (!s || !s.enabled || seenIds.has(s.id)) return false;
    seenIds.add(s.id);
    return true;
  });
  const pricingRendered = enabledSections.some((s) => s.id === "pricing");

  return (
    <div
      className={`w-full ${mode === "live" ? "pb-28" : ""}`}
      style={{
        backgroundColor: pageBg,
        color: pageText,
        fontFamily: bodyFont,
      }}
    >
      {enabledSections.map((item) => renderSection(item))}
      {/* The live purchase block must never be lost: if the pricing
          section is disabled, render the slot on its own after the
          sections. In preview mode the slot is empty, so this is a
          no-op there. */}
      {mode === "live" && purchaseSlot && !pricingRendered && (
        <div className="px-3 py-4 sm:px-4">{purchaseSlot}</div>
      )}
      {/* Premium sticky Order Now bar (live only): price + CTA always
          one tap away, safe-area padded, and hidden while the order
          form is on screen so it never covers form fields. The root
          pb-28 lets the page scroll fully clear of the bar. */}
      {mode === "live" && !orderFormVisible && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] backdrop-blur"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-3 py-2.5 sm:px-4">
            <div className="min-w-0 shrink-0">
              <p
                className="text-xl font-extrabold leading-none"
                style={{ color: primary }}
              >
                {fmt(unitPrice)}
              </p>
              {discount ? (
                <p className="mt-1 text-xs font-semibold text-gray-500">
                  <span className="line-through">{fmt(product.regular_price)}</span>
                  <span className="ml-1.5 font-bold text-red-600">{`${savePct}% OFF`}</span>
                </p>
              ) : (
                <p className="mt-1 text-xs font-semibold text-gray-500">
                  Cash on Delivery
                </p>
              )}
            </div>
            {inStock ? (
              <div className="min-w-0 flex-1">
                <OrderNowButton large />
              </div>
            ) : (
              <button
                type="button"
                disabled
                className={`${btnRadius} min-h-[54px] min-w-0 flex-1 bg-gray-300 px-6 py-4 text-lg font-extrabold text-white`}
              >
                Out of Stock
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
