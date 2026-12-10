"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Brand panel.
 *
 * Phase 1 of the Advanced Store Builder. Store identity (logo, mobile
 * logo, favicon, name, tagline, brand description, about), the five
 * brand colours with validated hex inputs, a colour-preset library, fonts,
 * button shape / radius / shadow, and a live brand preview strip.
 *
 * Every field saves through update() — the shell's Save Draft / Publish
 * persists them. No WhatsApp anywhere. No fake data.
 */

import { useEffect, useState } from "react";
import { FONT_OPTIONS, THEME_PRESETS, type StoreSettings } from "../../_lib/types";
import { Field, inputCls } from "../../_lib/ui";
import { MediaUploadButton } from "../../_lib/upload";
import { useDashboard } from "../../_lib/data";

/** Valid hex colour: #RGB or #RRGGBB. (Carried over from the old customize page.) */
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

type ColourKey =
  | "primaryColor"
  | "secondaryColor"
  | "accentColor"
  | "backgroundColor"
  | "textColor";

const COLOUR_FIELDS: Array<{
  key: ColourKey;
  label: string;
  placeholder: string;
  fallback: string;
}> = [
  { key: "primaryColor", label: "Primary", placeholder: "#F85606", fallback: "#F85606" },
  { key: "secondaryColor", label: "Secondary", placeholder: "#111827", fallback: "#111827" },
  { key: "accentColor", label: "Accent", placeholder: "#FF6A00", fallback: "#FF6A00" },
  { key: "backgroundColor", label: "Background", placeholder: "#FFFFFF", fallback: "#FFFFFF" },
  { key: "textColor", label: "Text", placeholder: "#111827", fallback: "#111827" },
];

export function BrandPanel({
  s,
  update,
}: {
  s: StoreSettings;
  update: (patch: Partial<StoreSettings>) => void;
}) {
  const d = useDashboard();
  const vendorStoreName = d.vendor?.store_name ?? "";
  const storeDisplayName = (s.storeName || vendorStoreName || "Your Store").trim() || "Your Store";
  const initial = storeDisplayName.charAt(0).toUpperCase();

  /* ---- Colour text inputs: draft locally, apply only valid hex ---- */
  const [colourText, setColourText] = useState<Record<ColourKey, string>>({
    primaryColor: s.primaryColor,
    secondaryColor: s.secondaryColor,
    accentColor: s.accentColor,
    backgroundColor: s.backgroundColor,
    textColor: s.textColor,
  });
  const [colourErrors, setColourErrors] = useState<Record<ColourKey, string>>({
    primaryColor: "",
    secondaryColor: "",
    accentColor: "",
    backgroundColor: "",
    textColor: "",
  });

  // A theme preset or another panel changes the saved colours — keep drafts in sync.
  useEffect(() => {
    setColourText((prev) => ({ ...prev, primaryColor: s.primaryColor }));
  }, [s.primaryColor]);
  useEffect(() => {
    setColourText((prev) => ({ ...prev, secondaryColor: s.secondaryColor }));
  }, [s.secondaryColor]);
  useEffect(() => {
    setColourText((prev) => ({ ...prev, accentColor: s.accentColor }));
  }, [s.accentColor]);
  useEffect(() => {
    setColourText((prev) => ({ ...prev, backgroundColor: s.backgroundColor }));
  }, [s.backgroundColor]);
  useEffect(() => {
    setColourText((prev) => ({ ...prev, textColor: s.textColor }));
  }, [s.textColor]);

  function applyColour(key: ColourKey, value: string) {
    const trimmed = value.trim();
    if (isValidHex(trimmed)) {
      setColourErrors((prev) => ({ ...prev, [key]: "" }));
      // Any manual colour change makes the design custom.
      update({ [key]: trimmed, themeId: "custom" } as Partial<StoreSettings>);
    } else if (trimmed !== "" && !isPartialHex(trimmed)) {
      // Invalid hex: show an inline error and do NOT apply the value.
      setColourErrors((prev) => ({
        ...prev,
        [key]: "Enter a valid hex colour, e.g. #F85606 (#RGB or #RRGGBB).",
      }));
    } else {
      setColourErrors((prev) => ({ ...prev, [key]: "" }));
    }
  }

  /** Apply ONLY one preset's colours (never fonts/buttons/products). */
  function applyColourPreset(presetId: string) {
    const t = THEME_PRESETS.find((p) => p.id === presetId);
    if (!t) return;
    update({
      themeId: t.id,
      primaryColor: t.primary,
      accentColor: t.accent,
      secondaryColor: t.secondary,
      backgroundColor: t.background,
      textColor: t.text,
    });
  }

  const headingStack =
    FONT_OPTIONS.find((f) => f.id === s.headingFont)?.stack ?? FONT_OPTIONS[0].stack;
  const bodyStack =
    FONT_OPTIONS.find((f) => f.id === s.fontFamily)?.stack ?? FONT_OPTIONS[0].stack;
  const buttonRadius =
    s.buttonStyle === "pill" ? 9999 : s.buttonStyle === "square" ? 0 : s.borderRadius;
  const buttonShadow =
    s.shadowStyle === "strong"
      ? "0 8px 20px rgba(16,24,40,0.20)"
      : s.shadowStyle === "soft"
        ? "0 1px 4px rgba(16,24,40,0.12)"
        : "none";

  return (
    <div className="space-y-4">
      {/* ---- Logos ---- */}
      <div className="space-y-2.5">
        <Field label="Store Logo Upload">
          <span className="mt-1 flex items-center gap-2">
            {s.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={s.logoUrl}
                alt="Store logo preview"
                className="h-11 w-11 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[18px] font-extrabold text-white"
                style={{ backgroundColor: s.primaryColor }}
              >
                {initial}
              </span>
            )}
            <input
              value={s.logoUrl}
              onChange={(e) => update({ logoUrl: e.target.value })}
              placeholder="https://…/logo.png (leave empty to use store initial)"
              className={`${inputCls} min-w-0 flex-1`}
            />
          </span>
          <span className="mt-2 block">
            <MediaUploadButton
              kind="image"
              folder="store"
              vendorId={d.vendor?.id}
              onUploaded={(url) => update({ logoUrl: url })}
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
              Or upload a logo from your phone — JPG, PNG or WebP, under 5 MB.
            </span>
          </span>
        </Field>

        <Field
          label="Mobile Logo"
          hint="Shown on phones; if empty, your main logo is used."
        >
          <span className="mt-1 flex items-center gap-2">
            {s.mobileLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={s.mobileLogoUrl}
                alt="Mobile logo preview"
                className="h-11 w-11 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold text-gray-500">
                Logo
              </span>
            )}
            <input
              value={s.mobileLogoUrl}
              onChange={(e) => update({ mobileLogoUrl: e.target.value })}
              placeholder="https://…/logo-mobile.png"
              className={`${inputCls} min-w-0 flex-1`}
            />
          </span>
          <span className="mt-2 block">
            <MediaUploadButton
              kind="image"
              folder="store"
              vendorId={d.vendor?.id}
              label="Upload mobile logo"
              onUploaded={(url) => update({ mobileLogoUrl: url })}
            />
          </span>
        </Field>

        <Field
          label="Favicon Upload"
          hint="Shown in the browser tab. PNG or ICO, square works best."
        >
          <span className="mt-1 flex items-center gap-2">
            {s.faviconUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={s.faviconUrl}
                alt="Favicon preview"
                className="h-8 w-8 shrink-0 rounded-lg object-contain"
              />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[12px] font-bold text-gray-500">
                {initial}
              </span>
            )}
            <input
              value={s.faviconUrl}
              onChange={(e) => update({ faviconUrl: e.target.value })}
              placeholder="https://…/favicon.png"
              className={`${inputCls} min-w-0 flex-1`}
            />
          </span>
          <span className="mt-2 block">
            <MediaUploadButton
              kind="image"
              folder="store"
              vendorId={d.vendor?.id}
              label="Upload favicon"
              onUploaded={(url) => update({ faviconUrl: url })}
            />
          </span>
        </Field>
      </div>

      {/* ---- Identity text ---- */}
      <div className="space-y-2.5">
        <Field label="Store Name">
          <input
            value={s.storeName}
            onChange={(e) => update({ storeName: e.target.value })}
            placeholder={vendorStoreName || "Your store name"}
            className={`${inputCls} font-bold`}
          />
        </Field>
        <Field label="Store Tagline">
          <input
            value={s.slogan}
            onChange={(e) => update({ slogan: e.target.value })}
            placeholder="e.g. Original gadgets • Best price in Bangladesh"
            className={inputCls}
          />
        </Field>
        <Field
          label="Brand Description"
          hint="Shown in your store's Brand Story section."
        >
          <textarea
            value={s.brandDescription}
            onChange={(e) => update({ brandDescription: e.target.value })}
            rows={3}
            placeholder="A short description of your brand for your store's About section…"
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
          />
        </Field>
        <Field label="About Your Store">
          <textarea
            value={s.about}
            onChange={(e) => update({ about: e.target.value })}
            rows={3}
            placeholder="Tell customers what makes your store special…"
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
          />
        </Field>
      </div>

      {/* ---- Colours ---- */}
      <div>
        <p className="text-[12px] font-bold text-gray-600">Colours</p>
        <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {COLOUR_FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <span className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  value={toSixDigitHex(s[f.key], f.fallback)}
                  onChange={(e) =>
                    update({ [f.key]: e.target.value, themeId: "custom" } as Partial<StoreSettings>)
                  }
                  className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1"
                  aria-label={`${f.label} color`}
                />
                <input
                  value={colourText[f.key]}
                  onChange={(e) => {
                    const v = e.target.value;
                    setColourText((prev) => ({ ...prev, [f.key]: v }));
                    applyColour(f.key, v);
                  }}
                  placeholder={f.placeholder}
                  className={`${inputCls} font-bold uppercase`}
                  aria-invalid={colourErrors[f.key] !== ""}
                />
              </span>
              {colourErrors[f.key] && (
                <p className="mt-1 text-[12px] font-bold text-red-600">
                  {colourErrors[f.key]}
                </p>
              )}
            </Field>
          ))}
        </div>

        {/* Colour preset library — colours only */}
        <p className="mt-3 text-[12px] font-bold text-gray-600">
          Colour presets — tap a set to apply its colours
        </p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {THEME_PRESETS.map((t) => {
            const active = s.themeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => applyColourPreset(t.id)}
                title={`${t.name} — ${t.primary}, ${t.accent}, ${t.background}`}
                aria-label={`Apply ${t.name} colours`}
                aria-pressed={active}
                className={`flex items-center gap-1 rounded-full border-2 px-2.5 py-1.5 transition ${
                  active ? "border-[#F85606] bg-orange-50" : "border-gray-200 bg-white hover:border-gray-300"
                }`}
              >
                {t.swatch.map((col) => (
                  <span
                    key={col}
                    className="h-4 w-4 rounded-full border border-black/10"
                    style={{ backgroundColor: col }}
                  />
                ))}
                <span className="ml-1 text-[11px] font-bold text-gray-700">{t.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ---- Typography ---- */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Field label="Heading Font">
          <select
            value={s.headingFont}
            onChange={(e) => update({ headingFont: e.target.value })}
            className={`${inputCls} bg-white`}
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Body Font">
          <select
            value={s.fontFamily}
            onChange={(e) => update({ fontFamily: e.target.value })}
            className={`${inputCls} bg-white`}
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {/* ---- Button style ---- */}
      <Field label="Button Style">
        <div className="mt-1 flex overflow-hidden rounded-xl border border-gray-200">
          {(
            [
              { id: "rounded", label: "Rounded" },
              { id: "pill", label: "Pill" },
              { id: "square", label: "Square" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => update({ buttonStyle: opt.id })}
              aria-pressed={s.buttonStyle === opt.id}
              className={`flex-1 py-2.5 text-[13px] font-bold transition ${
                s.buttonStyle === opt.id
                  ? "bg-[#F85606] text-white"
                  : "bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </Field>

      {/* ---- Border radius ---- */}
      <Field label={`Border Radius — ${s.borderRadius} px`}>
        <span className="mt-1 flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={24}
            step={1}
            value={s.borderRadius}
            onChange={(e) => update({ borderRadius: Number(e.target.value) })}
            className="h-2 flex-1 cursor-pointer accent-[#F85606]"
            aria-label="Border radius in pixels"
          />
          <span className="w-14 shrink-0 rounded-lg bg-gray-100 px-2 py-1.5 text-center text-[13px] font-bold text-gray-800">
            {s.borderRadius}px
          </span>
        </span>
      </Field>

      {/* ---- Shadow style ---- */}
      <Field label="Shadow Style">
        <div className="mt-1 flex overflow-hidden rounded-xl border border-gray-200">
          {(
            [
              { id: "none", label: "None" },
              { id: "soft", label: "Soft" },
              { id: "strong", label: "Strong" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => update({ shadowStyle: opt.id })}
              aria-pressed={s.shadowStyle === opt.id}
              className={`flex-1 py-2.5 text-[13px] font-bold transition ${
                s.shadowStyle === opt.id
                  ? "bg-[#F85606] text-white"
                  : "bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </Field>

      {/* ---- Live brand preview strip ---- */}
      <div>
        <p className="text-[12px] font-bold text-gray-600">Brand preview</p>
        <div
          className="mt-1.5 rounded-2xl border border-gray-200 p-4"
          style={{ backgroundColor: s.backgroundColor, color: s.textColor, fontFamily: bodyStack }}
        >
          <p
            className="text-[17px] font-extrabold leading-tight"
            style={{ fontFamily: headingStack, color: s.textColor }}
          >
            {storeDisplayName}
          </p>
          {s.slogan.trim() !== "" && (
            <p className="mt-0.5 text-[12px] opacity-70">{s.slogan}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <span
              className="inline-block px-4 py-2 text-[13px] font-bold text-white"
              style={{
                backgroundColor: s.primaryColor,
                borderRadius: buttonRadius,
                boxShadow: buttonShadow,
              }}
            >
              Shop Now
            </span>
            <span
              className="inline-block px-4 py-2 text-[13px] font-bold text-white"
              style={{
                backgroundColor: s.accentColor,
                borderRadius: buttonRadius,
                boxShadow: buttonShadow,
              }}
            >
              View Offer
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
