-- ============================================================================
-- Love Bazar SaaS — Migration 0012: Advanced Store Builder (Phase 1)
-- Draft vs published store design + design version history.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this file → Run.
-- Safe to re-run (IF NOT EXISTS / DROP POLICY + CREATE POLICY).
--
-- WHAT IT ADDS:
--   1. vendors.theme_settings_draft (jsonb, nullable) — the vendor's
--      unpublished draft design. The live storefront NEVER reads this.
--   2. vendors.theme_settings_updated_at (timestamptz) — when the design
--      was last published.
--   3. public.store_theme_versions — one row per publish, so a vendor
--      can restore an earlier design (restore always goes to DRAFT,
--      never straight to live).
--
-- IMPORTANT: do NOT add the draft columns to the public_stores view.
-- The view keeps exposing ONLY the published theme_settings — drafts
-- are private to the vendor (own-row RLS on vendors already enforces
-- this) and must never leak to the public storefront.
-- ============================================================================

-- 1. Draft design + publish timestamp on vendors.
alter table public.vendors
  add column if not exists theme_settings_draft jsonb;

alter table public.vendors
  add column if not exists theme_settings_updated_at timestamptz;

-- 2. Version history table.
create table if not exists public.store_theme_versions (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  version_no integer not null,
  settings jsonb not null,
  label text not null default '',
  created_at timestamptz not null default now(),
  unique (vendor_id, version_no)
);

create index if not exists store_theme_versions_vendor_version_idx
  on public.store_theme_versions (vendor_id, version_no desc);

-- 3. Row-level security: a vendor manages ONLY their own versions.
alter table public.store_theme_versions enable row level security;

drop policy if exists "vendors manage own theme versions"
  on public.store_theme_versions;

create policy "vendors manage own theme versions"
  on public.store_theme_versions
  for all
  to authenticated
  using (auth.uid() = vendor_id)
  with check (auth.uid() = vendor_id);

grant select, insert, update, delete
  on public.store_theme_versions to authenticated;
