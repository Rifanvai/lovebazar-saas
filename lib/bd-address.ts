/**
 * Bangladesh address data — typed wrapper around
 * `@bangladeshi/bangladesh-address` v3.1.0 (MIT code; data CC BY-IGO / CC BY 4.0).
 *
 * The dataset lives IN CODE (npm package, zero dependencies, synchronous
 * in-memory data) — not in Supabase — per checkout decision D5. It is
 * effectively static (changes only on rare government boundary changes) and
 * the checkout needs it synchronously in the browser for instant cascading
 * dropdowns with zero DB round-trips.
 *
 * Coverage (verified against the installed package, 2026-12-11):
 *   8 divisions, 64 districts, 496 upazilas, 29 metropolitan thanas,
 *   every name in English AND Bengali.
 *
 * ---------------------------------------------------------------------------
 * SPELLING — READ THIS BEFORE CHANGING ANYTHING
 * ---------------------------------------------------------------------------
 * The package's dataset uses PRE-2018 spellings as its canonical forms for
 * four districts/divisions (Barisal, Bogra, Comilla, Jessore) — but
 * Chattogram already uses the post-2018 spelling. The package ACCEPTS the
 * official 2018 spellings as aliases (see its exported `districtAliases` /
 * `divisionAliases`), so every package function works when passed either
 * spelling.
 *
 * This wrapper stores and returns the OFFICIAL 2018 SPELLINGS everywhere
 * (Barishal, Bogura, Cumilla, Jashore, Chattogram) — that is what gets saved
 * in `orders.district` / `orders.upazila` — and converts back to the dataset
 * spelling internally whenever it calls the package. `normalizeDistrictName`
 * accepts either spelling (plus the package's other documented aliases such
 * as Chittagong, Coxs Bazar, Jhalakathi…) so legacy free-text orders
 * normalise correctly.
 *
 * Upazila names that embed a renamed district ("Bogra Sadar", "Comilla
 * Sadar", "Comilla Sadar South", "Jessore Sadar", "Barisal Sadar") are
 * likewise exposed with the 2018 spelling ("Bogura Sadar" …) and converted
 * back before any package call — the package does NOT accept the 2018
 * spelling inside upazila names (verified: getUpazila("Bogura Sadar") is
 * undefined, getUpazila("Bogra Sadar") resolves).
 *
 * ---------------------------------------------------------------------------
 * CAVEAT (a) — pre-2018 spellings: handled by the alias maps above.
 * ---------------------------------------------------------------------------
 * CAVEAT (b) — 496 vs BBS's 495 upazilas: the dataset intentionally has 496
 * rows; NOTHING is dropped. The package's own README (v3.1.0, "Data files"
 * section) states the only gap is that `bd-geo.json` has coordinates/BBS
 * codes for 495 of the 496 — Mokamtola (Bogra district) has no coordinates
 * yet. Coordinates are never used by the checkout, so all 496 upazilas are
 * listed. If BBS ever publishes a 496th code, the package update will pick
 * it up; do not hand-delete a row here.
 * ---------------------------------------------------------------------------
 * CAVEAT (c) — 10 upazila names exist in more than one district
 * (Kaukhali, Kachua, Lohagara, Nawabganj, Kaliganj ×4, Daulatpur, Durgapur,
 * Shibganj, Phulbari, Pirganj; plus thana "Kotwali" in Dhaka + Chattogram).
 * Every helper below therefore ALWAYS works per-district: `getUpazilas`
 * takes a district and every returned entry carries its `district` and
 * `division`, and `isValidAddressSelection` / `findUpazilaDistricts`
 * resolve a name only together with its district. A bare upazila name is
 * never returned or accepted as an address on its own.
 * ---------------------------------------------------------------------------
 */

import {
  allDivision,
  allDivisionBn,
  allDistricts,
  districtAliases,
  districtsOf,
  districtsOfBn,
  divisionAliases,
  findUpazilas,
  getDivisionOfDistrict,
  isThana,
  isUpazila,
  isValidDistrict,
  isValidDivision,
  thanasOf,
  upazilasOf,
} from "@bangladeshi/bangladesh-address";

/** One bilingual name, as shown in the dropdowns ("Dhaka (ঢাকা)"). */
export interface BdName {
  en: string;
  bn: string;
}

/** An upazila or metropolitan thana, ALWAYS with its district context. */
export interface BdUpazila extends BdName {
  type: "upazila" | "thana";
  /** Canonical (2018) district name — never a bare upazila without this. */
  district: string;
  /** Canonical (2018) division name. */
  division: string;
}

/** The value held by the address selects / stored on the order. */
export interface BdAddressValue {
  division: string;
  district: string;
  upazila: string;
}

/* ------------------------------------------------------------------ */
/* Spelling maps                                                       */
/* ------------------------------------------------------------------ */

/** Dataset (pre-2018) spelling -> official 2018 spelling. */
const DATASET_TO_MODERN_DISTRICT: Record<string, string> = {
  Barisal: "Barishal",
  Bogra: "Bogura",
  Comilla: "Cumilla",
  Jessore: "Jashore",
};

/** Official 2018 spelling -> dataset spelling (inverse of the above). */
const MODERN_TO_DATASET_DISTRICT: Record<string, string> = Object.fromEntries(
  Object.entries(DATASET_TO_MODERN_DISTRICT).map(([dataset, modern]) => [
    modern,
    dataset,
  ]),
);

/** Dataset (pre-2018) spelling -> official 2018 spelling, divisions. */
const DATASET_TO_MODERN_DIVISION: Record<string, string> = {
  Barisal: "Barishal",
  // Chattogram is already the 2018 spelling in the dataset.
};

/** Official 2018 spelling -> dataset spelling, divisions. */
const MODERN_TO_DATASET_DIVISION: Record<string, string> = Object.fromEntries(
  Object.entries(DATASET_TO_MODERN_DIVISION).map(([dataset, modern]) => [
    modern,
    dataset,
  ]),
);

/** Clean a free-text name the same way the package does: trim, collapse
 *  inner whitespace, straighten curly apostrophes ("Cox’s Bazar"). */
function cleanName(name: string): string {
  return name
    .trim()
    .replace(/[‘’`]/g, "'")
    .replace(/\s+/g, " ");
}

/** Lower-case lookup key for a name (cleaned first). */
function lookupKey(name: string): string {
  return cleanName(name).toLowerCase();
}

/** Case-insensitive map: alias (lower-case) -> dataset spelling. Built from
 *  the package's own exported alias tables, so new aliases shipped by the
 *  package are picked up automatically. */
const DISTRICT_ALIAS_TO_DATASET = new Map<string, string>(
  Object.entries(districtAliases).map(([alias, dataset]) => [
    lookupKey(alias),
    dataset,
  ]),
);
const DIVISION_ALIAS_TO_DATASET = new Map<string, string>(
  Object.entries(divisionAliases).map(([alias, dataset]) => [
    lookupKey(alias),
    dataset,
  ]),
);

/** Case-insensitive map: dataset spelling (lower-case) -> dataset spelling. */
const DATASET_DISTRICT_BY_KEY = new Map<string, string>(
  allDistricts().map((d) => [d.toLowerCase(), d]),
);
const DATASET_DIVISION_BY_KEY = new Map<string, string>(
  allDivision().map((d) => [d.toLowerCase(), d]),
);

/** Resolve any spelling of a district to its DATASET spelling, or undefined
 *  when the name is not a known district/alias (e.g. "Dhaka City"). */
function toDatasetDistrictName(name: string): string | undefined {
  const key = lookupKey(name);
  return (
    DATASET_DISTRICT_BY_KEY.get(key) ?? DISTRICT_ALIAS_TO_DATASET.get(key)
  );
}

/** Resolve any spelling of a division to its DATASET spelling. */
function toDatasetDivisionName(name: string): string | undefined {
  const key = lookupKey(name);
  return (
    DATASET_DIVISION_BY_KEY.get(key) ?? DIVISION_ALIAS_TO_DATASET.get(key)
  );
}

/**
 * Normalise a district name to the OFFICIAL 2018 SPELLING for storage.
 * Accepts the dataset spelling, the 2018 spelling, and every alias the
 * package documents (Chittagong, Coxs Bazar, Jhalakathi, Netrakona,
 * Jaipurhat, …), case-insensitively. Unknown input is returned trimmed
 * and unchanged so callers can detect it via `isValidDistrict`.
 *
 *   normalizeDistrictName("Barisal")   -> "Barishal"
 *   normalizeDistrictName("barisal")   -> "Barishal"
 *   normalizeDistrictName("Chittagong")-> "Chattogram"
 *   normalizeDistrictName("Dhaka City")-> "Dhaka City" (not a district)
 */
export function normalizeDistrictName(name: string): string {
  const dataset = toDatasetDistrictName(name);
  if (!dataset) return cleanName(name);
  return DATASET_TO_MODERN_DISTRICT[dataset] ?? dataset;
}

/**
 * Normalise a division name to the OFFICIAL 2018 SPELLING for storage.
 *   normalizeDivisionName("Barisal")    -> "Barishal"
 *   normalizeDivisionName("Chittagong") -> "Chattogram"
 */
export function normalizeDivisionName(name: string): string {
  const dataset = toDatasetDivisionName(name);
  if (!dataset) return cleanName(name);
  return DATASET_TO_MODERN_DIVISION[dataset] ?? dataset;
}

/**
 * Convert a stored (2018-spelled) upazila name back to the dataset spelling
 * for package calls. Only the district-name prefix is affected:
 * "Bogura Sadar" -> "Bogra Sadar". Names without such a prefix pass through.
 */
function toDatasetUpazilaName(name: string): string {
  const cleaned = cleanName(name);
  for (const [modern, dataset] of Object.entries(MODERN_TO_DATASET_DISTRICT)) {
    const re = new RegExp(`^${modern}\\s+`, "i");
    if (re.test(cleaned)) return cleaned.replace(re, `${dataset} `);
  }
  return cleaned;
}

/**
 * Convert a dataset-spelled upazila name to the 2018 spelling for display
 * and storage: "Bogra Sadar" -> "Bogura Sadar".
 */
export function normalizeUpazilaName(name: string): string {
  const cleaned = cleanName(name);
  for (const [dataset, modern] of Object.entries(DATASET_TO_MODERN_DISTRICT)) {
    const re = new RegExp(`^${dataset}\\s+`, "i");
    if (re.test(cleaned)) return cleaned.replace(re, `${modern} `);
  }
  return cleaned;
}

/* ------------------------------------------------------------------ */
/* Cascading lookups — all values returned in 2018 spelling            */
/* ------------------------------------------------------------------ */

/** All 8 divisions, English + Bengali, in dataset order. */
export function getDivisions(): BdName[] {
  const en = allDivision();
  const bn = allDivisionBn();
  return en.map((name, i) => ({
    en: DATASET_TO_MODERN_DIVISION[name] ?? name,
    bn: bn[i] ?? "",
  }));
}

/**
 * Districts of a division (either spelling accepted). Returns [] for an
 * unknown division. English names are the 2018 spellings.
 */
export function getDistricts(divisionEn: string): BdName[] {
  const dataset = toDatasetDivisionName(divisionEn);
  if (!dataset || !isValidDivision(dataset)) return [];
  const en = districtsOf(dataset);
  const bn = districtsOfBn(dataset);
  return en.map((name, i) => ({
    en: DATASET_TO_MODERN_DISTRICT[name] ?? name,
    bn: bn[i] ?? "",
  }));
}

/**
 * Upazilas AND metropolitan thanas of a district (either spelling
 * accepted), each WITH its district + division context — never a bare
 * name. Upazilas first (dataset order), then thanas (dataset order).
 * Thanas are the 29 metropolitan police-station areas (e.g. Mirpur,
 * Gulshan in Dhaka; Kotwali in Dhaka and Chattogram).
 */
export function getUpazilas(districtEn: string): BdUpazila[] {
  const dataset = toDatasetDistrictName(districtEn);
  if (!dataset || !isValidDistrict(dataset)) return [];
  const division = normalizeDivisionName(
    getDivisionOfDistrict(dataset) ?? "",
  );
  const district = normalizeDistrictName(dataset);
  const upazilas: BdUpazila[] = upazilasOf(dataset).map((u) => ({
    en: normalizeUpazilaName(u.upazila),
    bn: u.upazilaBn ?? "",
    type: "upazila",
    district,
    division,
  }));
  const thanas: BdUpazila[] = thanasOf(dataset).map((t) => ({
    en: normalizeUpazilaName(t.thana),
    bn: t.thanaBn ?? "",
    type: "thana",
    district,
    division,
  }));
  return [...upazilas, ...thanas];
}

/* ------------------------------------------------------------------ */
/* Validation / zone helpers                                           */
/* ------------------------------------------------------------------ */

/**
 * True only for Dhaka DISTRICT (canonical name "Dhaka"). "Dhaka City" is
 * NOT a district name and returns false — the demo page's old
 * `district === "Dhaka City"` check must never be copied here.
 * Used by the checkout to derive the delivery zone (M4): Dhaka district
 * -> Inside Dhaka, any other district -> Outside Dhaka.
 */
export function isDhakaDistrict(districtEn: string): boolean {
  return normalizeDistrictName(districtEn) === "Dhaka";
}

/**
 * True only if division -> district -> upazila/thana is a valid
 * parent→child chain in the dataset. Every level is checked against its
 * parent, so a district from one division under another division, or an
 * upazila from another district, is rejected. All three spellings are
 * normalised first, so legacy (pre-2018) stored values validate too.
 */
export function isValidAddressSelection(
  division: string,
  district: string,
  upazila: string,
): boolean {
  if (!cleanName(division) || !cleanName(district) || !cleanName(upazila)) {
    return false;
  }
  const datasetDivision = toDatasetDivisionName(division);
  const datasetDistrict = toDatasetDistrictName(district);
  if (!datasetDivision || !isValidDivision(datasetDivision)) return false;
  if (!datasetDistrict || !isValidDistrict(datasetDistrict)) return false;
  // District must belong to the given division.
  if (
    normalizeDivisionName(getDivisionOfDistrict(datasetDistrict) ?? "") !==
    normalizeDivisionName(datasetDivision)
  ) {
    return false;
  }
  // Upazila/thana must belong to the given district (district context is
  // mandatory — a bare name shared by several districts cannot validate).
  const datasetUpazila = toDatasetUpazilaName(upazila);
  return (
    isUpazila(datasetUpazila, datasetDistrict) ||
    isThana(datasetUpazila, datasetDistrict)
  );
}

/**
 * All districts that contain an upazila with this name (2018 spellings).
 * For the 10 shared names this returns 2–4 districts — the reason an
 * upazila must always be stored/validated together with its district.
 * Returns [] for an unknown name.
 */
export function findUpazilaDistricts(upazilaEn: string): string[] {
  const datasetUpazila = toDatasetUpazilaName(upazilaEn);
  const seen = new Set<string>();
  for (const u of findUpazilas(datasetUpazila)) {
    seen.add(normalizeDistrictName(u.district));
  }
  return [...seen];
}
