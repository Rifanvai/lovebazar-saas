-- 0022: fix link-click tracking (and same latent bug in admin ticket replies).
-- Migration 0008 granted only SELECT on link_clicks to authenticated
-- and nothing to service_role. The service-role key bypasses RLS
-- but NOT table GRANTs, so POST /api/link-click's INSERT failed with
-- "permission denied for table link_clicks".
-- Flat, phone-pasteable SQL. No loops, no DO blocks. Safe to re-run.
-- Independent of 0017-0021; run order does not matter.
grant select, insert on public.link_clicks to service_role;

-- Same latent bug, one more line each: the admin ticket-reply path
-- writes via the service role into ticket_replies (app/api/admin/route.ts)
-- and messages, which likewise have no service_role grant in 0008.
-- Cheap insurance so an admin reply cannot fail the same way.
grant select, insert, update, delete on public.ticket_replies to service_role;
grant select, insert, update, delete on public.messages to service_role;
