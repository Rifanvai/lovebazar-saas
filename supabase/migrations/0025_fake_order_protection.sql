-- 0025: fake-order protection — blocked customers + advance delivery charge
-- Run this file AFTER 0024. Plain CREATE / ALTER statements only.
--
-- What this does:
--   1. Creates public.blocked_customers: a seller's own blacklist of
--      mobile numbers. A blocked number cannot place an order from
--      that seller's store (enforced server-side in
--      POST /api/orders/create, service role). RLS: a seller can
--      read/insert/update/delete ONLY their own rows
--      (vendor_id = auth.uid()). No anon access at all.
--   2. Adds advance-delivery columns to orders:
--      advance_delivery_amount / advance_payment_method /
--      advance_trx_id. When a seller turns ON "advance delivery
--      charge" in Settings (stored in vendors.payment_details JSON,
--      no column needed), a COD customer must first send the
--      delivery charge to the seller's bKash/Nagad number and enter
--      the TrxID; the amount/method/TrxID are stored here for the
--      seller to verify. payment_status is set to
--      'pending_verification' for such orders.
--   3. Rebuilds the orders_seller view (0018) identically, plus the
--      three advance columns (not customer PII, shown unmasked so
--      the seller can verify before unlocking).
--   4. Adds an index for the duplicate/rate-limit check
--      (orders by vendor + phone + time).
--
-- The code is fail-safe before this migration runs: blacklist and
-- advance features stay inactive and orders keep working. The
-- duplicate/rate limit uses the existing orders table, so it works
-- even before this migration.

create table if not exists public.blocked_customers (
  id         uuid primary key default gen_random_uuid(),
  vendor_id  uuid not null
             references public.vendors (id) on delete cascade,
  phone      text not null
             check (phone ~ '^01[3-9][0-9]{8}$'),
  reason     text,
  created_at timestamptz not null default now(),
  constraint blocked_customers_vendor_phone_unique
    unique (vendor_id, phone)
);

alter table public.blocked_customers enable row level security;

create policy blocked_customers_select_own
  on public.blocked_customers
  for select
  to authenticated
  using (vendor_id = auth.uid());

create policy blocked_customers_insert_own
  on public.blocked_customers
  for insert
  to authenticated
  with check (vendor_id = auth.uid());

create policy blocked_customers_update_own
  on public.blocked_customers
  for update
  to authenticated
  using (vendor_id = auth.uid())
  with check (vendor_id = auth.uid());

create policy blocked_customers_delete_own
  on public.blocked_customers
  for delete
  to authenticated
  using (vendor_id = auth.uid());

grant select, insert, update, delete
  on public.blocked_customers to authenticated;

alter table public.orders
  add column if not exists advance_delivery_amount numeric(10, 2)
    check (advance_delivery_amount is null
           or advance_delivery_amount >= 0);

alter table public.orders
  add column if not exists advance_payment_method text
    check (advance_payment_method is null
           or advance_payment_method in ('bKash', 'Nagad'));

alter table public.orders
  add column if not exists advance_trx_id text;

create index if not exists orders_vendor_phone_created_idx
  on public.orders (vendor_id, customer_phone, created_at desc);

-- Rebuild orders_seller (0018), identical + advance columns.
drop view if exists public.orders_seller;
create view public.orders_seller as
select
  o.id,
  o.order_number,
  o.vendor_id,
  o.product_id,
  o.quantity,
  o.variant,
  o.customer_name,
  case when o.is_unlocked then o.customer_phone else null end
    as customer_phone,
  case when o.is_unlocked then o.customer_address else null end
    as customer_address,
  case when o.is_unlocked then o.alt_phone else null end
    as alt_phone,
  case when o.is_unlocked then o.district else null end
    as district,
  case when o.is_unlocked then o.upazila else null end
    as upazila,
  case when o.is_unlocked then o.delivery_instructions else null end
    as delivery_instructions,
  o.delivery_zone,
  o.delivery_charge,
  o.total_amount,
  o.payment_method,
  o.payment_status,
  o.sender_number,
  o.trx_id,
  o.advance_delivery_amount,
  o.advance_payment_method,
  o.advance_trx_id,
  o.customer_success_rate,
  o.order_status,
  o.is_unlocked,
  o.unlocked_at,
  o.internal_notes,
  o.courier_tracking_id,
  o.courier_name,
  o.coupon_code,
  o.discount_amount,
  o.reseller_id,
  o.reseller_margin_pct,
  o.created_at,
  o.updated_at
from public.orders o
where o.vendor_id = auth.uid();

grant select on public.orders_seller to authenticated;

notify pgrst, 'reload schema';
