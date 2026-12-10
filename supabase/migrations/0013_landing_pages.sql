-- ============================================================================
-- Love Bazar SaaS — Migration 0013: Product Landing Page Builder (Module 1)
-- Database — product_landing_pages + landing_page_versions +
-- landing_page_events.
--
-- WHAT IT ADDS:
--   1. public.product_landing_pages — one row per landing-page design
--      for a product. A product keeps its existing URL
--      (/{store_slug}/{product_slug}); the builder customizes that
--      page with a per-product template + sections + draft/published
--      design. Extra rows are campaign designs selectable as the
--      active design for the product URL (no new public route).
--      is_primary marks the one primary design per product (partial
--      unique index, only where is_primary is true).
--   2. public.landing_page_versions — one row per publish, so a vendor
--      can restore an earlier design (restore always goes to DRAFT,
--      never straight to live — same pattern as store_theme_versions,
--      migration 0012).
--   3. public.landing_page_events — lightweight anonymous analytics
--      beacon events: page_view, cta_click, checkout_initiated.
--      NO PII COLUMNS — never store names, phones, addresses, or IPs
--      in this table. Unique visitors = distinct anonymous visitor_id
--      (random UUID in localStorage, never PII).
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this file →
-- Run. Safe to re-run (IF NOT EXISTS / DROP POLICY + CREATE POLICY /
-- DROP TRIGGER + CREATE TRIGGER throughout). Do NOT run against any
-- other database. Run this BEFORE deploying the landing-page builder
-- code: the dashboard reads/writes these tables through RLS.
--
-- LOCAL ONLY until Md runs it in the Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (a) product_landing_pages: per-product landing-page designs
-- ----------------------------------------------------------------------------
create table if not exists public.product_landing_pages (
  id                uuid primary key default gen_random_uuid(),
  vendor_id         uuid not null
                    references public.vendors (id) on delete cascade,
  product_id        uuid not null
                    references public.products (id) on delete cascade,
  slug              text not null,
  template          text not null default 'premium-sales',
  status            text not null default 'draft'
                    check (status in ('draft', 'published')),
  is_primary        boolean not null default true,
  sections_draft    jsonb not null default '[]'::jsonb,
  sections_published jsonb not null default '[]'::jsonb,
  seo_title         text,
  seo_description   text,
  og_image          text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (vendor_id, slug)
);

-- One primary design per product (extra rows are campaign designs).
create unique index if not exists idx_product_landing_pages_primary
  on public.product_landing_pages (vendor_id, product_id)
  where is_primary;

create index if not exists idx_product_landing_pages_vendor_product
  on public.product_landing_pages (vendor_id, product_id);

create index if not exists idx_product_landing_pages_vendor_status
  on public.product_landing_pages (vendor_id, status);

-- Keep updated_at fresh (reuses public.set_updated_at() from 0001 —
-- do NOT create a duplicate function).
drop trigger if exists trg_product_landing_pages_updated_at
  on public.product_landing_pages;
create trigger trg_product_landing_pages_updated_at
  before update on public.product_landing_pages
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- (b) landing_page_versions: publish history (restore to draft only)
-- ----------------------------------------------------------------------------
create table if not exists public.landing_page_versions (
  id              uuid primary key default gen_random_uuid(),
  landing_page_id uuid not null
                  references public.product_landing_pages (id)
                  on delete cascade,
  vendor_id       uuid not null
                  references public.vendors (id) on delete cascade,
  version_no      integer not null,
  sections        jsonb not null,
  label           text not null default '',
  created_at      timestamptz not null default now(),
  unique (landing_page_id, version_no)
);

create index if not exists idx_landing_page_versions_page_version
  on public.landing_page_versions (landing_page_id, version_no desc);

-- ----------------------------------------------------------------------------
-- (c) landing_page_events: anonymous analytics (NO PII — see header)
-- ----------------------------------------------------------------------------
create table if not exists public.landing_page_events (
  id              uuid primary key default gen_random_uuid(),
  landing_page_id uuid not null
                  references public.product_landing_pages (id)
                  on delete cascade,
  vendor_id       uuid not null
                  references public.vendors (id) on delete cascade,
  product_id      uuid not null
                  references public.products (id) on delete cascade,
  event           text not null
                  check (event in ('page_view', 'cta_click', 'checkout_initiated')),
  visitor_id      text not null default '',
  created_at      timestamptz not null default now()
);

create index if not exists idx_landing_page_events_page_event_created
  on public.landing_page_events (landing_page_id, event, created_at desc);

-- ----------------------------------------------------------------------------
-- (d) Row-level security
--
-- Vendors manage ONLY their own rows on all three tables.
-- Public (anon + authenticated) may SELECT published landing pages so
-- the public product page can read the published design (the app also
-- checks the product is_active). Events may be INSERTed by anyone
-- (anonymous beacon) but SELECTed only by the owning vendor.
-- Versions are vendor-only.
-- ----------------------------------------------------------------------------
alter table public.product_landing_pages enable row level security;
alter table public.landing_page_versions enable row level security;
alter table public.landing_page_events enable row level security;

-- Vendors: full access to their own landing pages.
drop policy if exists "vendors manage own landing pages"
  on public.product_landing_pages;
create policy "vendors manage own landing pages"
  on public.product_landing_pages
  for all
  to authenticated
  using (auth.uid() = vendor_id)
  with check (auth.uid() = vendor_id);

-- Public: read published landing pages only.
drop policy if exists "public read published landing pages"
  on public.product_landing_pages;
create policy "public read published landing pages"
  on public.product_landing_pages
  for select
  to anon, authenticated
  using (status = 'published');

-- Vendors: full access to their own landing-page versions.
drop policy if exists "vendors manage own landing page versions"
  on public.landing_page_versions;
create policy "vendors manage own landing page versions"
  on public.landing_page_versions
  for all
  to authenticated
  using (auth.uid() = vendor_id)
  with check (auth.uid() = vendor_id);

-- Vendors: read their own landing-page events.
drop policy if exists "vendors read own landing page events"
  on public.landing_page_events;
create policy "vendors read own landing page events"
  on public.landing_page_events
  for select
  to authenticated
  using (auth.uid() = vendor_id);

-- Anyone (anonymous beacon included): insert events only. The event
-- CHECK constraint limits values to page_view / cta_click /
-- checkout_initiated, and no PII column exists to abuse.
drop policy if exists "anyone insert landing page events"
  on public.landing_page_events;
create policy "anyone insert landing page events"
  on public.landing_page_events
  for insert
  to anon, authenticated
  with check (true);

-- ----------------------------------------------------------------------------
-- (e) Grants
--
-- authenticated: full CRUD on all three tables (RLS still applies).
-- anon: SELECT on product_landing_pages (published-only policy) and
-- INSERT on landing_page_events (beacon) only.
-- ----------------------------------------------------------------------------
grant select, insert, update, delete
  on public.product_landing_pages to authenticated;
grant select, insert, update, delete
  on public.landing_page_versions to authenticated;
grant select, insert, update, delete
  on public.landing_page_events to authenticated;

grant select on public.product_landing_pages to anon;
grant insert on public.landing_page_events to anon;

-- Pick the new tables up immediately in the Data API.
notify pgrst, 'reload schema';
