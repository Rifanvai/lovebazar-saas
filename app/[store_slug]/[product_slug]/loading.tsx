import { Skeleton } from "@/components/skeleton";

/**
 * Instant navigation shell for the product page (Md, 2026-12-14:
 * tapping a product took 2-3s before anything changed).
 *
 * Without a loading boundary Next cannot prefetch this dynamic
 * route, so a tap waited on the server (SEO layout queries) before
 * the screen moved at all. With this file the tap paints this
 * skeleton — the exact same shape as the page's own skeleton state,
 * no loading text (owner rule) — immediately, while the real
 * product data streams in behind it.
 */
export default function ProductLoading() {
  return (
    <div className="min-h-screen bg-white pb-24" aria-hidden="true">
      <div className="mx-auto max-w-6xl px-3 pt-3 sm:px-4">
        <Skeleton className="mb-3 h-10 w-full rounded-full" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <Skeleton className="aspect-square w-full rounded-2xl" />
            <div className="mt-2 flex gap-2">
              <Skeleton className="h-16 w-16 rounded-xl" />
              <Skeleton className="h-16 w-16 rounded-xl" />
              <Skeleton className="h-16 w-16 rounded-xl" />
              <Skeleton className="h-16 w-16 rounded-xl" />
            </div>
          </div>
          <div className="space-y-3">
            <Skeleton className="h-8 w-40 rounded" />
            <Skeleton className="h-5 w-full rounded" />
            <Skeleton className="h-5 w-3/4 rounded" />
            <Skeleton className="h-4 w-1/2 rounded" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-16 w-full rounded-2xl" />
          </div>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-gray-100 bg-white px-3 py-2.5">
        <div className="mx-auto flex max-w-6xl gap-2">
          <Skeleton className="h-11 w-14 rounded-xl" />
          <Skeleton className="h-11 w-14 rounded-xl" />
          <Skeleton className="h-11 flex-1 rounded-xl" />
          <Skeleton className="h-11 flex-1 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
