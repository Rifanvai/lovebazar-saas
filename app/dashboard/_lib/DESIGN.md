# Love Bazar Seller Dashboard — Design System

**Quality bar (Md, 2026-12-10): the dashboard must be MORE professional than
Daraz, Shopify and Amazon — not merely like them. Do not copy their designs;
surpass them in polish. If a page looks like a basic template, polish it
before moving on.**

## Tokens

| Token | Value |
|---|---|
| Sidebar navy | `#0A1B3D` (deep `#071228` for the footer strip) |
| Page background | `#F4F5F7` |
| Card | white, `1px #EAEAEA` border, `rounded-2xl`, `shadow-[0_1px_2px_rgba(16,24,40,0.05)]` |
| Brand orange | `#F85606` (hover `#D94804`) |
| Pink | `#F51957` (gradient partner) |
| Purple | `#7C3AED` (charts, secondary accent) |
| Teal / success | `#008B74` |
| Ink | `#111827` (gray-900); secondary text gray-500; meta gray-400 |
| Radius | cards `rounded-2xl`, buttons/pills `rounded-full`, inputs `rounded-xl` |

## Typography

- Headings: **Plus Jakarta Sans**, extrabold, tight tracking.
  Page title `20–22px`, section title `15–16px`, card title `14–15px`.
- Body: **Inter**, `13–14px` regular; labels `12px` bold; meta/helper `11px`.
- One hierarchy per page: exactly one H1-style title, then section titles.
- Numbers: tabular, extrabold, `22–26px` for stat values. Currency always `৳`
  with `en-IN` grouping (`৳1,85,400`).

## Layout

- Desktop: fixed navy sidebar `260px`, content `max-w-[1200px]` centered,
  `px-4 sm:px-6 py-5`, bottom padding for the mobile footer space.
- Mobile: hamburger opens the navy slide-in drawer (`280px`, overlay `black/50`);
  tapping an item closes it. No horizontal overflow anywhere.
- Header: sticky white bar, store monogram + name (the Verified badge was removed — no verification process exists),
  `0% Commission` pill (never wraps), sound toggle, bell, View Live Store.
- Grids: metrics `grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4`; lists stack on mobile.
- Tables: desktop table with `12px` semibold gray-500 header row, `13px` rows,
  `py-3` cell padding; on mobile the same data renders as cards (never a
  horizontally-scrolling table).

## Components (use `_lib/ui.tsx` — never invent one-offs)

- `Card`, `PageHeader`, `StatCard`, `EmptyState`, `SetupNote`, `Modal`,
  `Toggle`, `Field`, `BtnPrimary`, `BtnOutline`, `StatusPill`, `FraudBadge`,
  `inputCls`.
- Buttons: primary = orange pill, white bold text; hover darkens, press
  `scale-[0.98]`. Disabled `opacity-60`. Focus ring `ring-[#F85606]/15`.
- Chips/pills: `rounded-full`, `11–12px` bold, tinted bg + dark text.
- Modals: `rounded-3xl`, `shadow-2xl`, overlay `black/50`, close X top-right.
- Toasts: bottom-center dark pill, auto-dismiss ~3.5s.
- Loading: orange spinner + `Loading your dashboard…`. Error: white card +
  "Try Again". Empty: `EmptyState` with icon, title, honest body, one CTA.

## Interactions

- Hover: cards lift (`shadow-md`), rows highlight (`bg-gray-50`), links underline.
- Press: buttons `active:scale-[0.98]`.
- Transitions: `transition` (150ms) on colour/shadow/transform only.
- No layout shift on load: skeletons/spinner until data arrives.

## Rules (hard)

- **Lucide icons only. Zero emojis** anywhere in the UI (check with the
  emoji scan before finishing a page).
- **No WhatsApp** anywhere in UI or text.
- **Real data only.** Empty states when there is nothing real; never fake
  sales, orders, ratings, reviews or "connected" statuses.
- Keep existing menu names EXACTLY: Dashboard, Orders, Incomplete Leads,
  Products, Resellers & Coupons, Store Customize, View Live Store, Shop Home,
  My Account.
- 1 Credit = ৳5 per order unlock. 0% commission. 25 free credits on signup.
- Every page: `PageHeader` at the top, consistent `px-3 sm:px-0` content rhythm,
  consistent spacing (`space-y-4` between sections, `gap-3` in grids).
- Check each page at 390px width mentally: no clipped text, no overlap,
  no horizontal scroll, buttons reachable by thumb.
