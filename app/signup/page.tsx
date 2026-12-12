"use client";

/**
 * Love Bazar SaaS — Vendor Signup
 * Route: app/signup/page.tsx
 *
 * Flow:
 *   1. Validate the form (Bangladesh mobile, slug format, password length).
 *   2. Pre-check the store slug against the public_stores view, so a
 *      taken slug is caught BEFORE the auth account is created.
 *   3. supabase.auth.signUp (email + password).
 *   4. POST /api/auth/signup — the server route creates the vendor row
 *      with id = the new auth user id (service role; works even when
 *      email confirmation is ON and there is no session yet). The
 *      vendor row gets the default 25 free credits; the DB trigger logs
 *      the +25 signup-bonus ledger row.
 *   5. If a session came back (confirmation OFF): redirect to /dashboard.
 *      If not (confirmation ON): show the confirmation-email note and a
 *      Login button — redirecting to /dashboard would bounce off the
 *      middleware guard without a session.
 *
 * Retry-safe: once signUp has succeeded, the auth user id is kept in
 * state; if the vendor-row step fails (e.g. slug taken), the vendor can
 * fix the slug and resubmit WITHOUT creating a second auth account.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const ORANGE = "#F85606";
const BD_MOBILE_RE = /^01[3-9]\d{8}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

let supabaseClient: SupabaseClient | null = null;

/** Lazy cookie-based browser Supabase client (anon key). */
function getSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  supabaseClient = createBrowserClient(url, key);
  return supabaseClient;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export default function SignupPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [storeName, setStoreName] = useState("");
  const [storeSlug, setStoreSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);

  // Kept after a successful signUp so a failed vendor-row step can be
  // retried without creating a second auth account.
  const [createdUserId, setCreatedUserId] = useState<string | null>(null);
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  // Referral (migration 0026): /signup?ref=<referrer store slug>.
  // Captured from the URL and kept in localStorage so it survives a
  // detour (e.g. checking the store first); sent to the signup API,
  // which resolves it and blocks self-referral server-side.
  const [refCode, setRefCode] = useState("");
  useEffect(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search)
        .get("ref")
        ?.trim()
        .toLowerCase();
      if (fromUrl && SLUG_RE.test(fromUrl)) {
        setRefCode(fromUrl);
        window.localStorage.setItem("lb_ref", fromUrl);
      } else {
        const saved = window.localStorage.getItem("lb_ref") ?? "";
        if (saved && SLUG_RE.test(saved)) setRefCode(saved);
      }
    } catch {
      /* referral capture must never break signup */
    }
  }, []);

  const onStoreNameChange = (value: string) => {
    setStoreName(value);
    if (!slugTouched) setStoreSlug(slugify(value));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanStoreName = storeName.trim();
    const cleanSlug = slugify(storeSlug.trim());

    if (!cleanName) return setError("Please enter your full name.");
    if (!BD_MOBILE_RE.test(cleanPhone))
      return setError("Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX).");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))
      return setError("Please enter a valid email address.");
    if (password.length < 6)
      return setError("Password must be at least 6 characters.");
    if (!cleanStoreName) return setError("Please enter your store name.");
    if (!SLUG_RE.test(cleanSlug))
      return setError("Store slug may only use lowercase letters, numbers and hyphens.");

    setBusy(true);
    try {
      const supabase = getSupabase();

      // --- 1. Slug pre-check (public view, anon-readable) ---
      // Catches a taken slug BEFORE the auth account is created.
      const { data: slugTaken } = await supabase
        .from("public_stores")
        .select("store_slug")
        .eq("store_slug", cleanSlug)
        .maybeSingle();
      if (slugTaken) {
        throw new Error(
          "This store link is already taken. Please choose another store slug."
        );
      }

      // --- 2. Create the auth account (skip if already created in a
      // previous attempt of this session — retry-safe) ---
      let userId = createdUserId;
      let token = createdToken;
      if (!userId) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: cleanName,
              phone: cleanPhone,
              store_name: cleanStoreName,
              store_slug: cleanSlug,
            },
          },
        });
        if (signUpError) {
          if (/already registered|already exists/i.test(signUpError.message)) {
            throw new Error(
              "An account with this email already exists. Please log in instead."
            );
          }
          throw signUpError;
        }
        if (!data.user) {
          throw new Error("Could not create your account. Please try again.");
        }
        userId = data.user.id;
        token = data.session?.access_token ?? null;
        setCreatedUserId(userId);
        setCreatedToken(token);
      }

      // --- 3. Create the vendor row via the server route ---
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          accessToken: token ?? undefined,
          fullName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          storeName: cleanStoreName,
          storeSlug: cleanSlug,
          refCode: refCode || undefined,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Could not create your store. Please try again.");
      }

      // --- 4. Success ---
      try {
        window.localStorage.removeItem("lb_ref");
      } catch {
        /* ignore */
      }
      setCreated(true);
      if (token) {
        // Session exists (email confirmation OFF) — go to the dashboard.
        router.push("/dashboard");
        router.refresh();
      } else {
        // No session (email confirmation ON) — the vendor must confirm
        // by email first; /dashboard would bounce off the middleware.
        setNeedsEmailConfirm(true);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create your account. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10">
      <div className="w-full max-w-md">
        {/* Logo */}
        <a href="/" className="mb-6 flex items-center justify-center gap-2">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-extrabold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            LB
          </span>
          <span className="text-2xl font-extrabold tracking-tight text-gray-900">
            Love <span style={{ color: ORANGE }}>Bazar</span>
          </span>
        </a>

        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          {created ? (
            <div className="text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-2xl font-bold text-green-700">
                ✓
              </span>
              <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-gray-900">
                Account created!
              </h1>
              <p className="mt-2 text-base font-semibold text-gray-800">
                You got 25 free credits.
              </p>
              {needsEmailConfirm ? (
                <>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">
                    We sent a confirmation link to your email. Please confirm
                    your email, then log in to open your dashboard.
                  </p>
                  <a
                    href="/login"
                    className="mt-6 inline-block rounded-full px-6 py-3 text-sm font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Go to Login
                  </a>
                </>
              ) : (
                <p className="mt-2 text-sm text-gray-600">
                  Taking you to your dashboard…
                </p>
              )}
            </div>
          ) : (
            <>
              <h1 className="text-center text-2xl font-extrabold tracking-tight text-gray-900">
                Create your free store
              </h1>
              <p className="mt-2 text-center text-sm text-gray-600">
                Get 25 free credits — enough to unlock your first 25 orders.
                No card required.
              </p>
              {refCode && (
                <p className="mt-3 rounded-lg bg-orange-50 px-3 py-2 text-center text-sm font-medium text-orange-800">
                  You were invited by a Love Bazar seller. Create your store
                  to get started.
                </p>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">Full Name *</span>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                    placeholder="e.g. Rafi Uddin"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">Phone (Bangladesh) *</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, ""))}
                    inputMode="numeric"
                    maxLength={11}
                    autoComplete="tel"
                    placeholder="01XXXXXXXXX"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">Email *</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">
                    Password * <span className="font-normal text-gray-400">(at least 6 characters)</span>
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Choose a password"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">Store Name *</span>
                  <input
                    value={storeName}
                    onChange={(e) => onStoreNameChange(e.target.value)}
                    placeholder="e.g. Rafi Fashion House"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">
                    Store Slug * <span className="font-normal text-gray-400">(auto-generated, editable)</span>
                  </span>
                  <div className="mt-1 flex items-center overflow-hidden rounded-lg border border-gray-300">
                    <span className="shrink-0 bg-gray-50 px-3 py-2.5 text-sm text-gray-500">
                      {process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app"}/
                    </span>
                    <input
                      value={storeSlug}
                      onChange={(e) => {
                        setStoreSlug(e.target.value);
                        setSlugTouched(true);
                      }}
                      placeholder="rafi-fashion-house"
                      className="min-w-0 flex-1 px-3 py-2.5 text-sm outline-none"
                    />
                  </div>
                  <span className="text-xs text-gray-400">
                    This is your public store link. Lowercase letters, numbers and hyphens only.
                  </span>
                </label>

                {error && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full px-6 py-3 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: ORANGE }}
                >
                  {busy ? "Creating your store…" : "Create Free Account"}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-gray-600">
                Already have an account?{" "}
                <a href="/login" className="font-semibold text-[#F85606] hover:underline">
                  Log in
                </a>
              </p>
            </>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-gray-400">
          1 Credit = ৳5 · 1 Credit unlocks one order · No monthly fees
        </p>
      </div>
    </main>
  );
}
