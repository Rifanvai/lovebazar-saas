-- ============================================================================
-- Love Bazar SaaS — Migration 0024: customer <-> seller chat (pre-order)
-- ============================================================================
-- Md's order (2026-12-12): the product-page Chat button must work —
-- customers message the seller with NO account (name + mobile number
-- only), the seller replies from the dashboard, and the customer sees
-- the reply when they return. Message only, no calling.
--
-- NEW tables (the existing public.messages table is ORDER-scoped chat
-- and is left completely untouched):
--   * chat_conversations — one thread per customer <-> store (with the
--     product the customer asked about snapshotted for context)
--   * chat_messages      — the messages inside a conversation
--
-- SECURITY MODEL:
--   * Customers have NO direct table access (no anon grant at all).
--     They reach chat only through POST /api/chat (service role),
--     presenting a random access token issued when the conversation
--     starts. Only the token's SHA-256 hash is stored here.
--   * Customer phone numbers are private: readable only by the owning
--     seller (RLS below) and the service role. Never public.
--   * Sellers (authenticated) can read their OWN conversations and
--     messages, reply as 'seller', and update only the unread/preview
--     columns. They cannot create conversations, edit messages, or see
--     another store's chats. vendors.id = auth.uid() in this schema.
--   * This migration never grants anything on public.vendors.
--
-- SAFE TO RUN (and safe to RE-RUN) in Supabase SQL Editor. Idempotent:
-- IF NOT EXISTS / IF EXISTS guards everywhere. Flat DDL only — no DO
-- blocks, no loops — so it pastes and runs cleanly even from a phone.
-- Does NOT touch any existing data.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Table: chat_conversations — one pre-order thread, customer <-> store.
-- product_id is context only (set null if the product is deleted; the
-- title/slug/image snapshots keep the thread readable either way).
-- --------------------------------------------------------------------------
create table if not exists public.chat_conversations (
  id                    uuid primary key default gen_random_uuid(),
  vendor_id             uuid not null references public.vendors (id) on delete cascade,
  product_id            uuid references public.products (id) on delete set null,
  product_title         text not null default '',
  product_slug          text,
  product_image         text,
  store_name            text not null default '',
  store_slug            text not null default '',
  customer_name         text not null,
  customer_phone        text not null,
  access_token_hash     text not null unique,
  last_message_at       timestamptz not null default now(),
  last_message_preview  text not null default '',
  last_sender_role      text check (last_sender_role in ('customer', 'seller')),
  seller_unread_count   integer not null default 0,
  customer_unread_count integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists chat_conversations_vendor_idx
  on public.chat_conversations (vendor_id, last_message_at desc);
create index if not exists chat_conversations_phone_idx
  on public.chat_conversations (customer_phone);
create index if not exists chat_conversations_product_idx
  on public.chat_conversations (product_id);

-- --------------------------------------------------------------------------
-- Table: chat_messages — messages inside a conversation.
-- vendor_id is denormalised so seller RLS never needs a join.
-- --------------------------------------------------------------------------
create table if not exists public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  sender_role     text not null check (sender_role in ('customer', 'seller')),
  body            text not null check (char_length(body) between 1 and 2000),
  created_at      timestamptz not null default now()
);
create index if not exists chat_messages_conversation_idx
  on public.chat_messages (conversation_id, created_at);
create index if not exists chat_messages_vendor_idx
  on public.chat_messages (vendor_id, created_at desc);

-- --------------------------------------------------------------------------
-- Row Level Security + grants.
-- anon: NOTHING (customers go through the service-role API + token).
-- authenticated (seller): own rows only, narrow columns on update,
-- replies must be sender_role = 'seller'.
-- service_role: full access for /api/chat.
-- --------------------------------------------------------------------------
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

revoke all on public.chat_conversations from public, anon;
revoke all on public.chat_messages from public, anon;
revoke all on public.chat_conversations from authenticated;
revoke all on public.chat_messages from authenticated;

grant select on public.chat_conversations to authenticated;
grant update (
  last_message_at,
  last_message_preview,
  last_sender_role,
  seller_unread_count,
  customer_unread_count,
  updated_at
) on public.chat_conversations to authenticated;
grant select, insert on public.chat_messages to authenticated;

grant select, insert, update, delete on public.chat_conversations to service_role;
grant select, insert, update, delete on public.chat_messages to service_role;

drop policy if exists "chat_conversations_seller_select" on public.chat_conversations;
create policy "chat_conversations_seller_select"
  on public.chat_conversations
  for select to authenticated
  using (auth.uid() = vendor_id);

drop policy if exists "chat_conversations_seller_update" on public.chat_conversations;
create policy "chat_conversations_seller_update"
  on public.chat_conversations
  for update to authenticated
  using (auth.uid() = vendor_id)
  with check (auth.uid() = vendor_id);

drop policy if exists "chat_messages_seller_select" on public.chat_messages;
create policy "chat_messages_seller_select"
  on public.chat_messages
  for select to authenticated
  using (auth.uid() = vendor_id);

drop policy if exists "chat_messages_seller_insert" on public.chat_messages;
create policy "chat_messages_seller_insert"
  on public.chat_messages
  for insert to authenticated
  with check (auth.uid() = vendor_id and sender_role = 'seller');

notify pgrst, 'reload schema';
