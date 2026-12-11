-- Love Bazar SaaS — migration 0023: Product System fields (Task 2, M1)
--
-- PURPOSE: adds the new seller-entered product columns for the Complete
-- Connected Product System (prompt §3): Basic Info (brand, short
-- description, product type, tags, features, usage instructions),
-- Pricing offer note (§3C offer_info), Delivery & Shipping (weight,
-- package dimensions, processing time, delivery info), Return /
-- Refund / Replacement / Warranty, SEO fields, image alt texts, and
-- a per-product low-stock threshold. Also adds
-- subcategory support (categories.parent_id) and generalises
-- adjust_stock() so variant stock is adjusted for ANY option axis
-- (Size, Color, Material, Model, ...), not just size/color.
--
-- HOW TO RUN: run AFTER 0022. Supabase Dashboard > SQL Editor > paste
-- this whole file > Run. Md runs it in SQL Editor. Safe to re-run: every
-- change uses IF NOT EXISTS / CREATE OR REPLACE, and all new columns are
-- additive — no existing column, row, or function behaviour is removed.
--
-- UNTIL THIS RUNS: the old adjust_stock() from migration 0009 stays live.
-- It only understands Size/Color, so an order for a Material/Model
-- variant still decrements TOTAL stock correctly (the total is
-- authoritative) but leaves the variant breakdown untouched
-- (best-effort). After 0023 runs, the breakdown is adjusted for every
-- axis too. No app code depends on 0023 having run: the form/data layer
-- tolerates the missing columns the same way migration 0010's fields
-- were tolerated.
--
-- DELIBERATELY NOT ADDED (M0 decision, prompt §3C/§3G):
-- * No tax column — the platform has no tax system.
-- * No shipping-class column — no shipping classes exist.
-- * Variants stay in the existing products.variants jsonb (extended
--   shape {options, stock, price, sku, image}); no migration needed.
-- * benefits reuse the existing bullet_benefits column; warranty reuses
--   the existing warranty column. slug / title / description / category /
--   sku / specifications / price / stock / images / video / delivery
--   charges already exist.

-- --------------------------------------------------------------------------
-- 1. New columns on public.products (all additive, safe to re-run)
-- --------------------------------------------------------------------------

alter table public.products
  add column if not exists brand text;

alter table public.products
  add column if not exists short_description text;

alter table public.products
  add column if not exists product_type text;

alter table public.products
  add column if not exists tags text[] not null default '{}'::text[];

alter table public.products
  add column if not exists features text[] not null default '{}'::text[];

alter table public.products
  add column if not exists usage_instructions text;

alter table public.products
  add column if not exists weight_kg numeric(10, 2) check (weight_kg >= 0);

alter table public.products
  add column if not exists package_length_cm numeric(10, 2) check (package_length_cm >= 0);

alter table public.products
  add column if not exists package_width_cm numeric(10, 2) check (package_width_cm >= 0);

alter table public.products
  add column if not exists package_height_cm numeric(10, 2) check (package_height_cm >= 0);

alter table public.products
  add column if not exists processing_time text;

alter table public.products
  add column if not exists delivery_info text;

alter table public.products
  add column if not exists return_policy text;

alter table public.products
  add column if not exists return_period text;

alter table public.products
  add column if not exists refund_policy text;

alter table public.products
  add column if not exists replacement_policy text;

alter table public.products
  add column if not exists warranty_duration text;

alter table public.products
  add column if not exists warranty_details text;

alter table public.products
  add column if not exists seo_title text;

alter table public.products
  add column if not exists meta_description text;

alter table public.products
  add column if not exists seo_keywords text;

-- Alt texts, index-aligned with the images text[] column (same position
-- = alt text for that image). Empty array = no alt texts stored yet.
alter table public.products
  add column if not exists image_alt_texts text[] not null default '{}'::text[];

-- Per-product low-stock threshold (replaces the single global
-- LOW_STOCK_AT constant for this product when set; NULL = use the
-- platform default). 0 disables the low-stock alert on the dashboard
-- list; the public product page treats 0 as unset and uses the default.
alter table public.products
  add column if not exists low_stock_threshold integer check (low_stock_threshold >= 0);

-- M4 (Product System §3C): short seller-entered offer note, e.g.
-- "Buy 2 Get 1 Free". Shown on the product page under the price
-- (M7 wires the display); the discount itself is always computed
-- from regular/offer, never stored.
alter table public.products
  add column if not exists offer_info text;

-- --------------------------------------------------------------------------
-- 2. Subcategory support: categories become a self-referencing tree.
--    A subcategory is a categories row whose parent_id points at its
--    parent category. Top-level categories keep parent_id NULL.
-- --------------------------------------------------------------------------

alter table public.categories
  add column if not exists parent_id uuid references public.categories(id) on delete set null;

create index if not exists categories_parent_id_idx on public.categories(parent_id);

-- --------------------------------------------------------------------------
-- 3. adjust_stock(): generalised variant matching (replaces 0009)
-- --------------------------------------------------------------------------
-- Same signature and same atomic total-stock logic as migration 0009:
-- ONE guarded UPDATE adds p_qty_delta to stock_quantity (a negative
-- delta only applies while stock stays >= 0), so two concurrent orders
-- can never spend the same units. Returns false when the product is
-- missing or there is not enough stock; returns true when the delta
-- is 0.
--
-- What changed: the variant string is now parsed GENERICALLY. The
-- storefront sends the chosen variant as one canonical string, e.g.
-- "Size: M, Color: Red, Material: Cotton" (see lib/variants.ts
-- variantStringOf — axes in canonical order Size, Color, Material,
-- Model, then other axes A-Z, pairs joined with ", "). Every
-- "Key: Value" pair is parsed (split on ",", each pair split on its
-- FIRST ":") into a key/value map, and a variants[] combo matches
-- when EVERY parsed pair equals the combo's value for that axis.
-- A combo's value for an axis comes from its `options` object when
-- present, else from its legacy flat keys (size -> Size,
-- color -> Color). So legacy {size, color, stock} combos keep working
-- exactly as before, and new {options, stock, price, sku, image}
-- combos match on any axis.
--
-- Best-effort rule (unchanged from 0009): when no combo matches — or
-- the string parses to nothing — the TOTAL still adjusts and the
-- function still returns true. The total is authoritative; the
-- variant breakdown is best-effort. (The order route validates the
-- variant server-side before calling this, so a mismatch should not
-- normally happen. Note the matching here is subset-style: a combo
-- matches when every PARSED pair equals its value, so a partial
-- string such as "Size: M" alone would adjust every Size-M combo.
-- The route always sends the full selection, where subset matching
-- and exact matching agree.)
-- --------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_qty_delta integer,
  p_variant text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parsed jsonb := '{}'::jsonb;
  v_ok boolean := false;
begin
  if p_qty_delta = 0 then
    return true;
  end if;

  if p_variant is not null and btrim(p_variant) <> '' then
    -- Parse every "Key: Value" pair into one jsonb object. Split on
    -- "," (tolerates ", " and ","), each pair on its FIRST ":" so a
    -- value may itself contain ":". DISTINCT ON keeps the parse safe
    -- if an axis were ever repeated in the string.
    select coalesce(
             jsonb_object_agg(s.k, s.val),
             '{}'::jsonb
           )
      into v_parsed
      from (
        select distinct on (btrim(split_part(pair, ':', 1)))
               btrim(split_part(pair, ':', 1)) as k,
               btrim(substr(pair, strpos(pair, ':') + 1)) as val
          from unnest(string_to_array(p_variant, ',')) as pair
         where btrim(pair) <> ''
           and pair like '%:%'
         order by btrim(split_part(pair, ':', 1))
      ) s;
  end if;

  update public.products
     set stock_quantity = stock_quantity + p_qty_delta,
         variants = case
           -- No identifiable variant: leave the breakdown untouched.
           when v_parsed = '{}'::jsonb then variants
           else (
             select coalesce(jsonb_agg(
               case
                 -- Match when EVERY parsed pair equals this combo's
                 -- value for that axis: options object wins per axis,
                 -- legacy flat size/color fill in when options lacks it.
                 -- (The jsonb_typeof guard keeps a malformed non-object
                 -- options value from failing the whole UPDATE.)
                 when not exists (
                   select 1
                     from jsonb_each_text(v_parsed) as p(k, val)
                    where ((jsonb_build_object('Size', v ->> 'size',
                                               'Color', v ->> 'color')
                              || case when jsonb_typeof(v -> 'options') = 'object'
                                      then v -> 'options'
                                      else '{}'::jsonb end)
                             ->> p.k) is distinct from p.val
                 )
                 then jsonb_set(
                        v,
                        '{stock}',
                        to_jsonb(greatest(0, coalesce((v ->> 'stock')::numeric, 0) + p_qty_delta))
                      )
                 else v
               end
             ), '[]'::jsonb)
               from jsonb_array_elements(coalesce(variants, '[]'::jsonb)) as v
           )
         end
   where id = p_product_id
     and (p_qty_delta >= 0 or stock_quantity + p_qty_delta >= 0);

  v_ok := found;
  return v_ok;
end;
$$;

revoke execute on function public.adjust_stock(uuid, integer, text) from public;
grant execute on function public.adjust_stock(uuid, integer, text) to service_role;

-- --------------------------------------------------------------------------
-- 4. Let PostgREST pick up the new columns / function shape.
-- --------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- --------------------------------------------------------------------------
-- VERIFY (read-only — paste into SQL Editor AFTER running the above).
-- No data-changing check is included on purpose: adjust_stock() must
-- never be test-called without a real product id.
-- --------------------------------------------------------------------------
-- select column_name, data_type
--   from information_schema.columns
--  where table_schema = 'public'
--    and table_name = 'products'
--    and column_name in (
--      'brand', 'short_description', 'product_type', 'tags', 'features',
--      'usage_instructions', 'weight_kg', 'package_length_cm',
--      'package_width_cm', 'package_height_cm', 'processing_time',
--      'delivery_info', 'return_policy', 'return_period',
--      'refund_policy', 'replacement_policy', 'warranty_duration',
--      'warranty_details', 'seo_title', 'meta_description',
--      'seo_keywords', 'image_alt_texts', 'low_stock_threshold',
--      'offer_info'
--    )
--  order by column_name;
-- -- Expect 24 rows.
-- select column_name, data_type
--   from information_schema.columns
--  where table_schema = 'public'
--    and table_name = 'categories'
--    and column_name = 'parent_id';
-- -- Expect 1 row (uuid).
