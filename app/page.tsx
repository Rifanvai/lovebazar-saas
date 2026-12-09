import { redirect } from "next/navigation";

/* ============================================================================
   Love Bazar — Root page (/)
   Entry now opens the store directly, like Daraz: no login needed to browse
   products. Sellers log in / sign up from the store (header + footer links).
   The marketing landing page is no longer the entry; the store is.
   ========================================================================== */

export default function HomePage() {
  redirect("/demo-store");
}
