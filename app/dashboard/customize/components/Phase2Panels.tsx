"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize, Phase 2 panels.
 * Route: app/dashboard/customize/components/Phase2Panels.tsx
 *
 * Phase 1 of the Advanced Store Builder: the 10 Phase 2 panels live in
 * this one file. Each panel takes { s, update } — the working
 * StoreSettings and the draft updater from the customize provider.
 *
 * HONESTY RULE (applies to every panel here): a control is only shown
 * when something real sits behind it today. Anything not built yet is
 * shown as a plain "Coming in Phase 2" card listing exactly what is
 * planned and what is NOT possible yet — never a fake working-looking
 * control, never a fake toggle that does nothing, and never a fake
 * "Connected" / "Active" status. No WhatsApp anywhere.
 */

import {
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Info,
  LayoutGrid,
  Megaphone,
  Package,
  ShieldCheck,
  Store,
} from "lucide-react";
import { useDashboard } from "../../_lib/data";
import { BtnOutline, Card, EmptyState, Field, Toggle, inputCls } from "../../_lib/ui";
import { MediaUploadButton } from "../../_lib/upload";
import { RETURN_POLICY_DAYS, type StoreSettings } from "../../_lib/types";

export type Phase2PanelProps = {
  s: StoreSettings;
  update: (patch: Partial<StoreSettings>) => void;
};

/* ------------------------------------------------------------------ */
/* Local helpers (same look as the old customize page's SectionCard,   */
/* but step-less: Phase 2 panels have titles, not step numbers).       */
/* ------------------------------------------------------------------ */

function SectionCard({
  title,
  desc,
  icon,
  children,
}: {
  title: string;
  desc?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
        <span className="text-[#F85606]">{icon}</span>
        {title}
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
  disabled,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  accent?: boolean;
  /** Disabled toggles cannot be changed — used for settings that have
   *  nothing real behind them yet (e.g. sold counts). */
  disabled?: boolean;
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
      <span className={disabled ? "pointer-events-none opacity-40" : undefined}>
        <Toggle checked={checked} onChange={disabled ? () => {} : onChange} label={label} />
      </span>
    </div>
  );
}

/** The honest placeholder used by every panel for work not built yet. */
function ComingSoonCard({
  title,
  intro,
  items,
  note,
}: {
  title: string;
  intro?: string;
  items: string[];
  note?: string;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="flex flex-wrap items-center gap-2 text-[15px] font-extrabold text-gray-900">
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
          COMING IN PHASE 2
        </span>
        {title}
      </p>
      {intro && <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">{intro}</p>}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-gray-700">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {note && (
        <p className="mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-gray-500">
          <Info size={14} className="mt-0.5 shrink-0 text-gray-400" />
          {note}
        </p>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Header & Navigation                                              */
/* ------------------------------------------------------------------ */

export function HeaderPanel({ s, update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <SectionCard
        title="Announcement Bar"
        desc="A short message shown at the very top of your store."
        icon={<Megaphone size={17} />}
      >
        <div className="space-y-2.5">
          <ToggleRow
            label="Announcement Bar"
            note="Shown at the very top of your store"
            checked={s.announcementEnabled}
            onChange={(v) => update({ announcementEnabled: v })}
          />
          {s.announcementEnabled && (
            <Field label="Announcement Text">
              <input
                value={s.announcementText}
                onChange={(e) => update({ announcementText: e.target.value })}
                placeholder="e.g. Free delivery on orders over ৳500"
                className={inputCls}
              />
            </Field>
          )}
        </div>
      </SectionCard>

      <ComingSoonCard
        title="Header layout & navigation"
        intro="These header controls are planned for Phase 2 and are not available yet."
        items={[
          "Logo position",
          "Header layout options",
          "Navigation menu editor",
          "Dropdown menus",
          "Sticky header",
          "Header background / typography controls",
        ]}
      />

      <Card className="p-4 sm:p-5">
        <p className="text-[13px] leading-relaxed text-gray-600">
          Your store header today shows your logo, store name and slogan with your brand
          colours.
        </p>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Product Page                                                     */
/* ------------------------------------------------------------------ */

export function ProductPagePanel({ s: _s, update: _update }: Phase2PanelProps) {
  const d = useDashboard();
  const products = d.products.slice(0, 3);
  return (
    <div className="space-y-4">
      <ComingSoonCard
        title="Product page layout"
        intro="The product page layout cannot be changed yet — these controls are planned for Phase 2."
        items={[
          "Gallery layout",
          "Image zoom",
          "Thumbnail position",
          "Title / price styles",
          "Variants display",
          "Quantity selector",
          "Buy Now button style",
          "Description / Specifications / Shipping / Return / Warranty blocks",
          "Related products",
          "Frequently bought together",
        ]}
        note="Today every product page uses the same fixed layout."
      />

      <SectionCard
        title="See your product page"
        desc="Open a real product page to see how customers see it today."
        icon={<Eye size={17} />}
      >
        {d.products.length === 0 ? (
          <EmptyState
            icon={<Package size={26} />}
            title="No products yet"
            body="Add a product first — then its page will appear here."
          />
        ) : (
          <ul className="space-y-2">
            {products.map((p) => {
              const url = `${d.storeUrl}/${p.slug}`;
              return (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5"
                  style={{ border: "1px solid #EAEAEA" }}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-bold text-gray-900">
                      {p.title}
                    </span>
                    <span className="block truncate text-[11px] text-gray-400">{url}</span>
                  </span>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F85606] px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-[#D94804]"
                  >
                    Open <ExternalLink size={12} />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Collection / Product Grid (moved from old §5 Product Display)    */
/* ------------------------------------------------------------------ */

export function CollectionPanel({ s, update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <SectionCard title="Product Display" icon={<LayoutGrid size={17} />}>
        <p className="text-[12px] font-bold text-gray-600">Grid Style</p>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {([2, 3] as const).map((cols) => (
            <button
              key={cols}
              type="button"
              onClick={() => update({ gridCols: cols })}
              className={`rounded-xl border-2 py-2.5 text-[13px] font-extrabold ${
                s.gridCols === cols
                  ? "border-[#F85606] bg-orange-50 text-[#F85606]"
                  : "border-gray-200 text-gray-600"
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
            onChange={(v) => update({ showFreeDeliveryBadge: v })}
          />
          <ToggleRow
            label="Discount % badge"
            note="Show -20% style discount badge on offer products"
            checked={s.showDiscountBadge}
            onChange={(v) => update({ showDiscountBadge: v })}
          />
          <ToggleRow
            label="Star rating"
            note="Show the star rating under each product once customers review it"
            checked={s.showRating}
            onChange={(v) => update({ showRating: v })}
          />
          <ToggleRow
            label="Sold count"
            note="Sold counts aren't tracked yet — this setting has no effect for now and will work once sold counts are tracked."
            checked={s.showSold}
            onChange={(v) => update({ showSold: v })}
            disabled
          />
        </div>
        <div className="mt-3">
          <Field label="Default Sort Order">
            <select
              value={s.sortOrder}
              onChange={(e) => update({ sortOrder: e.target.value })}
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
        <p className="mt-3 text-[12px] leading-relaxed text-gray-500">
          These settings apply to your store&apos;s product grid and category pages.
        </p>
      </SectionCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Cart                                                             */
/* ------------------------------------------------------------------ */

export function CartPanel({ s: _s, update: _update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <ComingSoonCard
        title="Cart layout"
        intro="There is no cart page to style yet — these cart controls are planned for Phase 2."
        items={[
          "Cart layout",
          "Product thumbnails",
          "Quantity controls",
          "Subtotal / shipping / discount display",
          "Checkout button",
          "Empty cart state",
        ]}
      />

      <Card className="p-4 sm:p-5">
        <p className="text-[13px] leading-relaxed text-gray-600">
          Your store has no separate cart page today — customers order directly from each
          product page with Cash on Delivery.
        </p>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Footer Builder (moved from old §6 Trust & Social, plus new       */
/*    footer fields). No WhatsApp.                                     */
/* ------------------------------------------------------------------ */

export function FooterPanel({ s, update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <SectionCard
        title="Trust & Social"
        desc="Customers chat and order inside Love Bazar — no order ever leaves your store."
        icon={<ShieldCheck size={17} />}
      >
        <div className="space-y-2.5">
          <Field label="Facebook Page URL">
            <input
              value={s.facebookUrl}
              onChange={(e) => update({ facebookUrl: e.target.value })}
              placeholder="https://facebook.com/yourstore"
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="TikTok URL">
              <input
                value={s.tiktokUrl}
                onChange={(e) => update({ tiktokUrl: e.target.value })}
                placeholder="https://tiktok.com/@yourstore"
                className={inputCls}
              />
            </Field>
            <Field label="YouTube URL">
              <input
                value={s.youtubeUrl}
                onChange={(e) => update({ youtubeUrl: e.target.value })}
                placeholder="https://youtube.com/@yourstore"
                className={inputCls}
              />
            </Field>
          </div>
          <ToggleRow
            label="Love Bazar In-App Chat"
            note="Customers message you inside Love Bazar — chats and orders stay here."
            checked={s.inAppChatEnabled}
            onChange={(v) => update({ inAppChatEnabled: v })}
            accent
          />
          <div className="space-y-2">
            <ToggleRow
              label="Return Policy"
              note={`Show the ${RETURN_POLICY_DAYS}-day return policy on your store`}
              checked={s.showReturnPolicy}
              onChange={(v) => update({ showReturnPolicy: v })}
            />
            <ToggleRow
              label="Delivery Info"
              note="Show delivery info on your store"
              checked={s.showDeliveryPolicy}
              onChange={(v) => update({ showDeliveryPolicy: v })}
            />
            <ToggleRow
              label="Warranty"
              note="Show the warranty note on your store"
              checked={s.showWarranty}
              onChange={(v) => update({ showWarranty: v })}
            />
          </div>
          <ToggleRow
            label="Payment Badges"
            note="Show bKash / Nagad / COD / Visa badges on your store"
            checked={s.showPaymentBadges}
            onChange={(v) => update({ showPaymentBadges: v })}
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Footer Text"
        desc="The line shown at the very bottom of your store."
        icon={<Store size={17} />}
      >
        <div className="space-y-2.5">
          <Field
            label="Footer Copyright"
            hint="Leave empty and the default “Powered by Love Bazar” line shows."
          >
            <input
              value={s.footerCopyright}
              onChange={(e) => update({ footerCopyright: e.target.value })}
              placeholder="e.g. © 2026 My Store. All rights reserved."
              className={inputCls}
            />
          </Field>
          <p className="text-[12px] leading-relaxed text-gray-500">
            Your business address is managed on the My Store page.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Custom Pages                                                     */
/* ------------------------------------------------------------------ */

export function CustomPagesPanel({ s: _s, update: _update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <ComingSoonCard
        title="Custom pages"
        intro="Phase 2 will add these 8 default pages to your store."
        items={[
          "About Us",
          "Contact Us",
          "Privacy Policy",
          "Terms & Conditions",
          "Return & Refund Policy",
          "Shipping Policy",
          "FAQ",
          "Size Guide",
        ]}
        note="These pages don't exist yet — Phase 2 will let you create, edit and publish them with SEO-friendly URLs."
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Popups                                                           */
/* ------------------------------------------------------------------ */

export function PopupPanel({ s: _s, update: _update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <ComingSoonCard
        title="Popups"
        intro="Popups are not available yet — these types are planned for Phase 2."
        items={[
          "Promotional popup",
          "Welcome popup",
          "Discount popup",
          "Newsletter popup",
          "Exit-intent popup",
        ]}
        note="Popups will be optional and limited so they never spoil shopping."
      />

      <Card className="p-4 sm:p-5">
        <p className="text-[13px] leading-relaxed text-gray-600">
          Your Announcement Bar is managed in Header &amp; Navigation.
        </p>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 8. SEO & Share (moved from old §7, plus favicon). Social links     */
/*    live in Footer Builder — they are NOT duplicated here.           */
/* ------------------------------------------------------------------ */

export function SeoPanel({ s, update }: Phase2PanelProps) {
  const d = useDashboard();
  return (
    <div className="space-y-4">
      <SectionCard
        title="SEO & Share"
        desc="The store title and description update in the browser when customers visit your store. They are set with JavaScript, so search engines do not see them as live SEO — only the share image is used when the store link is shared on Facebook."
        icon={<Globe size={17} />}
      >
        <div className="space-y-2.5">
          <Field label="Store Title (browser tab)">
            <input
              value={s.seoTitle}
              onChange={(e) => update({ seoTitle: e.target.value })}
              placeholder={s.storeName || d.vendor?.store_name || "Your store name"}
              className={inputCls}
            />
          </Field>
          <Field label="Store Description">
            <textarea
              value={s.seoDescription}
              onChange={(e) => update({ seoDescription: e.target.value })}
              rows={2}
              placeholder="A short description shown in the browser…"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15"
            />
          </Field>
          <Field label="Share Image URL (Facebook preview)">
            <span className="mt-1 flex items-center gap-2">
              {s.shareImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={s.shareImage}
                  alt="Share image preview"
                  className="h-11 w-11 shrink-0 rounded-xl object-cover"
                />
              ) : null}
              <input
                value={s.shareImage}
                onChange={(e) => update({ shareImage: e.target.value })}
                placeholder="https://…/share.jpg"
                className={`${inputCls} min-w-0 flex-1`}
              />
            </span>
            <span className="mt-2 block">
              <MediaUploadButton
                kind="image"
                folder="store"
                vendorId={d.vendor?.id}
                onUploaded={(url) => update({ shareImage: url })}
              />
              <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
                Or upload an image from your phone — JPG, PNG or WebP, under 5 MB.
              </span>
            </span>
          </Field>
          <Field label="Favicon" hint="Shown in the browser tab.">
            <span className="mt-1 flex items-center gap-2">
              {s.faviconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={s.faviconUrl}
                  alt="Favicon preview"
                  className="h-8 w-8 shrink-0 rounded object-cover"
                />
              ) : null}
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
                onUploaded={(url) => update({ faviconUrl: url })}
              />
              <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">
                Or upload an image from your phone — JPG, PNG or WebP, under 5 MB.
              </span>
            </span>
          </Field>
          <p className="text-[12px] leading-relaxed text-gray-500">
            Social media links are managed in Footer Builder.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 9. Custom Domain — honest status only. There is no custom-domain    */
/*    infrastructure yet, so nothing here may ever say "Connected"     */
/*    or "SSL Active" until it is actually verified.                   */
/* ------------------------------------------------------------------ */

export function DomainPanel({ s, update }: Phase2PanelProps) {
  const d = useDashboard();
  return (
    <div className="space-y-4">
      <SectionCard
        title="Your store URL"
        desc="This is the live address customers use to reach your store today."
        icon={<Globe size={17} />}
      >
        <p className="break-all text-[13px] font-bold text-gray-900">{d.storeUrl}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <BtnOutline
            onClick={() => void d.handleCopy("store-url", d.storeUrl, "Store link copied.")}
          >
            <Copy size={14} /> {d.copiedKey === "store-url" ? "Copied" : "Copy link"}
          </BtnOutline>
          <a
            href={d.storeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#D94804]"
          >
            Open store <ExternalLink size={14} />
          </a>
        </div>
      </SectionCard>

      <SectionCard
        title="Custom Domain"
        desc="Use your own domain for your store, e.g. www.mystore.com."
        icon={<Globe size={17} />}
      >
        <Field
          label="Custom Domain"
          hint="Saved with your design — use Save Draft / Publish above."
        >
          <input
            value={s.customDomain}
            onChange={(e) => update({ customDomain: e.target.value })}
            placeholder="e.g. www.mystore.com"
            className={inputCls}
          />
        </Field>
      </SectionCard>

      <SectionCard
        title="How to connect your domain"
        desc="Follow these steps in order — your store keeps working at its current URL until verification completes."
        icon={<FileText size={17} />}
      >
        <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-gray-700">
          <li>Buy a domain from any registrar.</li>
          <li>Save it here.</li>
          <li>The Love Bazar team will verify it and give you the DNS records to add.</li>
          <li>Until verification completes, your store keeps working at its current URL.</li>
        </ol>
      </SectionCard>

      <SectionCard
        title="Domain status"
        desc="These show your real status. Nothing is shown as connected until it is actually verified."
        icon={<ShieldCheck size={17} />}
      >
        <ul className="space-y-2 text-[13px] leading-relaxed text-gray-700">
          <li className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
            <span className="font-bold text-gray-900">Domain status</span>
            <span className="font-bold text-gray-500">Not connected</span>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
            <span className="font-bold text-gray-900">SSL status</span>
            <span className="font-bold text-gray-500">Not active</span>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
            <span className="font-bold text-gray-900">Verification</span>
            <span className="font-bold text-gray-500">Not verified</span>
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 10. Advanced                                                        */
/* ------------------------------------------------------------------ */

export function AdvancedPanel({ s: _s, update: _update }: Phase2PanelProps) {
  return (
    <div className="space-y-4">
      <ComingSoonCard
        title="Advanced design controls"
        intro="These advanced controls are planned for Phase 2 and are not available yet."
        items={[
          "Safe Custom CSS, within limits",
          "Global typography",
          "Container width",
          "Button styles",
          "Image aspect ratio",
          "Border & shadow controls",
          "Desktop / mobile layout",
        ]}
        note="Colours and fonts are managed in Brand Identity today."
      />

      <Card className="p-4 sm:p-5">
        <p className="flex items-start gap-1.5 text-[13px] leading-relaxed text-gray-600">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#008B74]" />
          Arbitrary JavaScript is never allowed in store designs — for your customers&apos;
          safety.
        </p>
      </Card>
    </div>
  );
}
