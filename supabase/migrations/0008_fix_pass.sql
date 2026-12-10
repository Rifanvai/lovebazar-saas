-- ============================================================================
-- Love Bazar SaaS — Migration 0008: Fix-pass tables & columns
-- ============================================================================
-- Closes the gaps the dashboard audit found:
--   * messages table (in-app chat between vendor and customer, per order)
--   * ticket_replies table (admin replies to vendor support tickets)
--   * orders: reseller attribution + coupon code + discount amount
--   * resellers: shareable `code` (partial unique index, so rows without
--     a code never conflict) + `phone` (the registration form already
--     tries to insert it and falls back without it)
--   * public_stores view: expose vendors.business_address (migration
--     0006's view did not, so the storefront could not select it)
--   * link_clicks table (store / product / category link analytics)
--   * storage bucket `product-images` (public read, authenticated write)
--
-- SAFE TO RUN (and safe to RE-RUN) in Supabase SQL Editor. Idempotent:
-- IF NOT EXISTS / IF EXISTS guards everywhere. Does NOT touch any
-- existing data. Flat DDL only — no DO blocks, no dollar-quoting —
-- so it pastes and runs cleanly even from a phone.
--
-- NOTE on the storage section: it runs in the SQL Editor as the
-- postgres role (storage schema is accessible there). If it errors
-- in your project, comment out the whole "Storage" section and create
-- the bucket instead in Dashboard -> Storage -> New bucket
-- (id `product-images`, Public bucket ON); the rest of this migration
-- is unaffected.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Table: messages — vendor <-> customer chat, scoped to one order.
-- Customers reach it only through POST /api/messages (service role);
-- vendors read/write their own rows directly (RLS below).
-- --------------------------------------------------------------------------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders (id) on delete cascade,
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  sender_role text not null check (sender_role in ('vendor', 'customer')),
  sender_name text not null default '',
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists messages_order_idx on public.messages (order_id);

-- --------------------------------------------------------------------------
-- Table: ticket_replies — replies on a vendor support ticket.
-- Vendors read + reply on their own tickets; admin replies are written
-- by the service role (no RLS bypass needed for the API).
-- --------------------------------------------------------------------------
create table if not exists public.ticket_replies (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.support_tickets (id) on delete cascade,
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  author_role text not null check (author_role in ('admin', 'vendor')),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists ticket_replies_ticket_idx on public.ticket_replies (ticket_id);

-- --------------------------------------------------------------------------
-- Orders: reseller attribution + coupon actually used + discount given.
-- discount_amount is part of total_amount's history: total_amount =
-- (subtotal - discount_amount) + delivery_charge (see /api/orders/create).
-- --------------------------------------------------------------------------
alter table public.orders add column if not exists reseller_id uuid references public.resellers (id) on delete set null;
alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0);
create index if not exists orders_reseller_idx on public.orders (reseller_id);

-- --------------------------------------------------------------------------
-- Resellers: shareable code (e.g. "RIFAN10"). Partial unique index so
-- existing rows with NULL code never conflict with each other.
-- Plus `phone`: the registration form already tries to insert it and
-- falls back without it; the column lets it persist.
-- --------------------------------------------------------------------------
alter table public.resellers add column if not exists code text;
alter table public.resellers add column if not exists phone text;
create unique index if not exists resellers_vendor_code_unique
  on public.resellers (vendor_id, code) where code is not null;

-- --------------------------------------------------------------------------
-- public_stores view: expose vendors.business_address.
-- Migration 0006 defined this view WITHOUT the column (it was added to
-- vendors by migration 0007), so the storefront could not select the
-- address directly and reads theme_settings.businessAddress instead.
-- Recreate the view with the exact 0006 definition + the new column.
-- The storefront keeps its theme_settings fallback, so this is safe
-- whether or not the view has been recreated yet.
-- --------------------------------------------------------------------------
drop view if exists public.public_stores;
create view public.public_stores as
select
  id,
  store_name,
  store_slug,
  logo_url,
  phone,
  business_address,
  fb_pixel_id,
  tiktok_pixel_id,
  whatsapp_number,
  theme_settings,
  is_active,
  created_at
from public.vendors
where is_active = true;

grant select on public.public_stores to anon, authenticated;

-- --------------------------------------------------------------------------
-- Table: link_clicks — which store / product / category links bring
-- customers. Written only through POST /api/link-click (service role),
-- so there is no anon insert policy; vendors read their own stats.
-- --------------------------------------------------------------------------
create table if not exists public.link_clicks (
  id         uuid primary key default gen_random_uuid(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  kind       text not null check (kind in ('store', 'product', 'category')),
  ref_id     text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists link_clicks_vendor_kind_idx on public.link_clicks (vendor_id, kind);

-- ============================================================================
-- Row Level Security — vendor-isolated, same pattern as migration 0007.
-- ============================================================================
alter table public.messages enable row level security;
alter table public.ticket_replies enable row level security;
alter table public.link_clicks enable row level security;

-- Messages: vendor has full access to their own rows (chat UI reads +
-- vendor replies go through the dashboard client).
drop policy if exists "messages_vendor_all" on public.messages;
create policy "messages_vendor_all" on public.messages for all to authenticated using (auth.uid() = vendor_id) with check (auth.uid() = vendor_id);

-- Ticket replies: vendor reads + writes their own replies only.
-- (Admin replies are written by the service role, which bypasses RLS.)
drop policy if exists "ticket_replies_vendor_select" on public.ticket_replies;
create policy "ticket_replies_vendor_select"
  on public.ticket_replies for select to authenticated
  using (auth.uid() = vendor_id);
drop policy if exists "ticket_replies_vendor_insert" on public.ticket_replies;
create policy "ticket_replies_vendor_insert"
  on public.ticket_replies for insert to authenticated
  with check (auth.uid() = vendor_id);

-- Link clicks: vendor reads their own click stats only.
-- (Inserts go through POST /api/link-click with the service role.)
drop policy if exists "link_clicks_vendor_select" on public.link_clicks;
create policy "link_clicks_vendor_select"
  on public.link_clicks for select to authenticated
  using (auth.uid() = vendor_id);

-- ============================================================================
-- Storage — public `product-images` bucket for product photos.
-- Public read; only signed-in vendors can upload / replace / delete.
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "product_images_public_read" on storage.objects;
create policy "product_images_public_read"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "product_images_auth_insert" on storage.objects;
create policy "product_images_auth_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images');

drop policy if exists "product_images_auth_update" on storage.objects;
create policy "product_images_auth_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-images')
  with check (bucket_id = 'product-images');

drop policy if exists "product_images_auth_delete" on storage.objects;
create policy "product_images_auth_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-images');

-- ============================================================================
-- Grants (explicit, so the API roles can reach the new tables).
-- service_role bypasses RLS and grants; these are for the vendor's
-- own authenticated client (dashboard chat / ticket replies / stats).
-- ============================================================================
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert on public.ticket_replies to authenticated;
grant select on public.link_clicks to authenticated;

-- ============================================================================
-- End of migration 0008. Verify with:
--   select table_name from information_schema.tables
--   where table_schema = 'public'
--     and table_name in ('messages', 'ticket_replies', 'link_clicks');
--   select column_name from information_schema.columns
--   where table_name = 'orders'
--     and column_name in ('reseller_id', 'coupon_code', 'discount_amount');
--   select column_name from information_schema.columns
--   where table_name = 'resellers' and column_name in ('code', 'phone');
--   select column_name from information_schema.columns
--   where table_name = 'public_stores' and column_name = 'business_address';
-- ============================================================================
