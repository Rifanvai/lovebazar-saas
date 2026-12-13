-- 0029: Seller Chat fix — admin could not read seller messages.
-- support_tickets (migration 0007) was granted only to `authenticated`,
-- so sellers could send Admin Chat messages from their dashboard, but
-- the admin API (service role) got "permission denied" reading them
-- and Seller Chat showed "No seller messages yet".
-- Migration 0022 fixed the same bug for ticket_replies/messages but
-- missed support_tickets. admin_notifications (0028) has the same gap
-- for the Send Notification insert, so it is included here.
-- Flat, phone-pasteable SQL. Safe to re-run.
grant select, insert, update, delete on public.support_tickets to service_role;
grant select, insert, update, delete on public.admin_notifications to service_role;
