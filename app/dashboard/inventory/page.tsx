/**
 * Love Bazar Seller Dashboard — Inventory.
 *
 * Live stock levels from d.products. Stock is adjusted inline with a
 * stepper or a direct number input (d.updateProductStock persists it).
 * Real data only — stock history has no recorded events yet, so that
 * section says so honestly instead of showing invented rows.
 */
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Box,
  Boxes,
  CheckCircle2,
  History,
  Minus,
  Package,
  PackageCheck,
  PackageX,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import { BtnPrimary, Card, EmptyState, PageHeader, StatCard } from "../_lib/ui";
import { formatBdt } from "../_lib/helpers";
import { FALLBACK_IMG, LOW_STOCK_AT, type ProductRow } from "../_lib/types";
import { cn } from "../../../lib/utils/cn";
/** M5 (Product System §3E): variant lines render the new combo
 * shape via the shared helpers. */
import {
  hasRealVariants,
  variantStringOf,
} from "../../../lib/variants";

type Filter = "all" | "low" | "out";

/** M4 (Product System §3D): a product's low-stock level is its own
 * low_stock_threshold when set, else the platform default
 * LOW_STOCK_AT. 0 is "Out of Stock", never low stock. */
function stockStatus(qty: number, lowAt: number = LOW_STOCK_AT): "in" | "low" | "out" {
  if (qty === 0) return "out";
  if (qty <= lowAt) return "low";
  return "in";
}

/** Stock shown for a product: with variants it is the sum of the variant
 * stocks, otherwise the stored quantity. */
function displayStock(p: ProductRow): number {
  if (p.variants.length > 1)
    return p.variants.reduce((s, v) => s + (Number.isFinite(v.stock) ? v.stock : 0), 0);
  return p.stock_quantity;
}

function StockPill({ qty, lowAt = LOW_STOCK_AT }: { qty: number; lowAt?: number }) {
  const s = stockStatus(qty, lowAt);
  if (s === "out")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-extrabold text-red-600">
        <PackageX size={12} /> Out of Stock
      </span>
    );
  if (s === "low")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700">
        <AlertTriangle size={12} /> Low Stock
      </span>
    );
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E6F7F3] px-2.5 py-1 text-[11px] font-extrabold text-[#008B74]">
      <CheckCircle2 size={12} /> In Stock
    </span>
  );
}

/** Inline stepper + direct number input for one product's stock. */
function StockControl({ product }: { product: ProductRow }) {
  const d = useDashboard();
  const [draft, setDraft] = useState(String(product.stock_quantity));
  const [saving, setSaving] = useState(false);

  // Keep the input in sync when the provider value changes elsewhere.
  useEffect(() => {
    setDraft(String(product.stock_quantity));
  }, [product.stock_quantity]);

  async function commit(raw: string) {
    const parsed = Math.floor(Number(raw));
    const qty = Number.isFinite(parsed) ? Math.max(0, parsed) : product.stock_quantity;
    setDraft(String(qty));
    if (qty === product.stock_quantity) return;
    setSaving(true);
    try {
      await d.updateProductStock(product.id, qty);
    } finally {
      setSaving(false);
    }
  }

  const qty = product.stock_quantity;
  // With variants, stock is owned by the variants (total = their sum), so
  // it is read-only here — edit variants on the Products page instead.
  const multiVariant = product.variants.length > 1;
  const variantTotal = product.variants.reduce(
    (s, v) => s + (Number.isFinite(v.stock) ? v.stock : 0),
    0
  );
  if (multiVariant) {
    return (
      <div title="Total stock is the sum of the variant stocks — edit variants on the Products page.">
        <p className="whitespace-nowrap text-[13px] font-extrabold text-gray-900">
          {variantTotal} units
        </p>
        <p className="whitespace-nowrap text-[11px] text-gray-400">Sum of variant stocks</p>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label={`Decrease stock of ${product.title}`}
        disabled={saving || qty <= 0}
        onClick={() => void commit(String(qty - 1))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 active:scale-95 disabled:opacity-40"
      >
        <Minus size={14} />
      </button>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        value={draft}
        aria-label={`Stock quantity for ${product.title}`}
        disabled={saving}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => void commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="h-8 w-16 rounded-xl border border-gray-200 text-center text-[13px] font-extrabold text-gray-900 outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15 disabled:opacity-60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`Increase stock of ${product.title}`}
        disabled={saving}
        onClick={() => void commit(String(qty + 1))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 active:scale-95 disabled:opacity-40"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function ProductThumb({ product }: { product: ProductRow }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={product.images[0] ?? FALLBACK_IMG}
        alt=""
        className="h-12 w-12 shrink-0 rounded-xl border border-gray-100 object-cover"
      />
      <div className="min-w-0">
        <p className="truncate text-[13px] font-bold text-gray-900">{product.title}</p>
        <p className="mt-0.5 text-[11px] font-semibold tracking-wide text-gray-400">
          Product ID {product.id.slice(0, 8).toUpperCase()}
          {!product.is_active && <span className="text-gray-500"> · Hidden</span>}
        </p>
        {/* M5 (§3E): real variants only — the placeholder combo
            never shows. One line per combo, canonical form. */}
        {hasRealVariants(product.variants) && (
          <ul className="mt-1 space-y-0.5">
            {product.variants.map((v, i) => (
              <li key={i} className="text-[11px] font-semibold text-gray-500">
                {variantStringOf(v.options)}: {v.stock} unit{v.stock === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function InventoryPage() {
  const d = useDashboard();
  const [filter, setFilter] = useState<Filter>("all");

  const availableUnits = useMemo(
    () => d.products.filter((p) => p.is_active).reduce((s, p) => s + p.stock_quantity, 0),
    [d.products]
  );
  const outOfStock = useMemo(() => d.products.filter((p) => p.stock_quantity === 0), [d.products]);
  const lowStock = useMemo(
    () =>
      d.products.filter(
        (p) => p.stock_quantity > 0 && p.stock_quantity <= (p.low_stock_threshold ?? LOW_STOCK_AT)
      ),
    [d.products]
  );

  const visible = useMemo(() => {
    if (filter === "low") return lowStock;
    if (filter === "out") return outOfStock;
    return d.products;
  }, [filter, d.products, lowStock, outOfStock]);

  const tabs: Array<{ key: Filter; label: string; count: number }> = [
    { key: "all", label: "All Products", count: d.products.length },
    { key: "low", label: "Low Stock", count: lowStock.length },
    { key: "out", label: "Out of Stock", count: outOfStock.length },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory"
        subtitle="Live stock levels for every product. Adjust quantities right here — changes save instantly."
      />

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 sm:gap-4">
        <StatCard
          icon={<Boxes size={16} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Total Stock Units"
          value={d.totalStockUnits.toLocaleString("en-IN")}
          sub={`${d.products.length} product${d.products.length === 1 ? "" : "s"} in your store`}
        />
        <StatCard
          icon={<PackageCheck size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Available Stock"
          value={availableUnits.toLocaleString("en-IN")}
          sub="Units in active products, ready to sell"
        />
        <StatCard
          icon={<AlertTriangle size={16} />}
          iconBg="#FEF3C7"
          iconColor="#D97706"
          label="Low Stock Items"
          value={lowStock.length}
          sub="At or below each product's low-stock alert level — restock soon"
        />
        <StatCard
          icon={<PackageX size={16} />}
          iconBg="#FEF2F2"
          iconColor="#DC2626"
          label="Out of Stock Items"
          value={outOfStock.length}
          sub="Shown as Out of Stock until restocked"
        />
      </div>

      {d.products.length === 0 ? (
        <EmptyState
          icon={<Box size={26} />}
          title="No products yet"
          body="Your inventory is empty — add your first product and its stock will appear here, ready to manage."
          action={
            <Link href="/dashboard/products">
              <BtnPrimary>
                <Plus size={15} /> Add Your First Product
              </BtnPrimary>
            </Link>
          }
        />
      ) : (
        <>
          {/* M4 (§3D): low-stock alerts — at or below each
              product's own threshold (platform default
              LOW_STOCK_AT when unset). Out-of-stock (0) products
              are separate. */}
          {lowStock.length > 0 && (
            <Card className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <AlertTriangle size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-extrabold tracking-tight text-gray-900">
                    Low-stock alerts
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-gray-500">
                    {lowStock.length} product{lowStock.length === 1 ? " is" : "s are"}{" "}
                    running low. Restock them before customers miss out.
                  </p>
                </div>
              </div>
              <ul className="mt-3 divide-y divide-gray-100 border-t border-gray-100">
                {lowStock.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.images[0] ?? FALLBACK_IMG}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-xl border border-gray-100 object-cover"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold text-gray-900">
                        {p.title}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-gray-500">
                        {p.stock_quantity} unit{p.stock_quantity === 1 ? "" : "s"} left
                        {" · "}
                        {formatBdt(p.offer_price ?? p.regular_price)}
                      </span>
                    </span>
                    <Link
                      href="/dashboard/products"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F85606] px-3 py-2 text-[12px] font-bold text-white transition hover:bg-[#D94804] active:scale-[0.98]"
                    >
                      <RefreshCw size={12} /> Restock
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Filter tabs */}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter inventory">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={filter === t.key}
                onClick={() => setFilter(t.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-bold transition active:scale-[0.98]",
                  filter === t.key
                    ? "bg-gray-900 text-white shadow-sm"
                    : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                )}
              >
                {t.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10.5px] font-extrabold",
                    filter === t.key ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                  )}
                >
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          {/* Desktop table */}
          <Card className="hidden overflow-hidden md:block">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 text-left text-[12px] font-semibold text-gray-500">
                  <th className="px-5 py-3">Product</th>
                  <th className="px-3 py-3">Price</th>
                  <th className="px-3 py-3">Stock</th>
                  <th className="px-3 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.map((p) => (
                  <tr key={p.id} className="transition hover:bg-gray-50">
                    <td className="px-5 py-3">
                      <ProductThumb product={p} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-[13px] font-bold text-gray-900">
                      {formatBdt(p.offer_price ?? p.regular_price)}
                    </td>
                    <td className="px-3 py-3">
                      <StockControl product={p} />
                    </td>
                    <td className="px-3 py-3">
                      <StockPill qty={displayStock(p)} lowAt={p.low_stock_threshold ?? LOW_STOCK_AT} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && (
              <p className="px-5 py-8 text-center text-[13px] leading-relaxed text-gray-500">
                {filter === "low"
                  ? "No products are running low — every product is above its low-stock alert level."
                  : "No products are out of stock right now."}
              </p>
            )}
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {visible.map((p) => (
              <Card key={p.id} className="p-4">
                <ProductThumb product={p} />
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                  <div>
                    <p className="text-[13px] font-extrabold text-gray-900">
                      {formatBdt(p.offer_price ?? p.regular_price)}
                    </p>
                    <div className="mt-1.5">
                      <StockPill qty={displayStock(p)} lowAt={p.low_stock_threshold ?? LOW_STOCK_AT} />
                    </div>
                  </div>
                  <StockControl product={p} />
                </div>
              </Card>
            ))}
            {visible.length === 0 && (
              <Card className="p-6 text-center">
                <p className="text-[13px] leading-relaxed text-gray-500">
                  {filter === "low"
                    ? "No products are running low — every product is above its low-stock alert level."
                    : "No products are out of stock right now."}
                </p>
              </Card>
            )}
          </div>
        </>
      )}

      {/* Stock history — honest: not tracked yet */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500">
            <History size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-extrabold tracking-tight text-gray-900">Stock History</p>
            <p className="mt-1 text-[13px] leading-relaxed text-gray-500">
              Stock history is not recorded yet — stock levels above are live.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
