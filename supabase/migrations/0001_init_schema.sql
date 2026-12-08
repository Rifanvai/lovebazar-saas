-- ============================================================================
-- Love Bazar SaaS — Part 1: Database Schema (Supabase / PostgreSQL)
-- Multi-Vendor Mini-Store & Single-Product Landing Page Builder
-- for F-commerce sellers in Bangladesh (scalable globally).
--
-- HOW TO APPLY
--   1. Supabase Dashboard -> SQL Editor -> paste this file -> Run.
--   2. Then run database/functions/unlock_vendor_order.sql the same way.
--   3. Do NOT run the functions file before this file (it depends on
--      the tables created here).
--
-- BUSINESS RULES ENCODED HERE
--   - 1 Credit = 1 BDT (৳1). credit_balance is an integer count of credits.
--   - New vendors start with 25 credits (credit_balance DEFAULT 25) and
--     the signup bonus is logged in credit_transactions by the trigger
--     trg_vendors_signup_bonus (type 'signup_bonus', amount +25).
--   - Orders start locked (is_unlocked = false). Only the RPC function
--     unlock_vendor_order() may flip is_unlocked (column-level REVOKE
--     below blocks vendors from updating it directly). Customer phone
--     masking is enforced in the API layer (see README.md) — the table
--     stores the real phone, the API only reveals it when is_unlocked.
--   - vendors.id is intended to equal auth.users.id (Supabase Auth).
--     Every RLS policy below relies on auth.uid() = vendors.id.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Extensions
-- ----------------------------------------------------------------------------
create extension if not exists "pgcrypto";  -- gen_random_uuid()

-- ----------------------------------------------------------------------------
-- Helper: keep updated_at fresh on every UPDATE
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- Table: vendors
-- One row per seller. id = Supabase Auth user id (auth.users.id).
-- ============================================================================
create table if not exists public.vendors (
  id               uuid primary key default gen_random_uuid(),
  full_name        text not null,
  phone            text not null unique,
  email            text not null,
  store_name       text not null,
  store_slug       text not null unique,
  logo_url         text,
  credit_balance   integer not null default 25 check (credit_balance >= 0),
  fb_pixel_id      text,
  fb_capi_token    text,
  tiktok_pixel_id  text,
  whatsapp_number  text,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- Store slugs appear in public URLs (/[store_slug]) — lowercase
  -- letters, digits and single hyphens only.
  constraint store_slug_format
    check (store_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

-- ============================================================================
-- Table: products
-- One row per product listing. A vendor's product slugs are unique
-- per vendor (two vendors may both use slug 'combo-offer').
-- ============================================================================
create table if not exists public.products (
  id                      uuid primary key default gen_random_uuid(),
  vendor_id               uuid not null
                          references public.vendors (id) on delete cascade,
  title                   text not null,
  slug                    text not null,
  regular_price           numeric(10, 2) not null check (regular_price >= 0),
  offer_price             numeric(10, 2) check (offer_price >= 0),
  stock_quantity          integer not null default 0 check (stock_quantity >= 0),
  images                  text[] not null default '{}',
  video_url               text,
  description             text,
  bullet_benefits         text[] not null default '{}',
  review_images           text[] not null default '{}',
  delivery_inside_dhaka   numeric(10, 2) not null default 0
                          check (delivery_inside_dhaka >= 0),
  delivery_outside_dhaka  numeric(10, 2) not null default 0
                          check (delivery_outside_dhaka >= 0),
  is_active               boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint products_vendor_slug_unique unique (vendor_id, slug),
  constraint products_offer_le_regular
    check (offer_price is null or offer_price <= regular_price),
  constraint products_slug_format
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

-- ============================================================================
-- Table: orders
-- One row per customer order placed from a product landing page.
-- order_number is a human-friendly sequential number (LB-1001 style
-- numbers are formatted in the app; the raw sequence lives here).
-- ============================================================================
create table if not exists public.orders (
  id                    uuid primary key default gen_random_uuid(),
  order_number          bigint generated always as identity,
  vendor_id             uuid not null
                        references public.vendors (id) on delete cascade,
  product_id            uuid not null
                        references public.products (id) on delete restrict,
  quantity              integer not null default 1 check (quantity > 0),
  customer_name         text not null,
  customer_phone        text not null,
  customer_address      text not null,
  delivery_zone         text not null
                        check (delivery_zone in ('inside_dhaka', 'outside_dhaka')),
  delivery_charge       numeric(10, 2) not null default 0
                        check (delivery_charge >= 0),
  total_amount          numeric(10, 2) not null check (total_amount >= 0),
  payment_method        text not null default 'COD',
  customer_success_rate integer
                        check (customer_success_rate is null
                               or customer_success_rate between 0 and 100),
  order_status          text not null default 'pending'
                        check (order_status in
                               ('pending', 'confirmed', 'shipped',
                                'delivered', 'cancelled')),
  is_unlocked           boolean not null default false,
  courier_tracking_id   text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  constraint orders_order_number_unique unique (order_number)
);

-- ============================================================================
-- Table: credit_transactions
-- Immutable money ledger. amount is signed: positive for credits added
-- (signup bonus, approved recharge), negative for credits spent
-- (order unlock = -5). Never UPDATE or DELETE rows here — corrections
-- are new rows.
-- ============================================================================
create table if not exists public.credit_transactions (
  id               uuid primary key default gen_random_uuid(),
  vendor_id        uuid not null
                   references public.vendors (id) on delete cascade,
  amount           integer not null check (amount <> 0),
  transaction_type text not null
                   check (transaction_type in
                          ('signup_bonus', 'recharge', 'order_unlock')),
  payment_method   text not null
                   check (payment_method in ('bkash', 'nagad', 'system')),
  sender_number    text,
  trx_id           text,
  status           text not null default 'pending'
                   check (status in
                          ('pending', 'approved', 'rejected', 'completed')),
  created_at       timestamptz not null default now()
);

-- ============================================================================
-- Triggers
-- ============================================================================

-- Keep updated_at fresh.
create trigger trg_vendors_updated_at
  before update on public.vendors
  for each row execute function public.set_updated_at();

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- Signup bonus: every new vendor gets 25 credits (credit_balance already
-- defaults to 25). This trigger only WRITES THE LEDGER ROW so the bonus
-- is auditable in credit_transactions.
-- SECURITY DEFINER: the inserting role (a vendor creating their own row)
-- is only allowed to INSERT 'recharge' rows via RLS (see below), so the
-- trigger runs as the function owner to write the 'signup_bonus' row.
create or replace function public.log_signup_bonus()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.credit_transactions
    (vendor_id, amount, transaction_type, payment_method, status)
  values
    (new.id, 25, 'signup_bonus', 'system', 'completed');
  return new;
end;
$$;

create trigger trg_vendors_signup_bonus
  after insert on public.vendors
  for each row execute function public.log_signup_bonus();

-- ============================================================================
-- Indexes
-- (Unique constraints above already index vendors.phone,
--  vendors.store_slug, products.(vendor_id, slug) and
--  orders.order_number — no duplicate indexes for those.)
-- ============================================================================
create index if not exists idx_products_vendor_id
  on public.products (vendor_id);

create index if not exists idx_products_active
  on public.products (is_active) where is_active = true;

create index if not exists idx_orders_vendor_id
  on public.orders (vendor_id);

create index if not exists idx_orders_product_id
  on public.orders (product_id);

create index if not exists idx_orders_status
  on public.orders (order_status);

create index if not exists idx_orders_created_at
  on public.orders (created_at desc);

create index if not exists idx_credit_tx_vendor_id
  on public.credit_transactions (vendor_id);

create index if not exists idx_credit_tx_status
  on public.credit_transactions (status);

create index if not exists idx_credit_tx_trx_id
  on public.credit_transactions (trx_id);

-- ============================================================================
-- Row Level Security (RLS)
-- Assumes vendors.id = auth.users.id. service_role bypasses RLS
-- (admin / server-side jobs). anon = logged-out storefront visitor.
-- ============================================================================
alter table public.vendors enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.credit_transactions enable row level security;

-- ---------------------------------------------------------------- vendors
-- A vendor sees and edits ONLY their own row.
create policy "vendors_select_own"
  on public.vendors
  for select to authenticated
  using (auth.uid() = id);

create policy "vendors_insert_own"
  on public.vendors
  for insert to authenticated
  with check (auth.uid() = id);

create policy "vendors_update_own"
  on public.vendors
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Hardening: a vendor must NEVER change their own credit_balance
-- directly (only the unlock RPC and admin/service_role may).
-- The RPC is SECURITY DEFINER, so it is unaffected by this REVOKE.
revoke update (credit_balance) on public.vendors from authenticated;

-- ---------------------------------------------------------------- products
-- Public storefront: anyone may read ACTIVE products of ACTIVE stores.
create policy "products_public_read"
  on public.products
  for select to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1
      from public.vendors v
      where v.id = products.vendor_id
        and v.is_active = true
    )
  );

-- Vendors manage ONLY their own products.
create policy "products_vendor_all"
  on public.products
  for all to authenticated
  using (auth.uid() = vendor_id)
  with check (auth.uid() = vendor_id);

-- ---------------------------------------------------------------- orders
-- Vendors read and update ONLY their own orders.
create policy "orders_vendor_select"
  on public.orders
  for select to authenticated
  using (auth.uid() = vendor_id);

create policy "orders_vendor_update"
  on public.orders
  for update to authenticated
  using (auth.uid() = vendor_id)
  with check (auth.uid() = vendor_id);

-- Public checkout: a logged-out shopper may CREATE an order.
-- New orders are always locked, pending and COD — the WITH CHECK
-- below makes that unforgeable from the client.
create policy "orders_public_insert"
  on public.orders
  for insert to anon, authenticated
  with check (
    is_unlocked = false
    and order_status = 'pending'
    and payment_method = 'COD'
  );

-- Hardening: only the unlock RPC (SECURITY DEFINER) may flip
-- is_unlocked. Vendors change order_status / courier_tracking_id
-- through the update policy above, but never the lock itself.
revoke update (is_unlocked) on public.orders from authenticated;

-- ------------------------------------------------------- credit_transactions
-- Vendors read ONLY their own ledger.
create policy "credit_tx_vendor_select"
  on public.credit_transactions
  for select to authenticated
  using (auth.uid() = vendor_id);

-- Vendors may SUBMIT a recharge request (bKash / Nagad, pending).
-- 'signup_bonus' and 'order_unlock' rows are written only by the
-- trigger / RPC (SECURITY DEFINER), never by the vendor directly.
create policy "credit_tx_vendor_insert_recharge"
  on public.credit_transactions
  for insert to authenticated
  with check (
    auth.uid() = vendor_id
    and transaction_type = 'recharge'
    and status = 'pending'
    and payment_method in ('bkash', 'nagad')
    and amount > 0
  );

-- No UPDATE / DELETE policy for vendors: the ledger is append-only.
-- Approvals and balance changes happen via admin / service_role only.

-- ============================================================================
-- Public store directory (safe columns only)
-- The vendors table holds secrets (fb_capi_token) so it has NO public
-- SELECT policy. Storefront pages read store info through this view,
-- which exposes only public fields of active stores.
-- (In Postgres 15 / Supabase, a view runs as its owner, so it is not
-- blocked by the RLS policies on the underlying vendors table.)
-- ============================================================================
create or replace view public.public_stores as
select
  id,
  store_name,
  store_slug,
  logo_url,
  whatsapp_number,
  is_active,
  created_at
from public.vendors
where is_active = true;

grant select on public.public_stores to anon, authenticated;

-- ============================================================================
-- End of schema. Next: run database/functions/unlock_vendor_order.sql
-- ============================================================================
