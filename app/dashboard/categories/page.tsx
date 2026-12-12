/**
 * Love Bazar Seller Dashboard — Categories.
 *
 * Organise products into categories. Real data only: categories come from
 * d.categories, product counts are counted live from d.products. Products
 * with no category show under "Uncategorized". Deleting a category moves
 * its products to Uncategorized (deleteCategory nulls out their
 * category_id in the database first, so the move is real, not just a
 * broken link). Renaming a category never changes its slug, so existing
 * product links keep working.
 */
"use client";

import { useMemo, useState } from "react";
import {
  ChevronRight,
  FolderOpen,
  LayoutGrid,
  Package,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  SetupNote,
  inputCls,
} from "../_lib/ui";
import { formatBdt } from "../_lib/helpers";
import { FALLBACK_IMG } from "../_lib/types";

const UNCATEGORIZED_ID = "__uncategorized__";

export default function CategoriesPage() {
  const d = useDashboard();
  const [name, setName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /* A failed delete must be visible on the page, not only in a toast
   * that is easy to miss — otherwise Delete looks like it does
   * nothing and the category stays stuck with no explanation. */
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  /* Name of the category whose rename was saved on this device only
   * (the categories table is not set up yet). Shown as an honest note
   * until the tables are ready. */
  const [localRenameNote, setLocalRenameNote] = useState<string | null>(null);
  async function handleRename(id: string) {
    const clean = editName.trim();
    if (!clean) {
      setEditError("Enter a category name.");
      return;
    }
    setEditError(null);
    setEditBusy(true);
    /* Name only — the provider never touches the slug, so existing
     * product links keep working. */
    const err = await d.renameCategory(id, clean);
    setEditBusy(false);
    if (err) {
      setEditError(err);
      return;
    }
    setEditingId(null);
    /* A rename in local-only mode is session-only: say so honestly. */
    setLocalRenameNote(!d.tablesReady.categories ? clean : null);
  }

  const countFor = (categoryId: string | null) =>
    d.products.filter((p) => (p.category_id ?? null) === categoryId).length;

  const uncategorizedCount = useMemo(
    () => d.products.filter((p) => !p.category_id).length,
    [d.products]
  );

  const selectedProducts = useMemo(() => {
    if (selectedId === null) return [];
    if (selectedId === UNCATEGORIZED_ID) return d.products.filter((p) => !p.category_id);
    return d.products.filter((p) => p.category_id === selectedId);
  }, [selectedId, d.products]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    const err = await d.addCategory(name);
    setBusy(false);
    if (err) {
      setFormError(err);
      return;
    }
    setName("");
  }

  async function handleDelete(id: string, categoryName: string) {
    const count = countFor(id);
    const childCount = d.categories.filter((c) => c.parent_id === id).length;
    const notes: string[] = [];
    if (count > 0)
      notes.push(
        `Its ${count} product${count === 1 ? "" : "s"} will move to Uncategorized (you can reassign them later from Edit Product).`
      );
    if (childCount > 0)
      notes.push(
        `Its ${childCount} subcategor${childCount === 1 ? "y" : "ies"} will become top-level categories.`
      );
    const ok = window.confirm(
      `Delete "${categoryName}"? This cannot be undone.` +
        (notes.length ? `\n\n${notes.join("\n")}` : "")
    );
    if (!ok) return;
    setDeleteError(null);
    setDeletingId(id);
    try {
      /* deleteCategory returns null on success, an error string on
       * failure (shared contract). Clear the selection only when the
       * delete really succeeded — on failure the category is still
       * there, stays selected, and the reason is shown on the page. */
      const err = await d.deleteCategory(id);
      if (err) {
        setDeleteError(err);
      } else if (selectedId === id) {
        setSelectedId(null);
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Categories"
        subtitle="Group your products so customers can find them faster. Products in a deleted category move to Uncategorized."
      />

      {!d.tablesReady.categories && (
        <SetupNote>
          Categories save permanently once migration 0007 is run in Supabase — until then they work on this device.
        </SetupNote>
      )}

      {deleteError && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-bold leading-relaxed text-red-700"
        >
          {deleteError}
        </p>
      )}

      {localRenameNote && !d.tablesReady.categories && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] font-bold leading-relaxed text-amber-800">
          &ldquo;{localRenameNote}&rdquo; was renamed on this device only — it will save
          permanently once the categories table is set up.
        </p>
      )}

      {/* Add category */}
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleAdd} className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="New category name — e.g. Electronics"
              aria-label="New category name"
              className={inputCls}
            />
            {formError && (
              <p className="mt-1.5 text-[12px] font-semibold leading-relaxed text-red-600">
                {formError}
              </p>
            )}
          </div>
          <BtnPrimary type="submit" disabled={busy} className="shrink-0">
            <Plus size={16} /> Add Category
          </BtnPrimary>
        </form>
      </Card>

      {d.categories.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid size={26} />}
          title="No categories yet"
          body="No categories yet — create your first category to organise your products."
          action={
            <BtnOutline onClick={() => document.querySelector<HTMLInputElement>('input[aria-label="New category name"]')?.focus()}>
              <Plus size={15} /> Create a category
            </BtnOutline>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-gray-100 px-4 py-3 sm:px-5">
            <p className="text-[15px] font-extrabold tracking-tight text-gray-900">
              All Categories
              <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-500">
                {d.categories.length}
              </span>
            </p>
          </div>
          <ul className="divide-y divide-gray-100">
            {d.categories.map((cat) => {
              const count = countFor(cat.id);
              const isSelected = selectedId === cat.id;
              const name = cat.name;
              return (
                <li key={cat.id} className={isSelected ? "bg-orange-50/50" : ""}>
                  <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setSelectedId(isSelected ? null : cat.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      aria-expanded={isSelected}
                    >
                      <span
                        className={
                          isSelected
                            ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F85606] text-white"
                            : "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]"
                        }
                      >
                        <FolderOpen size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-extrabold text-gray-900">
                          {name}
                        </span>
                        <span className="mt-0.5 block text-[12px] text-gray-500">
                          {count} product{count === 1 ? "" : "s"}
                        </span>
                      </span>
                      <ChevronRight
                        size={16}
                        className={`shrink-0 text-gray-400 transition-transform ${isSelected ? "rotate-90" : ""}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(cat.id);
                        setEditName(name);
                        setEditError(null);
                        setLocalRenameNote(null);
                      }}
                      aria-label={`Rename ${name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(cat.id, name)}
                      disabled={deletingId === cat.id}
                      aria-label={`Delete ${name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-60"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  {editingId === cat.id && (
                    <div className="border-t border-gray-100 bg-white px-4 py-3 sm:px-5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          value={editName}
                          onChange={(e) => {
                            setEditName(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          aria-label={`New name for ${name}`}
                          className={inputCls}
                        />
                        <div className="flex shrink-0 gap-2">
                          <BtnPrimary
                            type="button"
                            onClick={() => void handleRename(cat.id)}
                            disabled={editBusy}
                          >
                            Save
                          </BtnPrimary>
                          <BtnOutline
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditError(null);
                            }}
                          >
                            Cancel
                          </BtnOutline>
                        </div>
                      </div>
                      {editError && (
                        <p className="mt-1.5 text-[12px] font-semibold leading-relaxed text-red-600">
                          {editError}
                        </p>
                      )}
                      <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
                        Renaming only changes the name — the category link
                        stays the same, so existing product links never break.
                      </p>
                    </div>
                  )}

                  {isSelected && (
                    <div className="border-t border-gray-100 bg-white px-4 py-3 sm:px-5">
                      {selectedProducts.length === 0 ? (
                        <p className="py-2 text-[13px] leading-relaxed text-gray-500">
                          No products in this category yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-gray-100">
                          {selectedProducts.map((p) => (
                            <li key={p.id}>
                              <a
                                href={`${d.storeUrl}/${p.slug}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-3 py-2.5 transition hover:bg-gray-50"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={p.images[0] ?? FALLBACK_IMG}
                                  alt=""
                                  className="h-11 w-11 shrink-0 rounded-xl border border-gray-100 object-cover"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[13px] font-bold text-gray-900">
                                    {p.title}
                                  </span>
                                  <span className="mt-0.5 block text-[12px] text-gray-500">
                                    {formatBdt(p.offer_price ?? p.regular_price)}
                                    {" · "}
                                    {p.stock_quantity} in stock
                                    {!p.is_active && " · Hidden"}
                                  </span>
                                </span>
                                <ChevronRight size={15} className="shrink-0 text-gray-400" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}

            {/* Uncategorized */}
            <li className={selectedId === UNCATEGORIZED_ID ? "bg-orange-50/50" : ""}>
              <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedId(selectedId === UNCATEGORIZED_ID ? null : UNCATEGORIZED_ID)
                  }
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  aria-expanded={selectedId === UNCATEGORIZED_ID}
                >
                  <span
                    className={
                      selectedId === UNCATEGORIZED_ID
                        ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-white"
                        : "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500"
                    }
                  >
                    <Package size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-extrabold text-gray-900">
                      Uncategorized
                    </span>
                    <span className="mt-0.5 block text-[12px] text-gray-500">
                      {uncategorizedCount} product{uncategorizedCount === 1 ? "" : "s"} without a category
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    className={`shrink-0 text-gray-400 transition-transform ${selectedId === UNCATEGORIZED_ID ? "rotate-90" : ""}`}
                  />
                </button>
              </div>

              {selectedId === UNCATEGORIZED_ID && (
                <div className="border-t border-gray-100 bg-white px-4 py-3 sm:px-5">
                  {selectedProducts.length === 0 ? (
                    <p className="py-2 text-[13px] leading-relaxed text-gray-500">
                      Every product has a category — nice and tidy.
                    </p>
                  ) : (
                    <ul className="divide-y divide-gray-100">
                      {selectedProducts.map((p) => (
                        <li key={p.id}>
                          <a
                            href={`${d.storeUrl}/${p.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-3 py-2.5 transition hover:bg-gray-50"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.images[0] ?? FALLBACK_IMG}
                              alt=""
                              className="h-11 w-11 shrink-0 rounded-xl border border-gray-100 object-cover"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-bold text-gray-900">
                                {p.title}
                              </span>
                              <span className="mt-0.5 block text-[12px] text-gray-500">
                                {formatBdt(p.offer_price ?? p.regular_price)}
                                {" · "}
                                {p.stock_quantity} in stock
                                {!p.is_active && " · Hidden"}
                              </span>
                            </span>
                            <ChevronRight size={15} className="shrink-0 text-gray-400" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          </ul>
        </Card>
      )}
    </div>
  );
}
