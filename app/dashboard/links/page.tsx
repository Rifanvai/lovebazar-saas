"use client";

/**
 * Love Bazar Seller Dashboard — Store Links
 * Route: app/dashboard/links/page.tsx
 *
 * Every shareable link for the store in one place: the store link itself
 * (copy / QR / Facebook share), one link per product, and one link per
 * category. Real links only — nothing is invented.
 *
 * NOTE (verified 2026-12-10): the public storefront
 * (app/[store_slug]/page.tsx) does NOT read a `category` search param and
 * has no category filtering — it only searches product titles. Category
 * links therefore open the store home until the storefront gains
 * ?category= support; the page says so honestly instead of shipping a
 * dead ?category= link.
 *
 * No banned share channels anywhere.
 */

import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  LayoutGrid,
  Link2,
  Package,
  QrCode,
  Search,
  Share2,
  Store,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  SetupNote,
  StatCard,
  inputCls,
} from "../_lib/ui";
import { formatBdt } from "../_lib/helpers";

export default function StoreLinksPage() {
  const d = useDashboard();
  const [query, setQuery] = useState("");

  const storeUrl = d.storeUrl;
  const products = d.products;
  const categories = d.categories;

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.title.toLowerCase().includes(q));
  }, [products, query]);

  const totalLinks = 1 + products.length + categories.length;
  const fbShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(storeUrl)}`;

  const openFacebookShare = () => {
    window.open(fbShareUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Store Links"
        subtitle="Every link your customers need — your store, every product and every category. Copy them into Facebook posts, ads and messages."
      />

      {/* ---------- Summary ---------- */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard
          icon={<Link2 size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Total links"
          value={totalLinks}
          sub="Store + products + categories"
        />
        <StatCard
          icon={<Package size={16} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Product links"
          value={products.length}
          sub="One link per product"
        />
        <StatCard
          icon={<LayoutGrid size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Category links"
          value={categories.length}
          sub="One link per category"
        />
      </div>

      {/* ---------- Store link ---------- */}
      <Card className="overflow-hidden">
        <div className="bg-[#0A1B3D] px-5 py-4 sm:px-6">
          <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-white/60">
            <Store size={14} /> Your store link
          </p>
          <p className="mt-1.5 break-all text-[16px] font-extrabold leading-snug text-white sm:text-[18px]">
            {storeUrl}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-white/60">
            {d.vendor?.store_name ?? "Your store"} — share this link anywhere to bring
            customers to your store.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 px-5 py-4 sm:px-6">
          <BtnPrimary onClick={() => void d.handleCopy("store-link", storeUrl, "Store link copied!")}>
            {d.copiedKey === "store-link" ? <Check size={15} /> : <Copy size={15} />}
            {d.copiedKey === "store-link" ? "Copied!" : "Copy Link"}
          </BtnPrimary>
          <BtnOutline onClick={() => d.setQrOpen(true)}>
            <QrCode size={15} /> QR Code
          </BtnOutline>
          <BtnOutline onClick={openFacebookShare}>
            <Share2 size={15} /> Share on Facebook
          </BtnOutline>
          <a
            href={storeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 py-2.5 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
          >
            <ExternalLink size={15} /> Open Store
          </a>
        </div>
      </Card>

      {/* ---------- Product links ---------- */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
              Product Links
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Each link opens that product&apos;s page in your store.
            </p>
          </div>
          {products.length > 0 && (
            <label className="relative block w-full sm:w-64">
              <span className="sr-only">Search products</span>
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400">
                <Search size={15} />
              </span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products…"
                className={`${inputCls} pl-9`}
              />
            </label>
          )}
        </div>

        {products.length === 0 ? (
          <EmptyState
            icon={<Package size={26} />}
            title="No products yet"
            body="Add a product first — each product gets its own shareable link here automatically."
            action={
              <a
                href="/dashboard/products"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#D94804] active:scale-[0.98]"
              >
                <Package size={15} /> Add a Product
              </a>
            }
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Search size={26} />}
            title="No products match your search"
            body={`Nothing matches "${query}". Try a different search.`}
            action={
              <BtnOutline onClick={() => setQuery("")}>Clear Search</BtnOutline>
            }
          />
        ) : (
          <Card className="divide-y divide-gray-100">
            {filteredProducts.map((p) => {
              const url = `${storeUrl}/${p.slug}`;
              const key = `product-${p.id}`;
              const price = p.offer_price ?? p.regular_price;
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-gray-50 sm:px-5"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.images[0] ? (
                    <img
                      src={p.images[0]}
                      alt={p.title}
                      className="h-12 w-12 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-400">
                      <Package size={20} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-bold text-gray-900">
                      {p.title}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-gray-500">
                      <span className="font-extrabold text-[#F85606]">
                        {formatBdt(price)}
                      </span>
                      {p.offer_price !== null && (
                        <s className="ml-1.5 text-gray-400">
                          {formatBdt(p.regular_price)}
                        </s>
                      )}
                      <span className="ml-2 break-all">{url}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <BtnOutline
                      className="px-3 py-2 text-[12px]"
                      onClick={() => void d.handleCopy(key, url, "Product link copied!")}
                    >
                      {d.copiedKey === key ? <Check size={14} /> : <Copy size={14} />}
                      {d.copiedKey === key ? "Copied!" : "Copy"}
                    </BtnOutline>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${p.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                    >
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </section>

      {/* ---------- Category links ---------- */}
      <section>
        <div className="mb-3">
          <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
            Category Links
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            One link per category, ready to share.
          </p>
        </div>

        <SetupNote>
          Category links currently open your store home. The public storefront
          does not filter by category yet — a <code>?category=</code> link would
          open the same full product list, so no filtered category link is
          shown here until the storefront supports it.
        </SetupNote>

        {categories.length === 0 ? (
          <EmptyState
            icon={<LayoutGrid size={26} />}
            title="No categories yet"
            body="Create a category from the Categories page and it will appear here with its own shareable link."
            action={
              <a
                href="/dashboard/categories"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#D94804] active:scale-[0.98]"
              >
                <LayoutGrid size={15} /> Go to Categories
              </a>
            }
          />
        ) : (
          <Card className="divide-y divide-gray-100">
            {categories.map((c) => {
              const key = `category-${c.id}`;
              return (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-gray-50 sm:px-5"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#008B74]">
                    <LayoutGrid size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-bold text-gray-900">
                      {c.name}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-gray-500">
                      <span className="break-all">{storeUrl}</span>
                      <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-500">
                        Opens store home
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <BtnOutline
                      className="px-3 py-2 text-[12px]"
                      onClick={() => void d.handleCopy(key, storeUrl, "Category link copied!")}
                    >
                      {d.copiedKey === key ? <Check size={14} /> : <Copy size={14} />}
                      {d.copiedKey === key ? "Copied!" : "Copy"}
                    </BtnOutline>
                    <a
                      href={storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${c.name} category`}
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                    >
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </section>
    </div>
  );
}
