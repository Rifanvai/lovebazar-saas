/**
 * Shared variant helpers for the Love Bazar Product System (M1).
 *
 * ONE implementation, imported by the seller form, the public product
 * page, and the order route — never three copies (M0 decision 2).
 *
 * Variant model: a combo is `{ options: { [axis]: value }, stock,
 * price?, sku?, image? }`. Legacy combos stored as `{ size, color,
 * stock }` (migration 0007) are normalised on read by
 * `normalizeVariantCombo` into the same shape. The canonical variant
 * string is `"Size: M, Color: Red, Material: Cotton"` — axes in
 * canonical order Size, Color, Material, Model, then other axes A-Z,
 * pairs joined with ", " (same string the order route and
 * adjust_stock() in migration 0023 parse).
 *
 * Note the two matching rules, which are deliberately different:
 * - `matchVariantCombo` (here) is EXACT-set: a combo matches only when
 *   its full option set equals the selection. A combo with an axis the
 *   selection does not name does NOT match.
 * - `adjust_stock()` in SQL is subset-style best-effort: a combo
 *   matches when every PARSED pair equals its value. The order route
 *   always sends the full selection, where the two rules agree.
 *
 * Pure TypeScript: no imports from app code, no React, no Supabase,
 * no side effects.
 */

/** One variant combination: option values per axis, plus per-combo data. */
export type VariantCombo = {
  options: Record<string, string>;
  stock: number;
  price?: number | null;
  sku?: string | null;
  image?: string | null;
};

/**
 * A combo in the legacy stored shape (`{ size, color, stock }`,
 * migration 0007), possibly already carrying flat `material` / `model`
 * / `price` / `sku` / `image` keys. The index signature covers any
 * other flat option key a seller may have stored.
 */
export type LegacyVariantCombo = {
  size?: string | null;
  color?: string | null;
  stock?: number | null;
  price?: number | null;
  sku?: string | null;
  image?: string | null;
  [key: string]: unknown;
};

/**
 * Canonical axis order. Axes not listed here sort A-Z after these
 * (see `compareAxes`).
 */
export const VARIANT_AXIS_ORDER = ["Size", "Color", "Material", "Model"];

/** Rank of an axis in the canonical order (unlisted axes rank last). */
function axisRank(axis: string): number {
  const index = VARIANT_AXIS_ORDER.indexOf(axis);
  return index === -1 ? VARIANT_AXIS_ORDER.length : index;
}

/** Compare two axis names: canonical order first, then A-Z. */
function compareAxes(a: string, b: string): number {
  const rankA = axisRank(a);
  const rankB = axisRank(b);
  if (rankA !== rankB) return rankA - rankB;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Capitalise the first letter of a key (`fit` -> `Fit`). */
function capitalise(key: string): string {
  return key.length === 0 ? key : key.charAt(0).toUpperCase() + key.slice(1);
}

/** Flat legacy key (lower-cased) -> canonical axis name. */
const LEGACY_AXIS_KEYS: Record<string, string> = {
  size: "Size",
  color: "Color",
  material: "Material",
  model: "Model",
};

/**
 * Normalise one stored combo to the new shape.
 * - New shape (`{ options, stock, price?, sku?, image? }`): options are
 *   taken as given (string values only, trimmed, empty values dropped);
 *   stock / price / sku / image are taken as given.
 * - Legacy shape (`{ size, color, ... }`, possibly with flat
 *   `material` / `model` / other string keys): options become
 *   `{ Size, Color }` plus Material / Model when present as flat keys;
 *   any other flat string key (except stock / price / sku / image)
 *   becomes an axis too, with its first letter capitalised.
 * - Returns null for non-objects (including arrays) and for combos
 *   with no option values AND no stock info.
 */
export function normalizeVariantCombo(v: unknown): VariantCombo | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const raw = v as Record<string, unknown>;

  const hasStockInfo =
    typeof raw.stock === "number" && Number.isFinite(raw.stock);

  const options: Record<string, string> = {};
  const rawOptions = raw.options;
  if (
    rawOptions !== null &&
    typeof rawOptions === "object" &&
    !Array.isArray(rawOptions)
  ) {
    // New shape: options as given (string values only).
    for (const [key, value] of Object.entries(
      rawOptions as Record<string, unknown>
    )) {
      if (
        typeof value === "string" &&
        value.trim() !== "" &&
        key.trim() !== ""
      ) {
        options[key.trim()] = value.trim();
      }
    }
  } else {
    // Legacy shape: flat keys become axes.
    for (const [key, value] of Object.entries(raw)) {
      if (
        key === "stock" ||
        key === "price" ||
        key === "sku" ||
        key === "image" ||
        key === "options"
      ) {
        continue;
      }
      if (typeof value !== "string" || value.trim() === "") continue;
      const axis =
        LEGACY_AXIS_KEYS[key.toLowerCase()] ?? capitalise(key.trim());
      options[axis] = value.trim();
    }
  }

  const hasOptionValues = Object.keys(options).length > 0;
  if (!hasOptionValues && !hasStockInfo) return null;

  const combo: VariantCombo = {
    options,
    stock: hasStockInfo ? (raw.stock as number) : 0,
  };
  if (typeof raw.price === "number" && Number.isFinite(raw.price)) {
    combo.price = raw.price;
  }
  if (typeof raw.sku === "string" && raw.sku.trim() !== "") {
    combo.sku = raw.sku.trim();
  }
  if (typeof raw.image === "string" && raw.image.trim() !== "") {
    combo.image = raw.image.trim();
  }
  return combo;
}

/**
 * Distinct axis names used across the combos, in canonical order
 * (Size, Color, Material, Model, then other axes A-Z).
 */
export function variantAxesOf(combos: VariantCombo[]): string[] {
  const seen = new Set<string>();
  for (const combo of combos ?? []) {
    if (!combo || typeof combo !== "object") continue;
    for (const axis of Object.keys(combo.options ?? {})) {
      if (axis.trim() !== "") seen.add(axis);
    }
  }
  return [...seen].sort(compareAxes);
}

/**
 * Distinct values for one axis across the combos, in first-seen order.
 * Returns [] when no combo carries that axis.
 */
export function variantValuesOf(
  combos: VariantCombo[],
  axis: string
): string[] {
  const values: string[] = [];
  for (const combo of combos ?? []) {
    if (!combo || typeof combo !== "object") continue;
    const value = (combo.options ?? {})[axis];
    if (
      typeof value === "string" &&
      value !== "" &&
      !values.includes(value)
    ) {
      values.push(value);
    }
  }
  return values;
}

/**
 * Canonical variant string for a selection, e.g.
 * `"Size: M, Color: Red, Material: Cotton"`. Axes are ordered
 * canonically (Size, Color, Material, Model, then A-Z), pairs are
 * `Key: Value` joined with ", ". An empty selection returns "".
 * Blank axes / values are dropped.
 */
export function variantStringOf(selection: Record<string, string>): string {
  return Object.entries(selection ?? {})
    .filter(
      ([axis, value]) =>
        typeof axis === "string" &&
        axis.trim() !== "" &&
        typeof value === "string" &&
        value.trim() !== ""
    )
    .sort(([axisA], [axisB]) => compareAxes(axisA.trim(), axisB.trim()))
    .map(([axis, value]) => `${axis.trim()}: ${value.trim()}`)
    .join(", ");
}

/**
 * Find the combo whose FULL option set equals the selection — same axis
 * names and same values. A combo with an axis the selection does not
 * name does NOT match (e.g. a Size+Color+Material combo never matches
 * a Size+Color-only selection), and a selection naming an axis the
 * combo lacks does NOT match either. Returns undefined when nothing
 * matches. Blank selection entries are ignored.
 */
export function matchVariantCombo(
  combos: VariantCombo[],
  selection: Record<string, string>
): VariantCombo | undefined {
  const clean: Record<string, string> = {};
  for (const [axis, value] of Object.entries(selection ?? {})) {
    if (
      typeof axis === "string" &&
      axis.trim() !== "" &&
      typeof value === "string" &&
      value.trim() !== ""
    ) {
      clean[axis.trim()] = value.trim();
    }
  }
  const selectionAxes = Object.keys(clean);
  return (combos ?? []).find((combo) => {
    if (!combo || typeof combo !== "object") return false;
    const comboAxes = Object.keys(combo.options ?? {});
    if (comboAxes.length !== selectionAxes.length) return false;
    return comboAxes.every(
      (axis) => (combo.options ?? {})[axis] === clean[axis]
    );
  });
}

/**
 * Same rule as the dashboard / product page / order route use today:
 * the product HAS real variants when there is more than one combo, or
 * a single combo that is NOT exactly `{ Size: "Standard",
 * Color: "Black" }` (the dashboard's "no variants" placeholder).
 * Zero combos means no variants.
 */
export function hasRealVariants(combos: VariantCombo[]): boolean {
  const list = (combos ?? []).filter(
    (combo) => combo && typeof combo === "object"
  );
  if (list.length > 1) return true;
  if (list.length === 1) {
    const options = list[0].options ?? {};
    const axes = Object.keys(options);
    return !(
      axes.length === 2 &&
      options["Size"] === "Standard" &&
      options["Color"] === "Black"
    );
  }
  return false;
}

/**
 * Whether buying `quantity` units of this combo is possible:
 * the combo must exist and its stock must cover the quantity.
 * `quantity` defaults to 1; a missing / non-positive / non-finite
 * quantity is treated as 1.
 */
export function isVariantInStock(
  combo: VariantCombo | undefined,
  quantity = 1
): boolean {
  if (!combo) return false;
  const wanted =
    typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0
      ? Math.ceil(quantity)
      : 1;
  return combo.stock >= wanted;
}
