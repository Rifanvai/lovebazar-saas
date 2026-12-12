/* Shared skeleton placeholders — neutral grey pulse blocks shown
   while data loads, shaped like the final layout. No fake numbers,
   names or text, ever. Owner rule (2026-12-12): no loading text
   text anywhere; pages must feel instant. */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse bg-gray-200 ${className}`} />;
}

/** Product-card grid skeleton (homepage / store grid shape). */
export function ProductGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl bg-white">
          <Skeleton className="aspect-square w-full" />
          <div className="space-y-2 p-2.5">
            <Skeleton className="h-3.5 w-full rounded" />
            <Skeleton className="h-3.5 w-2/3 rounded" />
            <Skeleton className="h-4 w-1/2 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Chat thread skeleton — alternating message bubbles. */
export function ChatSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3 py-2">
      <Skeleton className="h-10 w-3/5 rounded-2xl" />
      <Skeleton className="ml-auto h-10 w-2/5 rounded-2xl" />
      <Skeleton className="h-14 w-4/5 rounded-2xl" />
      <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
    </div>
  );
}

/** Conversation / list-row skeleton. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-white p-3">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3 rounded" />
            <Skeleton className="h-3 w-2/3 rounded" />
          </div>
          <Skeleton className="h-3 w-10 shrink-0 rounded" />
        </div>
      ))}
    </div>
  );
}

/** Generic card skeleton (stat / panel shape). */
export function CardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`rounded-2xl bg-white p-4 ${className}`}>
      <Skeleton className="h-3.5 w-1/4 rounded" />
      <Skeleton className="mt-3 h-6 w-1/3 rounded" />
      <Skeleton className="mt-2.5 h-3 w-1/2 rounded" />
    </div>
  );
}

/** Lines skeleton for small panels (stats, versions, reviews). */
export function LinesSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden="true" className="space-y-2.5 py-1">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={`h-3.5 rounded ${i % 2 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}
