import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/* ============================================================================
   GET /api/orders/track?number=1001
   Public order lookup by order number (accepts "LB-1001" or "1001").
   Returns only safe, customer-visible fields — never phone or address.
   ========================================================================== */

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const raw = (searchParams.get("number") ?? "").trim().toUpperCase().replace(/^LB-?/, "");
    const num = Number(raw);
    if (!raw || !Number.isInteger(num) || num <= 0) {
      return NextResponse.json({ ok: false, error: "Enter a valid Order ID, e.g. LB-1001." }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("orders")
      .select("id, vendor_id, order_number, order_status, quantity, total_amount, created_at, products(title)")
      .eq("order_number", num)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ ok: false, error: "Order not found. Please check your Order ID." }, { status: 404 });
    }

    const product = (data as { products?: { title?: string } | null }).products;
    return NextResponse.json({
      ok: true,
      order: {
        /* id (uuid): the track-modal caller needs it to load the
         * order's customer chat via /api/messages?order_id=… */
        id: (data as { id?: string }).id ?? null,
        order_number: data.order_number,
        vendor_id: data.vendor_id,
        status: data.order_status,
        product_title: product?.title ?? "Product",
        quantity: data.quantity,
        total: (data as { total_amount?: number }).total_amount ?? 0,
        created_at: data.created_at,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Could not look up this order." },
      { status: 500 }
    );
  }
}
