/**
 * Love Bazar SaaS — Vendor Signup (vendor-row creation)
 * Route: app/api/auth/signup/route.ts
 *
 * Why a server route exists: the browser (anon-key) client CAN insert a
 * vendor row (RLS policy "vendors_insert_own"), but ONLY while the user
 * is authenticated — and with Supabase email confirmation ON, signUp()
 * returns no session, so the browser insert would fail RLS. This route
 * uses the SERVICE-ROLE key (bypasses RLS) and verifies the auth user
 * first, so signup works with confirmation on or off.
 *
 * The vendor row is created WITHOUT credit_balance: the column DEFAULT
 * is 25 and the trg_vendors_signup_bonus trigger logs the +25
 * 'signup_bonus' ledger row. Passing 25 explicitly would double-credit
 * nothing (same value), but omitting it keeps the schema as the single
 * source of truth.
 *
 * POST /api/auth/signup
 *   Body: { userId, accessToken?, fullName, phone, email, storeName, storeSlug, refCode? }
 *   -> { ok: true } | { error: "..." } (400 validation, 401/404 bad user, 409 slug/phone taken)
 *
 * Referral (migration 0026): refCode is the referring seller's store
 * slug (from /signup?ref=<slug>). It is resolved server-side and stored
 * as vendors.referred_by. Self-referral (same account or same phone)
 * and unknown codes are silently ignored — never a signup error. If
 * migration 0026 has not run yet, the insert retries without
 * referred_by so signup keeps working.
 *
 * The insert is idempotent per user: if a vendor row already exists for
 * this userId (e.g. a retry after a partial failure), it returns success
 * instead of an error.
 */

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

const BD_MOBILE_RE = /^01[3-9]\d{8}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/* ------------------------------------------------------------------ */
/* Clients                                                             */
/* ------------------------------------------------------------------ */

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) {
    throw new Error(
      "Supabase service-role is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function getAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error("Supabase anon client is not configured.");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/* ------------------------------------------------------------------ */
/* Route                                                               */
/* ------------------------------------------------------------------ */

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;

    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const accessToken =
      typeof body.accessToken === "string" ? body.accessToken.trim() : "";
    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const storeName =
      typeof body.storeName === "string" ? body.storeName.trim() : "";
    const storeSlug =
      typeof body.storeSlug === "string"
        ? body.storeSlug.trim().toLowerCase()
        : "";
    // Referral code = referring seller's store slug (optional).
    const refCode =
      typeof body.refCode === "string"
        ? body.refCode.trim().toLowerCase()
        : "";

    // --- Validate input ---
    if (!userId) {
      return NextResponse.json({ error: "Missing userId." }, { status: 400 });
    }
    if (!fullName) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }
    if (!BD_MOBILE_RE.test(phone)) {
      return NextResponse.json(
        { error: "Enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX)." },
        { status: 400 }
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!storeName) {
      return NextResponse.json({ error: "Store name is required." }, { status: 400 });
    }
    if (!SLUG_RE.test(storeSlug)) {
      return NextResponse.json(
        { error: "Store slug may only use lowercase letters, numbers and hyphens." },
        { status: 400 }
      );
    }

    const admin = getServiceClient();

    // --- Verify the auth user exists (and, when a token is supplied,
    // that the caller actually owns this account) ---
    if (accessToken) {
      const anon = getAnonClient();
      const { data, error } = await anon.auth.getUser(accessToken);
      if (error || !data.user || data.user.id !== userId) {
        return NextResponse.json(
          { error: "Could not verify your account. Please log in and try again." },
          { status: 401 }
        );
      }
    } else {
      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (error || !data.user) {
        return NextResponse.json(
          { error: "Account not found. Please sign up again." },
          { status: 404 }
        );
      }
    }

    // --- Resolve the referrer (migration 0026). Unknown code,
    // self-referral (same account or same phone) or a missing
    // referred_by column all resolve to null — signup never fails
    // because of a referral link. ---
    let referredBy: string | null = null;
    if (refCode && SLUG_RE.test(refCode) && refCode !== storeSlug) {
      const { data: referrer } = await admin
        .from("vendors")
        .select("id, phone")
        .eq("store_slug", refCode)
        .maybeSingle();
      if (referrer && referrer.id !== userId && referrer.phone !== phone) {
        referredBy = referrer.id as string;
      }
    }

    // --- Insert the vendor row (service role bypasses RLS).
    // credit_balance is intentionally omitted: the column DEFAULT is 25
    // and the signup-bonus trigger writes the +25 ledger row. ---
    const vendorRow: Record<string, unknown> = {
      id: userId,
      full_name: fullName,
      phone,
      email,
      store_name: storeName,
      store_slug: storeSlug,
      // A new seller's store is LIVE from day one: explicit true,
      // never left to a column default. The homepage, storefront
      // and products RLS all require is_active AND is_published
      // = true, so a null/false here makes every product the
      // seller uploads invisible on the homepage (Md, 2026-12-14).
      // The seller can still unpublish/pause later from the
      // dashboard — that deliberate choice is never overridden.
      is_active: true,
      is_published: true,
    };
    if (referredBy) vendorRow.referred_by = referredBy;

    let { error: insertError } = await admin.from("vendors").insert(vendorRow);

    // Fail-safe before migrations 0014/0026: if an optional column
    // does not exist yet, drop the optional keys and retry the
    // plain insert (referral simply not recorded; the flags fall
    // back to the column defaults).
    if (
      insertError &&
      (insertError.code === "42703" ||
        insertError.code === "PGRST204" ||
        /referred_by|is_published|is_active/.test(insertError.message ?? ""))
    ) {
      delete vendorRow.referred_by;
      delete vendorRow.is_published;
      delete vendorRow.is_active;
      ({ error: insertError } = await admin.from("vendors").insert(vendorRow));
    }

    if (insertError) {
      // Unique violation (23505): distinguish the cause.
      if (insertError.code === "23505") {
        // Idempotent retry: a row already exists for THIS user.
        const { data: existing } = await admin
          .from("vendors")
          .select("id, created_at, is_active, is_published")
          .eq("id", userId)
          .maybeSingle();
        if (existing) {
          // Repair NULL visibility flags from an older signup: null
          // is not a deliberate unpublish/suspend (that is false,
          // left untouched), but the public filters require true,
          // so a null flag hides the store and all its products.
          const flagFix: Record<string, unknown> = {};
          if (existing.is_active === null) flagFix.is_active = true;
          if (existing.is_published === null) flagFix.is_published = true;
          if (Object.keys(flagFix).length > 0) {
            await admin.from("vendors").update(flagFix).eq("id", userId);
          }
          // A retry shortly after signup (e.g. first attempt landed
          // before migration 0026) may still record the referrer —
          // only while referred_by is empty and the store is new
          // (7 days), so established sellers cannot add one later.
          if (referredBy) {
            const createdAt = new Date(existing.created_at as string).getTime();
            if (Date.now() - createdAt < 7 * 24 * 60 * 60 * 1000) {
              await admin
                .from("vendors")
                .update({ referred_by: referredBy })
                .eq("id", userId)
                .is("referred_by", null);
            }
          }
          return NextResponse.json({ ok: true, already: true });
        }
        const msg = insertError.message ?? "";
        if (msg.includes("store_slug")) {
          return NextResponse.json(
            { error: "This store link is already taken. Please choose another store slug." },
            { status: 409 }
          );
        }
        if (msg.includes("phone")) {
          return NextResponse.json(
            {
              error:
                "This phone number is already registered. If this is your account, please log in instead.",
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { error: "This store or phone is already registered. Please change it and try again." },
          { status: 409 }
        );
      }
      throw insertError;
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    // PostgREST errors are plain objects { message, code, details, hint },
    // NOT Error instances — so `err instanceof Error` is false for them
    // and the real database error was swallowed into a generic message.
    // Surface the real message/code so a failed signup can be diagnosed.
    let message = "Could not create your store. Please try again.";
    if (err instanceof Error) {
      message = err.message;
    } else if (err && typeof err === "object") {
      const e = err as Record<string, unknown>;
      const parts: string[] = [];
      if (typeof e.message === "string" && e.message) parts.push(e.message);
      if (typeof e.code === "string" && e.code) parts.push(`code ${e.code}`);
      if (typeof e.details === "string" && e.details) parts.push(e.details);
      if (typeof e.hint === "string" && e.hint) parts.push(`Hint: ${e.hint}`);
      if (parts.length > 0) message = parts.join(" | ");
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
