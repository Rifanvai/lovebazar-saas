# Love Bazar SaaS — Part 1: Database & Architecture

**What this is:** the foundation of a **Multi-Vendor Mini-Store &
Single-Product Landing Page Builder SaaS** for F-commerce sellers in
Bangladesh (scalable globally). Part 1 is **architecture + database
only — no frontend UI**.

**Stack:** Next.js (App Router) · TypeScript · Tailwind CSS · Supabase
(PostgreSQL + Auth + Storage).

## What was built

| File | Purpose |
|---|---|
| `docs/folder-structure.md` | Complete Next.js + Tailwind + Supabase project tree with a one-line purpose per file/folder, the route map, and the key architectural decisions. |
| `database/schema.sql` | Complete PostgreSQL schema: 4 tables (`vendors`, `products`, `orders`, `credit_transactions`), `updated_at` triggers, the 25-credit signup-bonus trigger, indexes, Row Level Security policies, and the `public_stores` view (safe public columns only). |
| `database/functions/unlock_vendor_order.sql` | Atomic RPC `unlock_vendor_order(p_order_id, p_vendor_id)` — row-locked, deducts 5 credits, unlocks the order, confirms it, logs the ledger row, returns the new balance as JSON. |
| `README.md` (this file) | Setup + usage instructions. |

## Business rules (encoded in the database)

- **1 Credit = ৳1.** `credit_balance` is an integer count of credits.
- **Signup bonus:** a new vendor starts with **25 credits**
  (`credit_balance DEFAULT 25`) and the bonus is logged in
  `credit_transactions` (`signup_bonus`, +25, `system`, `completed`)
  by the `trg_vendors_signup_bonus` trigger.
- **Store & product URLs:** `vendors.store_slug` (unique) →
  `/[store_slug]`; `products.slug` unique per vendor →
  `/[store_slug]/[product_slug]`.
- **Locked orders:** `orders.is_unlocked` starts `false`. The vendor
  cannot flip it directly (column-level `REVOKE`); only the RPC can.
  Customer phones stay masked in the API until the order is unlocked.

## How to apply the SQL (Supabase)

Run in this exact order — the function depends on the tables.

1. Supabase Dashboard → **SQL Editor** → **New query** →
   paste `database/schema.sql` → **Run**. Expect success for all
   statements (tables, triggers, indexes, RLS policies, view).
2. Same way, paste `database/functions/unlock_vendor_order.sql` →
   **Run**.
3. Verify in **Table Editor**: the 4 tables exist; in
   **Authentication → Policies**: RLS is ON for all 4 tables.

> Local alternative: copy the two files into
> `supabase/migrations/0001_init_schema.sql` and
> `supabase/migrations/0002_unlock_function.sql` and run
> `supabase db push` (see `docs/folder-structure.md`).

## Credit flow (the money loop)

```
Signup            Vendor row created (credit_balance = 25)
                    └─ trigger logs: signup_bonus +25 (completed)
Order placed      Customer buys from /[store]/[product]
                    └─ orders row: is_unlocked = false, status 'pending',
                       customer phone stored but MASKED in the API
Unlock (5 cr)     Vendor calls unlock_vendor_order(order_id, vendor_id)
                    ├─ balance 25 → 20
                    ├─ order: is_unlocked = true, status 'confirmed'
                    └─ ledger: order_unlock −5 (completed)
Recharge          Vendor submits bKash/Nagad + TrxID (status 'pending')
                    └─ Admin approves → balance += amount, ledger row
                       'recharge' (approved/completed)
```

## How to call the unlock RPC (from the app, Part 2)

```ts
// lib/supabase/client.ts exposes the browser client.
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();

const { data, error } = await supabase.rpc('unlock_vendor_order', {
  p_order_id: orderId,    // UUID of the order
  p_vendor_id: vendorId,  // UUID of the vendor (auth.uid())
});

if (error) {
  // Already unlocked / wrong vendor / insufficient credits /
  // cancelled order / vendor not found — NOTHING was changed.
  console.error(error.message);
} else {
  // data = { success: true, order_id, vendor_id,
  //          credits_deducted: 5, credit_balance: <new balance>,
  //          is_unlocked: true, order_status: 'confirmed' }
}
```

**Never** deduct credits from client code — always call this RPC.
The function is `SECURITY DEFINER` + row-locked, so concurrent
unlocks for one vendor are serialised and the balance can never go
below zero through this path.

## Security notes (read before Part 2)

- `vendors.id` **must equal** `auth.users.id`. Create the vendor row
  at signup with `id = auth.uid()` (or a `auth.users` trigger).
- `fb_capi_token` is a secret: it has **no public read policy** and
  is excluded from the `public_stores` view. Only the vendor themself
  (RLS) and `service_role` can read it.
- `credit_transactions` is **append-only** for vendors — no UPDATE /
  DELETE policy. Corrections are new ledger rows, made by admin.
- Public checkout (`POST /api/orders`) relies on the RLS
  `orders_public_insert` policy: new orders are forced to
  `is_unlocked = false`, `order_status = 'pending'`,
  `payment_method = 'COD'`. Add rate-limiting at the API layer.
- Phone masking is an **API-layer** rule: the route handler returns
  the masked phone (`01XXX-XXXXXX`) unless `is_unlocked = true`.

## Assumptions made in Part 1

1. **No extra tables** were added — only the 4 specified tables, plus
   the `public_stores` *view* (not a table) for safe public reads.
2. **`updated_at`** columns were added to `vendors`, `products` and
   `orders` (the task asked for `updated_at` triggers; the ledger
   table `credit_transactions` intentionally has none — it is immutable).
3. `vendors.email` is **not** unique (only `phone` and `store_slug`
   are, per spec) — email uniqueness is enforced by Supabase Auth.
4. `products.offer_price` is nullable (a product may have no offer);
   when set it must be `<= regular_price`.
5. `orders.product_id` is `ON DELETE RESTRICT` (an order's product
   cannot be deleted while orders reference it); `vendor_id` is
   `ON DELETE CASCADE` on all three child tables.
6. The unlock RPC additionally refuses **cancelled** orders
   (not in the spec, but unlocking a cancelled order is meaningless).
7. `order_number` is a `bigint GENERATED ALWAYS AS IDENTITY` with a
   UNIQUE constraint; display formatting (`LB-1001`) is an app concern.

## What comes next (Part 2 — frontend)

- Public store page + single-product landing page (gallery, benefits,
  reviews, COD order form, pixels).
- Vendor dashboard: products CRUD, orders + unlock button, credits +
  recharge, store/pixel settings.
- Admin: recharge approval, vendor management.
- API routes: `POST /api/orders`, `POST /api/vendor/orders/[id]/unlock`,
  `POST /api/vendor/credits/recharge`.
- Supabase Storage buckets for product images / logos / review images.
