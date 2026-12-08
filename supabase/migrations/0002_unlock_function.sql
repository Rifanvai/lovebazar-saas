-- ============================================================================
-- RPC: unlock_vendor_order(p_order_id UUID, p_vendor_id UUID)
-- Love Bazar SaaS — Part 1 (Supabase / PostgreSQL)
--
-- WHAT IT DOES (atomically — one function call = one transaction,
-- so ANY failure rolls every change back, nothing is half-applied):
--   1. Locks the vendor row (SELECT ... FOR UPDATE) so two concurrent
--      unlocks for the same vendor are serialised, not raced.
--   2. Locks the order row and verifies it belongs to this vendor and
--      is not already unlocked (and not cancelled).
--   3. Checks credit_balance >= 5, otherwise raises an exception.
--   4. Deducts 5 credits from the vendor.
--   5. Sets orders.is_unlocked = true and order_status = 'confirmed'.
--   6. Writes the ledger row: amount -5, type 'order_unlock',
--      payment_method 'system', status 'completed'.
--   7. Returns the updated balance as JSON.
--
-- SECURITY DEFINER: the function runs as its owner (postgres), so it
-- can UPDATE vendors.credit_balance and orders.is_unlocked even though
-- RLS / column-level REVOKEs block the calling vendor role from doing
-- that directly. The function itself enforces ownership
-- (order.vendor_id = p_vendor_id), so a vendor can never unlock
-- another vendor's order. Keep the function owned by a privileged
-- role and never grant EXECUTE to anon.
--
-- CALL IT FROM SUPABASE (JS / TypeScript):
--   const { data, error } = await supabase.rpc('unlock_vendor_order', {
--     p_order_id: orderId,     // UUID of the order to unlock
--     p_vendor_id: vendorId,   // UUID of the calling vendor (auth.uid())
--   });
--   // data on success:
--   // { success: true, order_id, vendor_id, credits_deducted: 5,
--   //   credit_balance: <new balance>, is_unlocked: true,
--   //   order_status: 'confirmed' }
--   // On failure (already unlocked / wrong vendor / insufficient
--   // credits / cancelled order) `error` is set and NO data changes.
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
  -- 1. Lock the vendor row. In READ COMMITTED (Supabase default),
  --    a concurrent unlock waits here, then re-reads the row AFTER
  --    the first transaction commits — so the balance check below
  --    always sees the latest balance. This is what makes the
  --    "balance >= 5" check safe under concurrency.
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

  -- 3. Balance check (5 credits = ৳5 per unlock).
  if v_balance < 5 then
    raise exception 'Insufficient credits: balance is %, unlock costs 5',
      v_balance;
  end if;

  -- 4. Deduct 5 credits.
  update public.vendors
     set credit_balance = credit_balance - 5,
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
    (p_vendor_id, -5, 'order_unlock', 'system', 'completed');

  -- 7. Return the updated balance as JSON.
  return jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'vendor_id', p_vendor_id,
    'credits_deducted', 5,
    'credit_balance', v_new_balance,
    'is_unlocked', true,
    'order_status', 'confirmed'
  );
end;
$$;

-- Only logged-in vendors may call it. (anon must never unlock.)
revoke execute on function public.unlock_vendor_order(uuid, uuid) from public;
grant execute on function public.unlock_vendor_order(uuid, uuid) to authenticated;

-- ============================================================================
-- Concurrency note
-- Two unlocks for the SAME vendor at the same instant: the second
-- waits on the vendor-row lock (step 1), then sees the already-
-- deducted balance, so the vendor can never go below zero or unlock
-- two orders with the same 5 credits. Two unlocks for DIFFERENT
-- vendors never block each other (different rows). Two unlocks of
-- the SAME order: the second fails at step 2 ("already unlocked").
-- ============================================================================
