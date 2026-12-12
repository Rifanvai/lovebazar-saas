/**
 * Love Bazar Seller Dashboard — Product Landing Pages (route:
 * /dashboard/landing-pages, Module 8).
 *
 * Management list for the landing-page designs that customise the
 * existing public product page /{store_slug}/{product_slug}. One
 * primary design per product; extra rows are campaign designs for
 * the same product.
 *
 * REAL DATA ONLY. Every number comes from the provider's real
 * landing-page rows and products; per-page stats come from
 * loadLpStats (landing_page_events + orders) and are loaded only
 * when a row's Stats panel is opened. Zeros mean "no data yet",
 * never fake numbers.
 */
"use client";
import { LinesSkeleton, ListSkeleton } from "@/components/skeleton";

import { Fragment, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  FileText,
  Globe,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useDashboard, type LpStats } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  SetupNote,
  StatCard,
} from "../_lib/ui";
import {
  FALLBACK_IMG,
  getLpTemplate,
  LP_TEMPLATES,
  type LpPage,
  type ProductRow,
} from "../_lib/types";
import { formatBdt, formatDate, minutesSince, timeAgo } from "../_lib/helpers";

/** Effective visibility of a page. "Unpublished" is NOT a stored
 * status — it means the row is published but its product is inactive
 * (or deleted), so the public page 404s and customers never see it. */
type LpVisibility = "published" | "draft" | "unpublished";

function visibilityOf(page: LpPage, product: ProductRow | undefined): LpVisibility {
  if (page.status === "draft") return "draft";
  return product && product.is_active ? "published" : "unpublished";
}

function LpStatusPill({ visibility }: { visibility: LpVisibility }) {
  const map: Record<LpVisibility, { bg: string; fg: string; label: string }> = {
    published: { bg: "#E6F7F3", fg: "#008B74", label: "Published" },
    draft: { bg: "#FFFBEB", fg: "#B45309", label: "Draft" },
    unpublished: { bg: "#F3F4F6", fg: "#4B5563", label: "Unpublished" },
  };
  const s = map[visibility];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {s.label}
    </span>
  );
}

/** Real per-page stats, loaded on first expand. All zeros → the
 * honest "no visits yet" line, never invented numbers. */
function LpStatsPanel({ stats, loading }: { stats: LpStats | undefined; loading: boolean }) {
  if (loading && !stats) {
    return <LinesSkeleton lines={2} />;
  }
  if (!stats) {
    return <p className="text-[12px] text-gray-500">Stats could not be loaded. Try again.</p>;
  }
  const allZero =
    stats.views === 0 &&
    stats.uniqueVisitors === 0 &&
    stats.ctaClicks === 0 &&
    stats.checkouts === 0 &&
    stats.orders === 0;
  if (allZero) {
    return (
      <p className="text-[12px] leading-relaxed text-gray-500">
        No visits yet — stats appear after customers visit the page.
      </p>
    );
  }
  const cells: Array<{ label: string; value: string }> = [
    { label: "Views", value: String(stats.views) },
    { label: "Unique Visitors", value: String(stats.uniqueVisitors) },
    { label: "CTA Clicks", value: String(stats.ctaClicks) },
    { label: "Checkouts Initiated", value: String(stats.checkouts) },
    { label: "Orders", value: String(stats.orders) },
    { label: "Conversion", value: `${stats.conversion}%` },
  ];
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {cells.map((c) => (
        <div key={c.label} className="rounded-xl bg-gray-50 px-2.5 py-2 text-center">
          <p className="text-[14px] font-extrabold leading-none text-gray-900">{c.value}</p>
          <p className="mt-1 text-[10px] font-bold leading-tight text-gray-500">{c.label}</p>
        </div>
      ))}
    </div>
  );
}

export default function LandingPagesPage() {
  const d = useDashboard();
  const lp = d.landingPages;
  const pages = lp.pages;

  /* ---- All hooks above every early return (layout crash rule). ---- */
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [statsById, setStatsById] = useState<Record<string, LpStats>>({});
  const [statsLoading, setStatsLoading] = useState<Record<string, boolean>>({});
  const [templateFor, setTemplateFor] = useState<LpPage | null>(null);
  const [templateChoice, setTemplateChoice] = useState("premium-sales");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const missingRef = useRef<HTMLDivElement>(null);

  /* ---- Derived data (plain computation, no hooks). ---- */
  const productById = new Map<string, ProductRow>(d.products.map((p) => [p.id, p]));
  const productFor = (page: LpPage) => productById.get(page.product_id);
  const publicUrlFor = (product: ProductRow | undefined) =>
    product ? `${d.storeUrl}/${product.slug}/landing` : null;

  /* All four summary counts come from ONE visibility pass over the
   * same list the page renders, so Published + Draft + Unpublished
   * always equals Total Landing Pages (draft was previously counted
   * by raw status while the others used visibility — same today,
   * but free to drift apart). */
  const visibilityCounts = { published: 0, draft: 0, unpublished: 0 };
  for (const p of pages) visibilityCounts[visibilityOf(p, productFor(p))] += 1;
  const publishedCount = visibilityCounts.published;
  const draftCount = visibilityCounts.draft;
  const unpublishedCount = visibilityCounts.unpublished;

  /* Products with no PRIMARY landing page — campaign-only products
     still appear here, because they have no primary design yet. */
  const productsWithoutPage = d.products.filter(
    (p) => !pages.some((lpPage) => lpPage.product_id === p.id && lpPage.is_primary)
  );

  /* ---- Handlers. ---- */
  const toggleStats = (page: LpPage) => {
    if (expandedId === page.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(page.id);
    if (!statsById[page.id] && !statsLoading[page.id]) {
      setStatsLoading((prev) => ({ ...prev, [page.id]: true }));
      void lp
        .loadLpStats(page.id, page.product_id)
        .then((s) => setStatsById((prev) => ({ ...prev, [page.id]: s })))
        .finally(() => setStatsLoading((prev) => ({ ...prev, [page.id]: false })));
    }
  };

  const handleCreate = async (productId: string) => {
    setCreatingId(productId);
    try {
      await lp.createLpPage(productId, { template: "premium-sales", publish: false });
    } finally {
      setCreatingId(null);
    }
  };

  const handlePublish = async (page: LpPage) => {
    setBusyId(page.id);
    try {
      await lp.publishLpPage(page.id);
    } finally {
      setBusyId(null);
    }
  };

  const handleUnpublish = async (page: LpPage) => {
    if (
      !window.confirm(
        "Unpublish this landing page? Customers will see the standard product page instead. Your published design is kept, so you can re-publish it any time."
      )
    ) {
      return;
    }
    setBusyId(page.id);
    try {
      await lp.unpublishLpPage(page.id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (page: LpPage) => {
    setBusyId(page.id);
    try {
      await lp.duplicateLpPage(page.id);
    } finally {
      setBusyId(null);
    }
  };

  const openTemplateModal = (page: LpPage) => {
    setTemplateChoice(page.template);
    setTemplateFor(page);
  };

  const handleTemplateSave = async () => {
    if (!templateFor) return;
    setBusyId(templateFor.id);
    try {
      await lp.changeLpTemplate(templateFor.id, templateChoice);
    } finally {
      setBusyId(null);
      setTemplateFor(null);
    }
  };

  /* ---- Action buttons shared by the table and the mobile cards. ---- */
  const rowActions = (page: LpPage) => {
    const product = productFor(page);
    const url = publicUrlFor(product);
    const visibility = visibilityOf(page, product);
    const editorHref = `/dashboard/landing-pages/${page.id}`;
    const busy = busyId === page.id;
    const btn =
      "inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60";
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Link href={editorHref} className={btn}>
          <Pencil size={12} /> Edit
        </Link>
        {visibility === "published" && url ? (
          <a href={url} target="_blank" rel="noreferrer" className={btn} title="Opens the live public page in a new tab">
            <Eye size={12} /> Preview
          </a>
        ) : (
          <Link
            href={editorHref}
            className={btn}
            title="This page is not live yet — Preview opens the editor instead"
          >
            <Eye size={12} /> Preview in editor
          </Link>
        )}
        {page.status === "published" ? (
          <button type="button" onClick={() => void handleUnpublish(page)} disabled={busy} className={btn}>
            <EyeOff size={12} /> Unpublish
          </button>
        ) : (
          <button type="button" onClick={() => void handlePublish(page)} disabled={busy} className={btn}>
            <Upload size={12} /> Publish
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (url) void d.handleCopy(`lp-${page.id}`, url, "Landing page link copied!");
          }}
          disabled={!url}
          className={btn}
        >
          {d.copiedKey === `lp-${page.id}` ? <Check size={12} /> : <Copy size={12} />}
          {d.copiedKey === `lp-${page.id}` ? "Copied!" : "Copy Link"}
        </button>
        <button type="button" onClick={() => openTemplateModal(page)} className={btn}>
          <LayoutTemplate size={12} /> Template
        </button>
        <button type="button" onClick={() => void handleDuplicate(page)} disabled={busy} className={btn}>
          <CopyPlus size={12} /> Duplicate
        </button>
        <button
          type="button"
          onClick={() => void lp.deleteLpPage(page.id)}
          className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-red-600 transition hover:bg-red-50"
        >
          <Trash2 size={12} /> Delete
        </button>
      </div>
    );
  };

  const statsToggle = (page: LpPage) => (
    <button
      type="button"
      onClick={() => toggleStats(page)}
      className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-700 transition hover:bg-gray-200"
      aria-expanded={expandedId === page.id}
    >
      <BarChart3 size={12} /> Stats
      {expandedId === page.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
    </button>
  );

  /* ---------------- Gate: migration 0013 not run ---------------- */
  if (lp.error) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Product Landing Pages"
          subtitle="One primary landing page per product, plus extra campaign pages when you need them."
        />
        <SetupNote>
          Landing pages are not set up yet. Run migration 0013 in Supabase SQL Editor, then refresh.
        </SetupNote>
      </div>
    );
  }

  if (lp.loading) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Product Landing Pages"
          subtitle="One primary landing page per product, plus extra campaign pages when you need them."
        />
        <ListSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Product Landing Pages"
        subtitle="One primary landing page per product, customised for that product's public page — plus extra campaign designs when you need them. A published page only shows live while its product is active."
      />

      {/* ===== Summary ===== */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          icon={<LayoutTemplate size={15} />}
          iconBg="#FFF1E6"
          iconColor="#F85606"
          label="Total Landing Pages"
          value={pages.length}
          sub="Primary + campaign designs"
        />
        <StatCard
          icon={<Globe size={15} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Published"
          value={publishedCount}
          sub="Live on its own landing page link"
        />
        <StatCard
          icon={<FileText size={15} />}
          iconBg="#FFFBEB"
          iconColor="#B45309"
          label="Draft"
          value={draftCount}
          sub="Not visible to customers yet"
        />
        <StatCard
          icon={<EyeOff size={15} />}
          iconBg="#F3F4F6"
          iconColor="#4B5563"
          label="Unpublished"
          value={unpublishedCount}
          sub="Published, but the product is inactive or deleted — customers cannot see it"
        />
      </section>

      {/* ===== Products without a landing page ===== */}
      {productsWithoutPage.length > 0 && (
        <Card className="p-4 sm:p-5" >
          <div ref={missingRef} className="scroll-mt-24">
            <h2 className="text-[15px] font-extrabold tracking-tight text-gray-900">
              Products without a landing page
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              These products use the standard product page. Create a landing page to customise
              how each one looks to customers.
            </p>
          </div>
          <ul className="mt-3 divide-y divide-gray-100">
            {productsWithoutPage.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.images[0] ?? FALLBACK_IMG}
                  alt={p.title}
                  className="h-11 w-11 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-gray-900">{p.title}</p>
                  <p className="text-[11px] text-gray-400">
                    {formatBdt(p.offer_price ?? p.regular_price)}
                    {p.offer_price !== null && p.offer_price < p.regular_price && (
                      <> • <span className="line-through">{formatBdt(p.regular_price)}</span></>
                    )}
                  </p>
                </div>
                <BtnOutline
                  onClick={() => void handleCreate(p.id)}
                  disabled={creatingId === p.id}
                  className="!px-3 !py-2 !text-[12px]"
                >
                  <Plus size={13} />
                  {creatingId === p.id ? "Creating…" : "Create landing page"}
                </BtnOutline>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* ===== Main list ===== */}
      {pages.length === 0 ? (
        <EmptyState
          icon={<LayoutTemplate size={26} />}
          title="No landing pages yet"
          body="You have not created a landing page for any product. Create one below for a product, then customise its sections and publish it — share its own landing page link in your ads — your product page stays as it is."
          action={
            productsWithoutPage.length > 0 ? (
              <BtnPrimary
                onClick={() => missingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              >
                <Plus size={15} /> Create your first landing page
              </BtnPrimary>
            ) : (
              <Link href="/dashboard/products">
                <BtnPrimary>
                  <Plus size={15} /> Add a product first
                </BtnPrimary>
              </Link>
            )
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden lg:block">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/60 text-[11px] font-extrabold uppercase tracking-wide text-gray-500">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Public URL</th>
                  <th className="px-4 py-3">Template</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pages.map((page) => {
                  const product = productFor(page);
                  const url = publicUrlFor(product);
                  const visibility = visibilityOf(page, product);
                  const expanded = expandedId === page.id;
                  return (
                    <Fragment key={page.id}>
                      <tr className="align-top">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={product?.images[0] ?? FALLBACK_IMG}
                              alt={product?.title ?? "Product deleted"}
                              className="h-11 w-11 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <p className="max-w-[220px] truncate font-bold text-gray-900">
                                {product ? product.title : "Product deleted"}
                              </p>
                              <p className="mt-0.5 flex flex-wrap items-center gap-1">
                                {page.is_primary ? (
                                  <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold text-[#F85606]">
                                    Primary
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-extrabold text-[#7C3AED]">
                                    Campaign
                                  </span>
                                )}
                                {!product && (
                                  <span className="text-[11px] font-semibold text-red-600">
                                    product deleted — page kept
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="block max-w-[220px] truncate font-semibold text-[#F85606] hover:underline"
                              title={url}
                            >
                              {url.replace(/^https?:\/\//, "")}
                            </a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-700">
                          {getLpTemplate(page.template).name}
                        </td>
                        <td className="px-4 py-3">
                          <LpStatusPill visibility={visibility} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-gray-500">
                          {formatDate(page.updated_at)}
                          <span className="block text-[11px] text-gray-400">
                            {timeAgo(minutesSince(page.updated_at))}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1.5">
                            {rowActions(page)}
                            {statsToggle(page)}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={6} className="bg-gray-50/60 px-4 py-3">
                            <LpStatsPanel
                              stats={statsById[page.id]}
                              loading={Boolean(statsLoading[page.id])}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* Mobile / tablet cards */}
          <div className="space-y-3 lg:hidden">
            {pages.map((page) => {
              const product = productFor(page);
              const url = publicUrlFor(product);
              const visibility = visibilityOf(page, product);
              const expanded = expandedId === page.id;
              return (
                <Card key={page.id} className="p-4">
                  <div className="flex items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={product?.images[0] ?? FALLBACK_IMG}
                      alt={product?.title ?? "Product deleted"}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-extrabold text-gray-900">
                        {product ? product.title : "Product deleted"}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-1">
                        <LpStatusPill visibility={visibility} />
                        {page.is_primary ? (
                          <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold text-[#F85606]">
                            Primary
                          </span>
                        ) : (
                          <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-extrabold text-[#7C3AED]">
                            Campaign
                          </span>
                        )}
                      </p>
                      {!product && (
                        <p className="mt-1 text-[11px] font-semibold text-red-600">
                          product deleted — page kept
                        </p>
                      )}
                    </div>
                  </div>
                  <dl className="mt-3 space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-bold text-gray-500">Public URL</dt>
                      <dd className="min-w-0 text-right">
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-[#F85606] hover:underline"
                          >
                            /{product!.slug}
                          </a>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-bold text-gray-500">Template</dt>
                      <dd className="font-semibold text-gray-700">{getLpTemplate(page.template).name}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-bold text-gray-500">Updated</dt>
                      <dd className="text-gray-500">
                        {formatDate(page.updated_at)} • {timeAgo(minutesSince(page.updated_at))}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    {rowActions(page)}
                    <div className="mt-2">{statsToggle(page)}</div>
                    {expanded && (
                      <div className="mt-2.5">
                        <LpStatsPanel
                          stats={statsById[page.id]}
                          loading={Boolean(statsLoading[page.id])}
                        />
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* ===== Change Template modal ===== */}
      {templateFor && (
        <Modal
          title="Change Template"
          subtitle="Template change never touches your sections or product data — only the design (colours, fonts, buttons) changes."
          onClose={() => setTemplateFor(null)}
        >
          <div className="space-y-2">
            {LP_TEMPLATES.map((t) => {
              const selected = templateChoice === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTemplateChoice(t.id)}
                  className={
                    selected
                      ? "flex w-full items-start gap-3 rounded-2xl border-2 border-[#F85606] bg-orange-50/60 p-3 text-left"
                      : "flex w-full items-start gap-3 rounded-2xl border border-gray-200 p-3 text-left transition hover:border-gray-300"
                  }
                >
                  <span
                    className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-gray-200"
                    style={{ background: `linear-gradient(135deg, ${t.primaryColor} 0%, ${t.accentColor} 100%)` }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-[13px] font-extrabold text-gray-900">{t.name}</span>
                      {selected && (
                        <span className="rounded-full bg-[#F85606] px-2 py-0.5 text-[10px] font-extrabold text-white">
                          Selected
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-relaxed text-gray-500">
                      {t.tagline}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex gap-2">
            <BtnPrimary
              onClick={() => void handleTemplateSave()}
              disabled={busyId === templateFor.id || templateChoice === templateFor.template}
              className="flex-1"
            >
              {busyId === templateFor.id ? "Saving…" : "Save Template"}
            </BtnPrimary>
            <BtnOutline onClick={() => setTemplateFor(null)} className="flex-1">
              Cancel
            </BtnOutline>
          </div>
        </Modal>
      )}
    </div>
  );
}
