"use client";
import { CardSkeleton } from "@/components/skeleton";

/**
 * Love Bazar Seller Dashboard — Product Landing Page Editor (Module 5).
 * Route: app/dashboard/landing-pages/[id]
 *
 * Edits ONE landing page design: template, sections (order / titles /
 * per-section settings), SEO and version history, with a live preview of
 * the REAL product. The working copy lives in local state only — the
 * provider's pages list is the persisted copy. Drafts auto-save 2,500 ms
 * after the last edit; Publish snapshots a version first (provider) and
 * only publishLpPage writes sections_published. Discard goes back to the
 * last published design (or the defaults when never published).
 *
 * Patterns mirrored from the former Store Customize page (removed in M5):
 * publish bar, auto-save ref pattern, beforeunload warning, draft vs
 * published badge, device switcher (Mobile 390 / Tablet 768 / Desktop).
 * Hooks are all called before any early return (layout crash rule).
 *
 * No fake data, no WhatsApp, Lucide icons only.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Eye,
  LayoutTemplate,
  Monitor,
  Save,
  Smartphone,
  Tablet,
  Undo2,
  Upload,
} from "lucide-react";
import LpSections from "@/lib/lp-sections";
import { useDashboard } from "../../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  SetupNote,
} from "../../_lib/ui";
import {
  getLpTemplate,
  parseLpSections,
  type LpPage,
  type LpSectionItem,
  type LpVersion,
} from "../../_lib/types";
import {
  LpSectionsPanel,
  LpSeoPanel,
  LpTemplatePicker,
  LpVersionsPanel,
} from "../components/LpSectionEditor";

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

type PreviewDevice = "mobile" | "tablet" | "desktop";

export default function LpEditorPage() {
  const d = useDashboard();
  const lp = d.landingPages;
  const params = useParams();
  const id = String(params.id ?? "");

  const page = useMemo(
    () => lp.pages.find((p) => p.id === id),
    [lp.pages, id]
  );
  const product = useMemo(
    () => (page ? d.products.find((p) => p.id === page.product_id) : undefined),
    [d.products, page]
  );

  /* ---- Working copy (local state, NOT in the provider) ---- */
  const [sections, setSections] = useState<LpSectionItem[]>([]);
  const [publishedSections, setPublishedSections] = useState<LpSectionItem[]>([]);
  const [templateId, setTemplateId] = useState("premium-sales");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [ogImage, setOgImage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(null);
  const [versions, setVersions] = useState<LpVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [showPublish, setShowPublish] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("mobile");

  /* Load the working copy once per page id — never while editing, so a
   * provider refresh (e.g. after auto-save) cannot clobber unsaved edits. */
  const loadedIdRef = useRef<string | null>(null);
  function loadWorkingCopy(p: LpPage) {
    setSections(parseLpSections(p.sections_draft));
    setPublishedSections(parseLpSections(p.sections_published));
    setTemplateId(p.template);
    setSeoTitle(p.seo_title ?? "");
    setSeoDescription(p.seo_description ?? "");
    setOgImage(p.og_image ?? "");
    setDirty(false);
    setSaveMsg(null);
  }
  useEffect(() => {
    if (page && loadedIdRef.current !== page.id) {
      loadedIdRef.current = page.id;
      loadWorkingCopy(page);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  /* ---- Working-copy setters (every edit marks dirty) ---- */
  function onSectionsChange(next: LpSectionItem[]) {
    setSections(next);
    setDirty(true);
    setSaveMsg(null);
  }
  function onSeoChange(patch: { seo_title?: string; seo_description?: string; og_image?: string }) {
    if (patch.seo_title !== undefined) setSeoTitle(patch.seo_title);
    if (patch.seo_description !== undefined) setSeoDescription(patch.seo_description);
    if (patch.og_image !== undefined) setOgImage(patch.og_image);
    setDirty(true);
    setSaveMsg(null);
  }

  /* ---- Save draft (writes ONLY the draft columns; never
   * sections_published — only publishLpPage writes that) ---- */
  async function saveDraft(): Promise<boolean> {
    if (!page) return false;
    setBusy(true);
    setSaveMsg(null);
    const ok = await lp.updateLpPage(page.id, {
      sections_draft: sections,
      template: templateId,
      seo_title: seoTitle,
      seo_description: seoDescription,
      og_image: ogImage,
    });
    setBusy(false);
    if (ok) {
      setDirty(false);
      setSaveMsg("Draft saved");
    }
    return ok;
  }

  /* ---- Auto-save draft: 2500ms after the design becomes dirty ----
   * Refs keep the effect from closing over stale values — the timer
   * only fires when the design is STILL dirty and not already saving.
   */
  const saveDraftRef = useRef(saveDraft);
  saveDraftRef.current = saveDraft;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => {
      if (dirtyRef.current && !busyRef.current) {
        void saveDraftRef.current();
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [dirty]);

  /* ---- Unsaved-changes warning (only while there are edits) ---- */
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  /* ---- Version history: load on mount + after publish ---- */
  async function reloadVersions() {
    if (!page) return;
    setVersionsLoading(true);
    const list = await lp.loadLpVersions(page.id);
    setVersions(list);
    setVersionsLoading(false);
  }
  const reloadVersionsRef = useRef(reloadVersions);
  reloadVersionsRef.current = reloadVersions;
  useEffect(() => {
    if (!page) return;
    void reloadVersionsRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.id]);

  /* ---- Publish / Discard / Template / Restore ---- */
  async function handlePublish() {
    if (!page) return;
    setShowPublish(false);
    // Publish the working copy, not a stale saved draft: save first.
    if (dirty) {
      const ok = await saveDraft();
      if (!ok) return;
    }
    setBusy(true);
    const ok = await lp.publishLpPage(page.id);
    setBusy(false);
    if (ok) {
      // The provider snapshots a version, then writes
      // sections_published = the draft we just saved.
      setPublishedSections(sections);
      setDirty(false);
      setLastPublishedAt(new Date().toISOString());
      void reloadVersions();
    }
  }

  async function handleDiscard() {
    if (!page) return;
    setShowDiscard(false);
    setBusy(true);
    await lp.discardLpDraft(page.id);
    // discardLpDraft only resets sections_draft in the provider — the
    // working copy resets from the last published design (or the
    // defaults when this page was never published). SEO fields are
    // untouched by discard, so they reload from the saved row.
    const hasPublishedDesign = publishedSections.some((s) => s.enabled);
    const resetSections = hasPublishedDesign
      ? publishedSections
      : parseLpSections(undefined);
    setSections(JSON.parse(JSON.stringify(resetSections)) as LpSectionItem[]);
    setSeoTitle(page.seo_title ?? "");
    setSeoDescription(page.seo_description ?? "");
    setOgImage(page.og_image ?? "");
    setDirty(false);
    setSaveMsg(null);
    setBusy(false);
  }

  async function applyTemplate(tid: string) {
    // Draft-local: changing the template only updates the working copy.
    // It is saved with Save Draft and goes live only with Publish —
    // applying a template must never change the live page by itself.
    setTemplateId(tid);
    setDirty(true);
  }

  async function handleRestore(v: LpVersion) {
    if (!page) return;
    setRestoringId(v.id);
    // restoreLpVersion writes the version into sections_draft and
    // toasts "Version restored to draft — publish to make it live".
    await lp.restoreLpVersion(page.id, v);
    setSections(JSON.parse(JSON.stringify(parseLpSections(v.sections))) as LpSectionItem[]);
    setDirty(true);
    setSaveMsg(null);
    setRestoringId(null);
  }

  /* ---- Derived display values ---- */
  const publicUrl = product ? `${d.storeUrl}/${product.slug}/landing` : "";
  const template = getLpTemplate(templateId);
  const isDraftPreview =
    dirty ||
    JSON.stringify(sections) !== JSON.stringify(publishedSections);
  const statusText = dirty
    ? "Unsaved changes — auto-saving draft…"
    : page?.status === "published"
      ? "No unsaved changes"
      : "Draft saved — not published yet";
  const publishedAt = lastPublishedAt ?? (page?.status === "published" ? page.updated_at : null);
  const publishedText = publishedAt
    ? `Last published ${fmtTime(publishedAt)}`
    : "Never published";
  const previewWidthCls =
    previewDevice === "mobile"
      ? "max-w-[390px]"
      : previewDevice === "tablet"
        ? "max-w-[768px]"
        : "max-w-full";

  /* ---- Early returns (after ALL hooks) ---- */
  if (lp.loading && !page) {
    return (
      <div className="space-y-4 px-3 sm:px-0">
        <PageHeader title="Edit Landing Page" />
        <div className="grid gap-4 lg:grid-cols-2">
          <CardSkeleton className="min-h-[320px]" />
          <CardSkeleton className="min-h-[320px]" />
        </div>
      </div>
    );
  }

  if (lp.error) {
    return (
      <div className="space-y-4 px-3 sm:px-0">
        <PageHeader
          title="Edit Landing Page"
          subtitle="Your landing page design could not be loaded."
        />
        <SetupNote>
          Run migration 0013 in Supabase SQL Editor, then refresh.
        </SetupNote>
        <Link
          href="/dashboard/landing-pages"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#F85606]"
        >
          <ArrowLeft size={15} /> Back to Product Landing Pages
        </Link>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="space-y-4 px-3 sm:px-0">
        <PageHeader
          title="Edit Landing Page"
          subtitle="This landing page could not be opened."
        />
        <EmptyState
          icon={<LayoutTemplate size={26} />}
          title="Landing page not found"
          body="Landing page not found — it may have been deleted."
          action={
            <Link href="/dashboard/landing-pages">
              <BtnPrimary>Back to Product Landing Pages</BtnPrimary>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Edit Landing Page"
        subtitle={
          product
            ? `Designing the landing page for “${product.title}”. Your edits auto-save as a draft — nothing goes live until you publish.`
            : "Designing this landing page. Your edits auto-save as a draft — nothing goes live until you publish."
        }
        actions={
          <Link
            href="/dashboard/landing-pages"
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-bold text-gray-700 transition hover:border-[#F85606] hover:text-[#F85606]"
          >
            <ArrowLeft size={14} /> All landing pages
          </Link>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* Left column: publish bar + builder panels */}
        <div className="min-w-0 space-y-4">
          {/* Publish bar */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  page.status === "published"
                    ? "bg-emerald-50 text-[#008B74]"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {page.status === "published" ? "PUBLISHED" : "DRAFT"}
              </span>
              <span className="text-[12px] font-bold text-gray-500">
                Template: {template.name}
              </span>
              {product && (
                <span className="truncate text-[12px] font-bold text-gray-500">
                  Product: {product.title}
                </span>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <BtnPrimary
                onClick={() => void saveDraft()}
                disabled={busy || !dirty}
                className="flex-1 !px-4 !py-2.5 !text-[13px]"
              >
                <Save size={15} />
                {busy ? "Saving…" : "Save Draft"}
              </BtnPrimary>
              <BtnPrimary
                onClick={() => setShowPublish(true)}
                disabled={busy}
                className="flex-1 !px-4 !py-2.5 !text-[13px]"
              >
                <Upload size={15} />
                {busy ? "Publishing…" : "Publish Changes"}
              </BtnPrimary>
              <BtnOutline
                onClick={() => setShowDiscard(true)}
                disabled={busy || (!dirty && !saveMsg)}
                className="!px-4 !py-2.5 !text-[13px]"
              >
                <Undo2 size={14} /> Discard Changes
              </BtnOutline>
            </div>
            <p
              className={`mt-2.5 text-[12.5px] font-bold ${
                dirty ? "text-amber-600" : "text-gray-500"
              }`}
            >
              {statusText} • {publishedText}
            </p>
            {saveMsg && !dirty && (
              <p className="mt-1 text-[12.5px] font-bold text-[#008B74]">{saveMsg}</p>
            )}
          </Card>

          {/* Builder panels */}
          <LpTemplatePicker
            currentId={templateId}
            onApply={(tid) => void applyTemplate(tid)}
          />
          <LpSectionsPanel
            sections={sections}
            onChange={onSectionsChange}
            vendorId={d.vendor?.id}
          />
          <LpSeoPanel
            seoTitle={seoTitle}
            seoDescription={seoDescription}
            ogImage={ogImage}
            vendorId={d.vendor?.id}
            publicUrl={publicUrl}
            onChange={onSeoChange}
          />
          <LpVersionsPanel
            versions={versions}
            loading={versionsLoading}
            onRestore={(v) => void handleRestore(v)}
            restoringId={restoringId}
          />
        </div>

        {/* Right column: live preview — sticky on desktop, below the panels on mobile */}
        <div className="xl:sticky xl:top-[76px]">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
                <Eye size={17} className="text-[#F85606]" /> Live Preview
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
                  onClick={() => setPreviewDevice("tablet")}
                  className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${
                    previewDevice === "tablet" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"
                  }`}
                >
                  <Tablet size={13} /> Tablet 768px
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

            <p
              className={`mt-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                isDraftPreview ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-[#008B74]"
              }`}
            >
              {isDraftPreview ? "Draft preview — not published yet" : "Published design"}
            </p>
            <p className="mt-2 text-[12px] text-gray-500">
              Preview — this is your working copy, so every edit shows here
              instantly. Customers only see the published design.
            </p>

            <div
              className={`mx-auto mt-3 overflow-hidden shadow-md ${previewWidthCls}`}
              style={{ border: "1px solid #EAEAEA", borderRadius: "12px" }}
            >
              {!product ? (
                <div className="p-6 text-center">
                  <p className="text-[14px] font-extrabold text-gray-900">
                    Product not found
                  </p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
                    The product for this landing page is no longer available,
                    so there is nothing to preview. The design is kept and
                    can still be edited.
                  </p>
                </div>
              ) : (
                <LpSections
                  product={product}
                  sections={sections}
                  template={template}
                  vendor={{
                    store_name: d.vendor?.store_name ?? "",
                    store_slug: d.vendor?.store_slug ?? "",
                  }}
                  reviews={[]}
                  related={[]}
                  mode="preview"
                />
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Publish confirm modal */}
      {showPublish && (
        <Modal
          title="Publish this landing page?"
          subtitle="Customers will see this design on the product page right away. A version of it is saved first, so you can restore it later."
          onClose={() => setShowPublish(false)}
        >
          <div className="flex flex-wrap justify-end gap-2">
            <BtnOutline onClick={() => setShowPublish(false)}>Cancel</BtnOutline>
            <BtnPrimary onClick={() => void handlePublish()} disabled={busy}>
              <Upload size={15} /> Publish
            </BtnPrimary>
          </div>
        </Modal>
      )}

      {/* Discard confirm modal */}
      {showDiscard && (
        <Modal
          title="Discard your draft changes?"
          subtitle="Your draft goes back to the last published design (or the default sections if this page was never published). Your unsaved changes will be lost."
          onClose={() => setShowDiscard(false)}
        >
          <div className="flex flex-wrap justify-end gap-2">
            <BtnOutline onClick={() => setShowDiscard(false)}>Cancel</BtnOutline>
            <BtnPrimary onClick={() => void handleDiscard()} disabled={busy}>
              <Undo2 size={15} /> Discard Changes
            </BtnPrimary>
          </div>
        </Modal>
      )}
    </div>
  );
}
