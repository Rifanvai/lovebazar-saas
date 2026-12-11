-- 0020: checkout — orders.customer_email (optional)
-- Run this file AFTER 0019. Run 0018, then 0019, then 0020, in numeric order.
-- Plain ALTER statement only.
--
-- What this does:
--   Adds orders.customer_email (nullable text). Email is optional at
--   checkout; the create API stores it only when the customer fills
--   it in, trimmed, max 254 chars. The check below uses the exact
--   same regex as the create API (EMAIL_RE in
--   app/api/orders/create/route.ts), so no value the API accepts can
--   fail it. NULL is allowed (no email given).

alter table public.orders
  add column customer_email text
    check (customer_email is null
           or customer_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$');
