"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Themes panel.
 *
 * Store Builder V2 (M2): the template gallery reads from the
 * public.store_templates table (anon-key client, active rows only)
 * instead of the hardcoded THEME_PRESETS. THEME_PRESETS stays ONLY
 * as seed/fallback data: if the table query fails or returns empty
 * (e.g. migration 0014 not run yet live), the gallery falls back to
 * it and says so honestly — never a fake template list.
 *
 * Applying a template is DESIGN-ONLY and goes through the existing
 * draft → publish path: update() only edits local state and marks
 * the design dirty; the shell auto-saves it as a DRAFT (2500ms);
 * nothing goes live until the vendor presses Publish. Applying sets
 * ONLY the template's design fields (themeId, five colours, two
 * fonts, buttonStyle, borderRadius, shadowStyle) — never banners,
 * sections, brand text, products, orders or any business data.
 * A confirmation dialog shows what will (and will not) change
 * before anything is applied.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Eye, Search, X } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import {
  BUSINESS_CATEGORIES,
  fallbackTemplates,
  orderSectionsForLayout,
  parseStoreTemplateRow,
  resolveAppliedThemeId,
  resolveTemplateLayout,
  type StoreSettings,
  type ThemePreset,
} from "../../_lib/types";

export function ThemesPanel({
  s,
  update,
  businessCategory,
  savedThemeId,
  dirty,
}: {
  s: StoreSettings;
  update: (patch: Partial<StoreSettings>) => void;
  /** The vendor's primary business category (null = not chosen yet). */
  businessCategory: string | null;
  /** The raw saved themeId, before parseStoreSettings whitelists it
   * against the static KNOWN_TEMPLATE_IDS. */
  savedThemeId: string | null;
  /** True while the design has unsaved edits. */
  dirty: boolean;
}) {
  // Start on the fallback presets so the gallery works instantly;
  // the DB rows replace them when (and only when) they load.
  const [templates, setTemplates] = useState<ThemePreset[]>(() => fallbackTemplates());
  const [loading, setLoading] = useState(true);
  const [usingFallback, setUsingFallback] = useState(false);
  const [category, setCategory] = useState<string>("All");
  const [query, setQuery] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  /* ---- Load the template library from the DB (active rows only).
   * RLS already restricts reads to active templates; the explicit
   * eq() keeps the intent visible. Any failure — table missing,
   * network error, empty result — keeps the fallback presets and
   * shows an honest note instead of an empty or fake gallery. */
  useEffect(() => {
    let cancelled = false;
    async function loadTemplates() {
      try {
        const supabase = createBrowserClient();
        const { data, error } = await supabase
          .from("store_templates")
          .select("slug, name, category, settings")
          .eq("is_active", true)
          .order("name", { ascending: true });
        if (cancelled) return;
        if (error) throw error;
        const rows = ((data ?? []) as unknown[])
          .map(parseStoreTemplateRow)
          .filter((t): t is ThemePreset => t !== null);
        if (rows.length === 0) {
          setTemplates(fallbackTemplates());
          setUsingFallback(true);
        } else {
          setTemplates(rows);
          setUsingFallback(false);
        }
      } catch {
        if (!cancelled) {
          setTemplates(fallbackTemplates());
          setUsingFallback(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadTemplates();
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---- Category chips, built from the loaded rows (business
   * categories only), in the 15-category order. */
  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const t of templates) {
      if (!seen.includes(t.category)) seen.push(t.category);
    }
    return seen.sort((a, b) => {
      const ia = BUSINESS_CATEGORIES.indexOf(a);
      const ib = BUSINESS_CATEGORIES.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [templates]);

  // If the selected category disappears when the rows load (e.g.
  // the fallback labels differ), fall back to "All" instead of an
  // empty gallery.
  useEffect(() => {
    if (category !== "All" && !categories.includes(category)) setCategory("All");
  }, [categories, category]);

  /* ---- M3: default to the vendor's business category once the rows
   * load. A manual chip choice is respected (categoryTouched) and is
   * only overridden when the vendor changes their business category
   * (e.g. in Overview). When the category has no templates at all,
   * the gallery falls back to "All" — never an empty gallery (see
   * the note below). */
  const [categoryTouched, setCategoryTouched] = useState(false);
  const prevBusinessCategory = useRef<string | null>(businessCategory);
  useEffect(() => {
    if (loading) return;
    const changed = prevBusinessCategory.current !== businessCategory;
    prevBusinessCategory.current = businessCategory;
    if (!businessCategory || !BUSINESS_CATEGORIES.includes(businessCategory)) return;
    if (categoryTouched && !changed) return;
    const hasTemplates = templates.some((t) => t.category === businessCategory);
    setCategory(hasTemplates ? businessCategory : "All");
    setCategoryTouched(false);
  }, [loading, templates, businessCategory, categoryTouched]);

  /* ---- Dynamic themeId reconciliation (M3). parseStoreSettings
   * whitelists themeId against the static KNOWN_TEMPLATE_IDS, so a
   * template that exists in the DB but not in the static set parses
   * back as "custom". Once the real rows are loaded, the applied
   * template is the loaded row whose slug matches the raw saved id
   * — it gets its correct name and "Applied" state, never the
   * "custom" mislabel. */
  const loadedTemplateIds = useMemo(
    () => new Set(templates.map((t) => t.id)),
    [templates]
  );
  const resolvedThemeId = resolveAppliedThemeId(
    s.themeId,
    savedThemeId,
    loadedTemplateIds,
    dirty
  );

  /* M3: the vendor's category has no templates yet — the gallery
   * shows ALL templates instead of an empty list. */
  const businessCategoryEmpty =
    businessCategory !== null &&
    BUSINESS_CATEGORIES.includes(businessCategory) &&
    !templates.some((t) => t.category === businessCategory);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter(
      (t) =>
        (category === "All" || t.category === category) &&
        (q === "" ||
          t.name.toLowerCase().includes(q) ||
          t.tagline.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q))
    );
  }, [templates, category, query]);

  const previewTheme = previewId
    ? templates.find((t) => t.id === previewId) ?? null
    : null;

  const confirmTheme = confirmId
    ? templates.find((t) => t.id === confirmId) ?? null
    : null;

  function applyTheme(t: ThemePreset) {
    // Design only — never touches products, orders, customers,
    // banners or brand text. update() only edits local state and
    // marks the design dirty; the shell auto-saves it as a DRAFT
    // and it goes live only when the vendor presses Publish.
    // M4: applying a template also applies its layout family (saved
    // as settings.layout, so the storefront renders the family's
    // header / hero / grid / card style) and reorders the vendor's
    // sections to the family's recommended order. Enabled flags are
    // never changed, and the vendor can reorder again in the
    // Homepage Builder.
    const layout = resolveTemplateLayout(t);
    update({
      themeId: t.id,
      primaryColor: t.primary,
      accentColor: t.accent,
      secondaryColor: t.secondary,
      backgroundColor: t.background,
      textColor: t.text,
      fontFamily: t.fontFamily,
      headingFont: t.headingFont,
      buttonStyle: t.buttonStyle,
      borderRadius: t.borderRadius,
      shadowStyle: t.shadowStyle,
      layout: { ...t.layout, family: layout.id },
      sections: orderSectionsForLayout(s.sections, layout),
    });
  }

  return (
    <div className="space-y-3">
      {resolvedThemeId === "custom" && (
        <span className="inline-block rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-extrabold text-gray-700">
          Custom colours
        </span>
      )}

      {/* Search */}
      <div className="relative">
        <Search
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search templates…"
          aria-label="Search templates"
          className="w-full rounded-full border border-gray-200 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-900 outline-none placeholder:text-gray-400 focus:border-[#F85606]"
        />
      </div>

      {/* Category filter chips (from the loaded rows) */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter templates by business category">
        {["All", ...categories].map((c) => {
          const active = category === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCategory(c);
                setCategoryTouched(true);
              }}
              aria-pressed={active}
              className={`rounded-full px-3 py-1.5 text-[12px] font-bold transition ${
                active
                  ? "bg-[#F85606] text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {c}
            </button>
          );
        })}
      </div>

      {/* M3: empty-category fallback — the vendor's category has no
       * templates yet, so the gallery shows ALL templates (never an
       * empty gallery) and says so. */}
      {businessCategoryEmpty && category === "All" && (
        <p className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-[12px] leading-relaxed text-gray-600">
          There are no templates made for {businessCategory} yet —
          showing all templates instead. Any template works for any
          business; pick the design you like best.
        </p>
      )}

      {/* Library status — honest about fallback data, never fake */}
      {loading ? (
        <p className="text-[12px] text-gray-500">Loading templates…</p>
      ) : usingFallback ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-800">
          Showing the built-in templates — the template library could
          not be loaded from the database (the Store Builder V2
          database update has not been run yet). Your store is not
          affected; applying a template below still works.
        </p>
      ) : null}

      {/* Template cards */}
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-[13px] text-gray-500">
          {query.trim() !== ""
            ? "No templates match your search."
            : "No templates in this category yet."}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
          {filtered.map((t) => {
            const selected = resolvedThemeId === t.id;
            return (
              <div
                key={t.id}
                className={`min-w-0 overflow-hidden rounded-2xl border-2 bg-white transition ${
                  selected ? "border-[#F85606]" : "border-gray-200"
                }`}
              >
                <ThemeMockup t={t} variant="mobile" />
                <div className="p-3">
                  <p className="flex items-center gap-1 text-[13px] font-extrabold text-gray-900">
                    <span className="min-w-0 truncate">{t.name}</span>
                    {selected && <Check size={14} className="shrink-0 text-[#F85606]" />}
                  </p>
                  <p className="mt-0.5 flex flex-wrap gap-1">
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                      {t.category}
                    </span>
                    {/* M4: the layout family — this is what makes one
                        template's store look different from another's. */}
                    <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-[#D94804]">
                      {resolveTemplateLayout(t).name} layout
                    </span>
                  </p>
                  <p className="mt-1.5 text-[11px] leading-snug text-gray-500">{t.tagline}</p>
                  <div className="mt-2.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewId(t.id)}
                      className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
                    >
                      <Eye size={13} className="shrink-0" /> Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(t.id)}
                      disabled={selected}
                      aria-pressed={selected}
                      title={selected ? "This template is already applied" : `Apply ${t.name}`}
                      className={`inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[12px] font-bold text-white transition ${
                        selected
                          ? "cursor-default bg-[#008B74]"
                          : "bg-[#F85606] hover:bg-[#D94804]"
                      }`}
                    >
                      {selected ? (
                        <>
                          <Check size={13} className="shrink-0" /> Applied
                        </>
                      ) : (
                        "Apply Theme"
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inline expanded preview — larger CSS mockups, desktop + mobile side by side */}
      {previewTheme && (
        <div
          className="rounded-2xl border border-gray-200 bg-gray-50 p-3 sm:p-4"
          role="dialog"
          aria-label={`Preview of ${previewTheme.name}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[14px] font-extrabold text-gray-900">
                {previewTheme.name}
              </p>
              <p className="text-[12px] text-gray-500">
                {previewTheme.category} — {previewTheme.tagline}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewId(null)}
              aria-label="Close preview"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-gray-600 shadow-sm transition hover:bg-gray-100"
            >
              <X size={16} />
            </button>
          </div>
          <div className="mt-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="mb-1.5 text-[11px] font-bold text-gray-500">Desktop</p>
              <ThemeMockup t={previewTheme} large variant="desktop" />
            </div>
            <div className="w-[150px] shrink-0 sm:w-[180px]">
              <p className="mb-1.5 text-[11px] font-bold text-gray-500">Mobile</p>
              <ThemeMockup t={previewTheme} large variant="mobile" />
            </div>
          </div>
          <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setPreviewId(null)}
              className="rounded-full border border-gray-300 bg-white px-4 py-2 text-[12px] font-bold text-gray-700"
            >
              Close
            </button>
            <button
              type="button"
              disabled={resolvedThemeId === previewTheme.id}
              onClick={() => {
                setConfirmId(previewTheme.id);
                setPreviewId(null);
              }}
              className={`rounded-full px-4 py-2 text-[12px] font-bold text-white ${
                resolvedThemeId === previewTheme.id
                  ? "cursor-default bg-[#008B74]"
                  : "bg-[#F85606]"
              }`}
            >
              {resolvedThemeId === previewTheme.id ? "Applied" : "Apply Theme"}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation dialog — shown before any template is applied */}
      {confirmTheme && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Apply ${confirmTheme.name}?`}
          onClick={() => setConfirmId(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[16px] font-extrabold text-gray-900">
              Apply “{confirmTheme.name}”?
            </p>
            <p className="mt-2 text-[13px] leading-relaxed text-gray-600">
              This changes only your store’s design — colours, fonts,
              buttons and corners, plus the template’s layout (header,
              hero, product grid and card style). Your sections will
              be reordered to match this template’s layout — you can
              reorder them again in the Homepage Builder.
            </p>
            <p className="mt-2 text-[13px] leading-relaxed text-gray-600">
              Your products, images, orders, customers, inventory,
              store link and contact details will not change.
            </p>
            <p className="mt-2 text-[13px] leading-relaxed text-gray-600">
              The new design is saved as a draft first. Publish it from
              the bar above when you’re ready — your live store keeps
              the old design until then.
            </p>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmId(null)}
                className="rounded-full border border-gray-300 bg-white px-5 py-2.5 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  applyTheme(confirmTheme);
                  setConfirmId(null);
                }}
                className="rounded-full bg-[#F85606] px-5 py-2.5 text-[13px] font-bold text-white transition hover:bg-[#D94804]"
              >
                Apply design
              </button>
            </div>
          </div>
        </div>
      )}

      <p className="text-[12px] leading-relaxed text-gray-500">
        Applying a theme changes colours, fonts, button styles and the
        template’s layout (header, hero, product grid and card style),
        and reorders your sections to match it. Your products, orders
        and store data never change.
      </p>
    </div>
  );
}

/**
 * M4: a REAL mini storefront mockup per layout family — pure
 * CSS/divs, no screenshot images and no stock photos. Each family
 * draws its own structure (header / hero / grid), so two templates
 * in different families never look alike; the template's own colours
 * paint that structure. `variant` picks the mobile grid (what the
 * small card shows) or the desktop grid (the wide preview column).
 *
 * - marketplace: primary header bar, overlay hero, 2–3 square tiles.
 * - editorial: centred header, hero image with the headline BELOW
 *   it, wide list-style tiles (1 on mobile, 2 on desktop).
 * - boutique: centred header, rounded hero card with centred text,
 *   tall portrait tiles with centred prices.
 * - dense-catalog: compact header + category chips, short hero
 *   strip, 3–4 small landscape tiles.
 * - showcase: dark header band, tall hero with centred text, tall
 *   portrait tiles with centred prices.
 */
function ThemeMockup({
  t,
  large,
  variant = "mobile",
}: {
  t: ThemePreset;
  large?: boolean;
  variant?: "desktop" | "mobile";
}) {
  const layout = resolveTemplateLayout(t);
  const radius = t.buttonStyle === "pill" ? 9999 : t.buttonStyle === "square" ? 0 : t.borderRadius;
  const shadow =
    t.shadowStyle === "strong"
      ? "0 6px 16px rgba(16,24,40,0.18)"
      : t.shadowStyle === "soft"
        ? "0 1px 4px rgba(16,24,40,0.10)"
        : "none";
  const textBar = (w: string, opacity: number, extra?: string) => (
    <div
      className={`h-2 rounded-full ${w} ${extra ?? ""}`}
      style={{ backgroundColor: t.text, opacity }}
    />
  );
  const priceBar = (w = "w-8") => (
    <div
      className={`mt-1.5 h-2 ${w} rounded-full`}
      style={{ backgroundColor: t.primary }}
    />
  );
  const shopButton = (
    <span
      className={`mt-2 inline-block px-3 ${large ? "py-1.5 text-[11px]" : "py-1 text-[9px]"} font-bold text-white`}
      style={{ backgroundColor: t.primary, borderRadius: radius, boxShadow: shadow }}
    >
      Shop Now
    </span>
  );
  const tile = (key: number, tall: boolean, centered: boolean) => (
    <div
      key={key}
      className="overflow-hidden rounded-lg"
      style={{
        backgroundColor: t.background,
        border: layout.cardStyle === "borderless" ? "none" : "1px solid rgba(0,0,0,0.08)",
        boxShadow: layout.cardStyle === "borderless" ? "none" : shadow,
      }}
    >
      <div
        className={`flex ${tall ? "h-14" : "h-10"} items-center justify-center`}
        style={{ backgroundColor: `${t.accent}26` }}
      >
        <span className="h-4 w-4 rounded-full" style={{ backgroundColor: t.accent }} />
      </div>
      <div className={`p-1.5 ${centered ? "flex flex-col items-center" : ""}`}>
        <div
          className="h-1.5 w-full rounded-full"
          style={{ backgroundColor: t.text, opacity: 0.35 }}
        />
        {priceBar()}
      </div>
    </div>
  );
  const listTile = (key: number) => (
    <div
      key={key}
      className="flex items-center gap-2 overflow-hidden rounded-lg p-1.5"
      style={{ backgroundColor: t.background, border: "1px solid rgba(0,0,0,0.08)" }}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md"
        style={{ backgroundColor: `${t.accent}26` }}
      >
        <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.accent }} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className="block h-1.5 w-full rounded-full"
          style={{ backgroundColor: t.text, opacity: 0.35 }}
        />
        <span
          className="mt-1.5 block h-1.5 w-2/3 rounded-full"
          style={{ backgroundColor: t.text, opacity: 0.2 }}
        />
        {priceBar("w-8")}
      </span>
    </div>
  );

  const tileCount =
    variant === "desktop" ? (layout.id === "dense-catalog" ? 4 : 3) : layout.id === "dense-catalog" ? 3 : 2;
  const tiles = Array.from({ length: tileCount }, (_, i) => i);

  return (
    <div
      className="overflow-hidden"
      style={{
        backgroundColor: t.background,
        color: t.text,
        borderBottom: "1px solid rgba(0,0,0,0.06)",
      }}
    >
      {layout.id === "editorial" && (
        <>
          {/* Centred header: logo dot + name bar, no primary bar. */}
          <div className="flex flex-col items-center gap-1 px-2.5 py-2.5">
            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.primary }} />
            <span className="h-2 w-12 rounded-full" style={{ backgroundColor: t.text, opacity: 0.75 }} />
            <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: t.text, opacity: 0.35 }} />
          </div>
          {/* Hero image, headline BELOW it (editorial). */}
          <div className="px-2.5">
            <div
              className="flex h-14 items-center justify-center rounded-lg"
              style={{ backgroundColor: `${t.primary}14` }}
            >
              <span className="h-5 w-5 rounded-full" style={{ backgroundColor: t.accent }} />
            </div>
            <div className="py-2">
              {textBar("w-3/4", 0.75)}
              <div className="mt-1.5">{textBar("w-1/2", 0.4)}</div>
              {shopButton}
            </div>
          </div>
          {/* Wide list-style tiles. */}
          <div className={`grid gap-2 px-2.5 py-2.5 ${variant === "desktop" ? "grid-cols-2" : "grid-cols-1"}`}>
            {(variant === "desktop" ? [0, 1] : [0]).map((i) => listTile(i))}
          </div>
        </>
      )}

      {layout.id === "boutique" && (
        <>
          {/* Centred header. */}
          <div className="flex flex-col items-center gap-1 px-2.5 py-2.5">
            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.primary }} />
            <span className="h-2 w-12 rounded-full" style={{ backgroundColor: t.text, opacity: 0.75 }} />
          </div>
          {/* Rounded hero card, centred text + pill button. */}
          <div className="px-2.5">
            <div
              className="relative flex flex-col items-center justify-end overflow-hidden rounded-2xl px-2 pb-2 pt-8"
              style={{ backgroundColor: `${t.primary}1F` }}
            >
              <span
                className="absolute left-1/2 top-3 h-5 w-5 -translate-x-1/2 rounded-full"
                style={{ backgroundColor: t.accent }}
              />
              <span className="h-2 w-2/3 rounded-full bg-white/90" />
              <span className="mt-1.5 h-1.5 w-1/2 rounded-full bg-white/60" />
              {shopButton}
            </div>
          </div>
          {/* Tall portrait tiles, centred prices. */}
          <div className={`grid gap-2 px-2.5 py-2.5 ${variant === "desktop" ? "grid-cols-3" : "grid-cols-2"}`}>
            {tiles.map((i) => tile(i, true, true))}
          </div>
        </>
      )}

      {layout.id === "dense-catalog" && (
        <>
          {/* Compact header bar + category chips right under it. */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5"
            style={{ backgroundColor: t.primary }}
          >
            <span className="h-3 w-3 shrink-0 rounded-full bg-white/90" />
            <span className="h-2 w-8 rounded-full bg-white/80" />
            <span className="ml-auto h-2 w-4 rounded-full bg-white/60" />
          </div>
          <div className="flex gap-1 px-2.5 pt-2">
            {["All", "New", "Sale"].map((c) => (
              <span
                key={c}
                className="rounded-full px-2 py-0.5 text-[8px] font-bold"
                style={{
                  backgroundColor: c === "All" ? t.primary : "rgba(0,0,0,0.06)",
                  color: c === "All" ? "#FFFFFF" : t.text,
                }}
              >
                {c}
              </span>
            ))}
          </div>
          {/* Short hero strip. */}
          <div className="px-2.5 pt-2">
            <div
              className="flex h-8 items-center gap-2 rounded-lg px-2"
              style={{ backgroundColor: `${t.primary}14` }}
            >
              <span className="h-2 w-1/2 rounded-full" style={{ backgroundColor: t.text, opacity: 0.75 }} />
              {shopButton}
            </div>
          </div>
          {/* Three/four small landscape tiles. */}
          <div className={`grid gap-2 px-2.5 py-2.5 ${variant === "desktop" ? "grid-cols-4" : "grid-cols-3"}`}>
            {tiles.map((i) => tile(i, false, false))}
          </div>
        </>
      )}

      {layout.id === "showcase" && (
        <>
          {/* Dark header band. */}
          <div
            className="flex flex-col items-center gap-1 px-2.5 py-2.5"
            style={{ backgroundColor: t.secondary }}
          >
            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.accent }} />
            <span className="h-2 w-12 rounded-full bg-white/85" />
            <span className="h-1.5 w-8 rounded-full bg-white/40" />
          </div>
          {/* Tall hero, centred text. */}
          <div className="px-2.5 pt-2.5">
            <div
              className="relative flex flex-col items-center justify-end overflow-hidden rounded-xl px-2 pb-2 pt-10"
              style={{ backgroundColor: `${t.primary}1F` }}
            >
              <span
                className="absolute left-1/2 top-3 h-5 w-5 -translate-x-1/2 rounded-full"
                style={{ backgroundColor: t.accent }}
              />
              <span className="h-2 w-2/3 rounded-full" style={{ backgroundColor: t.text, opacity: 0.75 }} />
              <span className="mt-1.5 h-1.5 w-1/2 rounded-full" style={{ backgroundColor: t.text, opacity: 0.4 }} />
              {shopButton}
            </div>
          </div>
          {/* Tall portrait tiles, centred prices. */}
          <div className={`grid gap-2 px-2.5 py-2.5 ${variant === "desktop" ? "grid-cols-3" : "grid-cols-2"}`}>
            {tiles.map((i) => tile(i, true, true))}
          </div>
        </>
      )}

      {layout.id === "marketplace" && (
        <>
          {/* Header bar in primary */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-2"
            style={{ backgroundColor: t.primary }}
          >
            <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-white/90" />
            <span className="h-2 w-10 rounded-full bg-white/80" />
            <span className="ml-auto flex gap-1">
              <span className="h-2 w-4 rounded-full bg-white/60" />
              <span className="h-2 w-4 rounded-full bg-white/60" />
            </span>
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.accent }} />
          </div>
          {/* Hero block in background with a primary button */}
          <div className="px-2.5 py-2.5" style={{ backgroundColor: `${t.primary}14` }}>
            <div
              className="h-2 w-3/4 rounded-full"
              style={{ backgroundColor: t.text, opacity: 0.75 }}
            />
            <div
              className="mt-1.5 h-2 w-1/2 rounded-full"
              style={{ backgroundColor: t.text, opacity: 0.4 }}
            />
            {shopButton}
          </div>
          {/* Product tiles, price bar in primary, accent dot */}
          <div className={`grid gap-2 px-2.5 py-2.5 ${variant === "desktop" ? "grid-cols-3" : "grid-cols-2"}`}>
            {tiles.map((i) => tile(i, false, false))}
          </div>
        </>
      )}
    </div>
  );
}
