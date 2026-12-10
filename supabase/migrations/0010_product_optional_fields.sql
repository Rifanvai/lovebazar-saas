-- Love Bazar SaaS — migration 0010: optional product fields
-- (SKU, Specifications, Warranty) + Buying Cost read hardening.
--
-- HOW TO RUN: Supabase Dashboard > SQL Editor > paste this whole file >
-- Run. Safe to re-run (all changes use IF NOT EXISTS / are idempotent).
--
-- WHY IT IS NEEDED: the Add Product form's new SKU / Specifications /
-- Warranty fields save through saveProduct's "extended" payload, which
-- retries without the new columns when they do not exist yet — so the
-- form never crashes before this runs, but the three fields will not
-- persist until this migration has run.

alter table public.products
  add column if not exists sku text;

alter table public.products
  add column if not exists specifications jsonb not null default '[]'::jsonb;

alter table public.products
  add column if not exists warranty text;

-- Buying Cost must never be readable by the public. The app's own public
-- queries already use explicit column lists without buying_cost, but the
-- RLS policy "products_public_read" (anon + authenticated) would otherwise
-- let anyone query the column directly with the public anon key.
-- Block unauthenticated (anon) readers from the column entirely.
--
-- Note: the seller dashboard reads as the authenticated role, so the
-- seller's own Buying Cost keeps working. A logged-in customer shares the
-- authenticated role, so this is not a complete fix for that case — the
-- full fix is serving seller product data through a service-role API,
-- which is a separate change. The app itself never fetches or shows
-- buying_cost on any customer surface.
revoke select (buying_cost) on public.products from anon;
