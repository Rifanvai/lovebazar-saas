"use client";

/**
 * Love Bazar Seller Dashboard — mini store preview.
 *
 * A faithful miniature of the public storefront (app/[store_slug]/
 * page.tsx, Md's approved 2026-12-12 same-to-same design): white
 * header (logo + store name bold left, globe EN + cart right), big
 * rounded search bar with blue button, category tiles (All products
 * first, blue ring selected), "All Products" + Sort by bar, and the
 * footer (store name, address/email/phone real only, Shop, Policies,
 * "© Powered by <Store> | year").
 *
 * NO banner/thumbnail, NO announcement bar, NO slogan — the live
 * store shows none of those, so the preview must not promise them.
 * Decorative only: no buttons, nothing clickable, real values only.
 */

import { Globe, Image as ImageIcon, Mail, MapPin, Phone, Search, ShoppingCart } from "lucide-react";

export const STORE_BLUE = "#2563EB";

export function StorePreview({
  name,
  logoUrl,
  phone,
  address,
  email,
  categories = [],
}: {
  name: string;
  logoUrl?: string;
  phone?: string;
  address?: string;
  email?: string;
  categories?: string[];
}) {
  const displayName = name.trim() || "Your Store";
  const logo = (logoUrl ?? "").trim();
  const tiles = ["All products", ...categories.filter((c) => c.trim()).slice(0, 3)];

  return (
    <div
      aria-label="Preview of your store header and footer"
      className="overflow-hidden rounded-2xl bg-[#f9fafb]"
      style={{ border: "1px solid #E5E7EB" }}
    >
      {/* Header — flat white bar, divider below (storefront h-14) */}
      <div className="flex h-14 items-center gap-2.5 border-b border-gray-200 bg-white px-3.5">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
        ) : null}
        <p className="min-w-0 flex-1 truncate text-[17px] font-bold tracking-tight text-gray-900">
          {displayName}
        </p>
        <span className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-gray-800">
          <Globe size={20} /> EN
        </span>
        <ShoppingCart size={24} className="shrink-0 text-gray-900" />
      </div>

      <div className="px-3.5 pb-4 pt-4">
        {/* Search bar — h-14, blue button (storefront) */}
        <div className="flex h-12 items-center gap-2 rounded-2xl border border-gray-200 bg-white p-1 pl-4 shadow-sm">
          <span className="min-w-0 flex-1 truncate text-[13px] text-gray-400">
            Search your desired product
          </span>
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: STORE_BLUE }}
          >
            <Search size={17} />
          </span>
        </div>

        {/* Category tiles — All products first, blue ring selected */}
        <div className="mt-4 flex gap-2.5 overflow-hidden">
          {tiles.map((label, i) => (
            <div
              key={`${label}-${i}`}
              className={`relative h-[84px] w-[84px] shrink-0 overflow-hidden rounded-2xl bg-gradient-to-b from-gray-200 via-gray-300 to-gray-400 ${
                i === 0 ? "ring-4 ring-blue-600" : "ring-1 ring-gray-200"
              }`}
            >
              <span className="absolute inset-0 flex items-center justify-center pb-4 text-gray-500">
                <ImageIcon size={24} />
              </span>
              <span className="absolute inset-x-0 bottom-0 truncate px-1.5 pb-1 text-left text-[11px] font-bold text-white">
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* All Products + Sort by bar */}
        <div className="mt-4 flex h-12 items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3.5 shadow-sm">
          <span className="shrink-0 whitespace-nowrap text-[14px] font-semibold text-gray-900">
            All Products
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-2 text-[13px] text-gray-800">
            Sort by:
            <span className="rounded-xl border border-gray-300 bg-white px-2.5 py-1.5 text-[13px] font-medium text-gray-900">
              Default
            </span>
          </span>
        </div>
      </div>

      {/* Footer — real contact only, Shop, Policies, Powered by */}
      <div className="border-t border-gray-200 bg-white px-3.5 pb-4 pt-5">
        <p className="text-[17px] font-extrabold text-gray-900">{displayName}</p>
        <div className="mt-3 space-y-2 text-[13px] text-gray-600">
          {(address ?? "").trim() && (
            <p className="flex items-start gap-2">
              <MapPin size={15} className="mt-0.5 shrink-0" />
              <span>{address}</span>
            </p>
          )}
          {(email ?? "").trim() && (
            <p className="flex items-center gap-2">
              <Mail size={15} className="shrink-0" />
              <span className="break-all">{email}</span>
            </p>
          )}
          {(phone ?? "").trim() && (
            <p className="flex items-center gap-2">
              <Phone size={15} className="shrink-0" />
              <span>{phone}</span>
            </p>
          )}
        </div>
        <p className="mt-5 text-[14px] font-extrabold text-gray-900">Shop</p>
        <p className="mt-2 text-[13px] text-gray-600">All products</p>
        <p className="mt-5 text-[14px] font-extrabold text-gray-900">Policies</p>
        <div className="mt-2 space-y-2 text-[13px] text-gray-600">
          <p>About Us</p>
          <p>Privacy Policy</p>
          <p>Terms And Conditions</p>
          <p>Return And Cancellation Policy</p>
        </div>
        <div className="mt-5 border-t border-gray-200 pt-3.5">
          <p className="text-[12px] text-gray-600">
            © Powered by {displayName} | {new Date().getFullYear()}
          </p>
        </div>
      </div>
    </div>
  );
}
