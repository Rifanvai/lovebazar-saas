-- ============================================================================
-- Love Bazar SaaS — Migration 0015: Store publish flag (Module M8)
-- Store URL & publishing (Store Builder V2, prompt §11).
--
-- WHAT IT DOES — wires vendors.is_published (added by migration
-- 0014, boolean, default true) into ALL THREE public visibility
-- filters, so unpublishing a store really hides it. Filtering in
-- only one place would leak products:
--
--   1. public_stores view: rebuilt (same 0014 definition) with the
--      filter `is_active = true AND is_published = true`. Every
--      public page reads the store through this view, and the signup
--      slug pre-check reads it too.
--   2. products_public_read policy: anon/authenticated product reads
--      now also require the vendor's is_published = true, so an
--      unpublished store's products cannot be read directly through
--      the Data API even by someone who knows a product id.
--   3. Storefront queries (app code, same module): [store_slug] and
--      [store_slug]/[product_slug] both require is_published = true
--      as well as is_active = true.
--
-- PRECEDENCE (the rule the UI states, and this migration enforces):
--   is_active = admin suspend / vendor pause (My Store switch).
--   is_published = vendor publish control (Store Customize →
--   Overview → Store visibility). EITHER one off hides the store
--   and all its products from the public; BOTH must be on for the
--   public storefront. Unpublishing deletes nothing — design,
--   products, orders and the store link are untouched, and the
--   vendor's own dashboard keeps working (it reads the vendors row
--   directly, not this view).
--
-- SIDE EFFECT, CHECKED SAFE: the signup slug pre-check reads
-- public_stores, so an unpublished store's slug no longer shows as
-- taken there. That is fine — vendors.store_slug is UNIQUE and
-- /api/auth/signup already maps a 23505 on store_slug to a clean
-- "This store link is already taken" (409), so the slug still
-- cannot be stolen (same as the pre-existing gap for paused stores,
-- which the view already excluded).
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this file →
-- Run. Run migration 0014 FIRST (it adds business_category and the
-- store_templates table); this file defensively re-adds the
-- is_published column itself, so it is also safe to run on its own.
-- Safe to re-run (IF NOT EXISTS / DROP VIEW + CREATE VIEW /
-- DROP POLICY + CREATE POLICY throughout). Do NOT run against any
-- other database. Run this BEFORE deploying the M8 code: until it
-- runs, the storefront query's is_published filter has no view
-- column to read and unpublished stores are not hidden.
--
-- LOCAL ONLY until Md runs it in the Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (a) vendors.is_published — defensive re-add. Migration 0014 adds
-- this column; the IF NOT EXISTS makes this file safe to run on its
-- own and safe to re-run. Default true: existing stores keep their
-- current visibility.
-- ----------------------------------------------------------------------------
alter table public.vendors
  add column if not exists is_published boolean not null default true;

-- ----------------------------------------------------------------------------
-- (b) public_stores view: same 0014 definition + the is_published
-- filter. Draft columns are NEVER added to this view (same rule as
-- 0012/0014).
-- ----------------------------------------------------------------------------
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
  business_category,
  is_published,
  is_active,
  created_at
from public.vendors
where is_active = true
  and is_published = true;

grant select on public.public_stores to anon, authenticated;

-- ----------------------------------------------------------------------------
-- (c) products_public_read policy: anon + authenticated may read
-- ACTIVE products of ACTIVE *and PUBLISHED* stores only. Same
-- definition as migration 0001 + the vendor is_published check.
-- Without this, an unpublished store's products would still be
-- readable directly through the Data API.
-- ----------------------------------------------------------------------------
drop policy if exists "products_public_read"
  on public.products;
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
        and v.is_published = true
    )
  );

-- Pick the rebuilt view and policy up immediately in the Data API.
notify pgrst, 'reload schema';

-- ============================================================================
-- End of migration 0015. Verify with:
--   select column_name from information_schema.columns
--   where table_name = 'vendors'
--     and column_name = 'is_published';
--   select pg_get_viewdef('public.public_stores', true);
--     -- must contain "is_published = true"
--   select pg_get_expr(pol.qual, pol.polrelid)
--   from pg_policy pol
--   join pg_class cls on cls.oid = pol.polrelid
--   where cls.relname = 'products' and pol.polname = 'products_public_read';
--     -- must contain "is_published = true"
-- ============================================================================
