# Part 4 — Vendor Dashboard + Vendor Mini-Storefront

## Files

| File | What it is |
| --- | --- |
| `app/dashboard/page.tsx` | Vendor dashboard (logged-in vendor). Wallet + stats, bKash/Nagad credit recharge modal, Add Product + instant link generator, Marketing & Pixel settings tab. |
| `app/[store_slug]/page.tsx` | Public vendor mini-storefront: store header, live search, responsive product grid. |

## How it fits the Part 1 schema

- **Dashboard** reads the logged-in vendor (`auth.uid() = vendors.id`), their `products` and their `orders`. Stats are computed client-side: Total Orders, Unlocked Orders (`is_unlocked = true`), Pending Orders (`order_status = 'pending'`), Total Products.
- **Recharge** inserts a row into `credit_transactions` with `transaction_type = 'recharge'`, `status = 'pending'`. The amount recorded is the **total credits the vendor will receive, including any package bonus** (Starter 100, Growth 525, Pro 1100, Custom = typed amount). An admin approves the request (Part 5) and credits the vendor's `credit_balance`. The vendor's balance does **not** change until approval.
- **Add Product** inserts into `products` with `vendor_id` = current vendor and `is_active = true`. The slug is auto-generated from the title and is editable; a duplicate `(vendor_id, slug)` shows a clear error (unique constraint from Part 1).
- **Pixel settings** update the `vendors` row (`fb_pixel_id`, `fb_capi_token`, `tiktok_pixel_id`, `whatsapp_number`). Part 3's landing page reads these IDs to fire PageView / Purchase events.
- **Storefront** reads the vendor by `store_slug` (`is_active = true`) and their active products, then links each card to `/{store_slug}/{product_slug}` (the Part 3 landing page).

## Required env vars

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
NEXT_PUBLIC_SITE_URL=https://platform.com   # real domain; used for every generated public link
```

## Must replace before launch

- `ADMIN_BKASH_NUMBER` / `ADMIN_NAGAD_NUMBER` at the top of `app/dashboard/page.tsx` — these are the admin numbers vendors send money to. They are placeholder `01XXXXXXXXX` values right now.

## Assumptions

- The vendor is signed in via Supabase Auth and has a `vendors` row whose `id` equals `auth.users.id` (Part 1 pattern). If not signed in, the dashboard shows a "Please sign in" state.
- Product images / review images are supplied as URLs (no file upload yet — upload can be added in a later part).
- The optional Size/Color variant choice from Part 3 is not stored yet (Part 1 `orders` has no variant column); the dashboard does not ask for variants.
- Stock is not decremented when an order is created (same as Part 3); it is a vendor-managed number.
- RLS from Part 1 applies: a vendor can only read/update their own `vendors` row, insert their own `products`, and submit (insert) their own `credit_transactions` recharge requests.
