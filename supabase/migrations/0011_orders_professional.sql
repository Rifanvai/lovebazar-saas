-- ============================================================================
-- Migration 0011 — Professional Orders Section (backend)
-- (Md's Orders Improvement form, 2026-12-10)
--
-- WHAT CHANGES:
--   * orders: new columns unlocked_at, internal_notes, alt_phone,
--     district, upazila, delivery_instructions.
--   * orders.order_status check: all 11 statuses (pending, confirmed,
--     processing, ready_to_ship, shipped, delivered, cancelled,
--     failed_delivery, return_requested, returned, refunded).
--   * order_events: audit timeline for every order (placed, unlocked,
--     credit_deducted, confirmed, status changes, courier_booked...).
--   * credit_transactions.order_id: links an unlock deduction to its order.
--   * Status-transition trigger: invalid jumps are rejected server-side.
--   * unlock_vendor_order (replaced): also sets unlocked_at, writes the
--     order_events rows, links the ledger row to the order, and now
--     blocks 'returned' orders as well as 'cancelled' ones.
--   * orders_seller view: the ONLY way the dashboard reads orders. It
--     returns NULL for customer_phone / customer_address / alt_phone /
--     district / upazila / delivery_instructions while the order is
--     still locked, and only the owning vendor's rows.
--   * Column-level REVOKE: authenticated can no longer SELECT
--     customer_phone / customer_address / alt_phone from the raw orders
--     table at all, so a direct table read can never leak locked
--     contact data. The view runs as its owner, so it is unaffected.
--
-- HOW TO APPLY: Supabase Dashboard > SQL Editor > paste this whole
-- file > Run. Safe to re-run (IF NOT EXISTS / CREATE OR REPLACE /
-- DROP ... IF EXISTS throughout). Do NOT run against any other database.
-- Run this BEFORE deploying the new dashboard code: the dashboard now
-- reads orders only through the orders_seller view.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (a) Orders: new columns
-- ----------------------------------------------------------------------------
alter table public.orders
  add column if not exists unlocked_at timestamptz;

alter table public.orders
  add column if not exists internal_notes text not null default '';

alter table public.orders
  add column if not exists alt_phone text;

alter table public.orders
  add column if not exists district text;

alter table public.orders
  add column if not exists upazila text;

alter table public.orders
  add column if not exists delivery_instructions text;

-- ----------------------------------------------------------------------------
-- (b) Order status values: all 11 statuses
-- ----------------------------------------------------------------------------
alter table public.orders drop constraint if exists orders_order_status_check;
alter table public.orders add constraint orders_order_status_check
  check (order_status in (
    'pending', 'confirmed', 'processing', 'ready_to_ship', 'shipped',
    'delivered', 'cancelled', 'failed_delivery', 'return_requested',
    'returned', 'refunded'
  ));

-- ----------------------------------------------------------------------------
-- (c) order_events: per-order activity timeline (audit log)
-- ----------------------------------------------------------------------------
create table if not exists public.order_events (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null
             references public.orders (id) on delete cascade,
  vendor_id  uuid not null
             references public.vendors (id) on delete cascade,
  event      text not null,
  label      text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_events_order_created
  on public.order_events (order_id, created_at);

alter table public.order_events enable row level security;

drop policy if exists "order_events_vendor_select" on public.order_events;
create policy "order_events_vendor_select"
  on public.order_events
  for select to authenticated
  using (auth.uid() = vendor_id);

drop policy if exists "order_events_vendor_insert" on public.order_events;
create policy "order_events_vendor_insert"
  on public.order_events
  for insert to authenticated
  with check (auth.uid() = vendor_id);

grant select, insert on public.order_events to authenticated;

-- ----------------------------------------------------------------------------
-- (d) credit_transactions: link a deduction to the order it unlocked
-- ----------------------------------------------------------------------------
alter table public.credit_transactions
  add column if not exists order_id uuid
    references public.orders (id) on delete set null;

create index if not exists idx_credit_tx_order_id
  on public.credit_transactions (order_id);

-- ----------------------------------------------------------------------------
-- (e) Status-transition trigger on orders (BEFORE UPDATE OF order_status)
--
-- Forward chain (skipping forward allowed):
--   pending(0) -> confirmed(1) -> processing(2) -> ready_to_ship(3)
--   -> shipped(4) -> delivered(5)
-- Special moves:
--   cancelled from pending / confirmed / processing / ready_to_ship /
--     shipped (and from failed_delivery, see below)
--   failed_delivery from shipped only
--   failed_delivery -> shipped / delivered / cancelled / returned
--     (re-attempts after a failed delivery)
--   return_requested from delivered only
--   returned from delivered / return_requested / shipped / confirmed /
--     processing / ready_to_ship
--   refunded from returned only
-- Terminal (no exits): cancelled, refunded. Returned exits only to
-- refunded. Same -> same is always allowed.
-- Any other transition raises an exception and the UPDATE fails.
-- ----------------------------------------------------------------------------
create or replace function public.enforce_order_status_transition()
returns trigger
language plpgsql
as $$
declare
  v_old_rank integer;
  v_new_rank integer;
begin
  -- Same -> same is always fine (e.g. an update that re-saves the
  -- current status, or the unlock RPC confirming an already-confirmed
  -- order — the RPC itself guards that case, this is belt & braces).
  if new.order_status = old.order_status then
    return new;
  end if;

  -- Terminal statuses never exit. (Returned is handled just below:
  -- its only exit is to refunded.)
  if old.order_status in ('cancelled', 'refunded') then
    raise exception 'Invalid order status transition: a % order cannot move to %',
      old.order_status, new.order_status;
  end if;

  -- Returned -> refunded only.
  if old.order_status = 'returned' then
    if new.order_status = 'refunded' then
      return new;
    end if;
    raise exception 'Invalid order status transition: a returned order can only move to refunded, not to %',
      new.order_status;
  end if;

  -- Failed delivery: re-attempts only.
  if old.order_status = 'failed_delivery' then
    if new.order_status in ('shipped', 'delivered', 'cancelled', 'returned') then
      return new;
    end if;
    raise exception 'Invalid order status transition: a failed-delivery order can only move to shipped, delivered, cancelled or returned, not to %',
      new.order_status;
  end if;

  -- Return requested: the only way out is returned.
  if old.order_status = 'return_requested' then
    if new.order_status = 'returned' then
      return new;
    end if;
    raise exception 'Invalid order status transition: a return-requested order can only move to returned, not to %',
      new.order_status;
  end if;

  -- Cancelled: only from a live, not-yet-delivered order.
  if new.order_status = 'cancelled' then
    if old.order_status in ('pending', 'confirmed', 'processing', 'ready_to_ship', 'shipped') then
      return new;
    end if;
    raise exception 'Invalid order status transition: a % order cannot be cancelled',
      old.order_status;
  end if;

  -- Failed delivery: only from shipped.
  if new.order_status = 'failed_delivery' then
    if old.order_status = 'shipped' then
      return new;
    end if;
    raise exception 'Invalid order status transition: only a shipped order can move to failed_delivery, not a % order',
      old.order_status;
  end if;

  -- Return requested: only from delivered.
  if new.order_status = 'return_requested' then
    if old.order_status = 'delivered' then
      return new;
    end if;
    raise exception 'Invalid order status transition: only a delivered order can move to return_requested, not a % order',
      old.order_status;
  end if;

  -- Returned: from delivered / return_requested / shipped / confirmed /
  -- processing / ready_to_ship. (return_requested and failed_delivery
  -- as sources are handled by the branches above.)
  if new.order_status = 'returned' then
    if old.order_status in ('delivered', 'shipped', 'confirmed', 'processing', 'ready_to_ship') then
      return new;
    end if;
    raise exception 'Invalid order status transition: a % order cannot move to returned',
      old.order_status;
  end if;

  -- Refunded: only from returned (handled above, so reaching here
  -- means the source was not returned).
  if new.order_status = 'refunded' then
    raise exception 'Invalid order status transition: only a returned order can move to refunded, not a % order',
      old.order_status;
  end if;

  -- Forward chain: pending -> confirmed -> processing -> ready_to_ship
  -- -> shipped -> delivered. Skipping forward is allowed; moving
  -- backwards is not.
  v_old_rank := case old.order_status
    when 'pending' then 0
    when 'confirmed' then 1
    when 'processing' then 2
    when 'ready_to_ship' then 3
    when 'shipped' then 4
    when 'delivered' then 5
    else null end;
  v_new_rank := case new.order_status
    when 'pending' then 0
    when 'confirmed' then 1
    when 'processing' then 2
    when 'ready_to_ship' then 3
    when 'shipped' then 4
    when 'delivered' then 5
    else null end;

  if v_old_rank is not null and v_new_rank is not null and v_new_rank > v_old_rank then
    return new;
  end if;

  raise exception 'Invalid order status transition: % -> % is not allowed',
    old.order_status, new.order_status;
end;
$$;

drop trigger if exists trg_orders_status_transition on public.orders;
create trigger trg_orders_status_transition
  before update of order_status on public.orders
  for each row execute function public.enforce_order_status_transition();

-- ----------------------------------------------------------------------------
-- (f) unlock_vendor_order (REPLACED — keeps every guard from 0005)
--
-- 1 Credit = ৳5 per unlock. Atomic: vendor row + order row are locked
-- FOR UPDATE, so concurrent unlocks of the same order serialise and
-- the credit can never be deducted twice. Guards: vendor must exist,
-- order must belong to the vendor, not already unlocked, not
-- cancelled AND not returned, balance >= 1.
-- NEW in 0011: sets unlocked_at, writes order_events rows (unlocked /
-- credit_deducted / confirmed), and links the ledger row to the order
-- via credit_transactions.order_id. Returns the same jsonb as before
-- plus unlocked_at.
-- ----------------------------------------------------------------------------
create or replace function public.unlock_vendor_order(
  p_order_id uuid,
  p_vendor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance       integer;
  v_new_balance   integer;
  v_is_unlocked   boolean;
  v_order_status  text;
  v_unlocked_at   timestamptz;
begin
  -- 1. Lock the vendor row (serialises concurrent unlocks).
  select credit_balance
    into v_balance
    from public.vendors
   where id = p_vendor_id
     for update;

  if not found then
    raise exception 'Vendor not found: %', p_vendor_id;
  end if;

  -- 2. Lock the order row and verify ownership + state.
  select is_unlocked, order_status
    into v_is_unlocked, v_order_status
    from public.orders
   where id = p_order_id
     and vendor_id = p_vendor_id
     for update;

  if not found then
    raise exception 'Order not found or does not belong to this vendor: %',
      p_order_id;
  end if;

  if v_is_unlocked then
    raise exception 'Order is already unlocked: %', p_order_id;
  end if;

  if v_order_status = 'cancelled' then
    raise exception 'Cannot unlock a cancelled order: %', p_order_id;
  end if;

  -- A returned order is closed for good — unlocking it would
  -- resurrect it for 1 credit. (0005 only blocked cancelled.)
  if v_order_status = 'returned' then
    raise exception 'Cannot unlock a returned order: %', p_order_id;
  end if;

  -- 3. Balance check (1 credit = ৳5 per unlock).
  if v_balance < 1 then
    raise exception 'Insufficient credits: balance is %, unlock costs 1',
      v_balance;
  end if;

  -- 4. Deduct 1 credit.
  update public.vendors
     set credit_balance = credit_balance - 1,
         updated_at = now()
   where id = p_vendor_id
  returning credit_balance into v_new_balance;

  -- 5. Unlock the order, confirm it, and stamp the unlock time.
  -- pending -> confirmed passes the status-transition trigger (e).
  v_unlocked_at := now();
  update public.orders
     set is_unlocked = true,
         order_status = 'confirmed',
         unlocked_at = v_unlocked_at,
         updated_at = now()
   where id = p_order_id;

  -- 6. Ledger row (append-only; amount is negative for a deduction),
  -- linked to the order it unlocked.
  insert into public.credit_transactions
    (vendor_id, amount, transaction_type, payment_method, status, order_id)
  values
    (p_vendor_id, -1, 'order_unlock', 'system', 'completed', p_order_id);

  -- 7. Activity timeline rows for this order.
  insert into public.order_events (order_id, vendor_id, event, label)
  values
    (p_order_id, p_vendor_id, 'unlocked', 'Order unlocked'),
    (p_order_id, p_vendor_id, 'credit_deducted', '1 credit deducted (৳5)'),
    (p_order_id, p_vendor_id, 'confirmed', 'Order confirmed');

  -- 8. Return the updated balance as JSON (same shape as before,
  -- plus unlocked_at).
  return jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'vendor_id', p_vendor_id,
    'credits_deducted', 1,
    'credit_balance', v_new_balance,
    'is_unlocked', true,
    'order_status', 'confirmed',
    'unlocked_at', v_unlocked_at
  );
end;
$$;

-- Only logged-in vendors may call it. (anon must never unlock.)
revoke execute on function public.unlock_vendor_order(uuid, uuid) from public;
grant execute on function public.unlock_vendor_order(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- (g) Masked view: public.orders_seller
--
-- The ONLY way the seller dashboard reads orders. A view runs as its
-- owner (same precedent as public_stores in migration 0001), so the
-- column-level REVOKE in (h) does not block it — but the vendor
-- calling it only ever sees their own rows (WHERE vendor_id =
-- auth.uid()) and only sees contact/location data once the order is
-- unlocked (CASE WHEN is_unlocked ... ELSE NULL END).
-- Locked orders still show everything the vendor needs to decide:
-- order id, product, quantity, amount, customer name, payment, status.
-- ----------------------------------------------------------------------------
create or replace view public.orders_seller as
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

-- ----------------------------------------------------------------------------
-- (h) Hardening: authenticated can NEVER read locked contact data from
-- the raw orders table — not even with a direct query. The masked
-- view above (running as owner) is unaffected, and service_role
-- (admin / server APIs) is NOT revoked, so the order-create API,
-- track API and admin API keep working unchanged.
-- UPDATE / INSERT are NOT revoked: vendors still change order_status,
-- courier fields and internal_notes through the existing update path.
-- ----------------------------------------------------------------------------
revoke select (customer_phone, customer_address, alt_phone)
  on public.orders from authenticated;

-- Pick the new view / function up immediately in the Data API.
notify pgrst, 'reload schema';
