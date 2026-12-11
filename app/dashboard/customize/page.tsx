"use client";

/**
 * Love Bazar Seller Dashboard — Store Customize (Advanced Store Builder shell)
 * Route: app/dashboard/customize/page.tsx
 *
 * Design your store like the big platforms — no coding needed. The shell
 * owns the 14-section navigation, the publish bar (Save Draft / Publish /
 * Discard / Reset), auto-save, and the unsaved-changes warning. Each
 * section's editing UI lives in its own panel component; edits live in
 * the dashboard provider (d.customize), so switching sections never
 * loses them. The live preview (LivePreview) always shows the DRAFT
 * design.
 *
 * NOTE: ThemesPanel, BrandPanel, HomepageBuilder and the Phase2Panels
 * (HeaderPanel, ProductPagePanel, CollectionPanel, CartPanel, FooterPanel,
 * CustomPagesPanel, PopupPanel, SeoPanel, DomainPanel, AdvancedPanel)
 * are written by other agents against the contracts imported below —
 * they are expected to land alongside this shell.
 */

import { useEffect, useRef, useState } from "react";
import {
  ExternalLink,
  FileText,
  Globe,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  Megaphone,
  Package,
  Palette,
  PanelBottom,
  PanelTop,
  Layers,
  RotateCcw,
  Redo2,
  Save,
  Settings,
  ShoppingCart,
  Store,
  Undo2,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import { BtnOutline, BtnPrimary, Card, PageHeader } from "../_lib/ui";
import { DEFAULT_STORE_SETTINGS, THEME_PRESETS } from "../_lib/types";
import OverviewPanel from "./components/OverviewPanel";
import LivePreview from "./components/LivePreview";
import { ThemesPanel } from "./components/ThemesPanel";
import { BrandPanel } from "./components/BrandPanel";
import HomepageBuilder from "./components/HomepageBuilder";
import {
  AdvancedPanel,
  CartPanel,
  CollectionPanel,
  CustomPagesPanel,
  DomainPanel,
  FooterPanel,
  HeaderPanel,
  PopupPanel,
  ProductPagePanel,
  SeoPanel,
} from "./components/Phase2Panels";

/* ------------------------------------------------------------------ */
/* Navigation                                                          */
/* ------------------------------------------------------------------ */

type NavItem = { id: string; label: string; icon: React.ReactNode };
type NavGroup = { label: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Build",
    items: [
      { id: "overview", label: "Overview", icon: <LayoutDashboard size={15} /> },
      { id: "themes", label: "Themes & Templates", icon: <Palette size={15} /> },
      { id: "brand", label: "Brand Identity", icon: <Store size={15} /> },
      { id: "homepage", label: "Homepage Builder", icon: <LayoutGrid size={15} /> },
    ],
  },
  {
    label: "Storefront",
    items: [
      { id: "header", label: "Header & Navigation", icon: <PanelTop size={15} /> },
      { id: "product", label: "Product Page Design", icon: <Package size={15} /> },
      { id: "collection", label: "Collection & Category Pages", icon: <Layers size={15} /> },
      { id: "cart", label: "Cart Page Design", icon: <ShoppingCart size={15} /> },
      { id: "footer", label: "Footer Builder", icon: <PanelBottom size={15} /> },
      { id: "pages", label: "Custom Pages", icon: <FileText size={15} /> },
    ],
  },
  {
    label: "Grow",
    items: [
      { id: "popup", label: "Popup & Announcement", icon: <Megaphone size={15} /> },
      { id: "seo", label: "SEO & Social Settings", icon: <Globe size={15} /> },
      { id: "domain", label: "Custom Domain", icon: <Link2 size={15} /> },
      { id: "advanced", label: "Advanced Settings", icon: <Settings size={15} /> },
    ],
  },
];

function NavButton({
  item,
  active,
  onSelect,
}: {
  item: NavItem;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-bold transition ${
        active
          ? "bg-[#F85606] text-white shadow-sm"
          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      }`}
    >
      <span className={active ? "text-white" : "text-[#F85606]"}>{item.icon}</span>
      {item.label}
    </button>
  );
}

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

export default function CustomizePage() {
  const d = useDashboard();
  const c = d.customize;
  const s = c.settings;
  const [activeSection, setActiveSection] = useState("overview");

  /* ---- Auto-save draft: 2500ms after the design becomes dirty ----
   * Refs keep the effect from closing over stale values — the timer
   * only fires when the design is STILL dirty and not already saving.
   */
  const saveDraftRef = useRef(c.saveDraft);
  saveDraftRef.current = c.saveDraft;
  const dirtyRef = useRef(c.dirty);
  dirtyRef.current = c.dirty;
  const busyRef = useRef(c.busy);
  busyRef.current = c.busy;
  useEffect(() => {
    if (!c.dirty) return;
    const timer = window.setTimeout(() => {
      if (dirtyRef.current && !busyRef.current) {
        void saveDraftRef.current();
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [c.dirty]);

  /* ---- Unsaved-changes warning (only while there are edits) ---- */
  useEffect(() => {
    if (!c.dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [c.dirty]);

  /* ---- M10: Undo / Redo shortcuts (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y,
   * Cmd on Mac). Scoped so native undo keeps working while the
   * vendor is typing: the shortcuts are ignored when focus is in
   * an input, textarea, select or any contentEditable element. */
  const undoRef = useRef(c.undo);
  undoRef.current = c.undo;
  const redoRef = useRef(c.redo);
  redoRef.current = c.redo;
  const canUndoRef = useRef(c.canUndo);
  canUndoRef.current = c.canUndo;
  const canRedoRef = useRef(c.canRedo);
  canRedoRef.current = c.canRedo;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (key === "z" && !e.shiftKey) {
        if (!canUndoRef.current) return;
        e.preventDefault();
        undoRef.current();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        if (!canRedoRef.current) return;
        e.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  function resetDesign() {
    if (
      !window.confirm(
        "Reset all customizations to the default theme? Your unsaved changes will be lost."
      )
    ) {
      return;
    }
    const fresh = JSON.parse(JSON.stringify(DEFAULT_STORE_SETTINGS)) as typeof s;
    c.update(fresh);
  }

  function publishDesign() {
    if (!window.confirm("Publish this design to your live store? Customers will see the new design right away.")) {
      return;
    }
    void c.publish();
  }

  function discardDraft() {
    if (
      !window.confirm(
        "Discard your draft changes and go back to the last published design? Your unsaved changes will be lost."
      )
    ) {
      return;
    }
    void c.discardDraft();
  }

  const saveMsg = c.msg;
  const saveMsgIsError = saveMsg?.startsWith("Could") ?? false;

  /* M10: a DB draft loaded from a previous session has no
   * in-memory save time (draftSavedAt is null after refresh) — the
   * draft still exists, so say so without inventing a time.
   * theme_settings_updated_at is the PUBLISH time, never the draft
   * time, so it is never shown as a draft time. */
  const statusText = c.dirty
    ? "Unsaved changes — auto-saving draft…"
    : c.draftSavedAt
      ? `Draft saved ${fmtTime(c.draftSavedAt)} — not published yet`
      : c.hasDbDraft
        ? "Draft saved — not published yet"
        : "No unsaved changes";
  const publishedText = c.publishedAt
    ? `Last published ${fmtTime(c.publishedAt)}`
    : "Never published";

  /* M3: same raw-id reconciliation as OverviewPanel — a DB template
   * whose slug is not in the static preset list must not read as
   * "Custom colours" here either. While dirty, "custom" is real. */
  const themeIdForLabel =
    !c.dirty && s.themeId === "custom" && c.savedThemeId && c.savedThemeId !== "custom"
      ? c.savedThemeId
      : s.themeId;

  const panelProps = { s, update: c.update };
  const themesPanelProps = {
    ...panelProps,
    businessCategory: c.businessCategory,
    savedThemeId: c.savedThemeId,
    dirty: c.dirty,
  };

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Store Customize"
        subtitle="Design your store like the big platforms — pick a theme, arrange your homepage, and preview live before publishing. No coding needed."
        actions={
          <div className="flex flex-col items-end gap-1">
            <a
              href={d.storeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-bold text-gray-700 transition hover:border-[#F85606] hover:text-[#F85606]"
            >
              <ExternalLink size={14} /> View live store (published design)
            </a>
            {/* M8: the link still opens while the store is
              * unpublished, but visitors see "Store not available"
              * until it is published again (Overview → Store
              * visibility). */}
            {!d.customize.isPublished && (
              <p className="max-w-[260px] text-right text-[11px] font-bold leading-snug text-amber-700">
                Your store is unpublished — visitors see “Store not available” until you publish it in the Overview.
              </p>
            )}
          </div>
        }
      />

      {/* Mobile nav: horizontal scrollable chip row */}
      <div className="flex gap-2 overflow-x-auto pb-1 xl:hidden">
        {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveSection(item.id)}
            aria-current={activeSection === item.id ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-[12.5px] font-bold transition ${
              activeSection === item.id
                ? "bg-[#F85606] text-white shadow-sm"
                : "border border-gray-200 bg-white text-gray-600"
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[220px_minmax(0,1fr)_420px]">
        {/* Desktop nav: sticky left sidebar */}
        <nav className="hidden xl:sticky xl:top-[76px] xl:block" aria-label="Store builder sections">
          <div className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="mb-1.5 px-3 text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((item) => (
                    <NavButton
                      key={item.id}
                      item={item}
                      active={activeSection === item.id}
                      onSelect={() => setActiveSection(item.id)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </nav>

        {/* Content column: publish bar + active panel */}
        <div className="min-w-0 space-y-4">
          {/* Publish bar */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">
                FREE
              </span>
              <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold text-[#F85606]">
                NO DESIGNER NEEDED
              </span>
              <span className="text-[12px] font-bold text-gray-500">
                {themeIdForLabel === "custom"
                  ? "Custom colours"
                  : `Theme: ${THEME_PRESETS.find((t) => t.id === themeIdForLabel)?.name ?? themeIdForLabel}`}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {/* M10: Undo / Redo — in-memory draft only. Disabled
                  when their stack is empty; Ctrl+Z / Ctrl+Shift+Z
                  (or Ctrl+Y) work the same, except while typing. */}
              <BtnOutline
                onClick={() => c.undo()}
                disabled={c.busy || !c.canUndo}
                title="Undo last design change (Ctrl+Z)"
                className="!px-4 !py-2.5 !text-[13px]"
              >
                <Undo2 size={14} /> Undo
              </BtnOutline>
              <BtnOutline
                onClick={() => c.redo()}
                disabled={c.busy || !c.canRedo}
                title="Redo last undone change (Ctrl+Shift+Z or Ctrl+Y)"
                className="!px-4 !py-2.5 !text-[13px]"
              >
                <Redo2 size={14} /> Redo
              </BtnOutline>
              <BtnPrimary
                onClick={() => void c.saveDraft()}
                disabled={c.busy || !c.dirty}
                className="flex-1 !px-4 !py-2.5 !text-[13px]"
              >
                <Save size={15} />
                {c.busy ? "Saving…" : "Save Draft"}
              </BtnPrimary>
              <BtnPrimary
                onClick={publishDesign}
                disabled={c.busy}
                className="flex-1 !px-4 !py-2.5 !text-[13px]"
              >
                <Save size={15} />
                {c.busy ? "Publishing…" : "Publish Changes"}
              </BtnPrimary>
              <BtnOutline
                onClick={discardDraft}
                disabled={c.busy || (!c.dirty && !c.draftSavedAt && !c.hasDbDraft)}
                className="!px-4 !py-2.5 !text-[13px]"
              >
                <Undo2 size={14} /> Discard Changes
              </BtnOutline>
              <BtnOutline
                onClick={resetDesign}
                disabled={c.busy}
                className="!px-4 !py-2.5 !text-[13px]"
              >
                <RotateCcw size={14} /> Reset
              </BtnOutline>
            </div>
            <p
              className={`mt-2.5 text-[12.5px] font-bold ${
                c.dirty ? "text-amber-600" : "text-gray-500"
              }`}
            >
              {statusText} • {publishedText}
            </p>
            {saveMsg && (
              <p
                className={`mt-1 text-[12.5px] font-bold ${
                  saveMsgIsError ? "text-red-600" : "text-[#008B74]"
                }`}
              >
                {saveMsg}
              </p>
            )}
          </Card>

          {/* Active panel */}
          {activeSection === "overview" && (
            <OverviewPanel onNavigate={setActiveSection} />
          )}
          {activeSection === "themes" && <ThemesPanel {...themesPanelProps} />}
          {activeSection === "brand" && <BrandPanel {...panelProps} />}
          {activeSection === "homepage" && <HomepageBuilder {...panelProps} />}
          {activeSection === "header" && <HeaderPanel {...panelProps} />}
          {activeSection === "product" && <ProductPagePanel {...panelProps} />}
          {activeSection === "collection" && <CollectionPanel {...panelProps} />}
          {activeSection === "cart" && <CartPanel {...panelProps} />}
          {activeSection === "footer" && <FooterPanel {...panelProps} />}
          {activeSection === "pages" && <CustomPagesPanel {...panelProps} />}
          {activeSection === "popup" && <PopupPanel {...panelProps} />}
          {activeSection === "seo" && <SeoPanel {...panelProps} />}
          {activeSection === "domain" && <DomainPanel {...panelProps} />}
          {activeSection === "advanced" && <AdvancedPanel {...panelProps} />}
        </div>

        {/* Live preview — sticky on desktop, below the panel on mobile */}
        <div className="xl:sticky xl:top-[76px]">
          <LivePreview s={s} />
        </div>
      </div>
    </div>
  );
}
