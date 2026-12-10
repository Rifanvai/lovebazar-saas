-- ============================================================================
-- Love Bazar SaaS — Migration 0007: Seller Dashboard tables (v2 — flat DDL)
-- ============================================================================
-- New tables the rebuilt seller dashboard needs (coupons, resellers,
-- leads, categories, reviews, support tickets, withdrawals, courier
-- accounts) + the extra columns the dashboard already sends
-- (products: buying_cost / variants / wholesale / toggles / category;
--  orders: sender_number / trx_id / 'returned' status;
--  vendors: store profile + payment details + preferred courier).
--
-- SAFE TO RUN (and safe to RE-RUN) in Supabase SQL Editor. Idempotent:
-- IF NOT EXISTS / IF EXISTS guards everywhere. Does NOT touch any
-- existing data. Do NOT run migration 0004 (flawed demo-store view).
--
-- v2 NOTE: the first version failed in the Supabase editor at the
-- FOREACH loop (LINE 219, error 42601) that built the RLS policies.
-- This version has NO do-blocks and NO dollar-quoting — every policy
-- and constraint is written out directly as plain SQL, so it pastes
-- and runs cleanly even from a phone.
-- After running, the dashboard pages that today show a "migration 0007"
-- note will save to the database permanently.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Table: coupons — vendor discount codes
-- --------------------------------------------------------------------------
create table if not exists public.coupons (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  code          text not null,
  kind          text not null default 'flat' check (kind in ('flat', 'percent')),
  value         numeric(10, 2) not null check (value >= 0),
  min_order     numeric(10, 2) not null default 0 check (min_order >= 0),
  expiry        date,
  usage_limit   integer not null default 0 check (usage_limit >= 0),
  used          integer not null default 0 check (used >= 0),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint coupons_vendor_code_unique unique (vendor_id, code)
);
create index if not exists coupons_vendor_idx on public.coupons (vendor_id);

-- --------------------------------------------------------------------------
-- Table: resellers — vendors who resell this store's products
-- --------------------------------------------------------------------------
create table if not exists public.resellers (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  name          text not null,
  shop          text not null default '',
  orders        integer not null default 0 check (orders >= 0),
  earned        numeric(10, 2) not null default 0 check (earned >= 0),
  margin_pct    numeric(5, 2) not null default 10 check (margin_pct >= 0 and margin_pct <= 50),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists resellers_vendor_idx on public.resellers (vendor_id);

-- --------------------------------------------------------------------------
-- Table: leads — abandoned checkouts (customers who started, didn't finish)
-- --------------------------------------------------------------------------
create table if not exists public.leads (
  id              uuid primary key default gen_random_uuid(),
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  customer_name   text not null,
  customer_phone  text not null,
  product_title   text not null default 'Product',
  product_img     text,
  contacted       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists leads_vendor_idx on public.leads (vendor_id);

-- --------------------------------------------------------------------------
-- Table: categories — vendor product categories
-- --------------------------------------------------------------------------
create table if not exists public.categories (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  name          text not null,
  slug          text not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint categories_vendor_slug_unique unique (vendor_id, slug)
);
create index if not exists categories_vendor_idx on public.categories (vendor_id);

-- --------------------------------------------------------------------------
-- Table: reviews — customer product reviews (moderated by the vendor)
-- --------------------------------------------------------------------------
create table if not exists public.reviews (
  id              uuid primary key default gen_random_uuid(),
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  product_id      uuid references public.products (id) on delete set null,
  product_title   text not null default 'Product',
  customer_name   text not null,
  rating          integer not null check (rating between 1 and 5),
  comment         text not null default '',
  status          text not null default 'pending'
                  check (status in ('pending', 'approved', 'hidden', 'reported')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists reviews_vendor_idx on public.reviews (vendor_id);
create index if not exists reviews_product_idx on public.reviews (product_id);

-- --------------------------------------------------------------------------
-- Table: support_tickets — vendor help-desk tickets
-- --------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  subject       text not null,
  message       text not null,
  status        text not null default 'open'
                check (status in ('open', 'answered', 'closed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists support_tickets_vendor_idx on public.support_tickets (vendor_id);

-- --------------------------------------------------------------------------
-- Table: withdrawals — vendor earnings withdrawal requests (admin approves)
-- --------------------------------------------------------------------------
create table if not exists public.withdrawals (
  id              uuid primary key default gen_random_uuid(),
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  amount          numeric(10, 2) not null check (amount > 0),
  method          text not null check (method in ('bkash', 'nagad', 'bank')),
  account_number  text not null,
  status          text not null default 'pending'
                  check (status in ('pending', 'approved', 'rejected', 'paid')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists withdrawals_vendor_idx on public.withdrawals (vendor_id);

-- --------------------------------------------------------------------------
-- Table: courier_accounts — one row per vendor per courier provider.
-- API credentials live here (vendor-isolated by RLS) — never in code.
-- --------------------------------------------------------------------------
create table if not exists public.courier_accounts (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     uuid not null references public.vendors (id) on delete cascade,
  provider      text not null check (provider in ('steadfast', 'pathao', 'redx', 'ecourier')),
  api_key       text not null default '',
  api_secret    text not null default '',
  store_id      text not null default '',
  is_preferred  boolean not null default false,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint courier_vendor_provider_unique unique (vendor_id, provider)
);
create index if not exists courier_accounts_vendor_idx on public.courier_accounts (vendor_id);

-- --------------------------------------------------------------------------
-- Vendors: store profile + payment details + preferred courier
-- --------------------------------------------------------------------------
alter table public.vendors add column if not exists banner_url       text;
alter table public.vendors add column if not exists description      text;
alter table public.vendors add column if not exists business_address text;
alter table public.vendors add column if not exists social_links     jsonb not null default '{}'::jsonb;
alter table public.vendors add column if not exists payment_details  jsonb not null default '{}'::jsonb;
alter table public.vendors add column if not exists preferred_courier text;

-- --------------------------------------------------------------------------
-- Products: buying cost, variants, wholesale, toggles, category
-- (the dashboard form already collects these; they were local-only)
-- --------------------------------------------------------------------------
alter table public.products add column if not exists buying_cost         numeric(10, 2) not null default 0 check (buying_cost >= 0);
alter table public.products add column if not exists variants            jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists wholesale_price     numeric(10, 2) check (wholesale_price >= 0);
alter table public.products add column if not exists open_box_check      boolean not null default true;
alter table public.products add column if not exists pinned              boolean not null default false;
alter table public.products add column if not exists allow_resellers     boolean not null default false;
alter table public.products add column if not exists free_delivery_above numeric(10, 2) check (free_delivery_above >= 0);
alter table public.products add column if not exists category_id         uuid references public.categories (id) on delete set null;
create index if not exists products_category_idx on public.products (category_id);

-- --------------------------------------------------------------------------
-- Orders: bKash/Nagad sender + TrxID (collected at checkout), the courier
-- name recorded when an order ships, and the 'returned' status the
-- dashboard offers (0001's check lacked it).
-- Plain drop + add (no do-block): safe to re-run.
-- --------------------------------------------------------------------------
alter table public.orders add column if not exists sender_number text;
alter table public.orders add column if not exists trx_id        text;
alter table public.orders add column if not exists courier_name text;
alter table public.orders drop constraint if exists orders_order_status_check;
alter table public.orders add constraint orders_order_status_check
  check (order_status in ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned'));

-- ============================================================================
-- Row Level Security — every new table is vendor-isolated:
-- a vendor sees and edits ONLY their own rows (auth.uid() = vendor_id).
-- ============================================================================
alter table public.coupons enable row level security;
alter table public.resellers enable row level security;
alter table public.leads enable row level security;
alter table public.categories enable row level security;
alter table public.reviews enable row level security;
alter table public.support_tickets enable row level security;
alter table public.withdrawals enable row level security;
alter table public.courier_accounts enable row level security;

-- Vendor-owned tables: full access to own rows, nothing else.
-- (Written out one by one — no loop — so it runs anywhere.)
drop policy if exists "coupons_vendor_all" on public.coupons;
create policy "coupons_vendor_all" on public.coupons for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);
drop policy if exists "resellers_vendor_all" on public.resellers;
create policy "resellers_vendor_all" on public.resellers for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);
drop policy if exists "leads_vendor_all" on public.leads;
create policy "leads_vendor_all" on public.leads for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);
drop policy if exists "categories_vendor_all" on public.categories;
create policy "categories_vendor_all" on public.categories for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);
drop policy if exists "reviews_vendor_all" on public.reviews;
create policy "reviews_vendor_all" on public.reviews for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);
drop policy if exists "support_tickets_vendor_all" on public.support_tickets;
create policy "support_tickets_vendor_all" on public.support_tickets for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);
drop policy if exists "courier_accounts_vendor_all" on public.courier_accounts;
create policy "courier_accounts_vendor_all" on public.courier_accounts for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);

-- Withdrawals: vendors read + submit their own requests (pending only);
-- they never update/delete them — admin / service_role handles approval.
drop policy if exists "withdrawals_vendor_select" on public.withdrawals;
create policy "withdrawals_vendor_select"
  on public.withdrawals for select to authenticated
  using (auth.uid() = vendor_id);
drop policy if exists "withdrawals_vendor_insert" on public.withdrawals;
create policy "withdrawals_vendor_insert"
  on public.withdrawals for insert to authenticated
  with check (
    auth.uid() = vendor_id
    and status = 'pending'
    and amount > 0
  );

-- Public reads the storefront needs: active categories + approved reviews.
-- (The storefront does not read these yet; the policies keep it possible
-- without exposing vendor-private rows.)
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read"
  on public.categories for select to anon, authenticated
  using (true);
drop policy if exists "reviews_public_read" on public.reviews;
create policy "reviews_public_read"
  on public.reviews for select to anon, authenticated
  using (status = 'approved');

-- ============================================================================
-- Grants (explicit, so the API roles can reach the new tables)
-- ============================================================================
grant select, insert, update, delete
  on public.coupons, public.resellers, public.leads, public.categories,
     public.reviews, public.support_tickets, public.withdrawals,
     public.courier_accounts
  to authenticated;
grant select on public.categories, public.reviews to anon;

-- ============================================================================
-- End of migration 0007. Verify with:
--   select table_name from information_schema.tables
--   where table_schema = 'public'
--     and table_name in ('coupons','resellers','leads','categories',
--                        'reviews','support_tickets','withdrawals',
--                        'courier_accounts');
-- ============================================================================
