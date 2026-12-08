-- ============================================================================
-- Love Bazar SaaS — Part 5: Admin credit functions (Supabase / PostgreSQL)
-- Multi-Vendor Mini-Store & Single-Product Landing Page Builder
-- for F-commerce sellers in Bangladesh (scalable globally).
--
-- HOW TO APPLY
--   1. Apply Part 1 first: database/schema.sql, then
--      database/functions/unlock_vendor_order.sql.
--   2. Then paste THIS file into Supabase Dashboard -> SQL Editor -> Run.
--   3. The admin panel (app/admin/page.tsx) calls these through the
--      internal API route (app/api/admin/route.ts), which uses the
--      service-role key — never call them directly from the browser.
--
-- FUNCTIONS IN THIS FILE
--   approve_credit_recharge(p_transaction_id UUID)
--     Atomically approves one pending bKash/Nagad recharge: adds the
--     purchased credits (amount, bonus already included) to the vendor's
--     credit_balance and sets the transaction status to 'approved'.
--     Returns JSONB: { vendor_id, credits_added, new_balance }.
--   adjust_vendor_credits(p_vendor_id UUID, p_amount INTEGER)
--     Atomically adjusts a vendor's balance by +/- p_amount (manual
--     support action) and writes an auditable ledger row
--     (transaction_type 'recharge', payment_method 'system',
--     status 'completed', trx_id 'MANUAL-<timestamp>').
--     Returns JSONB: { vendor_id, amount, new_balance, trx_id }.
--     Refuses a zero amount and refuses to drive the balance negative.
--
-- SAFETY
--   Both functions are SECURITY DEFINER with a fixed search_path, lock
--   the rows they touch (FOR UPDATE / UPDATE ... RETURNING) so two
--   admins approving the same request cannot double-credit a vendor,
--   and raise an exception (full rollback) on any invalid state.
--   EXECUTE is granted ONLY to service_role — vendors must never be
--   able to call these directly.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- approve_credit_recharge(p_transaction_id UUID)
-- ----------------------------------------------------------------------------
create or replace function public.approve_credit_recharge(p_transaction_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendor_id   uuid;
  v_amount      integer;
  v_type        text;
  v_status      text;
  v_new_balance integer;
begin
  -- Lock the transaction row so two admins cannot approve it twice.
  select vendor_id, amount, transaction_type, status
    into v_vendor_id, v_amount, v_type, v_status
    from public.credit_transactions
   where id = p_transaction_id
     for update;

  if not found then
    raise exception 'Recharge transaction not found: %', p_transaction_id;
  end if;

  if v_type <> 'recharge' then
    raise exception 'Transaction % is not a recharge (type: %)',
      p_transaction_id, v_type;
  end if;

  if v_status <> 'pending' then
    raise exception 'Transaction % is not pending (current status: %)',
      p_transaction_id, v_status;
  end if;

  -- Lock the vendor row, then add the purchased credits (amount already
  -- includes any package bonus recorded at recharge time).
  update public.vendors
     set credit_balance = credit_balance + v_amount
   where id = v_vendor_id
  returning credit_balance into v_new_balance;

  if not found then
    raise exception 'Vendor not found for transaction %', p_transaction_id;
  end if;

  -- Mark the recharge approved.
  update public.credit_transactions
     set status = 'approved'
   where id = p_transaction_id;

  return jsonb_build_object(
    'vendor_id', v_vendor_id,
    'credits_added', v_amount,
    'new_balance', v_new_balance
  );
end;
$$;

revoke execute on function public.approve_credit_recharge(uuid) from public;
grant execute on function public.approve_credit_recharge(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- adjust_vendor_credits(p_vendor_id UUID, p_amount INTEGER)
-- Manual support adjustment (add or deduct). Atomic: balance update +
-- ledger row happen in the same transaction; any failure rolls both back.
-- ----------------------------------------------------------------------------
create or replace function public.adjust_vendor_credits(
  p_vendor_id uuid,
  p_amount integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance integer;
  v_trx_id      text;
begin
  if p_amount = 0 then
    raise exception 'Adjustment amount cannot be zero';
  end if;

  -- Lock the vendor row and apply the adjustment. Raising below (if the
  -- balance would go negative) rolls this update back automatically.
  update public.vendors
     set credit_balance = credit_balance + p_amount
   where id = p_vendor_id
  returning credit_balance into v_new_balance;

  if not found then
    raise exception 'Vendor not found: %', p_vendor_id;
  end if;

  if v_new_balance < 0 then
    raise exception 'Adjustment would make the balance negative (% credits)',
      v_new_balance;
  end if;

  -- Auditable ledger row (manual adjustment, completed immediately).
  v_trx_id := 'MANUAL-' || to_char(now(), 'YYYYMMDDHH24MISS');

  insert into public.credit_transactions
    (vendor_id, amount, transaction_type, payment_method, sender_number,
     trx_id, status)
  values
    (p_vendor_id, p_amount, 'recharge', 'system', null, v_trx_id,
     'completed');

  return jsonb_build_object(
    'vendor_id', p_vendor_id,
    'amount', p_amount,
    'new_balance', v_new_balance,
    'trx_id', v_trx_id
  );
end;
$$;

revoke execute on function public.adjust_vendor_credits(uuid, integer) from public;
grant execute on function public.adjust_vendor_credits(uuid, integer) to service_role;
