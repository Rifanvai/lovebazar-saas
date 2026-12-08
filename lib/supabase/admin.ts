import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client — SERVER ONLY.
 *
 * Bypasses Row Level Security. Use ONLY in Route Handlers / Server
 * Components for admin work (recharge approval, vendor management).
 * NEVER import this into a client component — the service-role key
 * would leak to the browser.
 *
 * Throws a clear error if SUPABASE_SERVICE_ROLE_KEY is missing.
 */
export function createAdminClient(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error(
      "createAdminClient() must only be called on the server. " +
        "The service-role key must never reach the browser.",
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase service role is not configured: set " +
        "SUPABASE_SERVICE_ROLE_KEY in .env.local (see .env.example).",
    );
  }

  return createClient(url, key, { auth: { persistSession: false } });
}
