# Deploy Love Bazar SaaS — step by step

This guide takes the project in this folder and puts it live on the
internet. You need three free accounts: **GitHub**, **Supabase** and
**Vercel**. Nothing here costs money at the start (all free tiers).

> **Do this in order.** Step 2 (Supabase) must be done before Step 3
> (Vercel), because Vercel needs the Supabase keys as env vars.

---

## Step 1 — Put the code on GitHub

1. Go to [github.com](https://github.com) and sign in (create a free
   account if you do not have one).
2. Click **New repository**. Name it `lovebazar-saas`. Leave it
   **Public** (or Private — Vercel works with both). Click **Create
   repository**.
3. On your computer, open a terminal in this project folder and run:

```bash
git init
git add .
git commit -m "Love Bazar SaaS — all 5 parts"
git branch -M main
git remote add origin https://github.com/<YOUR-USERNAME>/lovebazar-saas.git
git push -u origin main
```

Replace `<YOUR-USERNAME>` with your GitHub username. If `git` asks
for a login, use a GitHub Personal Access Token as the password
(GitHub no longer accepts account passwords for push).

> The `.gitignore` in this project already keeps `node_modules`,
> `.next` and `.env.local` OUT of the repo, so no secrets are pushed.

---

## Step 2 — Create the database in Supabase (free)

1. Go to [supabase.com](https://supabase.com) and sign in (create a
   free account if needed). Click **New project**.
2. Pick a project name (e.g. `lovebazar-saas`), a database password
   (save it somewhere safe), and a region close to Bangladesh
   (Singapore — `ap-southeast-1` — is the closest). Click **Create
   new project** and wait 1–2 minutes.
3. In the Supabase dashboard, go to **Project Settings → API** and
   copy these two values (you will need them in Step 3):
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Also copy the **service_role key** → `SUPABASE_SERVICE_ROLE_KEY`
     (keep it secret — never share it, never put it in a
     `NEXT_PUBLIC_*` variable).
4. Now create the tables. Go to **SQL Editor → New query** and run
   the three migration files **in this exact order** (paste each file,
   click **Run**, wait for success, then do the next one):
   1. `supabase/migrations/0001_init_schema.sql` — the 4 tables,
      triggers, indexes, RLS policies.
   2. `supabase/migrations/0002_unlock_function.sql` — the
      `unlock_vendor_order` RPC (5-credit unlock).
   3. `supabase/migrations/0003_approve_recharge.sql` — the
      `approve_credit_recharge` + `adjust_vendor_credits` RPCs.
5. Check it worked: go to **Table Editor** — you should see the 4
   tables `vendors`, `products`, `orders`, `credit_transactions`.
   Go to **Authentication → Policies** — RLS should be ON for all 4.
6. Turn on email auth (vendors sign up with email): go to
   **Authentication → Providers → Email** and make sure it is enabled.

---

## Step 3 — Deploy on Vercel (free)

1. Go to [vercel.com](https://vercel.com) and sign up with your
   GitHub account (click **Continue with GitHub**).
2. Click **Add New → Project**, then **Import** the
   `lovebazar-saas` repository you pushed in Step 1.
3. Vercel detects Next.js automatically. Leave **Framework Preset**
   as Next.js and the build settings as they are.
4. Open **Environment Variables** and add these 5 (copy the values
   from Step 2 and your own choices):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL from Step 2 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public key from Step 2 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key from Step 2 (secret!) |
| `NEXT_PUBLIC_SITE_URL` | Your site URL, e.g. `https://lovebazar-saas.vercel.app` (update it to your real domain later) |
| `ADMIN_EMAILS` | Your admin email(s), comma-separated, e.g. `owner@lovebazar.com` |

5. Click **Deploy**. Wait 1–3 minutes. When it finishes, Vercel
   gives you a live URL like `https://lovebazar-saas.vercel.app`.
   That is your website.

> If the build fails, read the error in the Vercel build log — the
> most common cause is a missing or mistyped env var. Fix it in
> **Settings → Environment Variables** and click **Redeploy**.

---

## Step 4 — Replace the placeholder bKash / Nagad numbers

Before sellers can recharge, the dashboard must show YOUR real
bKash / Nagad numbers. In `app/dashboard/page.tsx`, find these two
lines near the top of the file and replace the placeholder numbers:

```ts
const ADMIN_BKASH_NUMBER = "01XXXXXXXXX"; // <-- your bKash number
const ADMIN_NAGAD_NUMBER = "01XXXXXXXXX"; // <-- your Nagad number
```

Then commit and push — Vercel redeploys automatically:

```bash
git add .
git commit -m "Set real admin bKash/Nagad numbers"
git push
```

---

## Step 5 — Protect `/admin` before launch

The admin panel can add credits, suspend stores and see every
recharge request. It is protected in **two** places — check both
before you tell anyone the site is live:

1. **Middleware** (`middleware.ts` in this project) already blocks
   `/admin*` for anyone whose email is NOT in `ADMIN_EMAILS`. Make
   sure `ADMIN_EMAILS` in Vercel (Step 3) contains ONLY your email(s).
   If `ADMIN_EMAILS` is empty, nobody can enter `/admin` (fail closed).
2. **API guard** (`app/api/admin/route.ts`) also checks the caller's
   session against the same allowlist, so even a direct API call
   without the admin email is denied.

Test it: open `https://<your-site>/admin` while logged out — you
must be sent back to the homepage. Log in as a normal vendor and
open `/admin` — you must also be sent back. Only your admin email
may see the panel.

---

## Step 6 — What to check after deploy

Go through this list on the live site before announcing it:

- [ ] **Landing page loads** — open the Vercel URL. The hero,
      calculator slider, packages and FAQ all show.
- [ ] **Signup gives 25 credits** — create a test vendor account
      (sign up), then check Supabase **Table Editor → vendors** — the
      new row must have `credit_balance = 25`, and
      **credit_transactions** must have a `signup_bonus +25` row.
- [ ] **Store + product pages load** — add a test product from the
      vendor dashboard and open `/[store_slug]` and
      `/[store_slug]/[product_slug]`. The gallery, price and checkout
      form must show.
- [ ] **Order flow works** — place a test order as a customer (no
      login). It must appear in the vendor dashboard under Orders as
      **Locked**, with the phone masked (`01712-***890`) and the
      address blurred.
- [ ] **Unlock costs 5 credits** — unlock that test order from
      `/dashboard/orders`. The vendor balance must drop by 5
      (25 → 20) and the phone/address must become visible.
- [ ] **Recharge flow works** — submit a test bKash recharge from
      the dashboard (any TrxID), then approve it in `/admin`. The
      vendor balance must increase by the package amount.
- [ ] **Admin panel is locked** — see Step 5.

---

## If something breaks

- **"Supabase is not configured"** on a page → an env var is missing
  in Vercel. Check **Settings → Environment Variables**, add the
  missing one, redeploy.
- **"Page Not Found" on a route** → that page was not deployed, or
  the URL is wrong. Check the route exists under `app/` in this
  project.
- **Orders / products return empty** → RLS or the SQL was not run.
  Re-run the migrations in Step 2 and check the table policies.
- **Admin panel lets anyone in** → `ADMIN_EMAILS` is empty or wrong
  in Vercel. Fix it and redeploy.
