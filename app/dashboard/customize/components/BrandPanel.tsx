"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Brand panel.
 *
 * Phase 1 of the Advanced Store Builder + M5 (Store Builder V2).
 * Store identity (logo, mobile logo, favicon, name, tagline, brand
 * description, about), the store video URL, the five brand colours
 * with validated hex inputs, a colour-preset library, fonts, button
 * shape / radius / shadow, a Contact & Social card, and a live brand
 * preview strip.
 *
 * TWO save paths live in this panel — they must not be confused:
 * - Design fields (everything in StoreSettings, incl. the social
 *   URLs and storeVideoUrl) save through update() — in-memory until
 *   the shell's Save Draft / Publish, like every other brand field.
 * - Contact Phone / Email / Business Address live on the vendor row
 *   (vendors.phone, vendors.email, vendors.business_address — the
 *   same columns My Store edits). They save through the shared
 *   updateVendorRow() provider function with the card's own Save
 *   button, immediately, NOT through Save Draft / Publish.
 *
 * Per-field reset restores a design field to its published value
 * (or the default, when the store was never published — the
 * published settings ARE the defaults then), in-memory until Save
 * Draft / Publish. Contact fields reset to the saved vendor row.
 *
 * Recommended image dimensions are helper text only — uploads are
 * checked for file type and size, never for dimensions. No WhatsApp
 * anywhere. No fake data.
 */

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { FONT_OPTIONS, THEME_PRESETS, type StoreSettings } from "../../_lib/types";
import { BtnPrimary, Field, inputCls } from "../../_lib/ui";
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

/** Small "Reset" control, shown only when a field differs from its
 * published (or saved) value. Restoring is in-memory only — Save
 * Draft / Publish still decides what goes live. A button inside the
 * Field label is interactive content, so clicking it does not
 * trigger the label's focus behaviour. */
function ResetButton({ onReset, label }: { onReset: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onReset}
      title={`Reset ${label} to the published value`}
      aria-label={`Reset ${label} to the published value`}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
    >
      <RotateCcw size={11} />
      Reset
    </button>
  );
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
  /** The live design — what a reset restores to. When the store was
   * never published, parseStoreSettings returns the defaults, so a
   * reset then restores the default. */
  const pub = d.customize.publishedSettings;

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

  /** Reset one colour to its published value. themeId is restored
   * too — it is derived from the colour set, so leaving it "custom"
   * after a reset would mislabel the design. */
  function resetColour(key: ColourKey) {
    setColourErrors((prev) => ({ ...prev, [key]: "" }));
    update({ [key]: pub[key], themeId: pub.themeId } as Partial<StoreSettings>);
  }

  const coloursChanged =
    s.themeId !== pub.themeId ||
    COLOUR_FIELDS.some((f) => s[f.key] !== pub[f.key]);

  function resetAllColours() {
    setColourErrors({
      primaryColor: "",
      secondaryColor: "",
      accentColor: "",
      backgroundColor: "",
      textColor: "",
    });
    update({
      themeId: pub.themeId,
      primaryColor: pub.primaryColor,
      secondaryColor: pub.secondaryColor,
      accentColor: pub.accentColor,
      backgroundColor: pub.backgroundColor,
      textColor: pub.textColor,
    });
  }

  /* ---- Contact details (vendor row, NOT the design draft) ---- */
  const vendor = d.vendor;
  const savedPhone = vendor?.phone ?? "";
  const savedEmail = vendor?.email ?? "";
  const savedAddress = vendor?.business_address ?? "";
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactAddress, setContactAddress] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const contactInitRef = useRef(false);

  // Fill the contact inputs once from the saved vendor row.
  useEffect(() => {
    if (contactInitRef.current || !vendor) return;
    contactInitRef.current = true;
    setContactPhone(vendor.phone ?? "");
    setContactEmail(vendor.email ?? "");
    setContactAddress(vendor.business_address ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor]);

  const contactChanged =
    contactPhone !== savedPhone ||
    contactEmail !== savedEmail ||
    contactAddress !== savedAddress;
  const socialChanged =
    s.facebookUrl !== pub.facebookUrl ||
    s.tiktokUrl !== pub.tiktokUrl ||
    s.youtubeUrl !== pub.youtubeUrl;

  function resetContact() {
    setContactPhone(savedPhone);
    setContactEmail(savedEmail);
    setContactAddress(savedAddress);
    setContactError(null);
    setContactMsg(null);
  }

  function resetContactAndSocial() {
    resetContact();
    update({
      facebookUrl: pub.facebookUrl,
      tiktokUrl: pub.tiktokUrl,
      youtubeUrl: pub.youtubeUrl,
    });
  }

  /* Contact save: the shared updateVendorRow() provider function —
   * the same one My Store's save uses. Saves immediately to the
   * vendor row (not via Save Draft / Publish). Phone/email format
   * validation stays in My Store — this only refuses to blank the
   * phone, which My Store requires, and says so. */
  async function saveContact() {
    if (!vendor || contactBusy) return;
    setContactMsg(null);
    setContactError(null);
    if (contactPhone.trim() === "") {
      setContactError(
        "Contact phone is required — enter the number that is checked on the My Store page."
      );
      return;
    }
    setContactBusy(true);
    const res = await d.updateVendorRow({
      phone: contactPhone.trim(),
      email: contactEmail.trim() || null,
      business_address: contactAddress.trim() || null,
    });
    setContactBusy(false);
    if (res.ok) {
      setContactMsg("Contact details saved.");
    } else {
      setContactError(
        res.message || "Could not save contact details. Please try again."
      );
    }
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
        <Field
          label="Store Logo Upload"
          action={
            s.logoUrl !== pub.logoUrl ? (
              <ResetButton onReset={() => update({ logoUrl: pub.logoUrl })} label="Store Logo" />
            ) : undefined
          }
        >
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
              Recommended: square, 512 × 512 px (PNG with a transparent background looks best).
              Or upload a logo from your phone — JPG, PNG or WebP, under 5 MB.
            </span>
          </span>
        </Field>

        <Field
          label="Mobile Logo"
          hint="Shown on phones; if empty, your main logo is used. Recommended: square, 512 × 512 px."
          action={
            s.mobileLogoUrl !== pub.mobileLogoUrl ? (
              <ResetButton
                onReset={() => update({ mobileLogoUrl: pub.mobileLogoUrl })}
                label="Mobile Logo"
              />
            ) : undefined
          }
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
          hint="Shown in the browser tab. Recommended: square, 512 × 512 px PNG — simple shapes read best at tiny sizes."
          action={
            s.faviconUrl !== pub.faviconUrl ? (
              <ResetButton
                onReset={() => update({ faviconUrl: pub.faviconUrl })}
                label="Favicon"
              />
            ) : undefined
          }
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
        <p className="text-[11px] leading-relaxed text-gray-400">
          Sizes above are recommendations only — uploads are checked for file type and size, not
          dimensions.
        </p>
      </div>

      {/* ---- Store video (M5: the orphaned storeVideoUrl, finally editable) ---- */}
      <div>
        <p className="text-[12px] font-bold text-gray-600">Store Video</p>
        <div className="mt-1.5 space-y-2.5">
          <Field
            label="Store Video URL"
            hint="Landscape 16:9 works best (for example 1280 × 720). Shown in your store's Store Video section — turn that section on or off in Homepage Builder."
            action={
              s.storeVideoUrl !== pub.storeVideoUrl ? (
                <ResetButton
                  onReset={() => update({ storeVideoUrl: pub.storeVideoUrl })}
                  label="Store Video URL"
                />
              ) : undefined
            }
          >
            <input
              value={s.storeVideoUrl}
              onChange={(e) => update({ storeVideoUrl: e.target.value })}
              placeholder="https://…/store-video.mp4"
              className={inputCls}
            />
            {s.storeVideoUrl.trim() !== "" && (
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <video
                src={s.storeVideoUrl.trim()}
                controls
                preload="metadata"
                className="mt-2 aspect-video w-full rounded-xl bg-black"
              />
            )}
            <span className="mt-2 block">
              <MediaUploadButton
                kind="video"
                folder="store"
                vendorId={d.vendor?.id}
                label="Upload store video"
                onUploaded={(url) => update({ storeVideoUrl: url })}
              />
              <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
                Or upload a video from your phone — MP4 or WebM, under 50 MB. The size above is
                a recommendation only; uploads are checked for file type and size, not dimensions.
              </span>
            </span>
          </Field>
        </div>
      </div>

      {/* ---- Identity text ---- */}
      <div className="space-y-2.5">
        <Field
          label="Store Name"
          action={
            s.storeName !== pub.storeName ? (
              <ResetButton
                onReset={() => update({ storeName: pub.storeName })}
                label="Store Name"
              />
            ) : undefined
          }
        >
          <input
            value={s.storeName}
            onChange={(e) => update({ storeName: e.target.value })}
            placeholder={vendorStoreName || "Your store name"}
            className={`${inputCls} font-bold`}
          />
        </Field>
        <Field
          label="Store Tagline"
          action={
            s.slogan !== pub.slogan ? (
              <ResetButton onReset={() => update({ slogan: pub.slogan })} label="Store Tagline" />
            ) : undefined
          }
        >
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
          action={
            s.brandDescription !== pub.brandDescription ? (
              <ResetButton
                onReset={() => update({ brandDescription: pub.brandDescription })}
                label="Brand Description"
              />
            ) : undefined
          }
        >
          <textarea
            value={s.brandDescription}
            onChange={(e) => update({ brandDescription: e.target.value })}
            rows={3}
            placeholder="A short description of your brand for your store's About section…"
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
          />
        </Field>
        <Field
          label="About Your Store"
          action={
            s.about !== pub.about ? (
              <ResetButton onReset={() => update({ about: pub.about })} label="About Your Store" />
            ) : undefined
          }
        >
          <textarea
            value={s.about}
            onChange={(e) => update({ about: e.target.value })}
            rows={3}
            placeholder="Tell customers what makes your store special…"
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
          />
        </Field>
      </div>

      {/* ---- Contact & Social (M5: consolidated here from My Store / Footer) ---- */}
      <div className="rounded-2xl border border-gray-200 p-4">
        <span className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-bold text-gray-600">Contact &amp; Social</p>
          {contactChanged || socialChanged ? (
            <ResetButton onReset={resetContactAndSocial} label="Contact & Social" />
          ) : null}
        </span>

        {/* Contact details — vendor row, saved immediately, NOT via Save Draft / Publish. */}
        <p className="mt-3 text-[12px] font-bold text-gray-600">Contact details</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">
          Saved straight to your store profile when you tap Save contact details below — not
          part of Save Draft / Publish. This is the same phone and address shown on the My
          Store page.
        </p>
        <div className="mt-2 space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field
              label="Contact Phone"
              action={
                contactPhone !== savedPhone ? (
                  <ResetButton
                    onReset={() => setContactPhone(savedPhone)}
                    label="Contact Phone"
                  />
                ) : undefined
              }
            >
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                inputMode="tel"
                className={inputCls}
              />
            </Field>
            <Field
              label="Contact Email"
              action={
                contactEmail !== savedEmail ? (
                  <ResetButton
                    onReset={() => setContactEmail(savedEmail)}
                    label="Contact Email"
                  />
                ) : undefined
              }
            >
              <input
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="you@example.com"
                inputMode="email"
                className={inputCls}
              />
            </Field>
          </div>
          <Field
            label="Business Address"
            action={
              contactAddress !== savedAddress ? (
                <ResetButton
                  onReset={() => setContactAddress(savedAddress)}
                  label="Business Address"
                />
              ) : undefined
            }
          >
            <input
              value={contactAddress}
              onChange={(e) => setContactAddress(e.target.value)}
              placeholder="Shop address, area, city"
              className={inputCls}
            />
          </Field>
          <p className="text-[11px] leading-relaxed text-gray-400">
            Changing the email here changes your store&apos;s contact email only — not the email
            you log in with. Phone format is checked on the My Store page.
          </p>
          {contactError && (
            <p className="text-[12px] font-bold text-red-600">{contactError}</p>
          )}
          {contactMsg && (
            <p className="text-[12px] font-bold text-[#008B74]">{contactMsg}</p>
          )}
          <BtnPrimary
            type="button"
            disabled={contactBusy || !contactChanged}
            onClick={() => void saveContact()}
            className="w-full sm:w-auto"
          >
            {contactBusy ? "Saving…" : "Save contact details"}
          </BtnPrimary>
        </div>

        {/* Social links — design fields, saved with Save Draft / Publish. */}
        <p className="mt-4 border-t border-gray-100 pt-3 text-[12px] font-bold text-gray-600">
          Social media links
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">
          Saved with Save Draft / Publish, like the rest of Brand Identity. Shown in your
          store&apos;s footer.
        </p>
        <div className="mt-2 space-y-2.5">
          <Field
            label="Facebook Page URL"
            action={
              s.facebookUrl !== pub.facebookUrl ? (
                <ResetButton
                  onReset={() => update({ facebookUrl: pub.facebookUrl })}
                  label="Facebook Page URL"
                />
              ) : undefined
            }
          >
            <input
              value={s.facebookUrl}
              onChange={(e) => update({ facebookUrl: e.target.value })}
              placeholder="https://facebook.com/yourstore"
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field
              label="TikTok URL"
              action={
                s.tiktokUrl !== pub.tiktokUrl ? (
                  <ResetButton
                    onReset={() => update({ tiktokUrl: pub.tiktokUrl })}
                    label="TikTok URL"
                  />
                ) : undefined
              }
            >
              <input
                value={s.tiktokUrl}
                onChange={(e) => update({ tiktokUrl: e.target.value })}
                placeholder="https://tiktok.com/@yourstore"
                className={inputCls}
              />
            </Field>
            <Field
              label="YouTube URL"
              action={
                s.youtubeUrl !== pub.youtubeUrl ? (
                  <ResetButton
                    onReset={() => update({ youtubeUrl: pub.youtubeUrl })}
                    label="YouTube URL"
                  />
                ) : undefined
              }
            >
              <input
                value={s.youtubeUrl}
                onChange={(e) => update({ youtubeUrl: e.target.value })}
                placeholder="https://youtube.com/@yourstore"
                className={inputCls}
              />
            </Field>
          </div>
        </div>
      </div>

      {/* ---- Colours ---- */}
      <div>
        <span className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-bold text-gray-600">Colours</p>
          {coloursChanged ? (
            <ResetButton onReset={resetAllColours} label="Colours" />
          ) : null}
        </span>
        <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {COLOUR_FIELDS.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              action={
                s[f.key] !== pub[f.key] ? (
                  <ResetButton onReset={() => resetColour(f.key)} label={`${f.label} colour`} />
                ) : undefined
              }
            >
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
        <Field
          label="Heading Font"
          action={
            s.headingFont !== pub.headingFont ? (
              <ResetButton
                onReset={() => update({ headingFont: pub.headingFont })}
                label="Heading Font"
              />
            ) : undefined
          }
        >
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
        <Field
          label="Body Font"
          action={
            s.fontFamily !== pub.fontFamily ? (
              <ResetButton
                onReset={() => update({ fontFamily: pub.fontFamily })}
                label="Body Font"
              />
            ) : undefined
          }
        >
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
      <Field
        label="Button Style"
        action={
          s.buttonStyle !== pub.buttonStyle ? (
            <ResetButton
              onReset={() => update({ buttonStyle: pub.buttonStyle })}
              label="Button Style"
            />
          ) : undefined
        }
      >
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
      <Field
        label={`Border Radius — ${s.borderRadius} px`}
        action={
          s.borderRadius !== pub.borderRadius ? (
            <ResetButton
              onReset={() => update({ borderRadius: pub.borderRadius })}
              label="Border Radius"
            />
          ) : undefined
        }
      >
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
      <Field
        label="Shadow Style"
        action={
          s.shadowStyle !== pub.shadowStyle ? (
            <ResetButton
              onReset={() => update({ shadowStyle: pub.shadowStyle })}
              label="Shadow Style"
            />
          ) : undefined
        }
      >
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
