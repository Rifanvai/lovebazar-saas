-- Love Bazar SaaS — Migration 0031: new seller visibility
-- Md, 2026-12-14: a new seller logged in, uploaded a product, and
-- it did not appear on the homepage.
--
-- The homepage, storefront and products RLS all require
-- vendors.is_active = true AND vendors.is_published = true AND
-- products.is_active = true. A NULL flag fails every one of those
-- checks, so the store and all its products stay invisible even
-- though the dashboard reads a missing/null publish flag as
-- "published". NULL is never a deliberate choice — deliberate
-- unpublish/suspend/draft is FALSE and is NOT touched here.
--
-- This backfills NULL flags to true, re-asserts the column
-- defaults, and makes the flags NOT NULL so a new seller can
-- never land in the invisible state again. Flat SQL, safe to
-- re-run. Run in Supabase SQL Editor.

alter table public.vendors
  add column if not exists is_published boolean default true;

update public.vendors set is_active = true where is_active is null;
update public.vendors set is_published = true where is_published is null;
update public.products set is_active = true where is_active is null;

alter table public.vendors alter column is_active set default true;
alter table public.vendors alter column is_published set default true;
alter table public.products alter column is_active set default true;

alter table public.vendors alter column is_active set not null;
alter table public.vendors alter column is_published set not null;
alter table public.products alter column is_active set not null;

-- Verify (all three counts must be 0):
-- select count(*) from public.vendors where is_active is null or is_published is null;
-- select count(*) from public.products where is_active is null;
-- Newest sellers and their flags:
-- select store_name, store_slug, is_active, is_published, created_at
--   from public.vendors order by created_at desc limit 10;
