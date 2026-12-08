import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server Supabase client (anon key, RLS-respecting).
 *
 * Use in Server Components and Route Handlers for reads that must
 * respect Row Level Security. The part files use plain `createClient`
 * from `@supabase/supabase-js`, so this module follows the same
 * convention (no @supabase/ssr here — cookie-aware session refresh
 * lives in `middleware.ts`).
 *
 * For writes that must bypass RLS (admin work), use
 * `@/lib/supabase/admin` instead — never the anon key.
 */
export function createServerSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (see .env.example).",
    );
  }

  return createClient(url, key, { auth: { persistSession: false } });
}
