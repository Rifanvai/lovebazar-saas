"use client";
import { LinesSkeleton } from "@/components/skeleton";

/**
 * Love Bazar Seller Dashboard — Product Landing Page Editor panels.
 * Route: app/dashboard/landing-pages/[id] (Module 5).
 *
 * The editor page owns the working copy (sections / template / SEO) and
 * the publish bar; the panels in this file only edit that working copy
 * through onChange props. Nothing here writes to Supabase directly —
 * the page persists via the provider's updateLpPage / changeLpTemplate /
 * restoreLpVersion, and sections_published is only ever written by
 * publishLpPage.
 *
 * Patterns mirrored from the Store Builder (customize):
 * - HomepageBuilder: visible list (enabled only + disabled duplicates),
 *   registry remove = disable, duplicate remove = hard delete, duplicate
 *   ids <base>-2/-3…, reorder of the visible subset only, drag + up/down.
 * - ThemesPanel: pure-CSS template mockups (no screenshots, no stock photos).
 * - SectionSettings: HexColorField with validation, MediaUploadButton,
 *   sanitized custom-HTML preview via sanitizeHtml (never raw).
 *
 * No fake data, no WhatsApp, Lucide icons only.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Eye,
  GripVertical,
  History,
  LayoutGrid,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";
import { BtnOutline, Card, Field, Toggle, inputCls } from "../../_lib/ui";
import { MediaUploadButton } from "../../_lib/upload";
import { sanitizeHtml } from "../../_lib/sanitize";
import { formatDate } from "../../_lib/helpers";
import {
  LP_SECTION_DEFINITIONS,
  LP_TEMPLATES,
  type LpSectionConfig,
  type LpSectionDefinition,
  type LpSectionItem,
  type LpTemplate,
  type LpVersion,
} from "../../_lib/types";

/* ------------------------------------------------------------------ */
/* Shared helpers (mirroring HomepageBuilder)                          */
/* ------------------------------------------------------------------ */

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

/** Strip the "-n" duplicate suffix: "features-2" -> "features". */
function baseIdOf(id: string): string {
  return id.replace(/-\d+$/, "");
}

function isRegistryId(id: string): boolean {
  return LP_SECTION_DEFINITIONS.some((d) => d.id === id);
}

function definitionFor(sec: LpSectionItem): LpSectionDefinition | undefined {
  return LP_SECTION_DEFINITIONS.find((d) => d.id === baseIdOf(sec.id));
}

/** Sections whose item limit the seller can set (1–12). The renderer
 * reads config.limit for exactly these kinds. */
const LIMIT_SECTION_IDS = new Set([
  "gallery",
  "specifications",
  "pricing",
  "related",
  "reviews",
]);

const KIND_BADGE_CLS: Record<string, string> = {
  product: "bg-orange-50 text-[#F85606]",
  content: "bg-blue-50 text-blue-700",
  custom: "bg-purple-50 text-purple-700",
};

function kindLabel(kind: string): string {
  if (kind === "product") return "Product";
  if (kind === "content") return "Content";
  return "Custom";
}

/** Honest per-kind notes — what the section shows and where its
 * content really comes from. Shown above the settings fields. */
const KIND_NOTES: Record<string, string> = {
  hero: "Headline, price and Order Now button come from the product itself — edit the product to change them.",
  gallery: "Photos come from the product itself — add or change product images on the Products page.",
  introduction: "Text comes from the product description — edit the product to change it.",
  features: "Features come from the product's bullet benefits — edit the product to change them.",
  benefits: "Benefits come from the product's bullet benefits — edit the product to change them.",
  specifications: "Rows come from the product itself (price, stock, delivery, payment, return) plus its saved specifications — edit the product to change them.",
  video: "Plays the product's own video — upload it on the product (MP4/WebM) or paste a YouTube/Facebook link there.",
  comparison: "Compares the product's real variants — add variants on the product to fill this table.",
  pricing: "Price, discount and stock come from the product itself — edit the product to change them.",
  "discount-banner": "Only shows when the product has an offer price below the regular price.",
  promotional: "Add your own offer text below — heading, body or button. With all three empty this section shows nothing.",
  reviews: "Shows your real customer reviews for this product — nothing to configure here except how many to show.",
  faq: "Answers about delivery, payment and returns come from the product itself. Extra lines you add below appear after them.",
  shipping: "Delivery charges come from the product itself — edit the product to change them.",
  "return-policy": "Always the 7-day return policy — edit the warranty text on the product and it shows here too.",
  "trust-badges": "Uses fixed honest badges — Cash on Delivery, Delivery across Bangladesh, 7-day easy return. The badges themselves cannot be changed.",
  cta: "Final Order Now call to action — price comes from the product itself.",
  related: "Shows other products from this store. With no other products yet, this section shows nothing.",
  footer: "Store name and link come from your store — edit them on the My Store page.",
};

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
/* Template picker — grid of the 8 LP_TEMPLATES with CSS mockups       */
/* ------------------------------------------------------------------ */

/**
 * A REAL mini landing-page mockup built from the template's own colours
 * — pure CSS/divs, no screenshot images and no stock photos. Header bar
 * in primary, a hero block with a primary button, two product tiles with
 * a price bar in primary, and an accent dot. Mirrors ThemesPanel's
 * ThemeMockup.
 */
function LpTemplateMockup({ t, large }: { t: LpTemplate; large?: boolean }) {
  const radius = t.buttonStyle === "pill" ? 9999 : t.buttonStyle === "square" ? 0 : t.borderRadius;
  const shadow =
    t.shadowStyle === "strong"
      ? "0 6px 16px rgba(16,24,40,0.18)"
      : t.shadowStyle === "soft"
        ? "0 1px 4px rgba(16,24,40,0.10)"
        : "none";
  return (
    <div
      className="overflow-hidden"
      style={{
        backgroundColor: t.backgroundColor,
        color: t.textColor,
        borderBottom: "1px solid rgba(0,0,0,0.06)",
      }}
    >
      {/* Header bar in primary */}
      <div
        className="flex items-center gap-1.5 px-2.5 py-2"
        style={{ backgroundColor: t.primaryColor }}
      >
        <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-white/90" />
        <span className="h-2 w-10 rounded-full bg-white/80" />
        <span className="ml-auto flex gap-1">
          <span className="h-2 w-4 rounded-full bg-white/60" />
          <span className="h-2 w-4 rounded-full bg-white/60" />
        </span>
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.accentColor }} />
      </div>
      {/* Hero block with a primary button */}
      <div className="px-2.5 py-2.5" style={{ backgroundColor: `${t.primaryColor}14` }}>
        <div
          className="h-2 w-3/4 rounded-full"
          style={{ backgroundColor: t.textColor, opacity: 0.75 }}
        />
        <div
          className="mt-1.5 h-2 w-1/2 rounded-full"
          style={{ backgroundColor: t.textColor, opacity: 0.4 }}
        />
        <span
          className={`mt-2 inline-block px-3 ${large ? "py-1.5 text-[11px]" : "py-1 text-[9px]"} font-bold text-white`}
          style={{
            backgroundColor: t.primaryColor,
            borderRadius: radius,
            boxShadow: shadow,
          }}
        >
          Order Now
        </span>
      </div>
      {/* Two product tiles, price bar in primary, accent dot */}
      <div className="grid grid-cols-2 gap-2 px-2.5 py-2.5">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="overflow-hidden rounded-lg"
            style={{
              backgroundColor: t.backgroundColor,
              border: "1px solid rgba(0,0,0,0.08)",
              boxShadow: shadow,
            }}
          >
            <div
              className="flex h-10 items-center justify-center"
              style={{ backgroundColor: `${t.accentColor}26` }}
            >
              <span
                className="h-4 w-4 rounded-full"
                style={{ backgroundColor: t.accentColor }}
              />
            </div>
            <div className="p-1.5">
              <div
                className="h-1.5 w-full rounded-full"
                style={{ backgroundColor: t.textColor, opacity: 0.35 }}
              />
              <div
                className="mt-1.5 h-2 w-8 rounded-full"
                style={{ backgroundColor: t.primaryColor }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LpTemplatePicker({
  currentId,
  onApply,
}: {
  currentId: string;
  onApply: (templateId: string) => void;
}) {
  const current = LP_TEMPLATES.find((t) => t.id === currentId);
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[15px] font-extrabold text-gray-900">Template</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
        Current template:{" "}
        <span className="font-bold text-gray-900">{current?.name ?? currentId}</span>
        {current?.tagline ? ` — ${current.tagline}` : ""}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        {LP_TEMPLATES.map((t) => {
          const selected = currentId === t.id;
          return (
            <div
              key={t.id}
              className={`overflow-hidden rounded-2xl border-2 bg-white transition ${
                selected ? "border-[#F85606]" : "border-gray-200"
              }`}
            >
              <LpTemplateMockup t={t} />
              <div className="p-3">
                <p className="flex items-center gap-1 text-[13px] font-extrabold text-gray-900">
                  {t.name}
                  {selected && <Check size={14} className="shrink-0 text-[#F85606]" />}
                </p>
                <p className="mt-0.5">
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                    {t.category}
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] leading-snug text-gray-500">{t.tagline}</p>
                <button
                  type="button"
                  onClick={() => onApply(t.id)}
                  aria-pressed={selected}
                  className={`mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[12px] font-bold text-white transition disabled:opacity-60 ${
                    selected ? "bg-[#008B74]" : "bg-[#F85606] hover:bg-[#D94804]"
                  }`}
                >
                  {selected ? "Applied" : "Apply Template"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
        Template change only changes the design — your sections and content
        stay exactly as they are.
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Sections list + per-section settings editor                         */
/* ------------------------------------------------------------------ */

export function LpSectionsPanel({
  sections,
  onChange,
  vendorId,
}: {
  sections: LpSectionItem[];
  onChange: (next: LpSectionItem[]) => void;
  vendorId: string | null | undefined;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  /**
   * Sections shown in the main list: every enabled section, plus every
   * disabled DUPLICATE (suffixed id) — a duplicate is a vendor-created
   * instance, so it stays here until removed. Disabled REGISTRY sections
   * live in "Available sections" below, where Add re-enables them.
   */
  const visibleSections = useMemo(
    () => sections.filter((sec) => sec.enabled || !isRegistryId(sec.id)),
    [sections]
  );

  const availableDefs = LP_SECTION_DEFINITIONS.filter((def) => {
    const row = sections.find((x) => x.id === def.id);
    return !row || !row.enabled;
  });

  /* ---- Edit helpers (all through onChange) ---- */
  function updateSection(idx: number, patch: Partial<LpSectionItem>) {
    onChange(sections.map((sec, si) => (si === idx ? { ...sec, ...patch } : sec)));
  }

  function updateSectionConfig(idx: number, patch: Partial<LpSectionConfig>) {
    const sec = sections[idx];
    updateSection(idx, { config: { ...(sec.config ?? {}), ...patch } });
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
    const next = sections.map((sec) =>
      sec.enabled || !isRegistryId(sec.id) ? nextVisible[vi++] : sec
    );
    onChange(next);
  }

  function nextDuplicateId(baseId: string): string {
    let n = 2;
    while (sections.some((x) => x.id === `${baseId}-${n}`)) n++;
    return `${baseId}-${n}`;
  }

  function duplicateSection(idx: number) {
    const sec = sections[idx];
    const baseId = baseIdOf(sec.id);
    const clone: LpSectionItem = {
      id: nextDuplicateId(baseId),
      kind: sec.kind,
      enabled: true,
      title: sec.title,
      ...(sec.config
        ? { config: JSON.parse(JSON.stringify(sec.config)) as LpSectionConfig }
        : {}),
    };
    const next = [...sections];
    next.splice(idx + 1, 0, clone);
    onChange(next);
    setExpandedId(clone.id);
  }

  function removeSection(idx: number) {
    const sec = sections[idx];
    if (isRegistryId(sec.id)) {
      // Registry sections can never be hard-deleted (parseLpSections
      // re-appends them) — removal means disable, and the row moves to
      // "Available sections" below where Add can bring it back.
      updateSection(idx, { enabled: false });
    } else {
      // Duplicates are vendor-created rows: remove them entirely.
      onChange(sections.filter((_, si) => si !== idx));
    }
    if (expandedId === sec.id) setExpandedId(null);
  }

  function addSection(def: LpSectionDefinition) {
    const idx = sections.findIndex((x) => x.id === def.id);
    if (idx >= 0) {
      // Keep the saved title/config — enabling only.
      updateSection(idx, { enabled: true });
    } else {
      // Defensive: parseLpSections normally guarantees the row exists.
      onChange([
        ...sections,
        { id: def.id, kind: def.kind, enabled: true, title: def.defaultTitle, config: {} },
      ]);
    }
  }

  return (
    <div className="space-y-4">
      {/* ---------- Sections ---------- */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <LayoutGrid size={17} />
          </span>
          Page Sections
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Turn sections on/off, rename them, and move them up or down — your
          landing page shows them in this order. Tap a section to change its
          settings.
        </p>
        <div className="mt-3 space-y-2">
          {visibleSections.map((sec, visibleIdx) => {
            const idx = sections.findIndex((x) => x.id === sec.id);
            const def = definitionFor(sec);
            const kind = def?.kind ?? sec.kind ?? "content";
            const expanded = expandedId === sec.id;
            const isDragOver = dropIdx === visibleIdx && dragIdx !== null && dragIdx !== visibleIdx;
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
                className={`rounded-xl bg-white ${sec.enabled ? "" : "opacity-70"} ${
                  isDragOver ? "ring-2 ring-[#F85606]" : ""
                } ${dragIdx === visibleIdx ? "opacity-50" : ""}`}
                style={{ border: "1px solid #EAEAEA" }}
              >
                <div className="flex items-center gap-2 p-2.5">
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
                      onClick={() => reorderVisible(visibleIdx, visibleIdx - 1)}
                      disabled={visibleIdx === 0}
                      className="text-gray-500 disabled:opacity-30"
                      aria-label="Move section up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => reorderVisible(visibleIdx, visibleIdx + 1)}
                      disabled={visibleIdx === visibleSections.length - 1}
                      className="text-gray-500 disabled:opacity-30"
                      aria-label="Move section down"
                    >
                      <ArrowDown size={13} />
                    </button>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-gray-500">
                      {def?.label ?? sec.id}
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${KIND_BADGE_CLS[kind] ?? KIND_BADGE_CLS.content}`}
                      >
                        {kindLabel(kind)}
                      </span>
                      {!isRegistryId(sec.id) && (
                        <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-extrabold text-gray-500">
                          Copy
                        </span>
                      )}
                    </p>
                    <input
                      value={sec.title}
                      disabled={!sec.enabled}
                      onChange={(e) => updateSection(idx, { title: e.target.value })}
                      className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2.5 text-[13px] font-bold outline-none focus:border-[#F85606] disabled:bg-gray-50"
                      aria-label={`Title for ${def?.label ?? sec.id}`}
                    />
                  </div>
                  <Toggle
                    checked={sec.enabled}
                    onChange={(v) => updateSection(idx, { enabled: v })}
                    label={`Toggle ${def?.label ?? sec.id}`}
                  />
                  <button
                    type="button"
                    onClick={() => duplicateSection(idx)}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-gray-100 px-2 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-200"
                    aria-label={`Duplicate ${def?.label ?? sec.id}`}
                    title="Duplicate"
                  >
                    <Copy size={13} />
                    <span className="hidden sm:inline">Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSection(idx)}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-100"
                    aria-label={`Remove ${def?.label ?? sec.id}`}
                    title="Remove"
                  >
                    <Trash2 size={13} />
                    <span className="hidden sm:inline">Remove</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : sec.id)}
                    className="shrink-0 rounded-full p-1.5 text-gray-500 hover:bg-gray-100"
                    aria-label={expanded ? `Collapse ${def?.label ?? sec.id} settings` : `Expand ${def?.label ?? sec.id} settings`}
                    aria-expanded={expanded}
                  >
                    <ChevronDown
                      size={16}
                      className={`transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                </div>

                {expanded && (
                  <LpSectionSettings
                    sec={sec}
                    def={def}
                    idx={idx}
                    vendorId={vendorId}
                    onConfig={(patch) => updateSectionConfig(idx, patch)}
                  />
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
          Remove on a built-in section only turns it off — it moves to
          &ldquo;Available sections&rdquo; below and can be added back any time.
          Remove on a copy deletes that copy for good.
        </p>
      </Card>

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
            Every section is already on your landing page.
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

function LpSectionSettings({
  sec,
  def,
  idx,
  vendorId,
  onConfig,
}: {
  sec: LpSectionItem;
  def: LpSectionDefinition | undefined;
  idx: number;
  vendorId: string | null | undefined;
  onConfig: (patch: Partial<LpSectionConfig>) => void;
}) {
  const cfg = sec.config ?? {};
  const baseId = baseIdOf(sec.id);
  const kind = def?.kind ?? sec.kind ?? "content";
  const limit = cfg.limit ?? 6;
  const customHtml = cfg.customHtml ?? "";
  const sanitizedPreview = useMemo(() => sanitizeHtml(customHtml), [customHtml]);
  const note = KIND_NOTES[baseId];

  return (
    <div className="space-y-3 border-t border-gray-100 px-3 py-3" key={`${sec.id}-${idx}`}>
      {def?.description && (
        <p className="text-[12px] leading-relaxed text-gray-500">{def.description}</p>
      )}
      {note && (
        <p className="rounded-xl bg-gray-50 p-3 text-[12px] leading-relaxed text-gray-600" style={{ border: "1px solid #EAEAEA" }}>
          {note}
        </p>
      )}

      {/* Heading + subheading */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Heading (optional)">
          <input
            value={cfg.heading ?? ""}
            onChange={(e) => onConfig({ heading: e.target.value })}
            placeholder={sec.title}
            className={inputCls}
          />
        </Field>
        <Field label="Subheading (optional)">
          <input
            value={cfg.subheading ?? ""}
            onChange={(e) => onConfig({ subheading: e.target.value })}
            placeholder="A short line under the heading"
            className={inputCls}
          />
        </Field>
      </div>

      {/* Body text */}
      <Field label="Body text (optional)">
        <textarea
          value={cfg.body ?? ""}
          onChange={(e) => onConfig({ body: e.target.value })}
          rows={3}
          placeholder="Your own words for this section…"
          className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
        />
      </Field>

      {/* Image — saved on the section. It shows on the Hero (as the
          banner), Promotional and Introduction sections; the gallery
          always uses the product's own photos. */}
      <Field label="Section image (optional)">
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
            folder="landing-pages"
            vendorId={vendorId}
            onUploaded={(url) => onConfig({ image: url })}
          />
          <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
            Or upload an image from your phone — JPG, PNG or WebP, under 5 MB.
            It shows on Hero, Promotional and Introduction sections; the
            gallery uses the product&apos;s own photos.
          </span>
        </span>
      </Field>

      {/* Button */}
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Button Text (optional)">
          <input
            value={cfg.buttonText ?? ""}
            onChange={(e) => onConfig({ buttonText: e.target.value })}
            placeholder="Order Now"
            className={inputCls}
          />
        </Field>
        <Field label="Button Link (optional)">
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

      {/* Background + alignment + spacing */}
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
          <span className="block pt-1 text-[12px] font-bold text-gray-600">Section Spacing</span>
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

      {/* Item limit — only the five sections the renderer limits */}
      {LIMIT_SECTION_IDS.has(baseId) && (
        <Field label="Items Shown (1–12)">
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
      )}

      {/* Custom HTML — content kinds only, sanitized live preview, never raw */}
      {kind === "content" && (
        <div>
          <Field label="Custom HTML (optional)">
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
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SEO panel                                                           */
/* ------------------------------------------------------------------ */

export function LpSeoPanel({
  seoTitle,
  seoDescription,
  ogImage,
  vendorId,
  publicUrl,
  onChange,
}: {
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  vendorId: string | null | undefined;
  publicUrl: string;
  onChange: (patch: { seo_title?: string; seo_description?: string; og_image?: string }) => void;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[15px] font-extrabold text-gray-900">SEO &amp; Sharing</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
        The title and description search engines and social apps show for
        this landing page. Leave them empty to use the product&apos;s own
        title and description.
      </p>
      <div className="mt-3 space-y-3">
        <Field label={`SEO Title (${seoTitle.length} / 60 characters)`}>
          <input
            value={seoTitle}
            onChange={(e) => onChange({ seo_title: e.target.value })}
            placeholder="e.g. Buy Wireless Headphones — Free Delivery"
            maxLength={120}
            className={inputCls}
          />
        </Field>
        <Field label={`SEO Description (${seoDescription.length} / 160 characters)`}>
          <textarea
            value={seoDescription}
            onChange={(e) => onChange({ seo_description: e.target.value })}
            rows={3}
            placeholder="A short description for search results…"
            maxLength={320}
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
          />
        </Field>
        <Field label="Social Share Image (optional)">
          <span className="mt-1 flex items-center gap-2">
            {ogImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={ogImage}
                alt="Social share image preview"
                className="h-11 w-11 shrink-0 rounded-xl object-cover"
              />
            ) : null}
            <input
              value={ogImage}
              onChange={(e) => onChange({ og_image: e.target.value })}
              placeholder="https://…/share.jpg"
              className={`${inputCls} min-w-0 flex-1`}
            />
          </span>
          <span className="mt-2 block">
            <MediaUploadButton
              kind="image"
              folder="landing-pages"
              vendorId={vendorId}
              label="Upload share image"
              onUploaded={(url) => onChange({ og_image: url })}
            />
          </span>
        </Field>
        <div>
          <span className="flex items-center gap-1 text-[12px] font-bold text-gray-600">
            <Link2 size={13} /> Public URL
          </span>
          <p className="mt-1 break-all rounded-xl bg-gray-50 px-3 py-2 text-[12.5px] font-bold text-gray-700" style={{ border: "1px solid #EAEAEA" }}>
            {publicUrl || "No product linked yet"}
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
            The public URL comes from the product slug — change the product
            slug in the Products form to change this link. The landing page
            itself has no editable slug.
          </p>
        </div>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Version history panel                                               */
/* ------------------------------------------------------------------ */

export function LpVersionsPanel({
  versions,
  loading,
  onRestore,
  restoringId,
}: {
  versions: LpVersion[];
  loading: boolean;
  onRestore: (v: LpVersion) => void;
  restoringId: string | null;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
        <span className="text-[#F85606]">
          <History size={17} />
        </span>
        Version History
      </p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
        Every publish saves a version. Restoring one loads it into your
        draft — it only goes live when you publish.
      </p>
      {loading ? (
        <div className="mt-3"><LinesSkeleton lines={3} /></div>
      ) : versions.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-center text-[12px] leading-relaxed text-gray-500">
          No versions yet — publish once to save your first version.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {versions.map((v) => (
            <div
              key={v.id}
              className="flex items-center gap-2 rounded-xl bg-gray-50 p-2.5"
              style={{ border: "1px solid #EAEAEA" }}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[12px] font-extrabold text-[#F85606]" style={{ border: "1px solid #EAEAEA" }}>
                v{v.version_no}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-gray-900">
                  Version {v.version_no}
                  {v.label ? ` — ${v.label}` : ""}
                </p>
                <p className="text-[11px] text-gray-500">
                  {v.created_at ? formatDate(v.created_at) : "Unknown date"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRestore(v)}
                disabled={restoringId === v.id}
                className="flex shrink-0 items-center gap-1 rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-200 disabled:opacity-60"
              >
                <Eye size={13} />
                {restoringId === v.id ? "Restoring…" : "Restore"}
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
