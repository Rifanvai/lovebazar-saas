"use client";

import { useMemo } from "react";
import {
  getDivisions,
  getDistricts,
  getUpazilas,
  normalizeDistrictName,
  normalizeDivisionName,
  normalizeUpazilaName,
  type BdAddressValue,
} from "@/lib/bd-address";

export type { BdAddressValue };

export interface BangladeshAddressSelectsProps {
  /** Current selection. Values are the official 2018 spellings
   *  (Barishal, Bogura, Cumilla, Jashore, Chattogram). Legacy pre-2018
   *  spellings are normalised on read, so old stored values still render. */
  value: BdAddressValue;
  /** Called with the next value. Selecting a Division resets District +
   *  Upazila; selecting a District resets Upazila. */
  onChange: (next: BdAddressValue) => void;
  /** When true the selects are required (shows no "(optional)" marker). */
  required?: boolean;
  disabled?: boolean;
  errors?: {
    division?: string;
    district?: string;
    upazila?: string;
  };
  /** Prefix for the select ids (defaults to "bd-address"). Change it if
   *  two instances ever share a page. */
  idPrefix?: string;
}

const SELECT_CLASS =
  "mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-[#F85606] focus:ring-2 focus:ring-orange-100 disabled:bg-gray-50 disabled:text-gray-400";

const LABEL_CLASS = "text-sm font-bold text-gray-800";

const ERROR_CLASS = "mt-1 text-xs font-semibold text-red-600";

/**
 * Cascading Division -> District -> Upazila / Thana selects for the
 * checkout form (M1). Standalone: it holds no form state of its own, it
 * only renders `value` and reports `onChange`. M2 wires it into the
 * product-page order form.
 *
 * - Native <select> elements (full-width, comfortable touch targets).
 * - District is disabled until a Division is chosen; Upazila / Thana is
 *   disabled until a District is chosen.
 * - Labels are English (matching the existing form); each option shows
 *   the Bengali name alongside, e.g. "Dhaka (ঢাকা)".
 * - Thana entries (metropolitan police-station areas, e.g. Mirpur) are
 *   listed after the upazilas of the district and marked "(Thana)".
 */
export default function BangladeshAddressSelects({
  value,
  onChange,
  required = false,
  disabled = false,
  errors,
  idPrefix = "bd-address",
}: BangladeshAddressSelectsProps) {
  // Normalise on read so legacy pre-2018 stored values ("Barisal",
  // "Bogra Sadar") still match an option. onChange always emits the
  // normalised 2018 spellings.
  const division = normalizeDivisionName(value.division);
  const district = normalizeDistrictName(value.district);
  const upazila = normalizeUpazilaName(value.upazila);

  const divisions = useMemo(() => getDivisions(), []);
  const districts = useMemo(
    () => (division ? getDistricts(division) : []),
    [division],
  );
  const upazilas = useMemo(
    () => (district ? getUpazilas(district) : []),
    [district],
  );

  const optionalMark = required ? null : (
    <span className="font-normal text-gray-500"> (optional)</span>
  );

  return (
    <div className="space-y-4">
      {/* Division */}
      <div>
        <label htmlFor={`${idPrefix}-division`} className={LABEL_CLASS}>
          Division{optionalMark}
        </label>
        <select
          id={`${idPrefix}-division`}
          value={division}
          disabled={disabled}
          onChange={(e) =>
            onChange({ division: e.target.value, district: "", upazila: "" })
          }
          className={SELECT_CLASS}
        >
          <option value="">Select division</option>
          {divisions.map((d) => (
            <option key={d.en} value={d.en}>
              {d.en}
              {d.bn ? ` (${d.bn})` : ""}
            </option>
          ))}
        </select>
        {errors?.division && <p className={ERROR_CLASS}>{errors.division}</p>}
      </div>

      {/* District */}
      <div>
        <label htmlFor={`${idPrefix}-district`} className={LABEL_CLASS}>
          District{optionalMark}
        </label>
        <select
          id={`${idPrefix}-district`}
          value={district}
          disabled={disabled || !division}
          onChange={(e) =>
            onChange({ division, district: e.target.value, upazila: "" })
          }
          className={SELECT_CLASS}
        >
          <option value="">Select district</option>
          {districts.map((d) => (
            <option key={d.en} value={d.en}>
              {d.en}
              {d.bn ? ` (${d.bn})` : ""}
            </option>
          ))}
        </select>
        {errors?.district && <p className={ERROR_CLASS}>{errors.district}</p>}
        {!division && !disabled && (
          <p className="mt-1 text-xs text-gray-500">
            Select a division first.
          </p>
        )}
      </div>

      {/* Upazila / Thana */}
      <div>
        <label htmlFor={`${idPrefix}-upazila`} className={LABEL_CLASS}>
          Upazila / Thana{optionalMark}
        </label>
        <select
          id={`${idPrefix}-upazila`}
          value={upazila}
          disabled={disabled || !district}
          onChange={(e) =>
            onChange({ division, district, upazila: e.target.value })
          }
          className={SELECT_CLASS}
        >
          <option value="">Select upazila / thana</option>
          {upazilas.map((u) => (
            <option key={`${u.type}:${u.en}`} value={u.en}>
              {u.en}
              {u.bn ? ` (${u.bn})` : ""}
              {u.type === "thana" ? " — Thana" : ""}
            </option>
          ))}
        </select>
        {errors?.upazila && <p className={ERROR_CLASS}>{errors.upazila}</p>}
        {!district && !disabled && (
          <p className="mt-1 text-xs text-gray-500">
            Select a district first.
          </p>
        )}
      </div>
    </div>
  );
}
