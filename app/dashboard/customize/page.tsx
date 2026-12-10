"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize
 * Route: app/dashboard/customize/page.tsx
 *
 * Design your store like the big marketplaces — pick a theme, add banners,
 * arrange sections, and preview live before publishing. Customers see the
 * new design on the live store instantly after Save & Publish.
 *
 * Moved + polished from the legacy dashboard customize module. Changes vs
 * legacy: all emojis removed (Lucide icons only), fake preview ratings,
 * fake sold counts and fake sample reviews removed (real data only — empty
 * states instead), section headings use the shared PageHeader + Card
 * primitives, and banner/section edits go through d.customize.update.
 */

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  Globe,
  ImagePlus,
  LayoutGrid,
  MessageCircle,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Star,
  Store,
  Trash2,
  Truck,
  Undo2,
  Video,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Toggle,
  inputCls,
} from "../_lib/ui";
import { formatBdt } from "../_lib/helpers";
import {
  DEFAULT_STORE_SETTINGS,
  FONT_OPTIONS,
  THEME_PRESETS,
  type BannerSlide,
  type StoreSectionItem,
} from "../_lib/types";

function SectionCard({
  step,
  title,
  desc,
  icon,
  children,
}: {
  step: string;
  title: string;
  desc?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
        <span className="text-[#F85606]">{icon}</span>
        {step}. {title}
      </p>
      {desc && <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">{desc}</p>}
      <div className="mt-3">{children}</div>
    </Card>
  );
}

function ToggleRow({
  label,
  note,
  checked,
  onChange,
  accent,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  accent?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 ${
        accent ? "bg-emerald-50" : "bg-gray-50"
      }`}
      style={{ border: `1px solid ${accent ? "#A7F3D0" : "#EAEAEA"}` }}
    >
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-gray-900">{label}</p>
        {note && <p className="text-[11px] leading-relaxed text-gray-500">{note}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export default function CustomizePage() {
  const d = useDashboard();
  const c = d.customize;
  const s = c.settings;
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");

  const fontStack =
    FONT_OPTIONS.find((f) => f.id === s.fontFamily)?.stack ??
    FONT_OPTIONS[0].stack;

  /* ---- Local edit helpers (all edits go through d.customize.update) ---- */
  function updateBanner(idx: number, patch: Partial<BannerSlide>) {
    c.update({
      banners: s.banners.map((b, bi) => (bi === idx ? { ...b, ...patch } : b)),
    });
  }
  function updateSection(idx: number, patch: Partial<StoreSectionItem>) {
    c.update({
      sections: s.sections.map((sec, si) =>
        si === idx ? { ...sec, ...patch } : sec
      ),
    });
  }
  function resetDesign() {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_STORE_SETTINGS)) as typeof s;
    c.update(fresh);
  }

  const saveMsg = c.msg;
  const saveMsgIsError = saveMsg?.startsWith("Could") ?? false;

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Store Customize"
        subtitle="Design your store like the big marketplaces. Pick a theme, add banners, arrange sections, and preview live before publishing — customers see the new design on your store instantly."
        actions={
          <BtnOutline onClick={resetDesign}>
            <RotateCcw size={14} /> Reset
          </BtnOutline>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-4">
          {/* Save bar */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">
                FREE
              </span>
              <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold text-[#F85606]">
                NO DESIGNER NEEDED
              </span>
              <span className="text-[12px] font-bold text-gray-500">
                {s.themeId === "custom"
                  ? "Custom colours"
                  : `Theme: ${THEME_PRESETS.find((t) => t.id === s.themeId)?.name ?? s.themeId}`}
              </span>
            </div>
            <BtnPrimary onClick={() => void c.save()} disabled={c.busy} className="mt-3 w-full">
              <Save size={15} />
              {c.busy ? "Publishing…" : "Save & Publish Design"}
            </BtnPrimary>
            {saveMsg && (
              <p
                className={`mt-2 text-[12.5px] font-bold ${
                  saveMsgIsError ? "text-red-600" : "text-[#008B74]"
                }`}
              >
                {saveMsg}
              </p>
            )}
          </Card>

          {/* 1. Themes */}
          <SectionCard
            step="1"
            title="One-Click Professional Themes"
            desc="Ready-made looks — other platforms charge for themes, here they are free."
            icon={<Palette size={17} />}
          >
            <div className="grid grid-cols-2 gap-2">
              {THEME_PRESETS.map((t) => {
                const selected = s.themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      c.update({ themeId: t.id, primaryColor: t.primary, accentColor: t.accent })
                    }
                    className={`rounded-2xl border-2 p-3 text-left transition ${
                      selected ? "border-[#F85606] bg-orange-50" : "border-gray-200 bg-white hover:border-gray-300"
                    }`}
                    aria-pressed={selected}
                  >
                    <span className="flex gap-1">
                      {t.swatch.map((col) => (
                        <span
                          key={col}
                          className="h-6 w-6 rounded-full border border-black/10"
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </span>
                    <p className="mt-2 flex items-center gap-1 text-[13px] font-extrabold text-gray-900">
                      {t.name}
                      {selected && <Check size={14} className="text-[#F85606]" />}
                    </p>
                    <p className="text-[11px] leading-snug text-gray-500">{t.tagline}</p>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Field label="Primary Color">
                <span className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={s.primaryColor}
                    onChange={(e) => c.update({ primaryColor: e.target.value, themeId: "custom" })}
                    className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1"
                    aria-label="Primary color"
                  />
                  <input
                    value={s.primaryColor}
                    onChange={(e) => c.update({ primaryColor: e.target.value, themeId: "custom" })}
                    className={`${inputCls} font-bold uppercase`}
                  />
                </span>
              </Field>
              <Field label="Accent Color">
                <span className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={s.accentColor}
                    onChange={(e) => c.update({ accentColor: e.target.value, themeId: "custom" })}
                    className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1"
                    aria-label="Accent color"
                  />
                  <input
                    value={s.accentColor}
                    onChange={(e) => c.update({ accentColor: e.target.value, themeId: "custom" })}
                    className={`${inputCls} font-bold uppercase`}
                  />
                </span>
              </Field>
            </div>
            <div className="mt-2.5">
              <Field label="Font">
                <select
                  value={s.fontFamily}
                  onChange={(e) => c.update({ fontFamily: e.target.value })}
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
          </SectionCard>

          {/* 2. Store identity */}
          <SectionCard
            step="2"
            title="Store Identity"
            icon={<Store size={17} />}
          >
            <div className="space-y-2.5">
              <Field label="Store Logo (image URL)">
                <span className="mt-1 flex items-center gap-2">
                  {s.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.logoUrl} alt="Store logo preview" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[18px] font-extrabold text-white"
                      style={{ backgroundColor: s.primaryColor }}
                    >
                      {(s.storeName || d.vendor?.store_name || "S").trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                  <input
                    value={s.logoUrl}
                    onChange={(e) => c.update({ logoUrl: e.target.value })}
                    placeholder="https://…/logo.png (leave empty to use store initial)"
                    className={`${inputCls} min-w-0 flex-1`}
                  />
                </span>
              </Field>
              <Field label="Store Name">
                <input
                  value={s.storeName}
                  onChange={(e) => c.update({ storeName: e.target.value })}
                  placeholder={d.vendor?.store_name ?? "Your store name"}
                  className={`${inputCls} font-bold`}
                />
              </Field>
              <Field label="Slogan / Tagline">
                <input
                  value={s.slogan}
                  onChange={(e) => c.update({ slogan: e.target.value })}
                  placeholder="e.g. Original gadgets • Best price in Bangladesh"
                  className={inputCls}
                />
              </Field>
              <Field label="About Your Store">
                <textarea
                  value={s.about}
                  onChange={(e) => c.update({ about: e.target.value })}
                  rows={3}
                  placeholder="Tell customers what makes your store special…"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
                />
              </Field>
              <ToggleRow
                label="Announcement Bar"
                note="Shown at the very top of your store"
                checked={s.announcementEnabled}
                onChange={(v) => c.update({ announcementEnabled: v })}
              />
              {s.announcementEnabled && (
                <Field label="Announcement Text">
                  <input
                    value={s.announcementText}
                    onChange={(e) => c.update({ announcementText: e.target.value })}
                    placeholder="e.g. Free delivery on orders over ৳500"
                    className={inputCls}
                  />
                </Field>
              )}
            </div>
          </SectionCard>

          {/* 3. Banner slides */}
          <SectionCard
            step="3"
            title={`Banner Slides (${s.banners.length}/5)`}
            desc="Hero banners on your store — the first slide shows first."
            icon={<ImagePlus size={17} />}
          >
            <div className="flex justify-end">
              <BtnOutline
                disabled={s.banners.length >= 5}
                onClick={() =>
                  c.update({
                    banners: [
                      ...s.banners,
                      { image: "", headline: "New Offer", subtext: "", buttonText: "Shop Now", buttonLink: "" },
                    ],
                  })
                }
                className="!py-1.5 !px-3 !text-[12px]"
              >
                <Plus size={14} /> Add Slide
              </BtnOutline>
            </div>
            <div className="mt-3 space-y-3">
              {s.banners.map((b, idx) => (
                <div key={idx} className="rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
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
                        disabled={s.banners.length <= 1}
                        onClick={() =>
                          c.update({ banners: s.banners.filter((_, bi) => bi !== idx) })
                        }
                        className="rounded-full bg-red-50 p-1.5 text-red-500 disabled:opacity-40"
                        aria-label="Delete slide"
                      >
                        <Trash2 size={13} />
                      </button>
                    </span>
                  </div>
                  <div className="mt-2 flex gap-2">
                    {b.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={b.image} alt={`Slide ${idx + 1} preview`} className="h-16 w-24 shrink-0 rounded-lg object-cover" />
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
                      placeholder="/dashboard/products or a product link"
                      className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>

          {/* 4. Section builder */}
          <SectionCard
            step="4"
            title="Section Builder"
            desc="Turn sections on/off, rename them, and move them up or down — your store shows them in this order."
            icon={<LayoutGrid size={17} />}
          >
            <div className="space-y-2">
              {s.sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className={`flex items-center gap-2 rounded-xl p-2.5 ${sec.enabled ? "bg-white" : "bg-gray-50 opacity-70"}`}
                  style={{ border: "1px solid #EAEAEA" }}
                >
                  <span className="flex shrink-0 flex-col">
                    <button
                      type="button"
                      onClick={() => c.moveSection(idx, -1)}
                      disabled={idx === 0}
                      className="text-gray-500 disabled:opacity-30"
                      aria-label="Move section up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => c.moveSection(idx, 1)}
                      disabled={idx === s.sections.length - 1}
                      className="text-gray-500 disabled:opacity-30"
                      aria-label="Move section down"
                    >
                      <ArrowDown size={13} />
                    </button>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-gray-500">{sec.label}</p>
                    <input
                      value={sec.title}
                      disabled={!sec.enabled}
                      onChange={(e) => updateSection(idx, { title: e.target.value })}
                      className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2.5 text-[13px] font-bold outline-none focus:border-[#F85606] disabled:bg-gray-50"
                    />
                  </div>
                  <Toggle
                    checked={sec.enabled}
                    onChange={(v) => updateSection(idx, { enabled: v })}
                    label={`Toggle ${sec.label}`}
                  />
                </div>
              ))}
            </div>
          </SectionCard>

          {/* 5. Product display */}
          <SectionCard
            step="5"
            title="Product Display"
            icon={<LayoutGrid size={17} />}
          >
            <p className="text-[12px] font-bold text-gray-600">Grid Style</p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {([2, 3] as const).map((cols) => (
                <button
                  key={cols}
                  type="button"
                  onClick={() => c.update({ gridCols: cols })}
                  className={`rounded-xl border-2 py-2.5 text-[13px] font-extrabold ${
                    s.gridCols === cols ? "border-[#F85606] bg-orange-50 text-[#F85606]" : "border-gray-200 text-gray-600"
                  }`}
                >
                  {cols} Columns
                </button>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              <ToggleRow
                label="FREE DELIVERY badge"
                note="Show free-delivery badge on eligible products"
                checked={s.showFreeDeliveryBadge}
                onChange={(v) => c.update({ showFreeDeliveryBadge: v })}
              />
              <ToggleRow
                label="Discount % badge"
                note="Show -20% style discount badge on offer products"
                checked={s.showDiscountBadge}
                onChange={(v) => c.update({ showDiscountBadge: v })}
              />
              <ToggleRow
                label="Star rating"
                note="Show the star rating under each product once customers review it"
                checked={s.showRating}
                onChange={(v) => c.update({ showRating: v })}
              />
              <ToggleRow
                label="Sold count"
                note="Show how many units sold under each product"
                checked={s.showSold}
                onChange={(v) => c.update({ showSold: v })}
              />
            </div>
            <div className="mt-3">
              <Field label="Default Sort Order">
                <select
                  value={s.sortOrder}
                  onChange={(e) => c.update({ sortOrder: e.target.value })}
                  className={`${inputCls} bg-white`}
                >
                  <option value="featured">Featured (as listed)</option>
                  <option value="best">Best Sellers first</option>
                  <option value="newest">Newest first</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                </select>
              </Field>
            </div>
          </SectionCard>

          {/* 6. Trust & social */}
          <SectionCard
            step="6"
            title="Trust & Social"
            desc="Customers chat and order inside Love Bazar — no order ever leaves your store."
            icon={<ShieldCheck size={17} />}
          >
            <div className="space-y-2.5">
              <Field label="Facebook Page URL">
                <input
                  value={s.facebookUrl}
                  onChange={(e) => c.update({ facebookUrl: e.target.value })}
                  placeholder="https://facebook.com/yourstore"
                  className={inputCls}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="TikTok URL">
                  <input
                    value={s.tiktokUrl}
                    onChange={(e) => c.update({ tiktokUrl: e.target.value })}
                    placeholder="https://tiktok.com/@yourstore"
                    className={inputCls}
                  />
                </Field>
                <Field label="YouTube URL">
                  <input
                    value={s.youtubeUrl}
                    onChange={(e) => c.update({ youtubeUrl: e.target.value })}
                    placeholder="https://youtube.com/@yourstore"
                    className={inputCls}
                  />
                </Field>
              </div>
              <ToggleRow
                label="Love Bazar In-App Chat"
                note="Customers message you inside Love Bazar — chats and orders stay here."
                checked={s.inAppChatEnabled}
                onChange={(v) => c.update({ inAppChatEnabled: v })}
                accent
              />
              <div className="space-y-2">
                <ToggleRow
                  label="Return Policy"
                  note="Show the 7-day return policy on your store"
                  checked={s.showReturnPolicy}
                  onChange={(v) => c.update({ showReturnPolicy: v })}
                />
                <ToggleRow
                  label="Delivery Info"
                  note="Show delivery info on your store"
                  checked={s.showDeliveryPolicy}
                  onChange={(v) => c.update({ showDeliveryPolicy: v })}
                />
                <ToggleRow
                  label="Warranty"
                  note="Show the warranty note on your store"
                  checked={s.showWarranty}
                  onChange={(v) => c.update({ showWarranty: v })}
                />
              </div>
              <ToggleRow
                label="Payment Badges"
                note="Show bKash / Nagad / COD / Visa badges on your store"
                checked={s.showPaymentBadges}
                onChange={(v) => c.update({ showPaymentBadges: v })}
              />
            </div>
          </SectionCard>

          {/* 7. SEO & share */}
          <SectionCard
            step="7"
            title="SEO & Share"
            desc="How your store looks on Google and when shared on Facebook."
            icon={<Globe size={17} />}
          >
            <div className="space-y-2.5">
              <Field label="Store Title (Google)">
                <input
                  value={s.seoTitle}
                  onChange={(e) => c.update({ seoTitle: e.target.value })}
                  placeholder={s.storeName || d.vendor?.store_name || "Your store name"}
                  className={inputCls}
                />
              </Field>
              <Field label="Store Description">
                <textarea
                  value={s.seoDescription}
                  onChange={(e) => c.update({ seoDescription: e.target.value })}
                  rows={2}
                  placeholder="A short description for Google search results…"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
                />
              </Field>
              <Field label="Share Image URL (Facebook preview)">
                <span className="mt-1 flex items-center gap-2">
                  {s.shareImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.shareImage} alt="Share image preview" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                  ) : null}
                  <input
                    value={s.shareImage}
                    onChange={(e) => c.update({ shareImage: e.target.value })}
                    placeholder="https://…/share.jpg"
                    className={`${inputCls} min-w-0 flex-1`}
                  />
                </span>
              </Field>
            </div>
          </SectionCard>
        </div>

        {/* 8. Live preview */}
        <div className="xl:sticky xl:top-[76px]">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
                <Eye size={17} className="text-[#F85606]" /> 8. Live Preview
              </p>
              <span className="flex overflow-hidden rounded-full border border-gray-200">
                <button
                  type="button"
                  onClick={() => setPreviewDevice("mobile")}
                  className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${
                    previewDevice === "mobile" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"
                  }`}
                >
                  <Smartphone size={13} /> Mobile 390px
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice("desktop")}
                  className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${
                    previewDevice === "desktop" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"
                  }`}
                >
                  <Monitor size={13} /> Desktop
                </button>
              </span>
            </div>
            <p className="mt-1 text-[12px] text-gray-500">
              This is exactly how customers will see your store. Edit anything
              on the left — the preview updates instantly.
            </p>

            <div
              className={`mx-auto mt-3 overflow-hidden rounded-2xl bg-white shadow-md ${
                previewDevice === "mobile" ? "max-w-[390px]" : "max-w-full"
              }`}
              style={{ border: "1px solid #EAEAEA", fontFamily: fontStack }}
            >
              {s.announcementEnabled && s.announcementText.trim() !== "" && (
                <p
                  className="px-3 py-2 text-center text-[11px] font-bold text-white"
                  style={{ backgroundColor: s.primaryColor }}
                >
                  {s.announcementText}
                </p>
              )}
              <div className="flex items-center gap-2.5 border-b border-gray-100 px-3 py-3">
                {s.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.logoUrl} alt="Store logo" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[16px] font-extrabold text-white"
                    style={{ backgroundColor: s.primaryColor }}
                  >
                    {(s.storeName || d.vendor?.store_name || "S").trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-extrabold text-gray-900">
                    {s.storeName || d.vendor?.store_name || "Your Store"}
                  </p>
                  <p className="truncate text-[11px] text-gray-500">{s.slogan}</p>
                </div>
                <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">
                  <ShieldCheck size={10} /> Verified
                </span>
              </div>

              {s.banners.length > 0 && s.banners[0].image ? (
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={s.banners[0].image}
                    alt={s.banners[0].headline || "Store banner"}
                    className="aspect-[16/8] w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                  <div className="absolute inset-x-3 bottom-3">
                    <p className="text-[14px] font-extrabold leading-tight text-white">
                      {s.banners[0].headline}
                    </p>
                    {s.banners[0].subtext && (
                      <p className="mt-0.5 text-[11px] text-white/85">{s.banners[0].subtext}</p>
                    )}
                    {s.banners[0].buttonText && (
                      <span
                        className="mt-2 inline-block rounded-full px-3.5 py-1.5 text-[11px] font-bold text-white"
                        style={{ backgroundColor: s.primaryColor }}
                      >
                        {s.banners[0].buttonText}
                      </span>
                    )}
                  </div>
                  {s.banners.length > 1 && (
                    <span className="absolute bottom-2 right-2 flex gap-1">
                      {s.banners.map((_, bi) => (
                        <span
                          key={bi}
                          className={`h-1.5 w-1.5 rounded-full ${bi === 0 ? "bg-white" : "bg-white/50"}`}
                        />
                      ))}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex h-24 items-center justify-center gap-2 border-b border-gray-100 bg-gray-50 px-3 text-[12px] font-bold text-gray-400">
                  <ImagePlus size={15} /> Add a banner image to show your hero banner here
                </div>
              )}

              {s.sections
                .filter((sec) => sec.enabled)
                .map((sec) => (
                  <div key={sec.id} className="border-b border-gray-50 px-3 py-3">
                    <p className="text-[13px] font-extrabold text-gray-900">{sec.title}</p>
                    {sec.id === "story" ? (
                      <p className="mt-1 text-[12px] leading-relaxed text-gray-600">
                        {s.about || "Tell customers why your store is special."}
                      </p>
                    ) : sec.id === "video" ? (
                      <div className="mt-2 flex h-24 items-center justify-center rounded-xl bg-gray-900 text-white">
                        <span className="flex items-center gap-2 text-[12px] font-bold">
                          <Video size={15} /> Your store video plays here
                        </span>
                      </div>
                    ) : sec.id === "reviews" ? (
                      <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                        No customer reviews yet — reviews will appear here when
                        customers review your products.
                      </p>
                    ) : c.previewProducts.length === 0 ? (
                      <div className="mt-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-center text-[12px] leading-relaxed text-gray-500">
                        No products yet — add products from the Products page
                        and they will appear here.
                      </div>
                    ) : (
                      <div
                        className={`mt-2 grid gap-2 ${s.gridCols === 3 ? "grid-cols-3" : "grid-cols-2"}`}
                      >
                        {c.previewProducts.map((p) => {
                          const price = p.offer_price ?? p.regular_price;
                          const discount =
                            p.offer_price !== null
                              ? Math.max(1, Math.round((1 - p.offer_price / p.regular_price) * 100))
                              : 0;
                          return (
                            <div
                              key={p.id}
                              className="overflow-hidden rounded-xl border border-gray-200 bg-white"
                            >
                              {p.images?.[0] ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={p.images[0]} alt={p.title} className="aspect-square w-full object-cover" />
                              ) : (
                                <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400">
                                  No image
                                </span>
                              )}
                              <div className="p-2">
                                <p className="line-clamp-2 min-h-[2rem] text-[11px] font-semibold leading-snug text-gray-900">
                                  {p.title}
                                </p>
                                <p
                                  className="mt-1 text-[13px] font-extrabold"
                                  style={{ color: s.primaryColor }}
                                >
                                  {formatBdt(price)}
                                </p>
                                {p.offer_price !== null && s.showDiscountBadge && (
                                  <span className="mt-0.5 inline-block rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-extrabold text-red-600">
                                    -{discount}%
                                  </span>
                                )}
                                {s.showRating && (
                                  <p className="mt-0.5 flex items-center gap-0.5 text-[10px] font-bold text-gray-400">
                                    <Star size={10} className="text-amber-500" /> No ratings yet
                                  </p>
                                )}
                                {s.showSold && p.sold_count > 0 && (
                                  <p className="text-[10px] text-gray-400">{p.sold_count} sold</p>
                                )}
                                {s.showFreeDeliveryBadge && p.free_delivery_above !== null && (
                                  <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[#008B74]">
                                    <Truck size={10} /> FREE DELIVERY
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}

              <div className="px-3 py-3">
                <p className="text-[11px] font-bold text-gray-500">Follow us</p>
                <p className="mt-1 flex flex-wrap gap-1.5">
                  {s.facebookUrl && (
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700">
                      Facebook
                    </span>
                  )}
                  {s.tiktokUrl && (
                    <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-700">
                      TikTok
                    </span>
                  )}
                  {s.youtubeUrl && (
                    <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">
                      YouTube
                    </span>
                  )}
                  {s.inAppChatEnabled && (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-[#008B74]">
                      <MessageCircle size={11} /> Chat in Love Bazar
                    </span>
                  )}
                  {!s.facebookUrl && !s.tiktokUrl && !s.youtubeUrl && !s.inAppChatEnabled && (
                    <span className="text-[11px] text-gray-400">No social links set yet</span>
                  )}
                </p>
                {(s.showReturnPolicy || s.showDeliveryPolicy || s.showWarranty) && (
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {s.showReturnPolicy && (
                      <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">
                        <Undo2 size={11} /> 7-Day Return
                      </span>
                    )}
                    {s.showDeliveryPolicy && (
                      <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">
                        <Truck size={11} /> Fast Delivery
                      </span>
                    )}
                    {s.showWarranty && (
                      <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">
                        <ShieldCheck size={11} /> Warranty
                      </span>
                    )}
                  </p>
                )}
                {s.showPaymentBadges && (
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {["bKash", "Nagad", "Rocket", "COD", "Visa"].map((m) => (
                      <span
                        key={m}
                        className="rounded-md border border-gray-200 px-2 py-0.5 text-[10px] font-extrabold text-gray-500"
                      >
                        {m}
                      </span>
                    ))}
                  </p>
                )}
                <p className="mt-3 text-center text-[10px] text-gray-400">
                  Powered by Love Bazar • Cash on Delivery available
                </p>
              </div>
            </div>

            <BtnPrimary onClick={() => void c.save()} disabled={c.busy} className="mt-3 w-full">
              <Save size={15} />
              {c.busy ? "Publishing…" : "Save & Publish Design"}
            </BtnPrimary>
            {saveMsg && (
              <p
                className={`mt-2 text-center text-[12.5px] font-bold ${
                  saveMsgIsError ? "text-red-600" : "text-[#008B74]"
                }`}
              >
                {saveMsg}
              </p>
            )}
          </Card>

          {d.products.length === 0 && (
            <div className="mt-4">
              <EmptyState
                icon={<LayoutGrid size={26} />}
                title="Preview with your real products"
                body="Your preview above uses your real products. Add your first product and it will appear in the preview instantly — no sample products are shown."
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
