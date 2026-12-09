"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import getSupabase from "@/lib/supabase/client";

/* ============================================================================
   Love Bazar — Account page (/account)
   Daraz-style: the Login option lives INSIDE Account.
   Not logged in  -> Login / Sign Up options here.
   Logged in      -> account info + Dashboard / Orders / Logout here.
   ========================================================================== */

const ORANGE = "#F85606";

export default function AccountPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [storeName, setStoreName] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase.auth.getUser();
        if (cancelled) return;
        const user = data?.user ?? null;
        setEmail(user?.email ?? null);
        if (user) {
          const { data: v } = await supabase
            .from("vendors")
            .select("store_name")
            .eq("id", user.id)
            .single();
          if (!cancelled && v) setStoreName((v as { store_name: string }).store_name);
        }
      } catch {
        if (!cancelled) setEmail(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = async () => {
    const supabase = getSupabase();
    await supabase.auth.signOut();
    router.refresh();
    setEmail(null);
    setStoreName(null);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <a href="/" className="flex shrink-0 items-center gap-2">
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
          <span className="flex-1" />
          <a href="/" className="rounded-full border px-4 py-2 text-sm font-semibold text-gray-800">
            Home
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-8">
        <h1 className="text-2xl font-extrabold text-gray-900">My Account</h1>

        {loading && (
          <p className="mt-6 text-center text-sm text-gray-500">Loading…</p>
        )}

        {!loading && !email && (
          <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
            <p className="text-4xl">👤</p>
            <p className="mt-3 text-base font-bold text-gray-900">Welcome to Love Bazar</p>
            <p className="mt-1 text-sm text-gray-500">
              Log in to manage your store, orders and credits — or create a free store.
            </p>
            <div className="mt-5 flex flex-col gap-3">
              <a
                href="/login"
                className="rounded-full py-3 text-sm font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                Log In
              </a>
              <a
                href="/signup"
                className="rounded-full border py-3 text-sm font-bold text-gray-800"
              >
                Create Free Store — Get 25 Credits
              </a>
            </div>
            <p className="mt-4 text-xs text-gray-400">
              Easy login with your email &amp; password. No card required.
            </p>
          </div>
        )}

        {!loading && email && (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-sm text-gray-500">Logged in as</p>
              <p className="mt-1 text-base font-bold text-gray-900">{email}</p>
              {storeName && (
                <p className="mt-1 text-sm text-gray-600">Store: {storeName}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <a href="/dashboard" className="rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm">
                <p className="text-xl">🏪</p>
                <p className="mt-1 text-sm font-bold text-gray-900">Dashboard</p>
              </a>
              <a href="/dashboard/orders" className="rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm">
                <p className="text-xl">📦</p>
                <p className="mt-1 text-sm font-bold text-gray-900">My Orders</p>
              </a>
              <a href="/demo-store" className="rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm">
                <p className="text-xl">🛍️</p>
                <p className="mt-1 text-sm font-bold text-gray-900">View Demo Store</p>
              </a>
              <a href="/" className="rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm">
                <p className="text-xl">🏠</p>
                <p className="mt-1 text-sm font-bold text-gray-900">Shop Home</p>
              </a>
            </div>
            <button
              onClick={logout}
              className="w-full rounded-full border border-red-200 bg-red-50 py-3 text-sm font-bold text-red-700"
            >
              Log Out
            </button>
          </div>
        )}
      </main>

      {/* Bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white shadow-[0_-2px_10px_rgba(0,0,0,0.06)]">
        <div className="mx-auto grid max-w-7xl grid-cols-4 text-center text-xs font-semibold text-gray-600">
          <a href="/" className="flex flex-col items-center gap-0.5 py-2.5">
            <span className="text-lg leading-none">🏠</span> Home
          </a>
          <a href="/account" className="flex flex-col items-center gap-0.5 py-2.5">
            <span className="text-lg leading-none">💬</span> Messages
          </a>
          <a href="/demo-store" className="flex flex-col items-center gap-0.5 py-2.5">
            <span className="text-lg leading-none">🛒</span> Cart
          </a>
          <a href="/account" className="flex flex-col items-center gap-0.5 py-2.5" style={{ color: ORANGE }}>
            <span className="text-lg leading-none">👤</span> Account
          </a>
        </div>
      </nav>
    </div>
  );
}
