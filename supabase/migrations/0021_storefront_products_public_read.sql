-- 0021: fix public storefront products read for logged-out visitors.
-- Root cause: products_public_read's EXISTS subquery reads public.vendors,
-- which anon cannot SELECT (no grant, no anon policy) -> 42501
-- "permission denied for table vendors". The helper below runs as the
-- function owner (postgres) so it can check is_active/is_published
-- WITHOUT ever exposing a vendors row to anon. Run AFTER 0017 v2.
-- Flat, phone-pasteable SQL. No loops, no DO blocks.
-- Do NOT fix this with a public policy or a grant on vendors: the
-- vendors table holds secrets (fb_capi_token) and has NO public
-- SELECT policy by design (0001:354-358).
grant select on public.products to anon, authenticated;
revoke select (buying_cost) on public.products from anon;

create or replace function public.is_store_public(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.vendors v
    where v.id = p_vendor_id
      and v.is_active = true
      and v.is_published = true
  );
$$;

grant execute on function public.is_store_public(uuid) to anon, authenticated;

drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
  on public.products
  for select to anon, authenticated
  using (
    is_active = true
    and public.is_store_public(vendor_id)
  );

notify pgrst, 'reload schema';
