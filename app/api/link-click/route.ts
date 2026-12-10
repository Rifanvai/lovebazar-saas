/**
 * Love Bazar SaaS — Link-click tracking API (fire-and-forget)
 * POST /api/link-click
 *
 * Records one click on a store / product / category link so the vendor
 * can see which links bring customers (dashboard analytics).
 *
 * Fire-and-forget by design: a tracking failure must NEVER block the
 * storefront UI, so a database error still returns { success: true }.
 * Only a malformed request (bad kind / missing vendor_id) or a ref
 * that does not exist (unknown store / product / category) is a 400 —
 * forged clicks for made-up ids are never recorded.
 *
 * Uses the Supabase service-role key (SUPABASE_SERVICE_ROLE_KEY) —
 * never expose this key to the client.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const KINDS = ["store", "product", "category"] as const;
type LinkKind = (typeof KINDS)[number];

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase server env vars are not set.");
  }
  return createClient(url, key);
}

type LinkClickBody = {
  vendor_id?: unknown;
  kind?: unknown;
  ref_id?: unknown;
};

export async function POST(req: NextRequest) {
  let body: LinkClickBody;
  try {
    body = (await req.json()) as LinkClickBody;
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
  const kind = typeof body.kind === "string" ? body.kind.trim() : "";
  const refId = typeof body.ref_id === "string" ? body.ref_id.trim() : "";

  if (!vendorId) {
    return NextResponse.json(
      { success: false, error: "vendor_id is required." },
      { status: 400 }
    );
  }
  if (!(KINDS as readonly string[]).includes(kind)) {
    return NextResponse.json(
      { success: false, error: "kind must be 'store', 'product' or 'category'." },
      { status: 400 }
    );
  }
  if (kind !== "store" && !refId) {
    return NextResponse.json(
      { success: false, error: "ref_id is required for this kind." },
      { status: 400 }
    );
  }

  /* ---- Verify the ref exists before recording anything: a click on
     a made-up store / product / category id is forged, not tracked. ---- */
  try {
    const supabase = serviceClient();
    if (kind === "store") {
      // The store link's ref is the vendor itself.
      const { data, error } = await supabase
        .from("vendors")
        .select("id")
        .eq("id", vendorId)
        .maybeSingle();
      if (error || !data) {
        return NextResponse.json(
          { success: false, error: "Vendor not found." },
          { status: 400 }
        );
      }
    } else if (kind === "product") {
      const { data, error } = await supabase
        .from("products")
        .select("id")
        .eq("id", refId)
        .maybeSingle();
      if (error || !data) {
        return NextResponse.json(
          { success: false, error: "Product not found." },
          { status: 400 }
        );
      }
    } else {
      // kind === "category"
      const { data, error } = await supabase
        .from("categories")
        .select("id")
        .eq("id", refId)
        .maybeSingle();
      if (error || !data) {
        return NextResponse.json(
          { success: false, error: "Category not found." },
          { status: 400 }
        );
      }
    }
  } catch (err) {
    console.error(
      "link-click ref check failed:",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { success: false, error: "Could not verify the link. Please try again." },
      { status: 500 }
    );
  }

  // Fire-and-forget: any failure below still returns success.
  try {
    const supabase = serviceClient();
    const { error } = await supabase.from("link_clicks").insert({
      vendor_id: vendorId,
      kind: kind as LinkKind,
      ref_id: refId,
    });
    if (error) {
      console.error("link-click insert failed:", error.message);
    }
  } catch (err) {
    console.error(
      "link-click failed:",
      err instanceof Error ? err.message : err
    );
  }

  return NextResponse.json({ success: true });
}
