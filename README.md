# Love Bazar SaaS — Multi-Vendor Mini-Store & Single-Product Landing Page Builder

A SaaS for F-commerce (Facebook/TikTok) sellers in Bangladesh — scalable globally.
Built with Next.js (App Router), Tailwind CSS, and Supabase.

## Business model
- **1 Credit = ৳1.** New vendors get **25 free credits** on signup.
- Vendors get a Store URL (`/[store_slug]`) and Product Landing Page URLs (`/[store_slug]/[product_slug]`).
- Orders stay **locked** (`is_unlocked = false`) with masked customer phone numbers until the vendor spends **5 credits** to unlock an order.
- No monthly fees — pay only ৳5 per order unlocked.

## What is in this zip (all 5 parts)
- **part1/ — Database & Architecture:** complete folder/file structure, PostgreSQL schema for 4 tables (`vendors`, `products`, `orders`, `credit_transactions`), and the atomic `unlock_vendor_order` RPC function.
- **part2/ — Main Platform Landing Page:** `app/page.tsx` — Navbar, Hero, How It Works (3 steps), Cost-Savings Calculator, Features Grid, Credit Packages, FAQ + Footer.
- **part3/ — Single-Product Landing Page + Order API:** `app/[store_slug]/[product_slug]/page.tsx` (gallery, video, countdown, low-stock alert, reviews, one-page checkout with 01XXXXXXXXX validation, COD, pixel tracking) and `app/api/orders/create/route.ts`.
- **part4/ — Vendor Dashboard + Mini-Storefront:** `app/dashboard/page.tsx` (credit balance, stats, bKash/Nagad recharge modal, Add Product form + instant link generator, Pixel/CAPI/TikTok settings) and `app/[store_slug]/page.tsx` (store header, live search, product grid).
- **part5/ — Order Manager + Super Admin Panel:** `app/dashboard/orders/page.tsx` (filter tabs, fraud badge, 5-credit unlock, courier copy, status dropdown), `app/admin/page.tsx` (revenue/analytics, recharge approval queue, vendor management), `app/api/admin/route.ts`, and the atomic `approve_credit_recharge` RPC.

## Setup order
1. Create a Supabase project. Copy `.env` values: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `NEXT_PUBLIC_SITE_URL`, `ADMIN_EMAILS` (comma-separated admin allowlist).
2. Supabase SQL Editor — run in this order:
   - `part1/database/schema.sql`
   - `part1/database/functions/unlock_vendor_order.sql`
   - `part5/database/functions/approve_credit_recharge.sql`
3. Copy the `app/` folders from part2–part5 into your Next.js project (following `part1/docs/folder-structure.md`), install dependencies, and run the dev server.
4. Protect `/admin` with middleware (admin-email allowlist) before launch — see `part5/README.md`.

## Important notes
- The admin bKash/Nagad numbers in Part 4 (`ADMIN_BKASH_NUMBER` / `ADMIN_NAGAD_NUMBER`) are placeholders — replace them with the real admin numbers.
- The SQL was verified structurally (not executed against a live database). Supabase SQL Editor will surface any error immediately when you run it.
- Phone masking is enforced in the UI/API layer; the `orders` table stores the real phone.
- `customer_success_rate` is set by the fraud-checker flow; until then it shows as "Not checked yet".

See `PLAN.md` for the part-by-part tracking record.
