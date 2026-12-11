-- ============================================================================
-- Love Bazar SaaS — Migration 0014: Store Builder V2 (Module M1)
-- Template registry + business category + publish flag.
--
-- WHAT IT ADDS:
--   1. vendors.business_category (text, nullable, no default) — the
--      seller's ONE primary business category (prompt §03, 15
--      categories). NULL = not chosen yet. Changing it never touches
--      products or orders: the category lives on the vendor row only.
--   2. vendors.is_published (boolean, default true) — the vendor's own
--      publish/unpublish switch (prompt §11). Existing stores keep
--      their current visibility (default true). It is DIFFERENT from
--      vendors.is_active (admin suspend / vendor pause): is_active
--      hides the store AND its products; is_published is the vendor's
--      storefront publish control. Precedence is wired in M8
--      (storefront query + public_stores view + products_public_read
--      must ALL filter on it, or unpublishing leaks products).
--      M1 only ADDS the column — it does NOT change any visibility
--      behaviour yet.
--   3. public.store_templates — the global template library (prompt
--      §04). One row per storefront template: slug (unique), name,
--      category (one of the 15 business categories), settings jsonb
--      (the template's design values), is_active, timestamps.
--      Seeded below with the 12 current THEME_PRESETS as JSON, so
--      no design is lost when the old 12-theme gallery is replaced
--      by the new library. Layout fields (header/hero/grid variants)
--      are added by M4 — the seed carries the design values only.
--   4. public_stores view rebuilt (same 0008 definition + the two
--      new vendor columns) IN THIS FILE, so the storefront can select
--      business_category / is_published. The view still filters on
--      is_active only — M8 adds the is_published filter together
--      with the storefront query and the products policy.
--
-- ADMIN NOTE (Md, 2026-12-10): NO admin UI is built for templates
--   now — admin template management is DEFERRED, remember only.
--   Adding a new template in future = inserting one row into
--   store_templates (seed/migration) until Md says to build the
--   admin UI. That is why the table has NO vendor write policy:
--   only the service role (future admin API) can write it.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this file →
-- Run. Safe to re-run (IF NOT EXISTS / DROP POLICY + CREATE POLICY /
-- ON CONFLICT DO NOTHING throughout). Do NOT run against any other
-- database. Run this BEFORE deploying the Store Builder V2 code: the
-- dashboard reads store_templates and vendors.business_category
-- through RLS.
--
-- LOCAL ONLY until Md runs it in the Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (a) vendors: business category + publish flag (both additive only).
-- ----------------------------------------------------------------------------
alter table public.vendors
  add column if not exists business_category text;

alter table public.vendors
  add column if not exists is_published boolean not null default true;

-- ----------------------------------------------------------------------------
-- (b) store_templates: the global template library.
-- ----------------------------------------------------------------------------
create table if not exists public.store_templates (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  category   text not null default 'Other Businesses',
  settings   jsonb not null default '{}'::jsonb,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_store_templates_category_active
  on public.store_templates (category, is_active);

-- Keep updated_at fresh (reuses public.set_updated_at() from 0001 —
-- do NOT create a duplicate function).
drop trigger if exists trg_store_templates_updated_at
  on public.store_templates;
create trigger trg_store_templates_updated_at
  before update on public.store_templates
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- (c) Row-level security.
--
-- Anyone (anon + authenticated) may READ active templates — the
-- template gallery and the storefront both need them. NO vendor write
-- policy exists on purpose: sellers can never insert/update/delete
-- templates. Writes go through the service role only (future admin
-- API — deferred, not built now).
-- ----------------------------------------------------------------------------
alter table public.store_templates enable row level security;

drop policy if exists "public read active store templates"
  on public.store_templates;
create policy "public read active store templates"
  on public.store_templates
  for select
  to anon, authenticated
  using (is_active = true);

-- ----------------------------------------------------------------------------
-- (d) Grants — read-only for anon + authenticated. No write grants:
-- service_role bypasses RLS and grants for future admin writes.
-- ----------------------------------------------------------------------------
grant select on public.store_templates to anon, authenticated;

-- ----------------------------------------------------------------------------
-- (e) Seed rows — the 12 current THEME_PRESETS as JSON.
--
-- `category` is mapped to the closest of the prompt's 15 business
-- categories; the preset's ORIGINAL category label is kept inside
-- settings.categoryLabel so nothing is lost. ON CONFLICT DO NOTHING
-- makes the seeds safe to re-run and never overwrites an edited row.
-- ----------------------------------------------------------------------------
insert into public.store_templates (slug, name, category, settings) values
  ('daraz', 'Daraz Orange', 'Other Businesses',
   '{"id":"daraz","name":"Daraz Orange","tagline":"Bold & trusted — the marketplace look","categoryLabel":"General Ecommerce Store","primary":"#F85606","accent":"#FF6A00","secondary":"#111827","background":"#FFFFFF","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#F85606","#FF6A00","#FFFFFF"]}'::jsonb),
  ('emerald', 'Emerald', 'Grocery & Food',
   '{"id":"emerald","name":"Emerald","tagline":"Fresh & calm — grocery, organic, health","categoryLabel":"Grocery Store","primary":"#059669","accent":"#10B981","secondary":"#111827","background":"#FFFFFF","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#059669","#10B981","#FFFFFF"]}'::jsonb),
  ('pink', 'Royal Pink', 'Beauty & Cosmetics',
   '{"id":"pink","name":"Royal Pink","tagline":"Soft & premium — fashion, beauty, ladies","categoryLabel":"Beauty & Cosmetics","primary":"#DB2777","accent":"#EC4899","secondary":"#111827","background":"#FFFFFF","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#DB2777","#EC4899","#FFFFFF"]}'::jsonb),
  ('dark', 'Dark Premium', 'Electronics & Gadgets',
   '{"id":"dark","name":"Dark Premium","tagline":"Luxury look — gadgets, watches, premium","categoryLabel":"Electronics Store","primary":"#111827","accent":"#F59E0B","secondary":"#111827","background":"#111827","text":"#F9FAFB","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#111827","#F59E0B","#111827"]}'::jsonb),
  ('fashion', 'Blush Boutique', 'Fashion & Clothing',
   '{"id":"fashion","name":"Blush Boutique","tagline":"Soft & stylish — fashion, clothing, ladies","categoryLabel":"Fashion Store","primary":"#C2185B","accent":"#F06292","secondary":"#111827","background":"#FFF7F9","text":"#111827","fontFamily":"jakarta","headingFont":"jakarta","buttonStyle":"pill","borderRadius":16,"shadowStyle":"soft","swatch":["#C2185B","#F06292","#FFF7F9"]}'::jsonb),
  ('electronics', 'Volt Tech', 'Electronics & Gadgets',
   '{"id":"electronics","name":"Volt Tech","tagline":"Sharp & modern — gadgets, electronics, tech","categoryLabel":"Electronics Store","primary":"#1D4ED8","accent":"#38BDF8","secondary":"#111827","background":"#F8FAFC","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#1D4ED8","#38BDF8","#F8FAFC"]}'::jsonb),
  ('beauty', 'Glow Studio', 'Beauty & Cosmetics',
   '{"id":"beauty","name":"Glow Studio","tagline":"Glow & glam — beauty, skincare, cosmetics","categoryLabel":"Beauty & Cosmetics","primary":"#7C3AED","accent":"#F472B6","secondary":"#111827","background":"#FDF4FF","text":"#111827","fontFamily":"jakarta","headingFont":"jakarta","buttonStyle":"pill","borderRadius":16,"shadowStyle":"soft","swatch":["#7C3AED","#F472B6","#FDF4FF"]}'::jsonb),
  ('grocery', 'Fresh Mart', 'Grocery & Food',
   '{"id":"grocery","name":"Fresh Mart","tagline":"Fresh & everyday — grocery, food, daily needs","categoryLabel":"Grocery Store","primary":"#15803D","accent":"#FACC15","secondary":"#111827","background":"#F0FDF4","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#15803D","#FACC15","#F0FDF4"]}'::jsonb),
  ('furniture', 'Timber Home', 'Home & Furniture',
   '{"id":"furniture","name":"Timber Home","tagline":"Warm & homely — furniture, home decor","categoryLabel":"Furniture Store","primary":"#92400E","accent":"#D97706","secondary":"#111827","background":"#FFFBEB","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":8,"shadowStyle":"soft","swatch":["#92400E","#D97706","#FFFBEB"]}'::jsonb),
  ('jewellery', 'Golden Luxe', 'Jewelry & Accessories',
   '{"id":"jewellery","name":"Golden Luxe","tagline":"Rich & elegant — jewellery, gold, premium","categoryLabel":"Jewellery Store","primary":"#111827","accent":"#D4AF37","secondary":"#111827","background":"#FFFBF0","text":"#111827","fontFamily":"jakarta","headingFont":"jakarta","buttonStyle":"pill","borderRadius":16,"shadowStyle":"strong","swatch":["#111827","#D4AF37","#FFFBF0"]}'::jsonb),
  ('general', 'Sky Store', 'Other Businesses',
   '{"id":"general","name":"Sky Store","tagline":"Clean & friendly — general store, everything","categoryLabel":"General Ecommerce Store","primary":"#0284C7","accent":"#38BDF8","secondary":"#111827","background":"#FFFFFF","text":"#111827","fontFamily":"default","headingFont":"default","buttonStyle":"rounded","borderRadius":12,"shadowStyle":"soft","swatch":["#0284C7","#38BDF8","#FFFFFF"]}'::jsonb),
  ('minimal', 'Mono Minimal', 'Other Businesses',
   '{"id":"minimal","name":"Mono Minimal","tagline":"Quiet luxury — premium minimal, clean lines","categoryLabel":"Premium Minimal Store","primary":"#111827","accent":"#6B7280","secondary":"#111827","background":"#FFFFFF","text":"#111827","fontFamily":"jakarta","headingFont":"jakarta","buttonStyle":"square","borderRadius":8,"shadowStyle":"none","swatch":["#111827","#6B7280","#FFFFFF"]}'::jsonb)
on conflict (slug) do nothing;

-- ----------------------------------------------------------------------------
-- (f) public_stores view: same 0008 definition + the two new columns.
--
-- The view still filters on is_active only. M8 adds the is_published
-- filter here AND in the storefront query AND in the products policy,
-- all together — filtering in one place alone would leak products.
-- Draft columns are NEVER added to this view (same rule as 0012).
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
where is_active = true;

grant select on public.public_stores to anon, authenticated;

-- Pick the new table and columns up immediately in the Data API.
notify pgrst, 'reload schema';

-- ============================================================================
-- End of migration 0014. Verify with:
--   select column_name from information_schema.columns
--   where table_name = 'vendors'
--     and column_name in ('business_category', 'is_published');
--   select slug, name, category from public.store_templates order by slug;
--   select column_name from information_schema.columns
--   where table_name = 'public_stores'
--     and column_name in ('business_category', 'is_published');
-- ============================================================================
