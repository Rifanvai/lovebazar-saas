"use client";

/**
 * Love Bazar Seller Dashboard — Reviews
 * Route: app/dashboard/reviews/page.tsx
 *
 * Customer reviews for this vendor's products, read from the `reviews`
 * table (migration 0007). The table does not exist yet, so the page
 * degrades honestly: a SetupNote explains it, and the empty state says
 * no reviews yet. Reviews are NEVER seeded or invented.
 *
 * Moderation: Approve / Hide / Report update the review's `status`
 * column when the table exists.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, EyeOff, Flag, Star } from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnOutline,
  Card,
  EmptyState,
  PageHeader,
  SetupNote,
} from "../_lib/ui";
import { formatDate } from "../_lib/helpers";

type ReviewStatus = "pending" | "approved" | "hidden" | "reported";

type ReviewRow = {
  id: string;
  product_id: string | null;
  product_title: string;
  customer_name: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  created_at: string;
};

const STATUS_STYLE: Record<ReviewStatus, { bg: string; fg: string; label: string }> = {
  pending: { bg: "#FFF7ED", fg: "#D97706", label: "Pending" },
  approved: { bg: "#E6F7F3", fg: "#008B74", label: "Approved" },
  hidden: { bg: "#F3F4F6", fg: "#6B7280", label: "Hidden" },
  reported: { bg: "#FEF2F2", fg: "#DC2626", label: "Reported" },
};

function ReviewStatusPill({ status }: { status: ReviewStatus }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {s.label}
    </span>
  );
}

function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          className={n <= rating ? "fill-amber-400 text-amber-400" : "fill-gray-200 text-gray-200"}
        />
      ))}
    </span>
  );
}

export default function ReviewsPage() {
  const d = useDashboard();
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const vendorId = d.vendor?.id ?? null;

  const loadReviews = useCallback(async () => {
    if (!vendorId) return;
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("reviews")
        .select("*")
        .eq("vendor_id", vendorId)
        .order("created_at", { ascending: false });
      if (error) {
        setTableMissing(true);
        return;
      }
      setTableMissing(false);
      setReviews(
        ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          product_id: (r.product_id as string | null) ?? null,
          product_title: String(r.product_title ?? "Product"),
          customer_name: String(r.customer_name ?? "Customer"),
          rating: Math.max(1, Math.min(5, Number(r.rating ?? 5))),
          comment: String(r.comment ?? ""),
          status: (r.status as ReviewStatus) ?? "pending",
          created_at: String(r.created_at ?? ""),
        }))
      );
    } catch {
      setTableMissing(true);
    }
  }, [vendorId]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const summary = useMemo(() => {
    const total = reviews.length;
    const avg = total === 0 ? 0 : reviews.reduce((s, r) => s + r.rating, 0) / total;
    const counts = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: reviews.filter((r) => r.rating === star).length,
    }));
    return { total, avg, counts };
  }, [reviews]);

  const moderate = useCallback(
    async (review: ReviewRow, status: ReviewStatus) => {
      if (tableMissing) {
        d.showToast("Reviews save permanently once migration 0007 is run in Supabase.");
        return;
      }
      setBusyId(review.id);
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, status } : r)));
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("reviews")
          .update({ status })
          .eq("id", review.id);
        if (error) throw error;
        d.showToast(
          status === "approved"
            ? "Review approved — it is now visible on your store."
            : status === "hidden"
              ? "Review hidden from your store."
              : "Review reported to Love Bazar support."
        );
      } catch {
        setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, status: review.status } : r)));
        d.showToast("Could not update the review. Please try again.");
      } finally {
        setBusyId(null);
      }
    },
    [d, tableMissing]
  );

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Reviews"
        subtitle="What customers say about your products — approve the good ones, hide or report the rest."
      />

      {tableMissing && (
        <SetupNote>
          Reviews save permanently once migration 0007 is run in Supabase.
        </SetupNote>
      )}

      {reviews.length === 0 ? (
        <EmptyState
          icon={<Star size={26} />}
          title="No reviews yet"
          body="No reviews yet — reviews appear here when customers review your products."
        />
      ) : (
        <>
          {/* Summary */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="flex items-center gap-5 p-5">
              <div className="text-center">
                <p className="text-[34px] font-extrabold leading-none tracking-tight text-gray-900">
                  {summary.avg.toFixed(1)}
                </p>
                <div className="mt-2">
                  <Stars rating={Math.round(summary.avg)} />
                </div>
                <p className="mt-1.5 text-[12px] font-bold text-gray-500">
                  {summary.total} {summary.total === 1 ? "review" : "reviews"}
                </p>
              </div>
              <div className="h-16 w-px shrink-0 bg-gray-100" />
              <div className="min-w-0 flex-1 space-y-2">
                {summary.counts.map(({ star, count }) => (
                  <div key={star} className="flex items-center gap-2">
                    <span className="flex w-7 shrink-0 items-center gap-0.5 text-[12px] font-bold text-gray-600">
                      {star}
                      <Star size={11} className="fill-amber-400 text-amber-400" />
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all"
                        style={{ width: `${summary.total === 0 ? 0 : (count / summary.total) * 100}%` }}
                      />
                    </div>
                    <span className="w-6 shrink-0 text-right text-[12px] font-bold text-gray-500">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="flex flex-col justify-center p-5">
              <p className="text-[14px] font-extrabold text-gray-900">Why reviews matter</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-gray-500">
                Products with honest reviews sell more — customers trust other
                customers. Approved reviews show on your product pages and
                help new buyers decide with confidence.
              </p>
              <p className="mt-2 text-[12px] font-bold text-[#008B74]">
                {summary.counts[0].count + summary.counts[1].count} of {summary.total} reviews are 4 stars or higher.
              </p>
            </Card>
          </div>

          {/* Review list */}
          <div className="space-y-3">
            {reviews.map((r) => (
              <Card key={r.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14px] font-extrabold text-gray-900">{r.product_title}</p>
                    <p className="mt-0.5 text-[12px] text-gray-500">
                      by <span className="font-bold text-gray-700">{r.customer_name}</span>
                      {" · "}
                      {formatDate(r.created_at)}
                    </p>
                  </div>
                  <ReviewStatusPill status={r.status} />
                </div>
                <div className="mt-2.5">
                  <Stars rating={r.rating} />
                </div>
                {r.comment && (
                  <p className="mt-2 text-[13.5px] leading-relaxed text-gray-700">{r.comment}</p>
                )}
                <div className="mt-3.5 flex flex-wrap gap-2 border-t border-gray-100 pt-3.5">
                  <BtnOutline
                    className="!px-3 !py-1.5 !text-[12px]"
                    disabled={busyId === r.id || r.status === "approved" || tableMissing}
                    onClick={() => void moderate(r, "approved")}
                  >
                    <Check size={14} className="text-[#008B74]" /> Approve
                  </BtnOutline>
                  <BtnOutline
                    className="!px-3 !py-1.5 !text-[12px]"
                    disabled={busyId === r.id || r.status === "hidden" || tableMissing}
                    onClick={() => void moderate(r, "hidden")}
                  >
                    <EyeOff size={14} className="text-gray-500" /> Hide
                  </BtnOutline>
                  <BtnOutline
                    className="!px-3 !py-1.5 !text-[12px]"
                    disabled={busyId === r.id || r.status === "reported" || tableMissing}
                    onClick={() => void moderate(r, "reported")}
                  >
                    <Flag size={14} className="text-red-500" /> Report
                  </BtnOutline>
                </div>
                {tableMissing && (
                  <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                    Moderation is disabled until migration 0007 is run in Supabase.
                  </p>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
