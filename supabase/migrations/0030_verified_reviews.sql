-- 0030: Verified-purchaser reviews (Md, 2026-12-13).
-- Extends the EXISTING reviews table (0007) — no new review system:
--   * order_id links a review to the delivered order it came from,
--     so "Verified Purchase" is real, never a label anyone can claim.
--   * A unique partial index enforces ONE review per order (each
--     order row is one product item in this schema).
--   * helpful_count stores real "Helpful" taps.
-- Flat, phone-pasteable SQL. Safe to re-run.
alter table public.reviews
  add column if not exists order_id uuid references public.orders (id) on delete set null;
alter table public.reviews
  add column if not exists helpful_count integer not null default 0;
create unique index if not exists reviews_one_per_order_idx
  on public.reviews (order_id) where order_id is not null;
grant select, insert, update, delete on public.reviews to service_role;
