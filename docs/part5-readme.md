# Love Bazar SaaS — Part 5: Vendor Order Manager + Super Admin Panel

**Status:** FINAL part (Part 5 of 5). All five parts are now complete; see
`../PLAN.md` for the combined final zip.

## Files in this part

| File | What it is |
| --- | --- |
| `app/dashboard/orders/page.tsx` | Vendor Order Manager — filter tabs, fraud badge, 5-credit unlock, courier copy, status dropdown. |
| `app/admin/page.tsx` | Super Admin Panel — revenue analytics, recharge approval queue, vendor management. |
| `app/api/admin/route.ts` | Internal admin API route (service-role) that the admin page calls. |
| `database/functions/approve_credit_recharge.sql` | Atomic RPCs: `approve_credit_recharge` + `adjust_vendor_credits`. |

## How it connects to earlier parts

- **Part 1 schema:** `orders` (order_number, customer_*, delivery_zone,
  total_amount, order_status, is_unlocked, customer_success_rate),
  `credit_transactions` (recharge / order_unlock), `vendors`
  (credit_balance, is_active).
- **Part 1 RPC:** the order manager calls `unlock_vendor_order(
  p_order_id, p_vendor_id)` — 5 credits, sets `is_unlocked = true` and
  `order_status = 'confirmed'`, logs the transaction. It never touches
  balances directly.
- **Part 4 dashboard:** the insufficient-credits popup links to
  `/dashboard`, where the bKash/Nagad Recharge modal lives; approved
  recharges from the admin queue are the same `credit_transactions`
  rows Part 4 creates with `status = 'pending'`.

## Setup

1. Apply the SQL first (Supabase Dashboard → SQL Editor, in order):
   `../part1/database/schema.sql` → `../part1/database/functions/unlock_vendor_order.sql` → `database/functions/approve_credit_recharge.sql`.
2. Env vars (add to `.env.local`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     (already needed by Parts 2–4).
   - `SUPABASE_SERVICE_ROLE_KEY` — server only, used by
     `app/api/admin/route.ts`. Never expose it to the browser.
   - `ADMIN_EMAILS` — comma-separated allowlist, e.g.
     `owner@lovebazar.com,admin@lovebazar.com`. The API route denies
     every request when this is unset (fail closed).

## Admin protection — read before launch

The admin panel can add credits, suspend stores, and see every vendor's
recharge requests. Protect it in **two** places before launch:

1. **middleware.ts** — allowlist admin emails for `/admin*` routes
   (see the comment at the top of `app/admin/page.tsx`).
2. **API route guard** — `app/api/admin/route.ts` verifies the caller's
   Supabase session token and requires the email to be in `ADMIN_EMAILS`.

## Key behaviours

- **Fraud badge:** green `≥70% Success Rate`, amber `50–69% Medium
  Risk`, red `<50% High Return Risk`; null `customer_success_rate`
  shows neutral "Not checked yet" — a rate is never invented.
- **Locked orders:** phone masked as `01712-***890`, address CSS-blurred.
  Unlocking first checks the balance client-side (< 5 → the exact
  popup "Insufficient Credits! Please recharge to unlock this order"
  with a Recharge Credits button to `/dashboard`); otherwise it calls
  the Part 1 RPC and refreshes the order + balance in place.
- **Unlocked orders:** full name, clickable `tel:` phone, full address,
  "1-Click Copy for Courier" (Name / Phone / Address / COD Amount),
  status dropdown (Confirmed / Shipped / Delivered / Cancelled) saved
  immediately to Supabase.
- **Recharge approval:** "Approve & Add Credits" calls the
  `approve_credit_recharge` RPC — one transaction, row-locked, so two
  admins cannot double-credit. "Reject" sets `status = 'rejected'`
  and adds nothing.
- **Manual credit adjustment:** Add/Deduct calls the atomic
  `adjust_vendor_credits` RPC, which writes an auditable ledger row
  (`transaction_type 'recharge'`, `payment_method 'system'`,
  `status 'completed'`, `trx_id 'MANUAL-<timestamp>'`) and refuses a
  zero amount or a negative resulting balance.
- **Revenue:** Total Revenue (BDT) = sum of approved/completed recharge
  amounts; Total Credits Sold is the same sum (1 credit = ৳1).

## Assumptions

- `vendors.id = auth.users.id` (Part 1). The order manager reads only
  the signed-in vendor's orders (RLS); the admin page reads everything
  through the service-role API route.
- `customer_success_rate` is set by the fraud-checker flow (not built
  in this part) — until then it is null and shows "Not checked yet".
- Stock is not decremented on order creation (same as Part 3); the
  vendor manages stock when confirming/shipping.
- The orders page links to `/dashboard` for recharge (Part 4's modal);
  it does not embed its own recharge form.
