/**
 * Love Bazar SaaS — Part 5: Internal Admin API route
 * Route: app/api/admin/route.ts
 *
 * The admin panel (app/admin/page.tsx) calls this route for everything
 * that spans ALL vendors, because RLS (vendors see only their own rows)
 * blocks the anon client. This route uses the SERVICE-ROLE key, so it
 * bypasses RLS — it must never be callable by non-admins.
 *
 * PROTECTION (defense in depth — do BOTH before launch):
 *  1. middleware.ts must allowlist admin emails for /admin* routes
 *     (see the comment at the top of app/admin/page.tsx).
 *  2. This route ALSO verifies the caller's Supabase session token and
 *     requires the user's email to be in the ADMIN_EMAILS env var
 *     (comma-separated, e.g. "owner@lovebazar.com,admin@lovebazar.com").
 *     If ADMIN_EMAILS is unset or empty, every request is denied
 *     (fail closed) — set it before launch.
 *
 * Endpoints (all JSON):
 *  GET  /api/admin?type=stats    -> { totalRevenue, totalCreditsSold,
 *                                      totalActiveVendors, totalOrders }
 *  GET  /api/admin?type=queue    -> pending recharge requests (with vendor)
 *  GET  /api/admin?type=vendors&q=... -> vendor list + order counts
 *  GET  /api/admin?type=tickets  -> ALL support tickets, newest first
 *                                      (with vendor store)
 *  GET  /api/admin?type=ticket_replies&ticket_id=... -> replies on one
 *                                      ticket, oldest first
 *  POST /api/admin { action: "approve", transaction_id }
 *       -> calls approve_credit_recharge RPC (atomic), returns new balance
 *  POST /api/admin { action: "reject", transaction_id }
 *       -> sets the recharge status to "rejected" (no credits added)
 *  POST /api/admin { action: "adjust", vendor_id, amount }
 *       -> calls adjust_vendor_credits RPC (atomic), returns new balance
 *  POST /api/admin { action: "toggle", vendor_id, is_active }
 *       -> flips the vendor's is_active (suspend / activate)
 *  POST /api/admin { action: "ticket_reply", ticket_id, body }
 *       -> inserts a ticket_replies row as admin and sets the ticket
 *          status to "answered" (refused when the ticket is closed)
 *  POST /api/admin { action: "ticket_answered", ticket_id }
 *       -> open -> answered (no reply text)
 *  POST /api/admin { action: "ticket_close", ticket_id }
 *       -> open/answered -> closed
 */

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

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
  return createClient(url, key);
}

function getAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error("Supabase anon client is not configured.");
  }
  return createClient(url, key);
}

/* ------------------------------------------------------------------ */
/* Admin guard                                                         */
/* ------------------------------------------------------------------ */

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Verify the caller's session token and require an allowlisted email. */
async function requireAdmin(req: NextRequest): Promise<string | null> {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const supabase = getAnonClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) return null;

  const allowed = getAdminEmails();
  if (allowed.length === 0) return null; // fail closed: no allowlist set
  return allowed.includes(data.user.email.toLowerCase())
    ? data.user.email
    : null;
}

function unauthorized() {
  return NextResponse.json(
    { error: "Forbidden — admin access required." },
    { status: 403 }
  );
}

/* ------------------------------------------------------------------ */
/* GET — stats / queue / vendors                                       */
/* ------------------------------------------------------------------ */

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdmin(req))) return unauthorized();
    const service = getServiceClient();
    const type = req.nextUrl.searchParams.get("type") ?? "stats";

    if (type === "stats") {
      // Revenue + credits sold: approved/completed recharge amounts.
      // NEW MODEL (2026-12-10): 1 credit = ৳5, so revenue (BDT) is the
      // credit sum × 5, while credits sold is the sum itself.
      // Manual admin adjustments write transaction_type 'adjustment'
      // (migration 0009), so they are EXCLUDED here by the filter
      // below — only real recharges count as credits sold / revenue.
      const { data: txs, error: txErr } = await service
        .from("credit_transactions")
        .select("amount")
        .eq("transaction_type", "recharge")
        .in("status", ["approved", "completed"]);
      if (txErr) throw txErr;
      const totalCreditsSold = (txs ?? []).reduce(
        (sum, t) => sum + (t.amount ?? 0),
        0
      );
      const totalRevenue = totalCreditsSold * 5;

      const { count: totalActiveVendors, error: vErr } = await service
        .from("vendors")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true);
      if (vErr) throw vErr;

      const { count: totalOrders, error: oErr } = await service
        .from("orders")
        .select("id", { count: "exact", head: true });
      if (oErr) throw oErr;

      return NextResponse.json({
        totalRevenue,
        totalCreditsSold,
        totalActiveVendors: totalActiveVendors ?? 0,
        totalOrders: totalOrders ?? 0,
      });
    }

    if (type === "queue") {
      const { data, error } = await service
        .from("credit_transactions")
        .select("*, vendors(full_name, store_slug)")
        .eq("transaction_type", "recharge")
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return NextResponse.json({ queue: data ?? [] });
    }

    if (type === "vendors") {
      const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
      const { data: vendors, error: vErr } = await service
        .from("vendors")
        .select(
          "id, full_name, store_name, store_slug, phone, credit_balance, is_active, created_at"
        )
        .order("created_at", { ascending: false });
      if (vErr) throw vErr;

      const { data: orders, error: oErr } = await service
        .from("orders")
        .select("vendor_id");
      if (oErr) throw oErr;

      const orderCounts = new Map<string, number>();
      for (const o of orders ?? []) {
        orderCounts.set(o.vendor_id, (orderCounts.get(o.vendor_id) ?? 0) + 1);
      }

      let list = (vendors ?? []).map((v) => ({
        ...v,
        total_orders: orderCounts.get(v.id) ?? 0,
      }));
      if (q) {
        list = list.filter(
          (v) =>
            v.store_name?.toLowerCase().includes(q) ||
            v.store_slug?.toLowerCase().includes(q) ||
            v.phone?.toLowerCase().includes(q)
        );
      }
      return NextResponse.json({ vendors: list });
    }

    if (type === "tickets") {
      const { data, error } = await service
        .from("support_tickets")
        .select("*, vendors(store_name, store_slug)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return NextResponse.json({ tickets: data ?? [] });
    }

    if (type === "ticket_replies") {
      const ticketId = req.nextUrl.searchParams.get("ticket_id") ?? "";
      if (!ticketId) {
        return NextResponse.json(
          { error: "ticket_id is required." },
          { status: 400 }
        );
      }
      const { data, error } = await service
        .from("ticket_replies")
        .select("id, ticket_id, vendor_id, author_role, body, created_at")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return NextResponse.json({ replies: data ?? [] });
    }

    return NextResponse.json({ error: "Unknown type." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/* ------------------------------------------------------------------ */
/* POST — approve / reject / adjust / toggle / tickets               */
/* ------------------------------------------------------------------ */

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdmin(req))) return unauthorized();
    const service = getServiceClient();
    const body = (await req.json()) as Record<string, unknown>;
    const action = body.action as string | undefined;

    if (action === "approve") {
      const transactionId = body.transaction_id as string | undefined;
      if (!transactionId) {
        return NextResponse.json(
          { error: "transaction_id is required." },
          { status: 400 }
        );
      }
      const { data, error } = await service.rpc("approve_credit_recharge", {
        p_transaction_id: transactionId,
      });
      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true, result: data });
    }

    if (action === "reject") {
      const transactionId = body.transaction_id as string | undefined;
      if (!transactionId) {
        return NextResponse.json(
          { error: "transaction_id is required." },
          { status: 400 }
        );
      }
      // Reject only a PENDING recharge — and check that a row actually
      // matched, so rejecting an already-approved/rejected request
      // reports a 409 instead of a silent success.
      const { data, error } = await service
        .from("credit_transactions")
        .update({ status: "rejected" })
        .eq("id", transactionId)
        .eq("status", "pending")
        .select("id");
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        return NextResponse.json(
          { error: "Recharge not found, or it is no longer pending." },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "adjust") {
      const vendorId = body.vendor_id as string | undefined;
      const amount = Number(body.amount);
      if (!vendorId || !Number.isInteger(amount) || amount === 0) {
        return NextResponse.json(
          { error: "vendor_id and a non-zero integer amount are required." },
          { status: 400 }
        );
      }
      const { data, error } = await service.rpc("adjust_vendor_credits", {
        p_vendor_id: vendorId,
        p_amount: amount,
      });
      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true, result: data });
    }

    if (action === "toggle") {
      const vendorId = body.vendor_id as string | undefined;
      const isActive = body.is_active as boolean | undefined;
      if (!vendorId || typeof isActive !== "boolean") {
        return NextResponse.json(
          { error: "vendor_id and is_active (boolean) are required." },
          { status: 400 }
        );
      }
      const { error } = await service
        .from("vendors")
        .update({ is_active: isActive })
        .eq("id", vendorId);
      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true, is_active: isActive });
    }

    if (action === "ticket_reply") {
      const ticketId = body.ticket_id as string | undefined;
      const replyBody =
        typeof body.body === "string" ? body.body.trim() : "";
      if (!ticketId) {
        return NextResponse.json(
          { error: "ticket_id is required." },
          { status: 400 }
        );
      }
      if (replyBody.length < 1 || replyBody.length > 2000) {
        return NextResponse.json(
          { error: "Reply must be 1–2000 characters." },
          { status: 400 }
        );
      }
      // Load the ticket first: ticket_replies.vendor_id is NOT NULL,
      // and a closed ticket must not accept new replies.
      const { data: ticket, error: tErr } = await service
        .from("support_tickets")
        .select("id, vendor_id, status")
        .eq("id", ticketId)
        .maybeSingle();
      if (tErr) throw new Error(tErr.message);
      if (!ticket) {
        return NextResponse.json(
          { error: "Ticket not found." },
          { status: 404 }
        );
      }
      if (ticket.status === "closed") {
        return NextResponse.json(
          { error: "This ticket is closed." },
          { status: 409 }
        );
      }
      const { data: reply, error: rErr } = await service
        .from("ticket_replies")
        .insert({
          ticket_id: ticketId,
          vendor_id: ticket.vendor_id,
          author_role: "admin",
          body: replyBody,
        })
        .select("id")
        .single();
      if (rErr || !reply) throw new Error(rErr?.message ?? "Could not save the reply.");
      // The ticket may have been closed between the check above and
      // this update: .neq("status", "closed") + the matched-row check
      // make that visible. If nothing matched, the reply must NOT be
      // left orphaned on a closed ticket — delete it and report 409.
      const { data: updated, error: uErr } = await service
        .from("support_tickets")
        .update({ status: "answered" })
        .eq("id", ticketId)
        .neq("status", "closed")
        .select("id");
      if (uErr) throw new Error(uErr.message);
      if (!updated || updated.length === 0) {
        await service.from("ticket_replies").delete().eq("id", reply.id);
        return NextResponse.json(
          { error: "This ticket was closed before the reply was saved." },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "ticket_answered") {
      const ticketId = body.ticket_id as string | undefined;
      if (!ticketId) {
        return NextResponse.json(
          { error: "ticket_id is required." },
          { status: 400 }
        );
      }
      const { data, error } = await service
        .from("support_tickets")
        .update({ status: "answered" })
        .eq("id", ticketId)
        .eq("status", "open")
        .select("id");
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        return NextResponse.json(
          { error: "Ticket not found, or it is not open." },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true });
    }

    if (action === "ticket_close") {
      const ticketId = body.ticket_id as string | undefined;
      if (!ticketId) {
        return NextResponse.json(
          { error: "ticket_id is required." },
          { status: 400 }
        );
      }
      const { data, error } = await service
        .from("support_tickets")
        .update({ status: "closed" })
        .eq("id", ticketId)
        .in("status", ["open", "answered"])
        .select("id");
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        return NextResponse.json(
          { error: "Ticket not found, or it is already closed." },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
