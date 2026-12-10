"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize: Overview panel.
 * Route: app/dashboard/customize/components/OverviewPanel.tsx
 *
 * The first screen of the Advanced Store Builder: design status, a
 * snapshot of the store, and the design version history. Real data
 * only — nothing is invented (store visits have no tracking yet, so
 * the panel says so instead of showing a number).
 */

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  History,
  LayoutGrid,
  Package,
  Palette,
  RotateCcw,
  ShoppingBag,
} from "lucide-react";
import { useDashboard } from "../../_lib/data";
import { BtnOutline, BtnPrimary, Card } from "../../_lib/ui";
import { THEME_PRESETS } from "../../_lib/types";

/** Short date + time, e.g. "10 Dec 2026, 6:32 PM". */
function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return t.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function OverviewPanel({
  onNavigate,
}: {
  onNavigate: (sectionId: string) => void;
}) {
  const d = useDashboard();
  const c = d.customize;
  const s = c.settings;
  const [copied, setCopied] = useState(false);

  /* Version history loads once when the panel mounts. */
  useEffect(() => {
    void c.loadVersions();
    // Only on mount — loadVersions is stable enough to run once here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const themeName =
    s.themeId === "custom"
      ? "Custom colours"
      : THEME_PRESETS.find((t) => t.id === s.themeId)?.name ?? s.themeId;

  const draftStatus = c.dirty
    ? "Unsaved changes"
    : c.draftSavedAt
      ? `Draft saved ${fmtTime(c.draftSavedAt)} — not published yet`
      : "No unsaved changes";
  const publishedStatus = c.publishedAt
    ? `Last published ${fmtTime(c.publishedAt)}`
    : "Never published";

  /* Test orders are simulations, never real sales — they don't count. */
  const realOrderCount = d.orders.filter((o) => !o.is_test).length;

  const versions = [...c.versions].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  async function copyStoreUrl() {
    try {
      await navigator.clipboard.writeText(d.storeUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (e.g. insecure context) — the URL is
      // still shown in full and selectable.
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* (a) Design status */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <Palette size={17} />
          </span>
          Design status
        </p>
        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Theme in use</dt>
            <dd className="font-extrabold text-gray-900">{themeName}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Draft</dt>
            <dd className={`font-extrabold ${c.dirty ? "text-amber-600" : "text-gray-900"}`}>
              {draftStatus}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Published</dt>
            <dd className="font-extrabold text-gray-900">{publishedStatus}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <BtnPrimary onClick={() => onNavigate("themes")} className="!px-4 !py-2 !text-[13px]">
            <Palette size={14} /> Edit Themes
          </BtnPrimary>
          <BtnOutline onClick={() => onNavigate("homepage")} className="!px-4 !py-2 !text-[13px]">
            <LayoutGrid size={14} /> Edit Homepage
          </BtnOutline>
          <a
            href={d.storeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-bold text-gray-700 transition hover:border-[#F85606] hover:text-[#F85606]"
          >
            <ExternalLink size={14} /> View live store
          </a>
        </div>
      </Card>

      {/* (b) Store snapshot */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <Globe size={17} />
          </span>
          Your store
        </p>
        <div className="mt-3 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] font-bold text-gray-700">
            {d.storeUrl}
          </p>
          <BtnOutline onClick={() => void copyStoreUrl()} className="!px-3 !py-2 !text-[12px]">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : "Copy"}
          </BtnOutline>
        </div>
        <dl className="mt-3 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 font-bold text-gray-500">
              <Package size={14} /> Products
            </dt>
            <dd className="font-extrabold text-gray-900">{d.products.length}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 font-bold text-gray-500">
              <ShoppingBag size={14} /> Orders
            </dt>
            <dd className="font-extrabold text-gray-900">{realOrderCount}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="font-bold text-gray-500">Store visits</dt>
            <dd className="text-right font-bold text-gray-500">
              Store visits are not tracked yet — visit counts will appear
              here once tracking is enabled.
            </dd>
          </div>
        </dl>
      </Card>

      {/* (c) Version history */}
      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
          <span className="text-[#F85606]">
            <History size={17} />
          </span>
          Version history
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
          Every publish saves a version. Restoring one puts it back in
          your draft — it never goes live until you publish again.
        </p>
        {c.versionsBusy ? (
          <p className="mt-3 text-[13px] font-bold text-gray-500">Loading versions…</p>
        ) : c.versionsMsg ? (
          <p className="mt-3 text-[13px] font-bold text-red-600">{c.versionsMsg}</p>
        ) : versions.length === 0 ? (
          <p className="mt-3 text-[13px] leading-relaxed text-gray-500">
            No published versions yet — publish your design to create the
            first version.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {versions.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-extrabold text-gray-900">
                    Version {v.version_no}
                    {v.label ? ` — ${v.label}` : ""}
                  </p>
                  <p className="text-[11px] text-gray-500">{fmtTime(v.created_at)}</p>
                </div>
                <BtnOutline
                  onClick={() => {
                    if (
                      window.confirm(
                        `Restore version ${v.version_no} to your draft? Your current draft will be replaced, and nothing goes live until you publish.`
                      )
                    ) {
                      c.restoreVersion(v);
                    }
                  }}
                  className="!px-3 !py-1.5 !text-[12px]"
                >
                  <RotateCcw size={13} /> Restore to draft
                </BtnOutline>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
