# Part 3 — Customer-Facing Single-Product Landing Page + Order API

Paid-traffic landing page for Facebook / TikTok ads. Mobile-first, lean,
no login required. Follows the Part 1 schema exactly.

## Files

| File | What it is |
|---|---|
| `app/[store_slug]/[product_slug]/page.tsx` | The landing page. Route: `/[store_slug]/[product_slug]`. Client Component (`"use client"`). |
| `app/api/orders/create/route.ts` | `POST /api/orders/create` — validates and creates a COD order in Supabase. |
| `README.md` | This file. |

## How it connects to Part 1

- Reads `vendors` (by `store_slug`, active only) and `products`
  (by `vendor_id` + `slug`, active only) with the public anon key —
  Part 1 RLS allows public read of active stores/products.
- Writes to `orders` with `is_unlocked = false`,
  `order_status = 'pending'`, `payment_method = 'COD'`.
  Totals are computed server-side in the API route; client-sent
  totals are never trusted.
- `customer_success_rate` is left `null` (set by the fraud-checker
  flow later, never invented). `courier_tracking_id` is set later
  by the vendor/courier.

## What the landing page has (all 6 requirements)

1. **Sticky top header** — vendor logo + store name, "Verified Store"
   badge, "Order Now" button that smooth-scrolls to the checkout form.
2. **Hero & media** — image gallery/slider (main image + thumbnails,
   swipe on mobile, prev/next arrows, counter) and a responsive video
   player for YouTube (watch / shorts / youtu.be → embed) and
   Facebook video (plugins/video.php embed). Hidden cleanly when
   `video_url` is empty. Title, strikethrough regular price, big
   offer price, "Save ৳X (Y%)" badge.
3. **Urgency & scarcity** — live countdown timer to midnight
   (HH:MM:SS, updates every second) and a Low Stock progress bar
   ("Only X items left in stock!" when stock ≤ 20; bar capped at a
   50-unit visual max so it reads well).
4. **Persuasion & social proof** — checkmark "Why Buy This Product?"
   list from `bullet_benefits`, full `description`, and a
   horizontal-scroll customer review gallery from `review_images`
   (section hidden when empty).
5. **One-page checkout** (`#order-form`) — quantity −/+ (min 1, max =
   stock), optional Size/Color pills, Full Name, 11-digit Bangladesh
   mobile with strict `/^01[3-9]\d{8}$/` validation + inline errors,
   Full Delivery Address, Inside/Outside Dhaka radio buttons with
   live Subtotal + Delivery Charge = Grand Total, COD selected by
   default, big "Confirm Order" button, floating WhatsApp
   (`wa.me/<vendor number>`) and Direct Call (`tel:`) buttons.
6. **Submission & tracking** — POSTs to `/api/orders/create`; on
   success shows an instant "Order Confirmed!" thank-you screen with
   the Order ID (`order_number`). Facebook Pixel `PageView` on load
   and `Purchase` on confirmation, TikTok `page` on load and
   `CompletePayment` on confirmation — only when the vendor has the
   pixel ID set; skipped silently otherwise. Errors keep the form
   data intact and show a clear message.

## Env vars needed

```
NEXT_PUBLIC_SUPABASE_URL=...        # public, used by the page
NEXT_PUBLIC_SUPABASE_ANON_KEY=...   # public, used by the page
SUPABASE_SERVICE_ROLE_KEY=...       # server-only, used by the API route — never expose to the client
```

## Notes / assumptions

- **Variants:** the Part 1 `orders` table has no variant column, so
  the optional Size/Color choice is kept in client state and sent
  as an optional `variant` field; the API accepts and ignores it.
  A future `variant` column can store it.
- **Stock:** the API validates `quantity <= stock_quantity` but does
  not decrement stock on order creation (stock is decremented when
  the vendor confirms/ships, in a later part).
- **Phone masking:** the table stores the real phone; masking is an
  API-layer rule (Part 1) — this public page never displays it.
- **Out of stock:** when `stock_quantity` is 0 the form shows
  "Out of Stock" and the Confirm button is disabled.
- **Countdown:** counts down to local midnight; it is an offer timer,
  not a per-visitor timer.

## What comes next

Part 4 (vendor dashboard / order unlock flow) will build on these
files: the vendor unlocks the order with 5 credits via the Part 1
`unlock_vendor_order` RPC and sees the unmasked phone.
