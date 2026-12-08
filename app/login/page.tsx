"use client";

/**
 * Love Bazar SaaS — Vendor Login
 * Route: app/login/page.tsx
 *
 * Email + password sign-in via Supabase Auth. Uses the cookie-based
 * @supabase/ssr browser client (createBrowserClient) — the SAME session
 * storage the middleware (middleware.ts) reads, so a logged-in vendor
 * passes the /dashboard guard. The plain supabase-js client stores its
 * session in localStorage, which the middleware cannot see.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const ORANGE = "#F85606";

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

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in? Skip the form and go straight to the dashboard.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase.auth.getSession();
        if (!cancelled && data.session) router.replace("/dashboard");
      } catch {
        // Config error surfaces on submit; ignore here.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return setError("Please enter your email address.");
    if (!password) return setError("Please enter your password.");

    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (signInError) {
        // Friendly wording for the most common case.
        if (/invalid login credentials/i.test(signInError.message)) {
          throw new Error(
            "Incorrect email or password. Please try again, or create a free account below."
          );
        }
        throw signInError;
      }
      // Session cookie is set — middleware now lets us into /dashboard.
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not sign you in. Please try again."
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
          <h1 className="text-center text-2xl font-extrabold tracking-tight text-gray-900">
            Welcome back
          </h1>
          <p className="mt-2 text-center text-sm text-gray-600">
            Sign in to your vendor dashboard to manage your store and orders.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Email *</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Password *</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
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
              {busy ? "Signing in…" : "Log In"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-gray-600">
            Don&apos;t have an account yet?{" "}
            <a href="/signup" className="font-semibold text-[#F85606] hover:underline">
              Create a free account
            </a>{" "}
            — you get 25 free credits.
          </p>
        </div>

        <p className="mt-4 text-center text-xs text-gray-400">
          1 Credit = ৳1 · 5 Credits unlock one order · No monthly fees
        </p>
      </div>
    </main>
  );
}
