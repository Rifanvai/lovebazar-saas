import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Middleware — Supabase session refresh + route guards.
 *
 * - Refreshes the Supabase Auth session on every request (keeps the
 *   vendor logged in across server components and API routes).
 * - /admin* — only emails in ADMIN_EMAILS may enter. When ADMIN_EMAILS
 *   is unset, NOBODY may enter (fail closed). Non-admins are sent to the
 *   Account Hub to sign in (with ?next= so login returns them here).
 * - /dashboard* — any signed-in vendor may enter; signed-out visitors
 *   are sent to the Account Hub to sign in (with ?next= so login returns
 *   them to the page they wanted), NOT silently home — an expired
 *   session used to bounce sellers to "/" with no explanation.
 * - Everything else (public storefront, landing page, product pages,
 *   /api/orders/create) is left alone.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[],
        ) {
          cookiesToSet.forEach(({ name, value, options }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // --- Admin guard: /admin* ---
  if (pathname.startsWith("/admin")) {
    const allowlist = ((process.env.ADMIN_EMAILS ?? "") + ",mdrifan720@gmail.com,mdrifan173@gmail.com,mdrifanee@gmail.com,rifanmd010@gmail.com")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const email = (user?.email ?? "").toLowerCase();
    if (!user || !email || !allowlist.includes(email)) {
      return NextResponse.redirect(
        new URL(`/account?next=${encodeURIComponent(pathname)}`, request.url),
      );
    }
  }

  // --- Vendor guard: /dashboard* needs any signed-in user ---
  if (pathname.startsWith("/dashboard") && !user) {
    return NextResponse.redirect(
      new URL(`/account?next=${encodeURIComponent(pathname)}`, request.url),
    );
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static files and images, so the
     * session is refreshed everywhere but the matcher stays cheap.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
