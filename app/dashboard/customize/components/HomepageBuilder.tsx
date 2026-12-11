"use client";

/**
 * Love Bazar Seller Dashboard — Homepage Builder (Advanced Store Builder).
 *
 * Owns the store homepage: hero banner slides + the ordered list of
 * homepage sections (enable / rename / reorder / duplicate / remove /
 * per-kind settings) + the "Available sections" add menu.
 *
 * All edits go through the `update` prop only — the customize shell's
 * Save Draft / Publish persists them. No localStorage, no direct
 * Supabase writes. No WhatsApp anywhere. Product counts shown here
 * come from the vendor's real products (d.products), never fake data.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  ImagePlus,
  LayoutGrid,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useDashboard } from "../../_lib/data";
import { BtnOutline, Card, Field, Toggle, inputCls } from "../../_lib/ui";
import { MediaUploadButton } from "../../_lib/upload";
import {
  SECTION_DEFINITIONS,
  type BannerSlide,
  type SectionDefinition,
  type SectionSort,
  type StoreSectionConfig,
  type StoreSectionItem,
  type StoreSettings,
} from "../../_lib/types";
import { sanitizeHtml } from "../../_lib/sanitize";

/** Valid hex colour: #RGB or #RRGGBB. */
function isValidHex(value: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

/** A partial hex the vendor is still typing (e.g. "#" or "#F85") — not an error yet. */
function isPartialHex(value: string): boolean {
  return /^#?[0-9a-fA-F]{0,6}$/.test(value);
}

/** Expand #RGB to #RRGGBB for the native colour picker, which needs 6 digits. */
function toSixDigitHex(value: string, fallback: string): string {
  const v = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
  const m = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(v);
  if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`;
  return fallback;
}

/** Strip the "-n" duplicate suffix: "featured-2" -> "featured". */
function baseIdOf(id: string): string {
  return id.replace(/-\d+$/, "");
}

function isRegistryId(id: string): boolean {
  return SECTION_DEFINITIONS.some((d) => d.id === id);
}

function definitionFor(sec: StoreSectionItem): SectionDefinition | undefined {
  return SECTION_DEFINITIONS.find((d) => d.id === baseIdOf(sec.id));
}

/** Image-led content sections share the image + button editor. */
const IMAGE_SECTIONS = new Set(["image-banner", "promo-banner", "image-text", "promo-grid"]);

const KIND_BADGE_CLS: Record<string, string> = {
  products: "bg-orange-50 text-[#F85606]",
  content: "bg-blue-50 text-blue-700",
  custom: "bg-purple-50 text-purple-700",
};

function kindLabel(kind: string): string {
  if (kind === "products") return "Products";
  if (kind === "content") return "Content";
  return "Custom";
}

/* ------------------------------------------------------------------ */
/* Small shared controls                                               */
/* ------------------------------------------------------------------ */

function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <span
      className="flex overflow-hidden rounded-xl border border-gray-200"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`px-3 py-2 text-[12px] font-bold transition ${
            value === o.value ? "bg-[#F85606] text-white" : "bg-white text-gray-600 hover:bg-gray-50"
          }`}
        >
          {o.label}
        </button>
      ))}
    </span>
  );
}

/** Colour picker + hex text. Drafts locally, applies only valid hex
 * (#RGB / #RRGGBB); anything else shows an inline error and is ignored. */
function HexColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  const [error, setError] = useState("");
  useEffect(() => {
    setText(value);
  }, [value]);

  function apply(v: string) {
    setText(v);
    const t = v.trim();
    if (isValidHex(t)) {
      setError("");
      onChange(t);
    } else if (t !== "" && !isPartialHex(t)) {
      setError("Enter a valid hex colour, e.g. #F85606 (#RGB or #RRGGBB).");
    } else {
      setError("");
    }
  }

  return (
    <Field label={label}>
      <span className="mt-1 flex items-center gap-2">
        <input
          type="color"
          value={toSixDigitHex(value, "#FFFFFF")}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1"
          aria-label={label}
        />
        <input
          value={text}
          onChange={(e) => apply(e.target.value)}
          placeholder="#FFFFFF"
          className={`${inputCls} font-bold uppercase`}
          aria-invalid={error !== ""}
        />
      </span>
      {error && <p className="mt-1 text-[12px] font-bold text-red-600">{error}</p>}
    </Field>
  );
}

/* ------------------------------------------------------------------ */
/* Homepage builder                                                    */
/* ------------------------------------------------------------------ */

export function HomepageBuilder({
  s,
  update,
}: {
  s: StoreSettings;
  update: (patch: Partial<StoreSettings>) => void;
}) {
  const d = useDashboard();
  const c = d.customize;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  /* ---- Real product counts (never fake) ---- */
  const counts = useMemo(() => {
    const all = d.products;
    const pinned = all.filter((p) => p.pinned);
    const deals = all.filter(
      (p) => p.offer_price !== null && p.offer_price < p.regular_price
    );
    return {
      all: all.length,
      featured: (pinned.length > 0 ? pinned : all).length,
      deals: deals.length,
    };
  }, [d.products]);

  /**
   * Sections shown in the main list: every enabled section, plus every
   * disabled DUPLICATE (suffixed id) — a duplicate is a vendor-created
   * instance, so it stays here until removed. Disabled REGISTRY sections
   * are NOT listed here; they live in "Available sections" below, where
   * Add re-enables them. (parseStoreSettings re-appends any registry
   * section missing from the saved array, so a registry section can
   * never be truly deleted — disabling it is the only removal.)
   */
  const visibleSections = useMemo(
    () => s.sections.filter((sec) => sec.enabled || !isRegistryId(sec.id)),
    [s.sections]
  );

  /* M6 (Store Builder V2): true 3-panel builder. The left panel
   * lists the sections (click to edit); the centre panel edits the
   * selected section. The LivePreview in the shell is the third
   * panel. selectedId is null until the seller picks a row, in which
   * case the first visible section is edited. */
  const selectedSection =
    visibleSections.find((sec) => sec.id === selectedId) ?? visibleSections[0] ?? null;
  const selectedIdx = selectedSection
    ? s.sections.findIndex((x) => x.id === selectedSection.id)
    : -1;
  const selectedDef = selectedSection ? definitionFor(selectedSection) : undefined;
  const selectedVisibleIdx = selectedSection
    ? visibleSections.findIndex((x) => x.id === selectedSection.id)
    : -1;

  const availableDefs = SECTION_DEFINITIONS.filter((def) => {
    const row = s.sections.find((x) => x.id === def.id);
    return !row || !row.enabled;
  });

  /* ---- Edit helpers (all through update()) ---- */
  function updateSection(idx: number, patch: Partial<StoreSectionItem>) {
    update({
      sections: s.sections.map((sec, si) => (si === idx ? { ...sec, ...patch } : sec)),
    });
  }

  function updateSectionConfig(idx: number, patch: Partial<StoreSectionConfig>) {
    const sec = s.sections[idx];
    updateSection(idx, { config: { ...(sec.config ?? {}), ...patch } });
  }

  function updateBanner(idx: number, patch: Partial<BannerSlide>) {
    update({
      banners: s.banners.map((b, bi) => (bi === idx ? { ...b, ...patch } : b)),
    });
  }

  /** Reorder within the visible list, keeping disabled registry rows in
   * their saved slots (they are invisible here, not gone). */
  function reorderVisible(fromVisible: number, toVisible: number) {
    if (
      fromVisible === toVisible ||
      fromVisible < 0 ||
      toVisible < 0 ||
      fromVisible >= visibleSections.length ||
      toVisible >= visibleSections.length
    ) {
      return;
    }
    const nextVisible = [...visibleSections];
    const [moved] = nextVisible.splice(fromVisible, 1);
    nextVisible.splice(toVisible, 0, moved);
    let vi = 0;
    const next = s.sections.map((sec) =>
      sec.enabled || !isRegistryId(sec.id) ? nextVisible[vi++] : sec
    );
    update({ sections: next });
  }

  function nextDuplicateId(baseId: string): string {
    let n = 2;
    while (s.sections.some((x) => x.id === `${baseId}-${n}`)) n++;
    return `${baseId}-${n}`;
  }

  function duplicateSection(idx: number) {
    const sec = s.sections[idx];
    const baseId = baseIdOf(sec.id);
    const clone: StoreSectionItem = {
      id: nextDuplicateId(baseId),
      label: sec.label,
      enabled: true,
      title: sec.title,
      ...(sec.config
        ? { config: JSON.parse(JSON.stringify(sec.config)) as StoreSectionConfig }
        : {}),
    };
    const next = [...s.sections];
    next.splice(idx + 1, 0, clone);
    update({ sections: next });
    setSelectedId(clone.id);
  }

  function removeSection(idx: number) {
    const sec = s.sections[idx];
    if (isRegistryId(sec.id)) {
      // Registry sections can never be hard-deleted (parseStoreSettings
      // re-appends them) — removal means disable, and the row moves to
      // "Available sections" below where Add can bring it back.
      updateSection(idx, { enabled: false });
    } else {
      // Duplicates are vendor-created rows: remove them entirely.
      update({ sections: s.sections.filter((_, si) => si !== idx) });
    }
    if (selectedId === sec.id) setSelectedId(null);
  }

  /** M10: the published value of ONE section — what a Reset restores
   * to. Exact id first; a duplicate (suffixed id) falls back to its
   * base section's published value; a never-published section falls
   * back to the registry default. Position and id are never changed
   * — only title, enabled flag and config. In-memory until Save
   * Draft / Publish, like every other edit here (and undoable). */
  function resetSourceFor(sec: StoreSectionItem): StoreSectionItem | null {
    const pub = c.publishedSettings.sections;
    const fromPublished =
      pub.find((x) => x.id === sec.id) ?? pub.find((x) => x.id === baseIdOf(sec.id));
    if (fromPublished) return fromPublished;
    const def = definitionFor(sec);
    if (!def) return null;
    return {
      id: sec.id,
      label: def.label,
      enabled: def.defaultEnabled,
      title: def.defaultTitle,
    };
  }

  function resetSection(idx: number) {
    const sec = s.sections[idx];
    const source = resetSourceFor(sec);
    if (!source) return;
    updateSection(idx, {
      enabled: source.enabled,
      title: source.title,
      config: source.config
        ? (JSON.parse(JSON.stringify(source.config)) as StoreSectionConfig)
        : undefined,
    });
  }

  /** Whether the selected section already matches its reset source
   * (then the Reset button is disabled — there is nothing to reset). */
  const selectedResetSource = selectedSection ? resetSourceFor(selectedSection) : null;
  const selectedIsReset =
    !selectedSection ||
    !selectedResetSource ||
    (selectedSection.enabled === selectedResetSource.enabled &&
      selectedSection.title === selectedResetSource.title &&
      JSON.stringify(selectedSection.config ?? null) ===
        JSON.stringify(selectedResetSource.config ?? null));

  function addSection(def: SectionDefinition) {
    const idx = s.sections.findIndex((x) => x.id === def.id);
    if (idx >= 0) {
      // Keep the saved title/config — enabling only.
      updateSection(idx, { enabled: true });
    } else {
      // Defensive: parseStoreSettings normally guarantees the row exists.
      update({
        sections: [
          ...s.sections,
          { id: def.id, label: def.label, enabled: true, title: def.defaultTitle },
        ],
      });
    }
  }

  /** How many real products a product section will show. */
  function sectionProductCount(sec: StoreSectionItem, def: SectionDefinition | undefined): number {
    const base = baseIdOf(sec.id);
    if (base === "featured") return counts.featured;
    if (base === "deals") return counts.deals;
    if (base === "collections") {
      const catId = sec.config?.categoryId;
      if (catId) return d.products.filter((p) => p.category_id === catId).length;
      return counts.all;
    }
    if (def?.productSource) return counts.all;
    return counts.all;
  }

  return (
    <div className="space-y-4">
      {/* ---------- Hero banner slides ---------- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <ImagePlus size={17} />
          </span>
          Hero Banner Slides ({s.banners.length}/5)
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Hero banners on your store — the first slide shows first.
        </p>
        <div className="mt-3 flex justify-end">
          <BtnOutline
            disabled={s.banners.length >= 5}
            onClick={() =>
              update({
                banners: [
                  ...s.banners,
                  { image: "", headline: "New Offer", subtext: "", buttonText: "Shop Now", buttonLink: "" },
                ],
              })
            }
            className="!px-3 !py-1.5 !text-[12px]"
          >
            <Plus size={14} /> Add Slide
          </BtnOutline>
        </div>
        <div className="mt-3 space-y-3">
          {s.banners.map((b, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-gray-50 p-3"
              style={{ border: "1px solid #EAEAEA" }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-extrabold text-gray-900">Slide {idx + 1}</p>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => c.moveBanner(idx, -1)}
                    disabled={idx === 0}
                    className="rounded-full bg-white p-1.5 text-gray-600 shadow-sm disabled:opacity-40"
                    aria-label="Move slide up"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => c.moveBanner(idx, 1)}
                    disabled={idx === s.banners.length - 1}
                    className="rounded-full bg-white p-1.5 text-gray-600 shadow-sm disabled:opacity-40"
                    aria-label="Move slide down"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ banners: s.banners.filter((_, bi) => bi !== idx) })}
                    className="rounded-full bg-red-50 p-1.5 text-red-500"
                    aria-label="Delete slide"
                  >
                    <Trash2 size={13} />
                  </button>
                </span>
              </div>
              <div className="mt-2 flex gap-2">
                {b.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={b.image}
                    alt={`Slide ${idx + 1} preview`}
                    className="h-16 w-24 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-gray-200 text-[11px] font-bold text-gray-500">
                    No image
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold text-gray-600">Image URL</span>
                  <input
                    value={b.image}
                    onChange={(e) => updateBanner(idx, { image: e.target.value })}
                    placeholder="https://…/banner.jpg"
                    className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                  />
                  <span className="mt-1.5 block">
                    <MediaUploadButton
                      kind="image"
                      folder="store"
                      vendorId={d.vendor?.id}
                      label="Upload banner image"
                      onUploaded={(url) => updateBanner(idx, { image: url })}
                    />
                    <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
                      Recommended: wide 1600 × 900 px (16:9). The banner is cropped to fit on
                      some store layouts, so keep text away from the edges. Sizes are
                      recommendations only; uploads are checked for file type and size, not
                      dimensions.
                    </span>
                  </span>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[11px] font-bold text-gray-600">Headline</span>
                  <input
                    value={b.headline}
                    onChange={(e) => updateBanner(idx, { headline: e.target.value })}
                    className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-gray-600">Button Text</span>
                  <input
                    value={b.buttonText}
                    onChange={(e) => updateBanner(idx, { buttonText: e.target.value })}
                    className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                  />
                </div>
              </div>
              <div className="mt-2">
                <span className="text-[11px] font-bold text-gray-600">Subtext</span>
                <input
                  value={b.subtext}
                  onChange={(e) => updateBanner(idx, { subtext: e.target.value })}
                  className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                />
              </div>
              <div className="mt-2">
                <span className="text-[11px] font-bold text-gray-600">Button Link (optional)</span>
                <input
                  value={b.buttonLink}
                  onChange={(e) => updateBanner(idx, { buttonLink: e.target.value })}
                  placeholder="e.g. https://… or /product-slug"
                  className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                />
              </div>
            </div>
          ))}
          {s.banners.length === 0 && (
            <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-center text-[12px] leading-relaxed text-gray-500">
              No banner slides yet — add one to show a hero banner on your store.
            </p>
          )}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
          The first slide with an image is your store&apos;s hero banner.
        </p>
      </Card>

      {/* ---------- Homepage sections: true 3-panel builder ----------
          Left = sections list (drag to reorder, click to edit);
          centre = editor for the selected section. The LivePreview
          in the shell is the third panel. On mobile (~390px) the list
          stacks above the editor — no horizontal overflow. */}
      <div>
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <LayoutGrid size={17} />
          </span>
          Homepage Sections
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Turn sections on/off, rename them, and move them up or down — your
          store shows them in this order. Tap a section on the left to edit it.
        </p>
        <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* Left panel: sections list */}
          <Card className="p-3">
            <p className="px-1 pb-2 text-[12px] font-extrabold uppercase tracking-wide text-gray-400">
              Sections ({visibleSections.filter((x) => x.enabled).length} on)
            </p>
            <div className="space-y-2">
              {visibleSections.map((sec, visibleIdx) => {
                const def = definitionFor(sec);
                const kind = def?.kind ?? "custom";
                const isSelected = selectedSection?.id === sec.id;
                const isDragOver =
                  dropIdx === visibleIdx && dragIdx !== null && dragIdx !== visibleIdx;
                const idx = s.sections.findIndex((x) => x.id === sec.id);
                return (
                  <div
                    key={sec.id}
                    draggable
                    onDragStart={() => setDragIdx(visibleIdx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== visibleIdx) setDropIdx(visibleIdx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null) reorderVisible(dragIdx, visibleIdx);
                      setDragIdx(null);
                      setDropIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDropIdx(null);
                    }}
                    onClick={() => setSelectedId(sec.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(sec.id);
                      }
                    }}
                    aria-pressed={isSelected}
                    className={`cursor-pointer rounded-xl bg-white p-2.5 ${sec.enabled ? "" : "opacity-70"} ${
                      isDragOver ? "ring-2 ring-[#F85606]" : ""
                    } ${dragIdx === visibleIdx ? "opacity-50" : ""} ${
                      isSelected ? "bg-orange-50/50 ring-2 ring-[#F85606]" : ""
                    }`}
                    style={{ border: "1px solid #EAEAEA" }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="shrink-0 cursor-grab touch-none text-gray-400 active:cursor-grabbing"
                        title="Drag to reorder"
                        aria-label="Drag to reorder"
                      >
                        <GripVertical size={16} />
                      </span>
                      <span className="flex shrink-0 flex-col">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            reorderVisible(visibleIdx, visibleIdx - 1);
                          }}
                          disabled={visibleIdx === 0}
                          className="text-gray-500 disabled:opacity-30"
                          aria-label="Move section up"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            reorderVisible(visibleIdx, visibleIdx + 1);
                          }}
                          disabled={visibleIdx === visibleSections.length - 1}
                          className="text-gray-500 disabled:opacity-30"
                          aria-label="Move section down"
                        >
                          <ArrowDown size={13} />
                        </button>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-gray-500">
                          {sec.label}
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${KIND_BADGE_CLS[kind]}`}
                          >
                            {kindLabel(kind)}
                          </span>
                          {!isRegistryId(sec.id) && (
                            <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-extrabold text-gray-500">
                              Copy
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 truncate text-[13px] font-bold text-gray-900">
                          {sec.title}
                        </p>
                      </div>
                      <span onClick={(e) => e.stopPropagation()}>
                        <Toggle
                          checked={sec.enabled}
                          onChange={(v) => updateSection(idx, { enabled: v })}
                          label={`Toggle ${sec.label}`}
                        />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 px-1 text-[12px] leading-relaxed text-gray-500">
              Remove on a built-in section only turns it off — it moves to
              &ldquo;Available sections&rdquo; below and can be added back any time.
              Remove on a copy deletes that copy for good.
            </p>
          </Card>

          {/* Centre panel: editor for the selected section */}
          <Card className="min-w-0 p-4 sm:p-5">
            {selectedSection && selectedIdx >= 0 ? (
              <>
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
                      {selectedSection.label}
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${KIND_BADGE_CLS[selectedDef?.kind ?? "custom"]}`}
                      >
                        {kindLabel(selectedDef?.kind ?? "custom")}
                      </span>
                      {!isRegistryId(selectedSection.id) && (
                        <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-extrabold text-gray-500">
                          Copy
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-gray-500">
                      {selectedDef?.description ?? "Edit this section's content below."}
                    </p>
                  </div>
                  <Toggle
                    checked={selectedSection.enabled}
                    onChange={(v) => updateSection(selectedIdx, { enabled: v })}
                    label={`Toggle ${selectedSection.label}`}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => reorderVisible(selectedVisibleIdx, selectedVisibleIdx - 1)}
                    disabled={selectedVisibleIdx <= 0}
                    className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40"
                  >
                    <ArrowUp size={13} /> Move up
                  </button>
                  <button
                    type="button"
                    onClick={() => reorderVisible(selectedVisibleIdx, selectedVisibleIdx + 1)}
                    disabled={
                      selectedVisibleIdx < 0 || selectedVisibleIdx >= visibleSections.length - 1
                    }
                    className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40"
                  >
                    <ArrowDown size={13} /> Move down
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateSection(selectedIdx)}
                    className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-200"
                  >
                    <Copy size={13} /> Duplicate
                  </button>
                  {/* M10: per-section reset — restores ONLY this
                      section (title, on/off, settings) to its
                      published value, or the registry default if it
                      was never published. In-memory until Save Draft
                      / Publish; undoable with Undo. */}
                  <button
                    type="button"
                    onClick={() => resetSection(selectedIdx)}
                    disabled={selectedIsReset}
                    title={
                      selectedResetSource
                        ? "Reset this section to its published value (or the default, if never published)"
                        : "Nothing to reset for this section"
                    }
                    className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-200 disabled:opacity-40"
                  >
                    <RotateCcw size={13} /> Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSection(selectedIdx)}
                    className="flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-100"
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
                <div className="mt-4">
                  <Field label="Section Title">
                    <input
                      value={selectedSection.title}
                      disabled={!selectedSection.enabled}
                      onChange={(e) => updateSection(selectedIdx, { title: e.target.value })}
                      className={`${inputCls} font-bold disabled:bg-gray-50`}
                      aria-label={`Title for ${selectedSection.label}`}
                    />
                  </Field>
                </div>
                <SectionSettings
                  sec={selectedSection}
                  def={selectedDef}
                  idx={selectedIdx}
                  productCount={sectionProductCount(selectedSection, selectedDef)}
                  categoryCount={d.categories.length}
                  categories={d.categories}
                  hasProducts={counts.all > 0}
                  onConfig={(patch) => updateSectionConfig(selectedIdx, patch)}
                />
              </>
            ) : (
              <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-[13px] leading-relaxed text-gray-500">
                No sections on your homepage yet — add one from
                &ldquo;Available sections&rdquo; below, then tap it in the list to edit it.
              </p>
            )}
          </Card>
        </div>
      </div>

      {/* ---------- Available sections ---------- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <Plus size={17} />
          </span>
          Available Sections
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Sections that are off right now. Adding one turns it on with its
          saved title and settings.
        </p>
        {availableDefs.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-center text-[12px] leading-relaxed text-gray-500">
            Every section is already on your homepage.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {availableDefs.map((def) => (
              <div
                key={def.id}
                className="flex items-center gap-2 rounded-xl bg-gray-50 p-2.5"
                style={{ border: "1px solid #EAEAEA" }}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-gray-900">
                    {def.label}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${KIND_BADGE_CLS[def.kind]}`}
                    >
                      {kindLabel(def.kind)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-gray-500">
                    {def.description}
                  </p>
                </div>
                <BtnOutline
                  onClick={() => addSection(def)}
                  className="!px-3 !py-1.5 !text-[12px] shrink-0"
                >
                  <Plus size={14} /> Add
                </BtnOutline>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
          Need the same section twice? Use Duplicate on any section above.
        </p>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Per-section settings editor (expanded row)                          */
/* ------------------------------------------------------------------ */

function SectionSettings({
  sec,
  def,
  idx,
  productCount,
  categoryCount,
  categories,
  hasProducts,
  onConfig,
}: {
  sec: StoreSectionItem;
  def: SectionDefinition | undefined;
  idx: number;
  productCount: number;
  categoryCount: number;
  categories: { id: string; name: string; slug: string }[];
  hasProducts: boolean;
  onConfig: (patch: Partial<StoreSectionConfig>) => void;
}) {
  const d = useDashboard();
  const cfg = sec.config ?? {};
  const baseId = baseIdOf(sec.id);
  const kind = def?.kind ?? "custom";
  const limit = cfg.limit ?? 6;
  const customHtml = cfg.customHtml ?? "";
  const sanitizedPreview = useMemo(() => sanitizeHtml(customHtml), [customHtml]);

  return (
    <div className="space-y-3 border-t border-gray-100 px-3 py-3" key={`${sec.id}-${idx}`}>
      {def?.description && (
        <p className="text-[12px] leading-relaxed text-gray-500">{def.description}</p>
      )}

      {/* Common: subheading */}
      <Field label="Subheading (optional)">
        <input
          value={cfg.subheading ?? ""}
          onChange={(e) => onConfig({ subheading: e.target.value })}
          placeholder="A short line under the title"
          className={inputCls}
        />
      </Field>

      {/* Common: background + alignment + spacing */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <HexColorField
          label="Background Colour (optional)"
          value={cfg.background ?? ""}
          onChange={(v) => onConfig({ background: v })}
        />
        <div className="space-y-1.5">
          <span className="block text-[12px] font-bold text-gray-600">Text Alignment</span>
          <Segmented
            ariaLabel="Text alignment"
            value={cfg.align ?? "left"}
            onChange={(v) => onConfig({ align: v })}
            options={[
              { value: "left", label: "Left" },
              { value: "center", label: "Center" },
            ]}
          />
          <span className="block text-[12px] font-bold text-gray-600 pt-1">Section Spacing</span>
          <Segmented
            ariaLabel="Section spacing"
            value={cfg.spacing ?? "normal"}
            onChange={(v) => onConfig({ spacing: v })}
            options={[
              { value: "compact", label: "Compact" },
              { value: "normal", label: "Normal" },
              { value: "roomy", label: "Roomy" },
            ]}
          />
        </div>
      </div>

      {/* Products-kind: limit + honest count */}
      {kind === "products" && baseId !== "categories" && (
        <div>
          <Field label="Products Shown (1–12)">
            <input
              type="number"
              min={1}
              max={12}
              value={limit}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (Number.isFinite(n)) onConfig({ limit: Math.min(12, Math.max(1, n)) });
              }}
              className={inputCls}
            />
          </Field>
          {/* M7: per-section sort — applies ONLY inside this section.
              The main All Products grid keeps using the Default Sort
              Order from Product Display. */}
          <div className="mt-3">
            <Field label="Sort Order (this section only)">
              <select
                value={cfg.sort ?? "default"}
                onChange={(e) => onConfig({ sort: e.target.value as SectionSort })}
                className={`${inputCls} bg-white`}
              >
                <option value="default">Section default</option>
                <option value="newest">Newest first</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
              </select>
            </Field>
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              Sorts only the products in this section. &ldquo;Section
              default&rdquo; keeps the section&apos;s natural order
              (pinned first for Featured, newest first for Best Sellers
              and New Arrivals, offer-only for Flash Deals).
            </p>
          </div>
          {!hasProducts ? (
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              You have no products yet — add products from the Products page and
              they will appear here.
            </p>
          ) : baseId === "deals" && productCount === 0 ? (
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              No flash deals yet — set an offer price below the regular price on
              a product and it will appear here.
            </p>
          ) : (
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              Shows up to {Math.min(limit, productCount)} of your {productCount}{" "}
              {productCount === 1 ? "product" : "products"}.
            </p>
          )}
        </div>
      )}

      {/* Featured Categories: category count, not products */}
      {baseId === "categories" && (
        <p className="text-[12px] leading-relaxed text-gray-500">
          {categoryCount === 0
            ? "You have no categories yet."
            : `Shows your ${categoryCount} ${categoryCount === 1 ? "category" : "categories"}.`}
        </p>
      )}

      {/* Collections: category select + limit */}
      {baseId === "collections" && (
        <div>
          <Field label="Category">
            <select
              value={cfg.categoryId ?? ""}
              onChange={(e) => onConfig({ categoryId: e.target.value })}
              className={`${inputCls} bg-white`}
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </Field>
          {categories.length === 0 && (
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              You have no categories yet.
            </p>
          )}
        </div>
      )}

      {/* Image-led content sections: image + button */}
      {IMAGE_SECTIONS.has(baseId) && (
        <>
          <Field label="Image">
            <span className="mt-1 flex items-center gap-2">
              {cfg.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={cfg.image}
                  alt="Section image preview"
                  className="h-11 w-11 shrink-0 rounded-xl object-cover"
                />
              ) : null}
              <input
                value={cfg.image ?? ""}
                onChange={(e) => onConfig({ image: e.target.value })}
                placeholder="https://…/image.jpg"
                className={`${inputCls} min-w-0 flex-1`}
              />
            </span>
            <span className="mt-2 block">
              <MediaUploadButton
                kind="image"
                folder="store"
                vendorId={d.vendor?.id}
                onUploaded={(url) => onConfig({ image: url })}
              />
              <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
                Or upload an image from your phone — JPG, PNG or WebP, under 5 MB.
              </span>
            </span>
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Button Text">
              <input
                value={cfg.buttonText ?? ""}
                onChange={(e) => onConfig({ buttonText: e.target.value })}
                placeholder="Shop Now"
                className={inputCls}
              />
            </Field>
            <Field label="Button Link">
              <input
                value={cfg.buttonLink ?? ""}
                onChange={(e) => onConfig({ buttonLink: e.target.value })}
                placeholder="https://… or /product-slug"
                className={inputCls}
              />
            </Field>
          </div>
          <p className="text-[11px] leading-relaxed text-gray-400">
            The button is rendered as a real link only for http(s):// or /
            URLs — anything else shows as plain text.
          </p>
        </>
      )}

      {/* Newsletter: button text */}
      {baseId === "newsletter" && (
        <Field label="Button Text">
          <input
            value={cfg.buttonText ?? ""}
            onChange={(e) => onConfig({ buttonText: e.target.value })}
            placeholder="Subscribe"
            className={inputCls}
          />
        </Field>
      )}

      {/* Custom HTML: editor + live sanitized preview */}
      {baseId === "custom-html" && (
        <div>
          <Field label="Custom HTML">
            <textarea
              value={customHtml}
              onChange={(e) => onConfig({ customHtml: e.target.value })}
              rows={6}
              placeholder="<p>Your own HTML block…</p>"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 font-mono text-[12px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
            />
          </Field>
          <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
            Only safe HTML is shown — scripts, iframes and javascript: links
            are removed automatically.
          </p>
          <p className="mt-3 text-[12px] font-bold text-gray-600">Preview (sanitized)</p>
          {customHtml.trim() === "" ? (
            <p className="mt-1 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-[12px] text-gray-500">
              Nothing to preview yet — write some HTML above.
            </p>
          ) : (
            <div
              className="mt-1 rounded-xl border border-gray-200 bg-white p-3 text-[13px] leading-relaxed text-gray-900"
              // Sanitized by sanitizeHtml() — scripts, iframes, event
              // handlers and unsafe links are removed before render.
              dangerouslySetInnerHTML={{ __html: sanitizedPreview }}
            />
          )}
        </div>
      )}

      {/* Video: owned by Brand Identity */}
      {baseId === "video" && (
        <p className="rounded-xl bg-gray-50 p-3 text-[12px] leading-relaxed text-gray-600" style={{ border: "1px solid #EAEAEA" }}>
          Your store video comes from Brand Identity → Store Video URL. Add or
          change it there — this section only turns the video on or off here.
        </p>
      )}

      {/* Story: owned by Brand Identity */}
      {baseId === "story" && (
        <p className="rounded-xl bg-gray-50 p-3 text-[12px] leading-relaxed text-gray-600" style={{ border: "1px solid #EAEAEA" }}>
          The text comes from Brand Identity → About Your Store. Edit it there —
          this section only turns your story on or off here.
        </p>
      )}

      {/* Reviews / Testimonials: nothing to configure */}
      {(baseId === "reviews" || baseId === "testimonials") && (
        <p className="rounded-xl bg-gray-50 p-3 text-[12px] leading-relaxed text-gray-600" style={{ border: "1px solid #EAEAEA" }}>
          Shows your real approved customer reviews — nothing to configure here.
        </p>
      )}
    </div>
  );
}

/** Default export for the customize shell, which imports this panel
 *  as a default import (the named export above stays the contract). */
export default HomepageBuilder;
