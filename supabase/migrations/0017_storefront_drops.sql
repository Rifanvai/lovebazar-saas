-- 0017: universal storefront — drop dead theme machinery
-- RUN ONLY AFTER the combined push (Dashboard upgrade + universal
-- storefront) AND live verification. It drops tables/columns the OLD
-- live code reads (store_templates, store_theme_versions,
-- theme_settings_draft, theme_settings_updated_at, business_category).
-- Running it before the push breaks the live dashboard.
-- Verified 2026-12-11 by Muse against migrations 0012
-- (store_theme_versions, theme_settings_draft, theme_settings_updated_at),
-- 0014 (store_templates, business_category) and 0016 (public_stores —
-- this rebuild is identical to 0016 minus business_category only,
-- keeping banner_url and the is_active AND is_published filter).
-- vendors.theme_settings itself is NOT dropped here (D11) — it stays
-- until a later cleanup confirms no code reads it.
-- Flat, phone-pasteable SQL. No loops, no DO blocks.
drop table if exists public.store_templates;
drop table if exists public.store_theme_versions;
alter table public.vendors drop column if exists theme_settings_draft;
alter table public.vendors drop column if exists theme_settings_updated_at;
alter table public.vendors drop column if exists business_category;

drop view if exists public.public_stores;
create view public.public_stores as
select
  id,
  store_name,
  store_slug,
  logo_url,
  banner_url,
  phone,
  business_address,
  fb_pixel_id,
  tiktok_pixel_id,
  whatsapp_number,
  theme_settings,
  is_published,
  is_active,
  created_at
from public.vendors
where is_active = true
  and is_published = true;

grant select on public.public_stores to anon, authenticated;

notify pgrst, 'reload schema';
