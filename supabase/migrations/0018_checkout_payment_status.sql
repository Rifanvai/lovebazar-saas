-- 0018: checkout — orders.payment_status + rebuild orders_seller view
-- Run this file AFTER 0017. Run 0018, then 0019, then 0020, in numeric order.
-- Plain ALTER / UPDATE / CREATE statements only.
--
-- What this does:
--   1. Adds orders.payment_status ('unpaid' | 'pending_verification' | 'paid').
--      New orders start 'unpaid'. The create API sets it from the method:
--      COD -> 'unpaid', bKash/Nagad + TrxID -> 'pending_verification'
--      (never 'paid' on submission — the seller marks it paid after
--      checking the TrxID in their own bKash/Nagad app).
--   2. Backfills delivered orders to 'paid' (COD cash is collected on
--      delivery). Safe: every order in the live DB is COD — the old
--      create API hardcoded payment_method 'COD', no migration seeds
--      orders, and the new bKash/Nagad path only exists once this
--      migration has run. The payment_method = 'COD' guard means a
--      non-COD row could never be marked paid by this backfill.
--   3. Rebuilds the orders_seller view (migration 0011) identically,
--      plus plain o.payment_status next to payment_method.
--      payment_status is not customer PII, so it is shown unmasked.
--      DROP + CREATE is used in place of CREATE OR REPLACE because
--      the new column sits mid-list; the grant is re-applied after
--      the drop. The masked CASE columns, the WHERE clause and every
--      other column are byte-identical to 0011.

alter table public.orders
  add column payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'pending_verification', 'paid'));

-- Delivered COD orders are paid (cash collected on delivery).
update public.orders
   set payment_status = 'paid'
 where order_status = 'delivered'
   and payment_method = 'COD';

-- Rebuild orders_seller (0011), identical + payment_status.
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
  -- Contact + location: real values only after unlock, NULL before.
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
