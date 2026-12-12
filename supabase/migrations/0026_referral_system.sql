-- ============================================================================
-- Migration 0026 — Lifetime Referral Credit System (Md, 2026-12-12)
--
-- RULE (Md's final decision): every 2 order UNLOCKS by a referred seller
-- earn the referrer +1 free credit, automatically, for life. Unlock is
-- the trigger — NOT delivery. Direct referral only, no multi-level,
-- no expiry. Credits are not cash and cannot be withdrawn; they only
-- unlock orders (existing credit system, 1 credit = ৳5).
--
-- HOW IT WORKS:
--   * Each seller's referral code is their store slug. Their link is
--     /signup?ref=<store_slug>. The signup API resolves the slug and
--     stores vendors.referred_by on the new seller (self-referral —
--     same account or same phone — is ignored by the API and also
--     blocked here by CHECK + the award guard).
--   * unlock_vendor_order (replaced, all 0011 guards kept) now, after a
--     successful unlock, counts the unlocking seller's unlocked orders
--     whose status is not cancelled/returned/refunded. Every time that
--     count reaches a multiple of 2, the referrer gets +1 credit in
--     the SAME transaction: referral_rewards ledger row +
--     credit_transactions 'referral_bonus' row + balance update.
--   * Fake/cancelled orders never count: a cancelled order cannot be
--     unlocked at all (existing guard), and orders cancelled/returned
--     AFTER unlock drop out of the count, so they cannot push the
--     seller to the next milestone. A credit already awarded is not
--     clawed back (documented, honest behaviour); the unique
--     (referred_id, unlock_count_at_award) constraint guarantees the
--     same milestone can never pay twice, even if the count dips and
--     climbs back.
--   * get_my_referrals() feeds the dashboard Refer & Earn history
--     (vendors RLS only allows reading your own row, so the referrer
--     reads referred sellers through this SECURITY DEFINER function —
--     store name/slug/join date/counts only, never phone/email).
--
-- CONFIG: 2 unlocks = 1 credit lives in ONE place in this file
-- (v_unlocks_per_credit in unlock_vendor_order) and is mirrored in
-- lib/constants.ts (REFERRAL_UNLOCKS_PER_CREDIT). Admin UI deferred.
--
-- HOW TO APPLY: Supabase Dashboard > SQL Editor > paste this whole
-- file > Run ONCE. Safe to re-run (IF NOT EXISTS / CREATE OR REPLACE /
-- DROP ... IF EXISTS throughout). The app works before this runs:
-- signup ignores the referral link and the Refer & Earn page shows an
-- honest "not active yet" note — nothing crashes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (a) vendors.referred_by — who referred this seller (direct only)
-- ----------------------------------------------------------------------------
alter table public.vendors
  add column if not exists referred_by uuid
    references public.vendors (id) on delete set null;

alter table public.vendors drop constraint if exists vendors_no_self_referral;
alter table public.vendors add constraint vendors_no_self_referral
  check (referred_by is null or referred_by <> id);

create index if not exists idx_vendors_referred_by
  on public.vendors (referred_by);

-- A seller must never set/change their own referrer (only the signup
-- API with service role writes it, once, at store creation).
revoke update (referred_by) on public.vendors from authenticated;

-- ----------------------------------------------------------------------------
-- (b) referral_rewards — append-only award ledger
-- One row per +1 credit award. unlock_count_at_award is the referred
-- seller's qualifying unlock count when the award fired (2, 4, 6, ...).
-- ----------------------------------------------------------------------------
create table if not exists public.referral_rewards (
  id                    uuid primary key default gen_random_uuid(),
  referrer_id           uuid not null
                        references public.vendors (id) on delete cascade,
  referred_id           uuid not null
                        references public.vendors (id) on delete cascade,
  order_id              uuid
                        references public.orders (id) on delete set null,
  unlock_count_at_award integer not null check (unlock_count_at_award > 0),
  credits               integer not null default 1 check (credits > 0),
  created_at            timestamptz not null default now(),
  constraint referral_rewards_no_self check (referrer_id <> referred_id),
  constraint referral_rewards_once_per_milestone
    unique (referred_id, unlock_count_at_award)
);

create index if not exists idx_referral_rewards_referrer
  on public.referral_rewards (referrer_id, created_at desc);
create index if not exists idx_referral_rewards_referred
  on public.referral_rewards (referred_id);

alter table public.referral_rewards enable row level security;

drop policy if exists "referral_rewards_referrer_select" on public.referral_rewards;
create policy "referral_rewards_referrer_select"
  on public.referral_rewards
  for select to authenticated
  using (auth.uid() = referrer_id);

-- No INSERT/UPDATE/DELETE policy: rows are written only by the
-- unlock RPC (SECURITY DEFINER). Append-only.
grant select on public.referral_rewards to authenticated;

-- ----------------------------------------------------------------------------
-- (c) credit_transactions: allow the 'referral_bonus' ledger type
-- (keeps every type allowed by 0001 + 0009)
-- ----------------------------------------------------------------------------
alter table public.credit_transactions
  drop constraint if exists credit_transactions_transaction_type_check;
alter table public.credit_transactions
  add constraint credit_transactions_transaction_type_check
  check (transaction_type in
    ('signup_bonus', 'recharge', 'order_unlock', 'adjustment',
     'referral_bonus'));

-- ----------------------------------------------------------------------------
-- (d) unlock_vendor_order (REPLACED — keeps every guard from 0011,
-- adds the referral award at step 7b)
-- ----------------------------------------------------------------------------
create or replace function public.unlock_vendor_order(
  p_order_id uuid,
  p_vendor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance       integer;
  v_new_balance   integer;
  v_is_unlocked   boolean;
  v_order_status  text;
  v_unlocked_at   timestamptz;
  -- Referral config: 2 unlocks by a referred seller = 1 credit.
  v_unlocks_per_credit constant integer := 2;
  v_referrer_id   uuid;
  v_vendor_phone  text;
  v_referrer_phone text;
  v_unlock_count  integer;
  v_reward_id     uuid;
begin
  -- 1. Lock the vendor row (serialises concurrent unlocks).
  select credit_balance, referred_by, phone
    into v_balance, v_referrer_id, v_vendor_phone
    from public.vendors
   where id = p_vendor_id
     for update;

  if not found then
    raise exception 'Vendor not found: %', p_vendor_id;
  end if;

  -- 2. Lock the order row and verify ownership + state.
  select is_unlocked, order_status
    into v_is_unlocked, v_order_status
    from public.orders
   where id = p_order_id
     and vendor_id = p_vendor_id
     for update;

  if not found then
    raise exception 'Order not found or does not belong to this vendor: %',
      p_order_id;
  end if;

  if v_is_unlocked then
    raise exception 'Order is already unlocked: %', p_order_id;
  end if;

  if v_order_status = 'cancelled' then
    raise exception 'Cannot unlock a cancelled order: %', p_order_id;
  end if;

  if v_order_status = 'returned' then
    raise exception 'Cannot unlock a returned order: %', p_order_id;
  end if;

  -- 3. Balance check (1 credit = ৳5 per unlock).
  if v_balance < 1 then
    raise exception 'Insufficient credits: balance is %, unlock costs 1',
      v_balance;
  end if;

  -- 4. Deduct 1 credit.
  update public.vendors
     set credit_balance = credit_balance - 1,
         updated_at = now()
   where id = p_vendor_id
  returning credit_balance into v_new_balance;

  -- 5. Unlock the order, confirm it, and stamp the unlock time.
  v_unlocked_at := now();
  update public.orders
     set is_unlocked = true,
         order_status = 'confirmed',
         unlocked_at = v_unlocked_at,
         updated_at = v_unlocked_at
   where id = p_order_id;

  -- 6. Ledger row for the deduction, linked to the order.
  insert into public.credit_transactions
    (vendor_id, amount, transaction_type, payment_method, status, order_id)
  values
    (p_vendor_id, -1, 'order_unlock', 'system', 'completed', p_order_id);

  -- 7. Activity timeline rows for this order.
  insert into public.order_events (order_id, vendor_id, event, label)
  values
    (p_order_id, p_vendor_id, 'unlocked', 'Order unlocked'),
    (p_order_id, p_vendor_id, 'credit_deducted', '1 credit deducted (৳5)'),
    (p_order_id, p_vendor_id, 'confirmed', 'Order confirmed');

  -- 7b. Referral award: every 2 qualifying unlocks by this seller
  -- earn their referrer +1 credit, in this same transaction.
  -- Qualifying = unlocked and not cancelled/returned/refunded at
  -- award time. Self-referral (same account or same phone) never pays.
  if v_referrer_id is not null and v_referrer_id <> p_vendor_id then
    select phone into v_referrer_phone
      from public.vendors
     where id = v_referrer_id
       for update;

    if found and v_referrer_phone is distinct from v_vendor_phone then
      select count(*)::integer into v_unlock_count
        from public.orders
       where vendor_id = p_vendor_id
         and is_unlocked = true
         and order_status not in ('cancelled', 'returned', 'refunded');

      if v_unlock_count > 0
         and v_unlock_count % v_unlocks_per_credit = 0 then
        insert into public.referral_rewards
          (referrer_id, referred_id, order_id, unlock_count_at_award, credits)
        values
          (v_referrer_id, p_vendor_id, p_order_id, v_unlock_count, 1)
        on conflict (referred_id, unlock_count_at_award) do nothing
        returning id into v_reward_id;

        -- Only credit when the ledger row was actually inserted
        -- (a re-reached milestone after a cancellation pays nothing).
        if v_reward_id is not null then
          update public.vendors
             set credit_balance = credit_balance + 1,
                 updated_at = now()
           where id = v_referrer_id;

          insert into public.credit_transactions
            (vendor_id, amount, transaction_type, payment_method, status, order_id)
          values
            (v_referrer_id, 1, 'referral_bonus', 'system', 'completed', p_order_id);
        end if;
      end if;
    end if;
  end if;

  -- 8. Return the updated balance as JSON (same shape as 0011).
  return jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'vendor_id', p_vendor_id,
    'credits_deducted', 1,
    'credit_balance', v_new_balance,
    'is_unlocked', true,
    'order_status', 'confirmed',
    'unlocked_at', v_unlocked_at
  );
end;
$$;

revoke execute on function public.unlock_vendor_order(uuid, uuid) from public;
grant execute on function public.unlock_vendor_order(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- (e) get_my_referrals() — Refer & Earn history for the signed-in seller
-- Returns one row per directly referred seller: store name/slug, join
-- date, qualifying unlock count, credits earned from them. No phone,
-- no email. SECURITY DEFINER because vendors RLS is own-row only; the
-- WHERE clause pins it to auth.uid()'s referrals.
-- ----------------------------------------------------------------------------
create or replace function public.get_my_referrals()
returns table (
  referred_id     uuid,
  store_name      text,
  store_slug      text,
  joined_at       timestamptz,
  unlock_count    integer,
  credits_earned  integer
)
language sql
security definer
set search_path = public
stable
as $$
  select
    v.id,
    v.store_name,
    v.store_slug,
    v.created_at,
    (select count(*)::integer
       from public.orders o
      where o.vendor_id = v.id
        and o.is_unlocked = true
        and o.order_status not in ('cancelled', 'returned', 'refunded')),
    (select coalesce(sum(r.credits), 0)::integer
       from public.referral_rewards r
      where r.referred_id = v.id
        and r.referrer_id = auth.uid())
  from public.vendors v
  where v.referred_by = auth.uid()
  order by v.created_at desc;
$$;

revoke execute on function public.get_my_referrals() from public;
grant execute on function public.get_my_referrals() to authenticated;

-- End of migration 0026.
