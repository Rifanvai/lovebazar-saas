"use client";
import { CardSkeleton, ChatSkeleton, ListSkeleton } from "@/components/skeleton";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let supabaseClient: SupabaseClient | null = null;

/**
 * Lazy cookie-based browser Supabase client (anon key) — the SAME session
 * storage the middleware (middleware.ts) reads, so a seller signed in here
 * passes the /dashboard guard.
 *
 * FIX 2026-12-10: this page used the plain supabase-js client from
 * @/lib/supabase/client, which stores the session in localStorage that
 * the middleware cannot see. Result: a signed-in seller was bounced
 * /dashboard -> /account forever, while /account still showed them as
 * signed in. Same pattern as app/login/page.tsx.
 */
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

/* ============================================================================
   Love Bazar — My Account Authentication Hub (/account)
   Redesigned per Md's spec (2026-12-09): role switcher (Customer / Seller
   Center), inline login + signup forms, Track Order modal.
   NOTE: Google sign-in button REMOVED 2026-12-09 — Supabase Google
   provider is not enabled, so the button sent users to a raw Supabase
   error page ("Unsupported provider: provider is not enabled"). Re-add
   it only after Google OAuth is set up in Supabase + Google Cloud.
   - Seller login/signup use REAL Supabase auth (same as /login + /signup).
   - Customer login/signup also use real Supabase auth; a customer is an
     auth user with NO vendor row (customers order by COD, no store).
   - Phone login: Supabase phone auth is OFF, so a phone number is mapped
     to a derived auth email 01XXXXXXXX@phone.lovebazar.app for sign-in /
     sign-up. The REAL phone is stored in vendors.phone / user metadata.
   - Track Order uses GET /api/orders/track?number=LB-1001 (public, safe
     fields only).
   ========================================================================== */

const ORANGE = "#F85606";
const ORANGE_DARK = "#E04800";
const CANVAS = "#F8F9FA";

type Role = "customer" | "seller";
type FormMode = "login" | "signup" | null;

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);
}

/** Map a phone-or-email input to the email Supabase auth uses. */
function toAuthEmail(input: string): { email: string; phone: string } {
  const v = input.trim();
  if (/@/.test(v)) return { email: v.toLowerCase(), phone: "" };
  const digits = v.replace(/[^0-9]/g, "");
  const phone = digits.startsWith("880") ? "0" + digits.slice(3) : digits;
  return { email: `${phone}@phone.lovebazar.app`, phone };
}

const isPhone = (v: string) => /^01[3-9]\d{8}$/.test(v.replace(/[^0-9]/g, ""));

/**
 * Destination after login when middleware sent a signed-out visitor here
 * (?next=/dashboard/orders). Only same-site paths are honoured, so a
 * crafted link can never bounce the user to another site. "/account"
 * itself is rejected to avoid a login loop.
 */
function safeNextPath(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("next");
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw === "/account" || raw.startsWith("/account?")) return null;
  return raw;
}

export default function AccountPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [displayPhone, setDisplayPhone] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<Role | null>(null);
  const [storeName, setStoreName] = useState<string | null>(null);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);

  // Hub state
  const [role, setRole] = useState<Role>("customer");
  const [form, setForm] = useState<FormMode>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [storeNameInput, setStoreNameInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackId, setTrackId] = useState("");
  const [trackResult, setTrackResult] = useState<null | {
    /* id (uuid) comes from /api/orders/track — the key a customer
     * chat needs (GET /api/messages?order_id=<id>). */
    id: string | null;
    order_number: number;
    vendor_id: string;
    status: string;
    product_title: string;
    quantity: number;
    total: number;
    created_at: string;
  }>(null);
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackError, setTrackError] = useState("");

  /* ---- Track-order chat (GET/POST /api/messages) ----
   * Same pattern as the product page's confirmation chat, with
   * sender_role 'customer'. Loaded when a track result arrives; if
   * the order id was not returned, or the messages API is
   * unavailable, an honest note shows instead of a dead chat box. */
  type TrackChatMsg = {
    sender_role: string;
    sender_name: string | null;
    body: string;
    created_at: string;
  };
  const [chatMsgs, setChatMsgs] = useState<TrackChatMsg[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatUnavailable, setChatUnavailable] = useState(false);

  /* Session: getSession() on mount + onAuthStateChange keeps the login
     alive across refreshes and updates the view on sign-in / sign-out. */
  useEffect(() => {
    const supabase = getSupabase();
    let cancelled = false;

    const applyUser = async (user: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null) => {
      if (cancelled) return;
      try {
        if (!user) {
          setEmail(null);
          setDisplayName(null);
          setDisplayPhone(null);
          setUserRole(null);
          setStoreName(null);
          setCreditBalance(null);
          return;
        }
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const role = meta.role === "seller" ? "seller" : "customer";
        setEmail(user.email ?? null);
        setDisplayName(typeof meta.full_name === "string" ? meta.full_name : null);
        setDisplayPhone(typeof meta.phone === "string" ? meta.phone : null);
        setUserRole(role);
        // store_name: prefer metadata, fall back to the vendor row.
        if (typeof meta.store_name === "string" && meta.store_name) {
          setStoreName(meta.store_name);
        }
        if (role === "seller") {
          try {
            const { data: v } = await supabase
              .from("vendors")
              .select("store_name, credit_balance")
              .eq("id", user.id)
              .single();
            if (cancelled || !v) return;
            const row = v as { store_name?: string; credit_balance?: number };
            if (row.store_name) setStoreName(row.store_name);
            if (typeof row.credit_balance === "number") setCreditBalance(row.credit_balance);
            else if (typeof meta.credits === "number") setCreditBalance(meta.credits);
          } catch {
            if (typeof meta.credits === "number") setCreditBalance(meta.credits);
          }
        }
      } finally {
        // Loading must ALWAYS resolve — even if the vendor row is missing
        // or the query fails. Otherwise the page sticks on "Loading…" forever.
        if (!cancelled) setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      applyUser(data.session?.user ?? null);
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user ?? null);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const logout = async () => {
    const supabase = getSupabase();
    await supabase.auth.signOut();
    setEmail(null);
    setDisplayName(null);
    setDisplayPhone(null);
    setUserRole(null);
    setStoreName(null);
    setCreditBalance(null);
    router.refresh();
  };

  const resetForm = () => {
    setForm(null);
    setIdentifier("");
    setPassword("");
    setShowPassword(false);
    setFullName("");
    setStoreNameInput("");
    setError("");
  };

  const openForm = (mode: FormMode) => {
    setError("");
    setForm(mode);
  };

  const handleSubmit = async () => {
    setError("");
    const id = identifier.trim();
    if (!id) return setError("Please enter your phone number or email.");
    if (!/@/.test(id) && !isPhone(id)) {
      return setError("Enter a valid email or Bangladesh mobile (01XXXXXXXXX).");
    }
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    const { email: authEmail, phone } = toAuthEmail(id);
    const cleanSlug = slugify(storeNameInput);

    if (form === "signup" && role === "seller") {
      if (!fullName.trim()) return setError("Please enter your full name.");
      if (!storeNameInput.trim()) return setError("Please enter your store name.");
    }
    if (form === "signup" && role === "customer") {
      if (!fullName.trim()) return setError("Please enter your full name.");
    }

    setBusy(true);
    try {
      const supabase = getSupabase();

      if (form === "login") {
        const { data, error: err } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (err) {
          if (/invalid login/i.test(err.message)) {
            throw new Error("Wrong email/phone or password. Please try again.");
          }
          throw err;
        }
        // Read the account's real role from user_metadata, not the form tab.
        const metaRole = (data.user?.user_metadata as Record<string, unknown> | undefined)?.role;
        const loggedInRole = metaRole === "seller" ? "seller" : "customer";
        if (loggedInRole === "seller") {
          showToast("Welcome back to your Seller Dashboard!");
          // Return to the page the seller originally wanted (see
          // middleware ?next=), or the dashboard when there is none.
          router.push(safeNextPath() ?? "/dashboard");
          router.refresh();
        } else {
          showToast("Welcome back to Love Bazar!");
          router.refresh();
          setEmail(data.user?.email ?? authEmail);
          setUserRole("customer");
        }
        return;
      }

      // --- signup ---
      if (role === "customer") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: authEmail,
          password,
          options: { data: { role: "customer", full_name: fullName.trim(), phone: phone || null } },
        });
        if (signUpError) {
          if (/already registered|already exists/i.test(signUpError.message)) {
            throw new Error("An account with this already exists. Please log in instead.");
          }
          throw signUpError;
        }
        if (!data.user) throw new Error("Could not create your account. Please try again.");
        showToast("Welcome to Love Bazar! Your customer account is ready.");
        router.refresh();
        setEmail(authEmail);
        return;
      }

      // --- seller signup (creates vendor row + 25 credits) ---
      const { data: slugTaken } = await supabase
        .from("public_stores")
        .select("store_slug")
        .eq("store_slug", cleanSlug)
        .maybeSingle();
      if (slugTaken) {
        throw new Error("This store link is already taken. Please choose another store name.");
      }
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: authEmail,
        password,
        options: {
          data: {
            role: "seller",
            full_name: fullName.trim(),
            phone: phone || null,
            store_name: storeNameInput.trim(),
            store_slug: cleanSlug,
            credits: 25,
          },
        },
      });
      if (signUpError) {
        if (/already registered|already exists/i.test(signUpError.message)) {
          throw new Error("An account with this already exists. Please log in instead.");
        }
        throw signUpError;
      }
      if (!data.user) throw new Error("Could not create your store. Please try again.");
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: data.user.id,
          accessToken: data.session?.access_token ?? undefined,
          fullName: fullName.trim(),
          phone: phone || id,
          email: authEmail,
          storeName: storeNameInput.trim(),
          storeSlug: cleanSlug,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Could not create your store. Please try again.");
      }
      showToast("Your store is ready! You got 25 free credits.");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async () => {
    const id = identifier.trim();
    if (!/@/.test(id)) {
      setError("Enter your email above first, then tap Forgot Password.");
      return;
    }
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.resetPasswordForEmail(id.toLowerCase(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw error;
      showToast("Password reset link sent to your email.");
    } catch {
      setError("Could not send the reset link. Please try again.");
    }
  };

  const handleTrack = async () => {
    setTrackError("");
    setTrackResult(null);
    setChatMsgs([]);
    setChatError("");
    setChatUnavailable(false);
    const raw = trackId.trim().toUpperCase().replace(/^LB-?/, "");
    if (!/^\d+$/.test(raw)) {
      setTrackError("Enter your Order ID, e.g. LB-1001.");
      return;
    }
    setTrackBusy(true);
    try {
      const res = await fetch(`/api/orders/track?number=${raw}`);
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        order?: {
          id: string | null;
          order_number: number;
          vendor_id: string;
          status: string;
          product_title: string;
          quantity: number;
          total: number;
          created_at: string;
        };
      };
      if (!res.ok || !json.ok || !json.order) {
        throw new Error(json.error ?? "Order not found.");
      }
      setTrackResult(json.order);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : "Order not found.");
    } finally {
      setTrackBusy(false);
    }
  };

  /* Load the chat thread for the tracked order as soon as its id +
   * vendor_id are known. */
  useEffect(() => {
    if (!trackResult) return;
    if (!trackResult.id) {
      setChatUnavailable(true);
      return;
    }
    setChatUnavailable(false);
    let cancelled = false;
    setChatLoading(true);
    setChatError("");
    (async () => {
      try {
        const res = await fetch(
          `/api/messages?order_id=${encodeURIComponent(trackResult.id as string)}&vendor_id=${encodeURIComponent(trackResult.vendor_id)}`
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data?.success && Array.isArray(data.messages)) {
          setChatMsgs(data.messages as TrackChatMsg[]);
        } else {
          setChatError("Could not load messages. Please try again.");
        }
      } catch {
        if (!cancelled) setChatError("Could not load messages. Please try again.");
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [trackResult]);

  const sendTrackChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackResult?.id || chatSending) return;
    const body = chatInput.trim();
    if (!body) return;
    setChatSending(true);
    setChatError("");
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: trackResult.id,
          vendor_id: trackResult.vendor_id,
          sender_role: "customer",
          body,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setChatError(
          (data?.error as string) || "Could not send the message. Please try again."
        );
        return;
      }
      setChatMsgs((prev) => [
        ...prev,
        {
          sender_role: "customer",
          sender_name: null,
          body,
          created_at: new Date().toISOString(),
        },
      ]);
      setChatInput("");
    } catch {
      setChatError("Network error. Please check your connection and try again.");
    } finally {
      setChatSending(false);
    }
  };

  const roleLabel = role === "customer" ? "Customer" : "Seller";
  const formTitle =
    form === "login"
      ? `Log In as ${roleLabel}`
      : form === "signup" && role === "seller"
        ? "Create Your Free Store"
        : "Create Customer Account";
  const submitLabel =
    form === "login" ? "Log In" : role === "seller" ? "Create Store & Claim 25 Credits" : "Create Account";
  const storeSlugPreview = slugify(storeNameInput);

  return (
    <div className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      <div className="mx-auto min-h-screen max-w-[480px] bg-white pb-24 shadow-[0_0_40px_rgba(0,0,0,0.08)] sm:bg-[#F8F9FA]">
        {/* Header */}
        <header className="sticky top-0 z-50 flex h-14 items-center gap-3 border-b border-gray-100 bg-white px-4">
          <a href="/" className="flex shrink-0 items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[13px] font-extrabold text-white"
              style={{ backgroundColor: ORANGE }}
            >
              LB
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-gray-900">
              Love <span style={{ color: ORANGE }}>Bazar</span>
            </span>
          </a>
          <span className="flex-1" />
          <a
            href="/"
            className="rounded-full border border-gray-200 px-4 py-1.5 text-[13px] font-semibold text-gray-800"
          >
            Home
          </a>
        </header>

        <main className="px-4 py-5">
          <h1 className="text-[20px] font-extrabold text-[#111827]">My Account</h1>

          {loading && (<div className="mt-6 space-y-3"><CardSkeleton /><ListSkeleton rows={3} /></div>)}

          {/* ================= LOGGED IN ================= */}
          {!loading && email && (
            <div className="mt-4 space-y-4">
              <div className="rounded-2xl border bg-white p-5 shadow-sm" style={{ borderColor: "#EAEAEA" }}>
                {userRole === "seller" ? (
                  <>
                    <p className="text-[12px] text-gray-500">Seller Center</p>
                    <p className="mt-1 text-[15px] font-bold text-gray-900">🏪 {storeName ?? "My Store"}</p>
                    <p className="mt-1 text-[13px] text-gray-600">{displayPhone ?? email}</p>
                    <p className="mt-2 inline-block rounded-full bg-orange-50 px-3 py-1 text-[13px] font-bold" style={{ color: ORANGE }}>
                      🪙 {creditBalance ?? 25} Credits
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[12px] text-gray-500">Customer Profile</p>
                    <p className="mt-1 text-[15px] font-bold text-gray-900">
                      {displayName ?? "Welcome"}
                    </p>
                    <p className="mt-1 text-[13px] text-gray-600">{displayPhone ?? email}</p>
                    <p className="mt-1 text-[13px] text-gray-600">🛍️ Customer account</p>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {userRole === "seller" ? (
                  <>
                    <a href="/dashboard" className="rounded-2xl border bg-white p-4 text-center shadow-sm" style={{ borderColor: "#EAEAEA" }}>
                      <p className="text-xl">🏪</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">Dashboard</p>
                    </a>
                    <a href="/demo-store" className="rounded-2xl border bg-white p-4 text-center shadow-sm" style={{ borderColor: "#EAEAEA" }}>
                      <p className="text-xl">🛍️</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">View Demo Store</p>
                    </a>
                    <a href="/" className="rounded-2xl border bg-white p-4 text-center shadow-sm" style={{ borderColor: "#EAEAEA" }}>
                      <p className="text-xl">🏠</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">Shop Home</p>
                    </a>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setTrackOpen(true)}
                      className="rounded-2xl border bg-white p-4 text-center shadow-sm"
                      style={{ borderColor: "#EAEAEA" }}
                    >
                      <p className="text-xl">📦</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">My Orders</p>
                    </button>
                    <button
                      onClick={() => showToast("Your wishlist is empty for now.")}
                      className="rounded-2xl border bg-white p-4 text-center shadow-sm"
                      style={{ borderColor: "#EAEAEA" }}
                    >
                      <p className="text-xl">❤️</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">Wishlist</p>
                    </button>
                    <a href="/" className="rounded-2xl border bg-white p-4 text-center shadow-sm" style={{ borderColor: "#EAEAEA" }}>
                      <p className="text-xl">🏠</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">Shop Home</p>
                    </a>
                    <a href="/signup" className="rounded-2xl border bg-white p-4 text-center shadow-sm" style={{ borderColor: "#EAEAEA" }}>
                      <p className="text-xl">🏪</p>
                      <p className="mt-1 text-[13px] font-bold text-gray-900">Open a Store</p>
                    </a>
                  </>
                )}
              </div>
              {/* Track My Order is for customers only — sellers track
                  nothing here; their orders live on the dashboard. */}
              {userRole !== "seller" && (
                <button
                  onClick={() => setTrackOpen(true)}
                  className="w-full rounded-full border py-3 text-[14px] font-bold"
                  style={{ color: ORANGE, borderColor: ORANGE }}
                >
                  📦 Track My Order
                </button>
              )}
              <button
                onClick={logout}
                className="w-full rounded-full border border-red-200 bg-red-50 py-3 text-[14px] font-bold text-red-700"
              >
                Log Out
              </button>
            </div>
          )}

          {/* ================= LOGGED OUT: AUTH HUB ================= */}
          {!loading && !email && (
            <div className="mt-4 rounded-2xl border bg-white p-5 shadow-sm" style={{ borderColor: "#EAEAEA" }}>
              {form === null ? (
                <>
                  {/* Role switcher */}
                  <div className="grid grid-cols-2 rounded-full bg-gray-100 p-1">
                    <button
                      onClick={() => setRole("customer")}
                      className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-bold transition-all ${
                        role === "customer" ? "text-white shadow" : "text-gray-600"
                      }`}
                      style={role === "customer" ? { backgroundColor: ORANGE } : undefined}
                    >
                      🛍️ Customer
                    </button>
                    <button
                      onClick={() => setRole("seller")}
                      className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-bold transition-all ${
                        role === "seller" ? "text-white shadow" : "text-gray-600"
                      }`}
                      style={role === "seller" ? { backgroundColor: ORANGE } : undefined}
                    >
                      🏪 Seller Center
                    </button>
                  </div>

                  {role === "customer" ? (
                    <div className="mt-6 text-center">
                      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-[28px]" style={{ color: ORANGE }}>
                        🛍️
                      </div>
                      <h2 className="mt-4 text-[20px] font-extrabold text-[#111827]">Welcome to Love Bazar</h2>
                      <p className="mx-auto mt-1 max-w-[300px] text-[13px] leading-relaxed text-[#6B7280]">
                        Log in to track orders, manage your wishlist, and enjoy faster checkout.
                      </p>
                      <div className="mt-6 flex flex-col gap-3">
                        <button
                          onClick={() => openForm("login")}
                          className="h-[46px] w-full rounded-full text-[14px] font-bold text-white transition-colors"
                          style={{ backgroundColor: ORANGE }}
                          onMouseEnter={(e) => ((e.target as HTMLButtonElement).style.backgroundColor = ORANGE_DARK)}
                          onMouseLeave={(e) => ((e.target as HTMLButtonElement).style.backgroundColor = ORANGE)}
                        >
                          Customer Log In
                        </button>
                        <button
                          onClick={() => openForm("signup")}
                          className="h-[46px] w-full rounded-full border border-[#D1D5DB] bg-white text-[14px] font-bold text-gray-800"
                        >
                          Create Customer Account
                        </button>
                      </div>
                      <div className="mt-6 flex items-center gap-3 border-t border-gray-100 pt-4">
                        <button
                          onClick={() => setTrackOpen(true)}
                          className="flex flex-1 items-center justify-center gap-1.5 text-[13px] font-semibold text-gray-700"
                        >
                          📦 Track Order
                        </button>
                        <span className="h-4 w-px bg-gray-200" />
                        <button
                          onClick={() => showToast("Log in to see your wishlist.")}
                          className="flex flex-1 items-center justify-center gap-1.5 text-[13px] font-semibold text-gray-700"
                        >
                          ❤️ Wishlist
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-6 text-center">
                      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-[28px]" style={{ color: ORANGE }}>
                        🏪
                      </div>
                      <h2 className="mt-4 text-[20px] font-extrabold text-[#111827]">Love Bazar Seller Center</h2>
                      <p className="mx-auto mt-1 max-w-[300px] text-[13px] leading-relaxed text-[#6B7280]">
                        Manage your store, upload products, track sales, and use your seller credits.
                      </p>
                      <div className="mt-6 flex flex-col gap-3">
                        <button
                          onClick={() => openForm("login")}
                          className="h-[46px] w-full rounded-full text-[14px] font-bold text-white transition-colors"
                          style={{ backgroundColor: ORANGE }}
                          onMouseEnter={(e) => ((e.target as HTMLButtonElement).style.backgroundColor = ORANGE_DARK)}
                          onMouseLeave={(e) => ((e.target as HTMLButtonElement).style.backgroundColor = ORANGE)}
                        >
                          Seller Log In
                        </button>
                        <button
                          onClick={() => openForm("signup")}
                          className="relative h-[46px] w-full rounded-full border bg-[#FFF7ED] text-[14px] font-bold text-gray-900"
                          style={{ borderWidth: "1.5px", borderColor: ORANGE }}
                        >
                          Create Free Store — Get 25 Credits
                          <span
                            className="absolute -right-1 -top-2 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold text-white"
                            style={{ backgroundColor: ORANGE }}
                          >
                            FREE
                          </span>
                        </button>
                      </div>
                      <p className="mt-4 text-[11px] text-[#9CA3AF]">
                        Easy login with phone number or email. No credit card required.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Form view */}
                  <div className="flex items-center gap-2">
                    <button onClick={resetForm} className="text-[15px] font-bold text-gray-700" aria-label="Back">
                      ← Back
                    </button>
                    <span
                      className="ml-auto rounded-full px-2.5 py-1 text-[11px] font-bold text-white"
                      style={{ backgroundColor: ORANGE }}
                    >
                      {form === "login" ? `Logging in as ${roleLabel}` : `Signing up as ${roleLabel}`}
                    </span>
                  </div>
                  <h2 className="mt-4 text-[20px] font-extrabold text-[#111827]">{formTitle}</h2>
                  <p className="mt-1 text-[13px] text-[#6B7280]">
                    {role === "seller"
                      ? "Your store, products and credits — all in one place."
                      : "Track orders, save your wishlist, and check out faster."}
                  </p>

                  <div className="mt-5 space-y-3">
                    {form === "signup" && (
                      <div>
                        <label className="text-[13px] font-bold text-gray-800">Full Name</label>
                        <input
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your full name"
                          className="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] outline-none focus:border-[#F85606]"
                        />
                      </div>
                    )}
                    {form === "signup" && role === "seller" && (
                      <div>
                        <label className="text-[13px] font-bold text-gray-800">Store Name</label>
                        <input
                          value={storeNameInput}
                          onChange={(e) => setStoreNameInput(e.target.value)}
                          placeholder="Your Shop Name"
                          className="mt-1.5 w-full rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] outline-none focus:border-[#F85606]"
                        />
                        {storeNameInput.trim() && (
                          <p className="mt-1.5 rounded-lg bg-orange-50 px-2.5 py-1.5 text-[12px] text-gray-600">
                            Your store link:{" "}
                            <span className="font-bold" style={{ color: ORANGE }}>
                              {process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app"}/{storeSlugPreview}
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                    <div>
                      <label className="text-[13px] font-bold text-gray-800">Phone Number or Email</label>
                      <div className="mt-1.5 flex overflow-hidden rounded-xl border border-gray-300 focus-within:border-[#F85606]">
                        <span className="flex items-center gap-1 border-r border-gray-200 bg-gray-50 px-2.5 text-[13px] font-semibold text-gray-700">
                          🇧🇩 +880
                        </span>
                        <input
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="017XXXXXXXXX or email"
                          inputMode="email"
                          className="w-full px-3.5 py-3 text-[14px] outline-none"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-gray-400">
                        Phone works too — we use it to sign you in securely.
                      </p>
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-[13px] font-bold text-gray-800">Password</label>
                        {form === "login" && (
                          <button onClick={handleForgot} className="text-[12px] font-bold" style={{ color: ORANGE }}>
                            Forgot Password?
                          </button>
                        )}
                      </div>
                      <div className="mt-1.5 flex overflow-hidden rounded-xl border border-gray-300 focus-within:border-[#F85606]">
                        <input
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          type={showPassword ? "text" : "password"}
                          placeholder="At least 6 characters"
                          className="w-full px-3.5 py-3 text-[14px] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="px-3 text-[16px] text-gray-500"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? "🙈" : "👁️"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {error && (
                    <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">{error}</p>
                  )}

                  <button
                    onClick={handleSubmit}
                    disabled={busy}
                    className="mt-5 h-[46px] w-full rounded-full text-[14px] font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: ORANGE }}
                  >
                    {busy ? "Please wait…" : submitLabel}
                  </button>
                </>
              )}
            </div>
          )}
        </main>

        {/* Bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white shadow-[0_-2px_10px_rgba(0,0,0,0.06)]">
          <div className="mx-auto grid max-w-[480px] grid-cols-4 text-center text-[11px] font-semibold text-gray-600">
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

      {/* Track Order modal */}
      {trackOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setTrackOpen(false)}>
          <div
            className="w-full max-w-[440px] rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[17px] font-extrabold text-gray-900">📦 Track Your Order</h3>
              <button onClick={() => setTrackOpen(false)} className="text-xl leading-none text-gray-500" aria-label="Close">
                ×
              </button>
            </div>
            <p className="mt-1 text-[13px] text-gray-500">Enter your Order ID from the confirmation message.</p>
            <div className="mt-4 flex gap-2">
              <input
                value={trackId}
                onChange={(e) => setTrackId(e.target.value)}
                placeholder="LB-1001"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] outline-none focus:border-[#F85606]"
              />
              <button
                onClick={handleTrack}
                disabled={trackBusy}
                className="shrink-0 rounded-full px-5 text-[14px] font-bold text-white disabled:opacity-60"
                style={{ backgroundColor: ORANGE }}
              >
                {trackBusy ? "…" : "Track"}
              </button>
            </div>
            {trackError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">{trackError}</p>
            )}
            {trackResult && (
              <div className="mt-4">
                <div
                  className="rounded-xl border p-4"
                  style={{
                    borderColor:
                      trackResult.status === "cancelled"
                        ? "#FECACA"
                        : trackResult.status === "returned"
                          ? "#E5E7EB"
                          : "#BBF7D0",
                    backgroundColor:
                      trackResult.status === "cancelled"
                        ? "#FEF2F2"
                        : trackResult.status === "returned"
                          ? "#F9FAFB"
                          : "#F0FDF4",
                  }}
                >
                  <p className="text-[14px] font-bold text-gray-900">
                    Order LB-{trackResult.order_number} —{" "}
                    <span
                      style={{
                        color:
                          trackResult.status === "cancelled"
                            ? "#DC2626"
                            : trackResult.status === "returned"
                              ? "#6B7280"
                              : "#008B74",
                      }}
                    >
                      {trackResult.status}
                    </span>
                  </p>
                  <p className="mt-1 text-[13px] text-gray-700">{trackResult.product_title}</p>
                  <p className="mt-1 text-[13px] text-gray-600">
                    Qty {trackResult.quantity} · Total ৳{trackResult.total.toLocaleString("en-US")}
                  </p>
                  <p className="mt-1 text-[12px] text-gray-400">
                    Placed {new Date(trackResult.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
                {/* 4-step delivery timeline — cancelled / returned
                    orders are NOT shown as in-progress green: the
                    order was placed, then it ended. */}
                <div className="mt-4">
                  {(() => {
                    const status = (trackResult.status || "pending").toLowerCase();
                    const ended = status === "cancelled" || status === "returned";
                    const stepIdx =
                      status === "delivered" ? 4
                      : status === "shipped" ? 3
                      : status === "confirmed" ? 2
                      : 1;
                    const steps = [
                      { label: "Order Placed", sub: "Your order is confirmed" },
                      { label: "Packed by Seller", sub: "Seller is packing your parcel" },
                      { label: "Shipped via Courier", sub: "On the way to you" },
                      { label: "Delivered", sub: "Parcel delivered to you" },
                    ];
                    return (
                      <>
                        {ended && (
                          <p
                            className="mb-3 rounded-lg px-3 py-2 text-[12.5px] font-bold leading-relaxed"
                            style={{
                              backgroundColor: status === "cancelled" ? "#FEF2F2" : "#F3F4F6",
                              color: status === "cancelled" ? "#DC2626" : "#6B7280",
                            }}
                          >
                            {status === "cancelled"
                              ? "This order was cancelled — it will not be delivered."
                              : "This order was returned — it is no longer on its way to you."}
                          </p>
                        )}
                        {steps.map((step, i) => {
                          /* A cancelled/returned order only ever
                           * completed step 1 (placed); nothing after
                           * it is done or in progress. */
                          const done = ended ? i === 0 : i < stepIdx;
                          const current = !ended && i === stepIdx && stepIdx < 4;
                          return (
                            <div key={step.label} className="flex gap-3">
                              <div className="flex flex-col items-center">
                                <span
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
                                  style={{ backgroundColor: done ? "#008B74" : current ? "#F85606" : "#D1D5DB" }}
                                >
                                  {done ? "✓" : i + 1}
                                </span>
                                {i < steps.length - 1 && (
                                  <span className="w-0.5 flex-1" style={{ backgroundColor: done ? "#008B74" : "#E5E7EB", minHeight: 26 }} />
                                )}
                              </div>
                              <div className="pb-4">
                                <p className={`text-[13px] font-bold ${done || current ? "text-gray-900" : "text-gray-400"}`}>
                                  {step.label}
                                  {current && (
                                    <span className="ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: "#F85606" }}>
                                      In progress
                                    </span>
                                  )}
                                </p>
                                <p className="text-[12px] text-gray-500">{step.sub}</p>
                              </div>
                            </div>
                          );
                        })}
                        {ended && (
                          <div className="flex gap-3">
                            <div className="flex flex-col items-center">
                              <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
                                style={{ backgroundColor: status === "cancelled" ? "#DC2626" : "#6B7280" }}
                              >
                                ×
                              </span>
                            </div>
                            <div className="pb-1">
                              <p
                                className="text-[13px] font-bold"
                                style={{ color: status === "cancelled" ? "#DC2626" : "#6B7280" }}
                              >
                                {status === "cancelled" ? "Order Cancelled" : "Order Returned"}
                              </p>
                              <p className="text-[12px] text-gray-500">
                                {status === "cancelled"
                                  ? "Cancelled before delivery — no payment was collected."
                                  : "Returned after delivery — contact the seller below if you need help."}
                              </p>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* ---- Message the seller ---- */}
                <div className="mt-2 border-t border-gray-100 pt-4">
                  <h4 className="text-[14px] font-extrabold text-gray-900">Message the seller</h4>
                  {chatUnavailable ? (
                    <p className="mt-2 rounded-xl bg-gray-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-gray-500">
                      Chat is not available for this order — the order details did not include a chat reference. Please contact the seller through their store page.
                    </p>
                  ) : chatLoading ? (
                    <div className="mt-2"><ChatSkeleton /></div>
                  ) : (
                    <>
                      {chatMsgs.length === 0 && !chatError ? (
                        <p className="mt-2 text-[12.5px] leading-relaxed text-gray-500">
                          No messages yet — send the first message to the seller about this order.
                        </p>
                      ) : (
                        <div className="mt-2 max-h-[220px] space-y-2 overflow-y-auto rounded-xl bg-gray-50 p-3">
                          {chatMsgs.map((m, i) => (
                            <div key={i} className={`flex ${m.sender_role === "customer" ? "justify-end" : "justify-start"}`}>
                              <div
                                className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
                                  m.sender_role === "customer"
                                    ? "rounded-br-md bg-[#F85606] text-white"
                                    : "rounded-bl-md bg-white text-gray-800 ring-1 ring-gray-200"
                                }`}
                              >
                                <p>{m.body}</p>
                                <p className={`mt-1 text-[10.5px] ${m.sender_role === "customer" ? "text-white/70" : "text-gray-400"}`}>
                                  {m.sender_role === "customer" ? "You" : "Seller"}
                                  {" · "}
                                  {new Date(m.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {chatError && (
                        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700">{chatError}</p>
                      )}
                      <form onSubmit={sendTrackChat} className="mt-2 flex gap-2">
                        <input
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          placeholder="Write a message to the seller…"
                          maxLength={2000}
                          className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-[13.5px] outline-none focus:border-[#F85606]"
                        />
                        <button
                          type="submit"
                          disabled={chatSending || !chatInput.trim()}
                          className="shrink-0 rounded-full px-4 text-[13px] font-bold text-white disabled:opacity-60"
                          style={{ backgroundColor: ORANGE }}
                        >
                          {chatSending ? "…" : "Send"}
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-[80] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-3 text-center text-[13px] font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
