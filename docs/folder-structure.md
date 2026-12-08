# Love Bazar SaaS — Folder & File Structure (Part 1)

**Stack:** Next.js 14+ (App Router) · TypeScript · Tailwind CSS · Supabase
(Postgres + Auth + Storage) · Deployed on Vercel (or any Node host).
**Scope of Part 1:** architecture + database only — **no UI code yet**.
Routes, components and lib files below are listed with their purpose so
Part 2 can build the frontend against this exact structure without
re-organising anything.

> Naming: `[store_slug]` / `[product_slug]` are dynamic URL segments.
> Public store URL = `/[store_slug]`, product landing page =
> `/[store_slug]/[product_slug]` — exactly the business rule.

```text
lovebazar-saas/
│
├── package.json                  # next, react, @supabase/supabase-js,
│                                 # @supabase/ssr, tailwindcss, typescript…
├── package-lock.json
├── next.config.mjs               # image domains (Supabase Storage), headers
├── tsconfig.json                 # strict TS, path alias "@/*"
├── tailwind.config.ts            # brand tokens (orange #F85606 etc.), fonts
├── postcss.config.mjs            # tailwind + autoprefixer
├── .env.local.example            # NEXT_PUBLIC_SUPABASE_URL, _ANON_KEY,
│                                 # SUPABASE_SERVICE_ROLE_KEY (server only)
├── .gitignore                    # .env.local, node_modules, .next
├── middleware.ts                 # Supabase Auth session refresh + route
│                                 # guard (vendor/* and admin/* need login)
├── README.md                     # setup + run instructions (Part 1)
│
├── app/                          # Next.js App Router — every folder is a route
│   ├── layout.tsx                # root layout: fonts, metadata, providers
│   ├── globals.css               # Tailwind directives + design tokens
│   ├── page.tsx                  # marketing landing page (public)
│   ├── not-found.tsx             # 404 page
│   │
│   ├── auth/                     # Supabase Auth flows (no custom passwords)
│   │   ├── login/page.tsx        # vendor login (email + OTP / password)
│   │   ├── signup/page.tsx       # vendor signup → creates vendors row
│   │   │                         # (25 free credits via DB trigger)
│   │   └── callback/route.ts     # Auth callback: exchanges code for session
│   │
│   ├── [store_slug]/             # PUBLIC mini-store (no login needed)
│   │   ├── page.tsx              # store home: logo, products grid,
│   │   │                         # WhatsApp button, store info
│   │   └── [product_slug]/       # PUBLIC single-product landing page
│   │       └── page.tsx          # gallery, price, benefits, reviews,
│   │                             # delivery options, COD order form
│   │                             # (creates a LOCKED order, phone masked)
│   │
│   ├── checkout/
│   │   └── success/page.tsx      # order-confirmation / thank-you page
│   │
│   ├── vendor/                   # VENDOR DASHBOARD (login required)
│   │   ├── layout.tsx            # dashboard shell: sidebar, auth guard
│   │   ├── page.tsx              # overview: credits, orders, revenue
│   │   ├── products/
│   │   │   ├── page.tsx          # My Products list
│   │   │   ├── new/page.tsx      # Add Product (description, benefits,
│   │   │   │                     # specs, images, video, delivery charges)
│   │   │   └── [id]/edit/page.tsx# Edit Product (same form, pre-filled)
│   │   ├── orders/
│   │   │   ├── page.tsx          # My Orders: locked/unlocked list,
│   │   │   │                     # masked phone until unlocked
│   │   │   └── [id]/page.tsx     # Order detail: unlock button (5 credits),
│   │   │                         # customer phone/address after unlock,
│   │   │                         # status change, courier tracking id
│   │   ├── credits/
│   │   │   └── page.tsx          # Credit balance, recharge (bKash/Nagad
│   │   │                         # + TrxID submit), transaction history
│   │   └── settings/
│   │       └── page.tsx          # Store settings: store name/slug, logo,
│   │                             # WhatsApp number, FB Pixel + CAPI,
│   │                             # TikTok Pixel
│   │
│   ├── admin/                    # ADMIN (Md only — service_role)
│   │   ├── layout.tsx            # admin shell + admin-only guard
│   │   ├── page.tsx              # admin overview
│   │   ├── recharges/page.tsx    # approve / reject credit recharges
│   │   └── vendors/page.tsx      # vendor list, activate / deactivate
│   │
│   └── api/                      # Route Handlers (server-side, App Router)
│       ├── orders/
│       │   └── route.ts          # POST /api/orders — public checkout:
│       │                         # creates a LOCKED order (RLS-checked)
│       └── vendor/
│           ├── orders/[id]/unlock/route.ts
│           │                     # POST — calls the unlock_vendor_order
│           │                     # RPC (5 credits), returns new balance
│           └── credits/recharge/route.ts
│                               # POST — vendor submits a recharge request
│                               # (bKash/Nagad + sender number + TrxID)
│
├── components/                   # Reusable UI (built in Part 2)
│   ├── ui/                       # Button, Input, Modal, Badge, Toast…
│   ├── store/                    # StoreHero, ProductCard, ProductGallery,
│   │                             # OrderForm, ReviewList, ShareButtons…
│   ├── vendor/                   # Sidebar, StatCard, OrdersTable,
│   │                             # CreditBalance, RechargeForm…
│   └── admin/                    # RechargeReviewCard, VendorRow…
│
├── lib/                          # Server + client helpers (no UI)
│   ├── supabase/
│   │   ├── client.ts             # browser Supabase client (anon key)
│   │   ├── server.ts             # server client (cookies, RLS-respecting)
│   │   └── admin.ts              # service_role client (NEVER imported
│   │                             # into client components)
│   ├── utils/
│   │   ├── format-taka.ts        # ৳ formatting (BDT, en-IN grouping)
│   │   ├── mask-phone.ts         # 01XXX-XXXXXX masking for locked orders
│   │   ├── slugify.ts            # store/product slug generator + validator
│   │   └── cn.ts                 # Tailwind class merge helper
│   ├── constants.ts              # UNLOCK_COST = 5, SIGNUP_BONUS = 25,
│   │                             # delivery zones, order statuses…
│   └── types.ts                  # Database types (generated from Supabase)
│                                 # + app-level types (Vendor, Product…)
│
├── supabase/                     # Supabase project files (source of truth)
│   ├── config.toml               # local Supabase config
│   └── migrations/
│       ├── 0001_init_schema.sql  # → database/schema.sql
│       └── 0002_unlock_function.sql
│                              # → database/functions/unlock_vendor_order.sql
│
└── public/                       # static assets
    ├── favicon.ico
    └── og-default.png            # default social-share image
```

## Route map (URLs the business rules require)

| URL pattern | Who | Purpose |
|---|---|---|
| `/` | public | Marketing landing page |
| `/[store_slug]` | public | Vendor mini-store |
| `/[store_slug]/[product_slug]` | public | Single-product landing page + COD order form |
| `/checkout/success` | public | Order confirmation page |
| `/auth/login`, `/auth/signup` | public | Vendor auth |
| `/vendor` | vendor | Dashboard overview |
| `/vendor/products`, `/vendor/products/new`, `/vendor/products/[id]/edit` | vendor | Product CRUD |
| `/vendor/orders`, `/vendor/orders/[id]` | vendor | Orders + unlock (5 credits) |
| `/vendor/credits` | vendor | Balance, recharge, history |
| `/vendor/settings` | vendor | Store + pixel settings |
| `/admin`, `/admin/recharges`, `/admin/vendors` | admin | Recharge approval, vendor mgmt |
| `POST /api/orders` | public | Create locked order |
| `POST /api/vendor/orders/[id]/unlock` | vendor | Spend 5 credits → unlock (RPC) |
| `POST /api/vendor/credits/recharge` | vendor | Submit recharge request |

## Key architectural decisions (Part 1)

1. **One Next.js app, three audiences** — public storefront, vendor
   dashboard and admin share the same codebase and the same Supabase
   project; RLS + `middleware.ts` keep the audiences apart.
2. **Supabase Auth is the identity source** — `vendors.id =
   auth.users.id`. Every RLS policy and the unlock RPC rely on it.
3. **Money never moves in client code** — credit deduction happens
   only inside the `unlock_vendor_order()` RPC (SECURITY DEFINER,
   row-locked, atomic). The client only calls `supabase.rpc(...)`.
4. **Locked orders by default** — `orders.is_unlocked` starts
   `false`; the client cannot set it (column-level REVOKE) and the
   API masks `customer_phone` until it is `true`.
5. **Append-only credit ledger** — `credit_transactions` has no
   UPDATE/DELETE policy for vendors; balances are derived from the
   ledger + the `credit_balance` counter, which only the RPC and
   admin can change.
6. **Public reads are safe by construction** — storefront reads go
   through the `public_stores` view (no secrets) and the
   `products_public_read` policy (active products of active stores).
7. **Pixels are vendor-owned data** — `fb_pixel_id`, `fb_capi_token`
   and `tiktok_pixel_id` live on the vendor row and are injected into
   that vendor's store/product pages only (Part 2).
