"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Themes panel.
 *
 * Phase 1 of the Advanced Store Builder. Pick a ready-made theme, preview
 * it as a pure-CSS mockup (no screenshots, no stock photos, no fake
 * products), and apply it in one click.
 *
 * Applying a theme is DESIGN-ONLY: it updates themeId, the five colours,
 * the two fonts, buttonStyle, borderRadius and shadowStyle — nothing else.
 * Products, orders, customers, banners and sections are never touched.
 */

import { useMemo, useState } from "react";
import { Check, Eye, X } from "lucide-react";
import {
  THEME_CATEGORIES,
  THEME_PRESETS,
  type StoreSettings,
  type ThemePreset,
} from "../../_lib/types";

export function ThemesPanel({
  s,
  update,
}: {
  s: StoreSettings;
  update: (patch: Partial<StoreSettings>) => void;
}) {
  const [category, setCategory] = useState<string>("All");
  const [previewId, setPreviewId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      category === "All"
        ? THEME_PRESETS
        : THEME_PRESETS.filter((t) => t.category === category),
    [category]
  );

  const previewTheme = previewId
    ? THEME_PRESETS.find((t) => t.id === previewId) ?? null
    : null;

  function applyTheme(t: ThemePreset) {
    // Design only — never touches products, orders, customers,
    // banners or sections.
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
    });
  }

  return (
    <div className="space-y-3">
      {s.themeId === "custom" && (
        <span className="inline-block rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-extrabold text-gray-700">
          Custom colours
        </span>
      )}

      {/* Category filter chips */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter themes by category">
        {["All", ...THEME_CATEGORIES].map((c) => {
          const active = category === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={active}
              className={`rounded-full px-3 py-1.5 text-[12px] font-bold transition ${
                active
                  ? "bg-[#F85606] text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {c === "General Ecommerce" ? "General Ecommerce" : c}
            </button>
          );
        })}
      </div>

      {/* Theme cards */}
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-[13px] text-gray-500">
          No themes in this category yet.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
          {filtered.map((t) => {
            const selected = s.themeId === t.id;
            return (
              <div
                key={t.id}
                className={`overflow-hidden rounded-2xl border-2 bg-white transition ${
                  selected ? "border-[#F85606]" : "border-gray-200"
                }`}
              >
                <ThemeMockup t={t} />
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
                  <div className="mt-2.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewId(t.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-1.5 text-[12px] font-bold text-gray-700 transition hover:bg-gray-50"
                    >
                      <Eye size={13} /> Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTheme(t)}
                      aria-pressed={selected}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[12px] font-bold text-white transition ${
                        selected ? "bg-[#008B74]" : "bg-[#F85606] hover:bg-[#D94804]"
                      }`}
                    >
                      {selected ? (
                        <>
                          <Check size={13} /> Applied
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
            <div>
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
              <ThemeMockup t={previewTheme} large />
            </div>
            <div className="w-[150px] shrink-0 sm:w-[180px]">
              <p className="mb-1.5 text-[11px] font-bold text-gray-500">Mobile</p>
              <ThemeMockup t={previewTheme} large />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPreviewId(null)}
              className="rounded-full border border-gray-300 bg-white px-4 py-2 text-[12px] font-bold text-gray-700"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                applyTheme(previewTheme);
                setPreviewId(null);
              }}
              className="rounded-full bg-[#F85606] px-4 py-2 text-[12px] font-bold text-white"
            >
              Apply Theme
            </button>
          </div>
        </div>
      )}

      <p className="text-[12px] leading-relaxed text-gray-500">
        Applying a theme only changes colours, fonts and button styles. Your
        products, orders and store data never change.
      </p>
    </div>
  );
}

/**
 * A REAL mini storefront mockup built from the theme's own colours —
 * pure CSS/divs, no screenshot images and no stock photos. Header bar in
 * primary, a hero block with a primary button, two product tiles with a
 * price bar in primary, and an accent dot.
 */
function ThemeMockup({ t, large }: { t: ThemePreset; large?: boolean }) {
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
        backgroundColor: t.background,
        color: t.text,
        borderBottom: "1px solid rgba(0,0,0,0.06)",
      }}
    >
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
        <span
          className={`mt-2 inline-block px-3 ${large ? "py-1.5 text-[11px]" : "py-1 text-[9px]"} font-bold text-white`}
          style={{
            backgroundColor: t.primary,
            borderRadius: radius,
            boxShadow: shadow,
          }}
        >
          Shop Now
        </span>
      </div>
      {/* Two product tiles, price bar in primary, accent dot */}
      <div className="grid grid-cols-2 gap-2 px-2.5 py-2.5">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="overflow-hidden rounded-lg"
            style={{
              backgroundColor: t.background,
              border: "1px solid rgba(0,0,0,0.08)",
              boxShadow: shadow,
            }}
          >
            <div
              className="flex h-10 items-center justify-center"
              style={{ backgroundColor: `${t.accent}26` }}
            >
              <span
                className="h-4 w-4 rounded-full"
                style={{ backgroundColor: t.accent }}
              />
            </div>
            <div className="p-1.5">
              <div
                className="h-1.5 w-full rounded-full"
                style={{ backgroundColor: t.text, opacity: 0.35 }}
              />
              <div
                className="mt-1.5 h-2 w-8 rounded-full"
                style={{ backgroundColor: t.primary }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
