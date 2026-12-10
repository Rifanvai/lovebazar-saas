-- ============================================================================
-- Love Bazar SaaS — Migration 0006: Store Customize theme settings
-- NEW CREDIT MODEL (decided 2026-12-10): 1 Credit = ৳5, unlock = 1 credit.
-- This migration is unrelated to credits; it adds the seller store-design
-- settings used by the dashboard "Store Customize" module (Module 5).
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this file → Run.
-- Safe to re-run (IF NOT EXISTS / DROP VIEW + CREATE VIEW + GRANTs).
-- ============================================================================

-- 1. theme_settings JSONB on vendors (one JSON per store: theme, colours,
--    banners, sections, display, trust/social, SEO). Default '{}' so every
--    existing vendor works without a migration of their row.
alter table public.vendors
  add column if not exists theme_settings jsonb not null default '{}'::jsonb;

-- 2. Expose theme_settings through the public storefront view (safe: it is
--    design data only, no secrets). Rebuild the view the same way 0004 did,
--    keeping every existing column and adding theme_settings.
drop view if exists public.public_stores;
create view public.public_stores as
select
  id,
  store_name,
  store_slug,
  logo_url,
  phone,
  fb_pixel_id,
  tiktok_pixel_id,
  whatsapp_number,
  theme_settings,
  is_active,
  created_at
from public.vendors
where is_active = true;

grant select on public.public_stores to anon, authenticated;
