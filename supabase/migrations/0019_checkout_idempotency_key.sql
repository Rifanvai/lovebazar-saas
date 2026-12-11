-- 0019: checkout — orders.idempotency_key + partial unique index
-- Run this file AFTER 0018. Run 0018, then 0019, then 0020, in numeric order.
-- Plain ALTER / CREATE statements only.
--
-- What this does:
--   1. Adds orders.idempotency_key (nullable text). The create API
--      stores one client UUID per submission attempt here. A retried
--      POST looks the key up and returns the original order instead
--      of creating a second one.
--   2. Partial unique index: only non-NULL keys must be unique, so
--      legacy rows (NULL key) never collide. A duplicate key raises
--      23505, which the create API catches and re-fetches by key.
--   3. No backfill: legacy rows keep NULL.

alter table public.orders
  add column idempotency_key text;

create unique index if not exists orders_idempotency_key_unique
  on public.orders (idempotency_key)
  where idempotency_key is not null;
