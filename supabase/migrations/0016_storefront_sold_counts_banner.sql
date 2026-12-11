-- 0016: universal storefront — expose banner_url + public sold counts
-- Run BEFORE deploying the code that reads banner_url / product_sold_counts.
-- Verified 2026-12-11 by Muse against migrations 0007 (banner_url column),
-- 0015 (public_stores definition — this rebuild is identical + banner_url only)
-- and 0001 (orders.vendor_id / product_id / quantity / order_status).
-- Purely additive: no table/column is dropped, no behaviour changes for live code.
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
  business_category,
  is_published,
  is_active,
  created_at
from public.vendors
where is_active = true
  and is_published = true;

grant select on public.public_stores to anon, authenticated;

create or replace view public.product_sold_counts as
select
  vendor_id,
  product_id,
  sum(quantity)::bigint as sold_quantity,
  count(*)::bigint as sold_orders
from public.orders
where order_status not in ('cancelled', 'returned', 'refunded', 'failed_delivery', 'return_requested')
group by vendor_id, product_id;

grant select on public.product_sold_counts to anon, authenticated;

notify pgrst, 'reload schema';
