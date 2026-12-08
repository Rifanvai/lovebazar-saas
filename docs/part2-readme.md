# Love Bazar SaaS — Part 2: Main Platform Landing Page

## What this is

The public landing page that turns F-commerce (Facebook / TikTok) sellers in
Bangladesh into signed-up vendors. One file only:

- **`app/page.tsx`** (718 lines, ~28.7 KB) — the complete, production-ready
  Next.js (App Router) page. Client Component (`"use client"`) because the
  calculator slider, FAQ accordion, and mobile nav menu are interactive.
  No other pages are included (per the Part 2 brief).

## Sections (all 7, in one file)

1. **Navbar** — sticky; Love Bazar wordmark, anchor links (How it Works,
   Features, Pricing, FAQ), Login + Start Free buttons, mobile hamburger menu.
2. **Hero** — exact headline *"No Website? Create High-Converting Landing
   Pages in 2 Minutes. Pay Only ৳5 Per Order!"*, sub-headline (zero monthly
   fees, instant store links, 25 free credits), CTAs *Start Free with 25
   Credits* and *View Live Demo Store*, trust points underneath.
3. **How It Works** — 3 numbered steps: register free + 25 credits → add
   product, get auto-generated landing page link → share on Facebook/TikTok,
   unlock orders for ৳5.
4. **Interactive Cost-Savings Calculator** — slider for daily orders (5–200).
   Live math: our monthly cost = orders × 30 days × ৳5, vs. a fixed
   ৳3,000/month website fee. Shows monthly + yearly savings, and the
   break-even point (20 orders/day). Honest copy: above break-even it says
   plainly that a fixed plan can cost less on paper — but you still pay ৳0 in
   any month with no orders, and there is no setup cost.
5. **Key Features Grid** — 4 cards: Free Customer Fraud Checker (delivery
   success rate), 1-Click Courier Entry (Steadfast / Pathao / RedX), built-in
   Facebook Pixel + CAPI + TikTok Pixel, sub-second mobile loading.
6. **Transparent Credit Packages** — Free Trial 25 cr = ৳0 (5 orders free),
   Starter 100 cr = ৳100 (20 orders), Growth 500 + 25 bonus = ৳500
   (105 orders, marked **Most Popular**), Pro 1,000 + 100 bonus = ৳1,000
   (220 orders). 1 Credit = ৳1; credits never expire.
7. **FAQ Accordion + Footer** — 6 questions (credits expiry, fake orders,
   no website/domain needed, bKash/Nagad payment, success-rate checker, own
   Facebook Pixel), first one open by default; footer with Product / Company /
   Support & Legal links.

## How it fits the Part 1 structure

From `part1/docs/folder-structure.md`, this file is the public root route:

```
app/
└── page.tsx          ← THIS FILE (Part 2)
```

It links to routes Part 1 planned but does not build (`/login`, `/signup`,
`#demo` for the demo store). It uses no Supabase calls and no database
tables — it is a pure marketing page. Brand accent is `#F85606` (Love Bazar
orange), mobile-first, Tailwind only, no extra dependencies beyond React.

## Verification

- esbuild TSX parse: **clean (exit 0, no errors)**.
- Brace/paren/bracket balance: **balanced**.
- All 7 sections + default export + `useState` present (grep-checked).
- Calculator break-even verified by hand: ৳3,000 ÷ (30 × ৳5) = 20 orders/day.

## Assumptions

- `/login` and `/signup` routes do not exist yet — the buttons link there and
  will 404 until the auth pages (a later part) are built.
- The "View Live Demo Store" CTA points to `#demo` (anchor) — the demo store
  page is a later part; wire it to a real store URL then.
- The fixed-fee comparison figure (৳3,000/month) is the brief's benchmark for
  a typical monthly website-maintenance/SaaS fee.
