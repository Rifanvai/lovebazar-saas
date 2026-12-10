-- ============================================================================
-- Migration 0005 — NEW CREDIT MODEL (decided by Md, 2026-12-10)
-- 1 Credit = ৳5. Unlocking one order now costs 1 Credit (was 5).
--
-- WHAT CHANGES:
--   * unlock_vendor_order: balance check >= 1 (was >= 5), deducts 1
--     credit (was 5), ledger row -1 'order_unlock' (was -5).
--   * Everything else is unchanged: signup bonus is still 25 credits
--     (now worth ৳125 = 25 free order unlocks), recharge approval
--     still adds the amount recorded in credit_transactions.
--   * New recharge packages (dashboard UI): Starter 20cr/৳100,
--     Growth 100+5 bonus/৳500, Pro 200+20 bonus/৳1,000,
--     Custom ৳ ÷ 5 = credits. No RPC change needed for packages.
--
-- NOTE: existing vendors keep their current credit_balance number.
-- Under the new model each credit unlocks 1 order instead of 1/5 of
-- an order, so a vendor with 25 credits can now unlock 25 orders
-- (was 5). That is the intended effect of Md's decision.
--
-- HOW TO APPLY: run this whole file once in Supabase → SQL Editor.
-- It is safe to re-run (CREATE OR REPLACE + idempotent grants).
-- ============================================================================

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
begin
  -- 1. Lock the vendor row (serialises concurrent unlocks).
  select credit_balance
    into v_balance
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

  -- 3. Balance check (NEW MODEL: 1 credit = ৳5 per unlock).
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

  -- 5. Unlock the order and confirm it.
  update public.orders
     set is_unlocked = true,
         order_status = 'confirmed',
         updated_at = now()
   where id = p_order_id;

  -- 6. Ledger row (append-only; amount is negative for a deduction).
  insert into public.credit_transactions
    (vendor_id, amount, transaction_type, payment_method, status)
  values
    (p_vendor_id, -1, 'order_unlock', 'system', 'completed');

  -- 7. Return the updated balance as JSON.
  return jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'vendor_id', p_vendor_id,
    'credits_deducted', 1,
    'credit_balance', v_new_balance,
    'is_unlocked', true,
    'order_status', 'confirmed'
  );
end;
$$;

-- Only logged-in vendors may call it. (anon must never unlock.)
revoke execute on function public.unlock_vendor_order(uuid, uuid) from public;
grant execute on function public.unlock_vendor_order(uuid, uuid) to authenticated;
