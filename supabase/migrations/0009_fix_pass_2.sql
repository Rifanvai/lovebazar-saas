-- ============================================================================
-- Love Bazar SaaS — Migration 0009: Fix-pass 2 (atomic stock / coupons /
-- review + link-click + lead hardening, credit ledger fix)
-- ============================================================================
-- Closes the gaps the re-audit found in the API layer:
--   * adjust_stock() — ONE guarded UPDATE decrements stock atomically
--     (concurrent orders can no longer both spend the same units) and
--     keeps the matching variants[] entry in sync. Replaces the
--     read-modify-write stock logic in POST /api/orders/create.
--   * increment_coupon_used() — atomic coupon `used` increment that
--     refuses when the usage limit is hit (usage_limit 0 = unlimited,
--     same rule as /api/coupons/validate). decrement_coupon_used() is
--     the compensation helper: if an order insert fails AFTER the
--     coupon was incremented, the use is given back.
--   * set_preferred_courier() — one transaction: clear is_preferred on
--     all of the vendor's courier_accounts, then upsert the chosen
--     provider as preferred (and keep vendors.preferred_courier in
--     sync, since the dashboard used to write only that column).
--   * NOTE: no request_withdrawal() RPC — the withdrawal model was
--     removed. Money goes directly to the seller (COD cash from the
--     courier, bKash/Nagad straight to the seller's own number), so
--     Love Bazar never holds seller money and there is nothing to
--     withdraw. The withdrawals table (migration 0007) stays unused.
--   * orders.variant + orders.reseller_margin_pct + leads.product_id.
--   * support_tickets vendor UPDATE policy — only created when no
--     UPDATE/ALL policy exists yet (migration 0007 already ships a
--     FOR ALL policy, so this is a no-op on a 0007 database; the guard
--     keeps the file re-runnable on a pre-0007 database).
--   * adjust_vendor_credits() now writes transaction_type 'adjustment'
--     instead of 'recharge', so manual Add/Deduct credits no longer
--     inflate "Total Credits Sold" / "Total Revenue" in /api/admin
--     stats. The credit_transactions CHECK constraint is widened to
--     allow the new value (the vendor insert RLS policy still only
--     allows real 'recharge' rows — adjustments go through this
--     SECURITY DEFINER function only).
--
-- SAFE TO RUN (and safe to RE-RUN) in Supabase SQL Editor. Idempotent:
-- IF NOT EXISTS / CREATE OR REPLACE guards everywhere. Does NOT touch
-- any existing data. Flat DDL except for the one guarded DO block for
-- the support_tickets policy (a plain CREATE POLICY would error on
-- re-run if the policy already existed).
-- ============================================================================

-- --------------------------------------------------------------------------
-- Columns: orders.variant, orders.reseller_margin_pct, leads.product_id
-- --------------------------------------------------------------------------
alter table public.orders add column if not exists variant text;
alter table public.orders add column if not exists reseller_margin_pct numeric(5, 2);
alter table public.leads add column if not exists product_id uuid;

-- --------------------------------------------------------------------------
-- RPC: adjust_stock(p_product_id, p_qty_delta, p_variant)
-- Atomically adds p_qty_delta to stock_quantity in ONE guarded UPDATE.
-- A negative delta only applies when stock_quantity + delta >= 0, so
-- stock can never go below 0 and two concurrent orders can never both
-- spend the same units (the UPDATE takes the row lock; the guard is
-- evaluated under it). Returns false when the product is missing or
-- there is not enough stock.
--
-- Variants are stored in products.variants as jsonb: an array of
-- { size, color, stock } (see mapProductRow in app/dashboard/_lib/
-- data.tsx). The storefront sends the chosen variant as one string,
-- e.g. "Size: M, Color: Red" (see app/[store_slug]/[product_slug]/
-- page.tsx). When p_variant parses to a size and/or a color, the
-- matching variants[] entry is adjusted by the same delta, clamped
-- at >= 0. When no entry matches (or the string parses to nothing),
-- the total still adjusts and the function still returns true — the
-- total is authoritative, the variant breakdown is best-effort.
-- --------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_qty_delta integer,
  p_variant text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_size text;
  v_color text;
  v_ok boolean := false;
begin
  if p_qty_delta = 0 then
    return true;
  end if;

  if p_variant is not null and btrim(p_variant) <> '' then
    v_size := nullif(btrim(substring(p_variant from 'Size:[[:space:]]*([^,]+)')), '');
    v_color := nullif(btrim(substring(p_variant from 'Color:[[:space:]]*(.+)$')), '');
  end if;

  update public.products
     set stock_quantity = stock_quantity + p_qty_delta,
         variants = case
           -- No identifiable variant: leave the breakdown untouched.
           when v_size is null and v_color is null then variants
           else (
             select coalesce(jsonb_agg(
               case
                 when (v_size is null or (v ->> 'size') = v_size)
                  and (v_color is null or (v ->> 'color') = v_color)
                 then jsonb_set(
                        v,
                        '{stock}',
                        to_jsonb(greatest(0, coalesce((v ->> 'stock')::numeric, 0) + p_qty_delta))
                      )
                 else v
               end
             ), '[]'::jsonb)
               from jsonb_array_elements(coalesce(variants, '[]'::jsonb)) as v
           )
         end
   where id = p_product_id
     and (p_qty_delta >= 0 or stock_quantity + p_qty_delta >= 0);

  v_ok := found;
  return v_ok;
end;
$$;

revoke execute on function public.adjust_stock(uuid, integer, text) from public;
grant execute on function public.adjust_stock(uuid, integer, text) to service_role;

-- --------------------------------------------------------------------------
-- RPC: increment_coupon_used(p_coupon_id)
-- Atomically bumps coupons.used by 1, but only while the usage limit
-- allows it (usage_limit 0 = unlimited, same rule as
-- /api/coupons/validate). Returns false when the coupon is missing or
-- the limit was just hit — the caller must fail the order, not silently
-- drop the discount.
-- --------------------------------------------------------------------------
create or replace function public.increment_coupon_used(p_coupon_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean := false;
begin
  update public.coupons
     set used = used + 1
   where id = p_coupon_id
     and (usage_limit is null or usage_limit <= 0 or used < usage_limit);

  v_ok := found;
  return v_ok;
end;
$$;

revoke execute on function public.increment_coupon_used(uuid) from public;
grant execute on function public.increment_coupon_used(uuid) to service_role;

-- --------------------------------------------------------------------------
-- RPC: decrement_coupon_used(p_coupon_id)
-- Compensation helper for POST /api/orders/create: if the order insert
-- fails AFTER increment_coupon_used succeeded, the consumed use is
-- given back (clamped at 0). Atomic, no read-modify-write.
-- --------------------------------------------------------------------------
create or replace function public.decrement_coupon_used(p_coupon_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.coupons
     set used = greatest(0, used - 1)
   where id = p_coupon_id;
end;
$$;

revoke execute on function public.decrement_coupon_used(uuid) from public;
grant execute on function public.decrement_coupon_used(uuid) to service_role;

-- --------------------------------------------------------------------------
-- RPC: set_preferred_courier(p_vendor_id, p_provider)
-- One transaction: clear is_preferred on all of this vendor's
-- courier_accounts rows, then upsert the (vendor_id, provider) row as
-- preferred. The upsert supplies every NOT NULL column (see migration
-- 0007: api_key / api_secret / store_id default to ''), so a vendor
-- can pick a preferred courier before entering any API credentials.
-- An unknown provider fails the provider CHECK constraint and the
-- whole transaction rolls back. vendors.preferred_courier is kept in
-- sync because the dashboard used to write only that column while
-- shipping reads courier_accounts.is_preferred.
-- --------------------------------------------------------------------------
create or replace function public.set_preferred_courier(
  p_vendor_id uuid,
  p_provider text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.courier_accounts
     set is_preferred = false
   where vendor_id = p_vendor_id;

  insert into public.courier_accounts
    (vendor_id, provider, api_key, api_secret, store_id, is_preferred, is_active)
  values
    (p_vendor_id, p_provider, '', '', '', true, true)
  on conflict (vendor_id, provider)
  do update set is_preferred = true, updated_at = now();

  update public.vendors
     set preferred_courier = p_provider
   where id = p_vendor_id;
end;
$$;

revoke execute on function public.set_preferred_courier(uuid, text) from public;
grant execute on function public.set_preferred_courier(uuid, text) to service_role;

-- --------------------------------------------------------------------------
-- Support tickets: vendors must be able to UPDATE their own tickets
-- (so a vendor follow-up reply can re-open one). Migration 0007
-- already ships a FOR ALL policy on this table, which covers UPDATE —
-- so on a 0007 database this block is a no-op. The guard keeps the
-- file re-runnable and safe on a database without that policy.
-- --------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'support_tickets'
       and cmd in ('UPDATE', 'ALL')
  ) then
    create policy "support_tickets_vendor_update"
      on public.support_tickets for update to authenticated
      using (auth.uid() = vendor_id)
      with check (auth.uid() = vendor_id);
  end if;
end $$;

-- --------------------------------------------------------------------------
-- Credit ledger: manual adjustments must NOT count as sales.
-- adjust_vendor_credits (migration 0003) wrote its ledger row as
-- transaction_type 'recharge', status 'completed', so every admin
-- Add/Deduct inflated "Total Credits Sold" / "Total Revenue" in
-- /api/admin stats. Widen the CHECK constraint first (migration 0001
-- only allowed signup_bonus / recharge / order_unlock), then replace
-- the function so manual adjustments write 'adjustment' instead.
-- The vendor INSERT RLS policy still only allows real 'recharge'
-- rows; adjustments are written by this SECURITY DEFINER function
-- only, and /api/admin stats already filters transaction_type =
-- 'recharge', so it now counts real recharges only.
-- --------------------------------------------------------------------------
alter table public.credit_transactions
  drop constraint if exists credit_transactions_transaction_type_check;
alter table public.credit_transactions
  add constraint credit_transactions_transaction_type_check
  check (transaction_type in ('signup_bonus', 'recharge', 'order_unlock', 'adjustment'));

-- ----------------------------------------------------------------------------
-- adjust_vendor_credits(p_vendor_id UUID, p_amount INTEGER)
-- (Same as migration 0003, except the ledger row is now
-- transaction_type 'adjustment' — see the note above.)
-- Manual support adjustment (add or deduct). Atomic: balance update +
-- ledger row happen in the same transaction; any failure rolls both back.
-- ----------------------------------------------------------------------------
create or replace function public.adjust_vendor_credits(
  p_vendor_id uuid,
  p_amount integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance integer;
  v_trx_id      text;
begin
  if p_amount = 0 then
    raise exception 'Adjustment amount cannot be zero';
  end if;

  -- Lock the vendor row and apply the adjustment. Raising below (if the
  -- balance would go negative) rolls this update back automatically.
  update public.vendors
     set credit_balance = credit_balance + p_amount
   where id = p_vendor_id
  returning credit_balance into v_new_balance;

  if not found then
    raise exception 'Vendor not found: %', p_vendor_id;
  end if;

  if v_new_balance < 0 then
    raise exception 'Adjustment would make the balance negative (% credits)',
      v_new_balance;
  end if;

  -- Auditable ledger row (manual adjustment, completed immediately).
  -- transaction_type 'adjustment' (NOT 'recharge') so admin stats
  -- never count free/manual credits as credits sold or revenue.
  v_trx_id := 'MANUAL-' || to_char(now(), 'YYYYMMDDHH24MISS');

  insert into public.credit_transactions
    (vendor_id, amount, transaction_type, payment_method, sender_number,
     trx_id, status)
  values
    (p_vendor_id, p_amount, 'adjustment', 'system', null, v_trx_id,
     'completed');

  return jsonb_build_object(
    'vendor_id', p_vendor_id,
    'amount', p_amount,
    'new_balance', v_new_balance,
    'trx_id', v_trx_id
  );
end;
$$;

revoke execute on function public.adjust_vendor_credits(uuid, integer) from public;
grant execute on function public.adjust_vendor_credits(uuid, integer) to service_role;

-- ============================================================================
-- End of migration 0009. Verify with:
--   select proname, pg_get_function_arguments(oid)
--     from pg_proc where proname in ('adjust_stock',
--       'increment_coupon_used', 'decrement_coupon_used',
--       'set_preferred_courier');
--   select column_name from information_schema.columns
--   where table_name = 'orders'
--     and column_name in ('variant', 'reseller_margin_pct');
--   select column_name from information_schema.columns
--   where table_name = 'leads' and column_name = 'product_id';
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.credit_transactions'::regclass
--     and contype = 'c';
-- ============================================================================
