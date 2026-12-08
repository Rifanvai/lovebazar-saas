"use client";

import { useState } from "react";

/* ============================================================================
   Love Bazar — Main Platform Landing Page (Part 2)
   Next.js (App Router) + Tailwind CSS. Single file: app/page.tsx
   Built for F-commerce (Facebook / TikTok) sellers in Bangladesh.
   Business model: 1 Credit = ৳1 · 25 free credits on signup ·
   unlock an order for 5 credits (৳5/order) · NO monthly fees.
   ========================================================================== */

const ORANGE = "#F85606";

/* ------------------------------ Navbar ---------------------------------- */

const NAV_LINKS = [
  { label: "How it Works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
];

function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-gray-200 bg-white/95 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <a href="#" className="flex items-center gap-2">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-extrabold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            LB
          </span>
          <span className="text-xl font-extrabold tracking-tight text-gray-900">
            Love <span style={{ color: ORANGE }}>Bazar</span>
          </span>
        </a>

        {/* Desktop links */}
        <div className="hidden items-center gap-8 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-gray-600 transition hover:text-gray-900"
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 md:flex">
          <a
            href="/login"
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:border-gray-400 hover:bg-gray-50"
          >
            Login
          </a>
          <a
            href="/signup"
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
            style={{ backgroundColor: ORANGE }}
          >
            Start Free
          </a>
        </div>

        {/* Mobile hamburger */}
        <button
          type="button"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 text-gray-700 md:hidden"
        >
          {open ? (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          ) : (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
        </button>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div className="border-t border-gray-200 bg-white px-4 pb-4 pt-2 md:hidden">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-2.5 text-base font-medium text-gray-700 hover:bg-gray-50"
            >
              {link.label}
            </a>
          ))}
          <div className="mt-3 flex gap-3">
            <a
              href="/login"
              className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-center text-sm font-semibold text-gray-700"
            >
              Login
            </a>
            <a
              href="/signup"
              className="flex-1 rounded-lg px-4 py-2.5 text-center text-sm font-semibold text-white"
              style={{ backgroundColor: ORANGE }}
            >
              Start Free
            </a>
          </div>
        </div>
      )}
    </header>
  );
}

/* ------------------------------- Hero ----------------------------------- */

function Hero() {
  return (
    <section className="bg-gradient-to-b from-orange-50 via-white to-white">
      <div className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <span className="inline-block rounded-full border border-orange-200 bg-orange-100 px-4 py-1.5 text-xs font-semibold sm:text-sm" style={{ color: ORANGE }}>
          Built for Facebook &amp; TikTok sellers in Bangladesh
        </span>

        <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-extrabold leading-tight tracking-tight text-gray-900 sm:text-5xl lg:text-6xl">
          No Website? Create High-Converting Landing Pages in 2 Minutes. Pay
          Only <span style={{ color: ORANGE }}>৳5 Per Order!</span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-gray-600">
          Zero monthly fees. Get your store link instantly, share it on
          Facebook or TikTok, and start taking orders today. Sign up free and
          get <strong className="font-semibold text-gray-900">25 free credits</strong> —
          enough to unlock your first 5 orders.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="/signup"
            className="w-full rounded-xl px-7 py-3.5 text-base font-bold text-white shadow-lg transition hover:opacity-90 sm:w-auto"
            style={{ backgroundColor: ORANGE }}
          >
            Start Free with 25 Credits
          </a>
          <a
            href="/demo-store"
            className="w-full rounded-xl border-2 border-gray-300 bg-white px-7 py-3.5 text-base font-bold text-gray-800 transition hover:border-gray-400 hover:bg-gray-50 sm:w-auto"
          >
            View Live Demo Store
          </a>
        </div>

        <p className="mt-6 text-sm font-medium text-gray-500">
          No monthly fee &nbsp;•&nbsp; No card required &nbsp;•&nbsp; 25 free
          credits on signup
        </p>
      </div>
    </section>
  );
}

/* ---------------------------- How It Works ------------------------------ */

const STEPS = [
  {
    n: "1",
    title: "Register Free & Get 25 Credits.",
    text: "Create your account in under a minute. Your 25 free credits are waiting — no card required.",
  },
  {
    n: "2",
    title: "Add Product & Get Auto-Generated Landing Page Link.",
    text: "Add your product with photos, price, and benefits. Your store link and product landing page link are generated instantly.",
  },
  {
    n: "3",
    title: "Share Link on Facebook/TikTok & Unlock Orders for ৳5.",
    text: "Post the link in your ads and posts. When an order comes in, check the buyer first — then unlock it for just ৳5.",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          How It Works
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-lg text-gray-600">
          From signup to your first order in three simple steps.
        </p>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map((step) => (
            <div
              key={step.n}
              className="rounded-2xl border border-gray-200 bg-gray-50 p-6 text-center shadow-sm"
            >
              <span
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xl font-extrabold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                {step.n}
              </span>
              <h3 className="mt-5 text-lg font-bold leading-snug text-gray-900">
                {step.title}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-gray-600">
                {step.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* --------------------- Cost-Savings Calculator -------------------------- */

const FIXED_MONTHLY_FEE = 3000; // ৳/month for a fixed website / SaaS plan
const COST_PER_ORDER = 5; // ৳5 per order
const DAYS_PER_MONTH = 30;
const BREAK_EVEN_ORDERS_PER_DAY = FIXED_MONTHLY_FEE / (DAYS_PER_MONTH * COST_PER_ORDER); // 20

function formatTaka(n: number) {
  return "৳" + Math.round(n).toLocaleString("en-US");
}

function Calculator() {
  const [dailyOrders, setDailyOrders] = useState(20);

  const ourMonthly = dailyOrders * DAYS_PER_MONTH * COST_PER_ORDER;
  const savings = FIXED_MONTHLY_FEE - ourMonthly;
  const yearlySavings = savings * 12;
  const isSaving = savings > 0;

  return (
    <section className="bg-gray-50 py-16 sm:py-20">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          How Much Will You Save?
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-lg text-gray-600">
          Drag the slider to your daily orders and see the real cost — our
          pay-as-you-go model vs. a fixed monthly website fee.
        </p>

        <div className="mt-10 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          {/* Slider */}
          <label
            htmlFor="daily-orders"
            className="flex items-baseline justify-between text-base font-semibold text-gray-900"
          >
            <span>Your estimated daily orders</span>
            <span className="text-3xl font-extrabold" style={{ color: ORANGE }}>
              {dailyOrders}
              <span className="ml-1 text-base font-semibold text-gray-500">
                / day
              </span>
            </span>
          </label>
          <input
            id="daily-orders"
            type="range"
            min={5}
            max={200}
            step={1}
            value={dailyOrders}
            onChange={(e) => setDailyOrders(Number(e.target.value))}
            className="mt-4 w-full"
            style={{ accentColor: ORANGE }}
          />
          <div className="mt-1 flex justify-between text-xs font-medium text-gray-500">
            <span>5 orders / day</span>
            <span>200 orders / day</span>
          </div>

          {/* Results */}
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-orange-50 p-5 text-center">
              <p className="text-sm font-medium text-gray-600">
                Your cost with Love Bazar
              </p>
              <p className="mt-1 text-2xl font-extrabold text-gray-900">
                {formatTaka(ourMonthly)}
                <span className="text-sm font-semibold text-gray-500"> /mo</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {dailyOrders} × 30 days × ৳5 / order
              </p>
            </div>
            <div className="rounded-xl bg-gray-100 p-5 text-center">
              <p className="text-sm font-medium text-gray-600">
                Fixed website / SaaS fee
              </p>
              <p className="mt-1 text-2xl font-extrabold text-gray-900">
                {formatTaka(FIXED_MONTHLY_FEE)}
                <span className="text-sm font-semibold text-gray-500"> /mo</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Monthly maintenance, every month
              </p>
            </div>
            <div
              className={`rounded-xl p-5 text-center ${
                isSaving ? "bg-green-50" : "bg-amber-50"
              }`}
            >
              <p className="text-sm font-medium text-gray-600">
                {isSaving ? "You save" : "Fixed plan is cheaper by"}
              </p>
              <p
                className={`mt-1 text-2xl font-extrabold ${
                  isSaving ? "text-green-700" : "text-amber-700"
                }`}
              >
                {formatTaka(Math.abs(savings))}
                <span className="text-sm font-semibold text-gray-500"> /mo</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {isSaving
                  ? `That's ${formatTaka(yearlySavings)} saved every year`
                  : "at this volume — see the note below"}
              </p>
            </div>
          </div>

          {/* Honest note */}
          {isSaving ? (
            <p className="mt-6 rounded-xl bg-green-50 px-4 py-3 text-center text-base font-semibold text-green-800">
              You save {formatTaka(savings)} every month — and you pay ৳0 in
              any month with no orders.
            </p>
          ) : (
            <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-center text-sm leading-relaxed text-amber-800">
              Honest note: above {BREAK_EVEN_ORDERS_PER_DAY} orders a day, a
              fixed {formatTaka(FIXED_MONTHLY_FEE)}/month plan can cost less on
              paper. But with Love Bazar you still pay ৳0 in any month with no
              orders, there is no setup cost, and you never pay for months you
              don&apos;t sell. For most F-commerce sellers, pay-as-you-go wins.
            </p>
          )}

          <p className="mt-4 text-center text-xs text-gray-500">
            Break-even point: {BREAK_EVEN_ORDERS_PER_DAY} orders a day. Below
            that, Love Bazar is cheaper than a fixed {formatTaka(FIXED_MONTHLY_FEE)}
            /month plan.
          </p>
        </div>
      </div>
    </section>
  );
}

/* --------------------------- Key Features ------------------------------- */

const FEATURES = [
  {
    title: "Free Customer Fraud Checker",
    text: "Check every buyer's delivery success rate before you unlock an order — so you only spend ৳5 on customers who actually receive their parcels.",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
      </svg>
    ),
  },
  {
    title: "1-Click Courier Entry",
    text: "Your unlocked orders are ready for Steadfast, Pathao, and RedX — copy the details and book a delivery in one click.",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
      </svg>
    ),
  },
  {
    title: "Facebook Pixel, CAPI & TikTok Pixel",
    text: "Add your Pixel ID, Conversion API token, and TikTok Pixel once in store settings. Every visit and purchase is tracked in your own ad account.",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
      </svg>
    ),
  },
  {
    title: "Sub-Second Mobile Loading",
    text: "Your landing pages load in under a second on mobile — because most of your buyers are on their phones, and every second of delay costs orders.",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
      </svg>
    ),
  },
];

function Features() {
  return (
    <section id="features" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          Why Choose Us
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-lg text-gray-600">
          Everything an F-commerce seller needs — nothing you don&apos;t.
        </p>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition hover:shadow-md"
            >
              <span
                className="flex h-12 w-12 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: ORANGE }}
              >
                {f.icon}
              </span>
              <h3 className="mt-4 text-lg font-bold leading-snug text-gray-900">
                {f.title}
              </h3>
              <p className="mt-2 text-base leading-relaxed text-gray-600">
                {f.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------ Credit Packages ------------------------------- */

const PACKAGES = [
  {
    name: "Free Trial",
    credits: "25 Credits",
    price: "৳0",
    orders: "5 Orders Free",
    note: "Free on signup — no payment needed.",
    cta: "Start Free",
    popular: false,
  },
  {
    name: "Starter Pack",
    credits: "100 Credits",
    price: "৳100",
    orders: "20 Orders",
    note: "Perfect for testing your first winning product.",
    cta: "Buy Starter",
    popular: false,
  },
  {
    name: "Growth Pack",
    credits: "500 Credits + 25 Bonus",
    price: "৳500",
    orders: "105 Orders",
    note: "525 credits total — our best value for growing sellers.",
    cta: "Buy Growth",
    popular: true,
  },
  {
    name: "Pro Pack",
    credits: "1,000 Credits + 100 Bonus",
    price: "৳1,000",
    orders: "220 Orders",
    note: "1,100 credits total — for high-volume sellers.",
    cta: "Buy Pro",
    popular: false,
  },
];

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-20 bg-gray-50 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          Transparent Credit Packages
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-lg text-gray-600">
          1 Credit = ৳1. 1 order unlock = 5 credits. No monthly fees, no
          hidden charges — credits never expire.
        </p>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {PACKAGES.map((p) => (
            <div
              key={p.name}
              className={`relative rounded-2xl border-2 bg-white p-6 shadow-sm ${
                p.popular
                  ? "border-orange-500 shadow-lg"
                  : "border-gray-200"
              }`}
            >
              {p.popular && (
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-bold text-white"
                  style={{ backgroundColor: ORANGE }}
                >
                  Most Popular
                </span>
              )}
              <h3 className="text-lg font-bold text-gray-900">{p.name}</h3>
              <p className="mt-1 text-sm font-medium text-gray-600">
                {p.credits}
              </p>
              <p className="mt-4 text-4xl font-extrabold text-gray-900">
                {p.price}
              </p>
              <p
                className="mt-1 text-base font-bold"
                style={{ color: ORANGE }}
              >
                {p.orders}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-gray-600">
                {p.note}
              </p>
              <a
                href="/signup"
                className={`mt-6 block rounded-lg px-4 py-2.5 text-center text-sm font-bold text-white transition hover:opacity-90 ${
                  p.popular ? "shadow-md" : ""
                }`}
                style={{ backgroundColor: ORANGE }}
              >
                {p.cta}
              </a>
            </div>
          ))}
        </div>

        <p className="mt-8 text-center text-sm text-gray-500">
          Pay with bKash or Nagad. Credits are added after a quick manual
          confirmation of your payment.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------ FAQ ------------------------------------- */

const FAQS = [
  {
    q: "Do credits expire?",
    a: "No. Your credits never expire. Buy a pack once and use the credits whenever you get orders — even months later. Your 25 free signup credits stay in your account until you use them.",
  },
  {
    q: "What if I get a fake order?",
    a: "Before you spend a single credit, you can see the customer's delivery success rate for free. If the rate looks risky, simply skip unlocking that order — you lose nothing. You only pay ৳5 when you choose to unlock an order, so fake orders cost you nothing.",
  },
  {
    q: "Do I need a website or domain?",
    a: "No. Love Bazar gives you a ready store link (lovebazar.com/your-store) and a landing page link for every product. Just share the link on Facebook, TikTok, or WhatsApp — no domain, no hosting, no setup, no technical work.",
  },
  {
    q: "How do I pay for credits?",
    a: "Pay with bKash or Nagad. Send the payment to our number, submit your transaction ID in your dashboard, and your credits are added after a quick manual confirmation. Online payment gateways are coming soon.",
  },
  {
    q: "What is the delivery success rate checker?",
    a: "Every order shows the customer's past delivery success rate — how often they actually received their parcels. It helps you spot risky or fake buyers before you spend credits or ship anything, so you waste less money on returns.",
  },
  {
    q: "Can I use my own Facebook Pixel?",
    a: "Yes. Add your Facebook Pixel ID, Conversion API (CAPI) token, and TikTok Pixel ID in your store settings. Every landing page visit and purchase event is then tracked in your own ad account, so your Facebook and TikTok ads keep getting smarter.",
  },
];

function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="scroll-mt-20 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
          Frequently Asked Questions
        </h2>

        <div className="mt-10 divide-y divide-gray-200 rounded-2xl border border-gray-200">
          {FAQS.map((item, i) => {
            const open = openIndex === i;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(open ? null : i)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="text-base font-bold text-gray-900 sm:text-lg">
                    {item.q}
                  </span>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg font-bold transition ${
                      open ? "text-white" : "bg-gray-100 text-gray-600"
                    }`}
                    style={open ? { backgroundColor: ORANGE } : undefined}
                  >
                    {open ? "−" : "+"}
                  </span>
                </button>
                {open && (
                  <p className="px-5 pb-5 text-base leading-relaxed text-gray-600">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ Footer ---------------------------------- */

function Footer() {
  return (
    <footer className="bg-gray-900 text-gray-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-5">
          <div className="md:col-span-2">
            <a href="#" className="flex items-center gap-2">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-extrabold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                LB
              </span>
              <span className="text-xl font-extrabold tracking-tight text-white">
                Love <span style={{ color: ORANGE }}>Bazar</span>
              </span>
            </a>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-gray-400">
              High-converting landing pages for F-commerce sellers. No website
              needed — pay only ৳5 per order.
            </p>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-white">
              Product
            </h4>
            <ul className="mt-4 space-y-2 text-sm">
              <li><a href="#how-it-works" className="hover:text-white">How it Works</a></li>
              <li><a href="#features" className="hover:text-white">Features</a></li>
              <li><a href="#pricing" className="hover:text-white">Pricing</a></li>
              <li><a href="/demo-store" className="hover:text-white">Live Demo Store</a></li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-white">
              Company
            </h4>
            <ul className="mt-4 space-y-2 text-sm">
              <li><a href="#" className="hover:text-white">About Us</a></li>
              <li><a href="#" className="hover:text-white">Contact</a></li>
              <li><a href="#" className="hover:text-white">Blog</a></li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-white">
              Support &amp; Legal
            </h4>
            <ul className="mt-4 space-y-2 text-sm">
              <li><a href="#faq" className="hover:text-white">Help Center / FAQ</a></li>
              <li><a href="#" className="hover:text-white">Terms of Service</a></li>
              <li><a href="#" className="hover:text-white">Privacy Policy</a></li>
              <li><a href="#" className="hover:text-white">Refund Policy</a></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-gray-800 pt-6 text-center text-sm text-gray-500">
          © {new Date().getFullYear()} Love Bazar. All rights reserved. Made
          for sellers in Bangladesh.
        </div>
      </div>
    </footer>
  );
}

/* --------------------------- Page assembly ------------------------------ */

export default function Home() {
  return (
    <div className="min-h-screen bg-white font-sans text-gray-900 antialiased">
      <Navbar />
      <main>
        <Hero />
        <HowItWorks />
        <Calculator />
        <Features />
        <Pricing />
        <Faq />
      </main>
      <Footer />
    </div>
  );
}
