import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client (anon key, RLS-respecting).
 *
 * NOTE: most Part 2–5 pages create their own lazy client inline with
 * the same env vars. This is the shared canonical module for new
 * code — use it instead of duplicating the getter.
 *
 * Throws a clear error if the env vars are missing, so a misconfigured
 * deploy fails loudly instead of silently returning empty data.
 */
let browserClient: SupabaseClient | null = null;

export function createBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (see .env.example).",
    );
  }

  browserClient = createClient(url, key);
  return browserClient;
}

// Default export kept for convenience: `import supabase from "@/lib/supabase/client"`.
// It is created lazily on first access so importing the module never
// throws during `next build` when env vars are absent.
let defaultClient: SupabaseClient | null = null;

export default function supabase(): SupabaseClient {
  if (!defaultClient) defaultClient = createBrowserClient();
  return defaultClient;
}
