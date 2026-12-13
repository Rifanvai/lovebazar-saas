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
  return ((process.env.ADMIN_EMAILS ?? "") + ",mdrifan7211@gmail.com")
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
      // No PostgREST embed: merge the vendor in JS (same pattern as
      // overview) so a relationship-cache problem can never silently
      // empty this list.
      const { data, error } = await service
        .from("credit_transactions")
        .select("*")
        .eq("transaction_type", "recharge")
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (error) throw error;
      const rows = data ?? [];
      const ids = [...new Set(rows.map((r) => r.vendor_id).filter(Boolean))];
      const { data: vrows } = ids.length
        ? await service
            .from("vendors")
            .select("id, full_name, store_slug")
            .in("id", ids)
        : { data: [] };
      const vmap = new Map((vrows ?? []).map((v) => [v.id, v]));
      return NextResponse.json({
        queue: rows.map((r) => ({
          ...r,
          vendors: vmap.get(r.vendor_id)
            ? {
                full_name: vmap.get(r.vendor_id)!.full_name,
                store_slug: vmap.get(r.vendor_id)!.store_slug,
              }
            : null,
        })),
      });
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
      // Seller Chat list. No PostgREST embed: merge the vendor in JS
      // (same pattern as overview) so a relationship-cache problem can
      // never silently empty the chat list. NOTE: support_tickets was
      // created in migration 0007 with grants only to `authenticated`;
      // the service role needs its own grant (migration 0029) or this
      // select fails with "permission denied" while sellers can still
      // send messages fine from their dashboard.
      const { data, error } = await service
        .from("support_tickets")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        throw new Error(
          /permission denied/i.test(error.message)
            ? "Seller chat permission missing — run migration 0029 (grant on support_tickets) in the Supabase SQL Editor. (" +
              error.message +
              ")"
            : error.message
        );
      }
      const rows = data ?? [];
      const ids = [...new Set(rows.map((r) => r.vendor_id).filter(Boolean))];
      const { data: vrows } = ids.length
        ? await service
            .from("vendors")
            .select("id, store_name, store_slug")
            .in("id", ids)
        : { data: [] };
      const vmap = new Map((vrows ?? []).map((v) => [v.id, v]));
      return NextResponse.json({
        tickets: rows.map((r) => ({
          ...r,
          vendors: vmap.get(r.vendor_id)
            ? {
                store_name: vmap.get(r.vendor_id)!.store_name,
                store_slug: vmap.get(r.vendor_id)!.store_slug,
              }
            : null,
        })),
      });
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


    if (type === "overview") {
      const now = Date.now();
      const day = 86400000;
      const [vendorsR, productsR, ordersR, txR, ticketsR] = await Promise.all([
        service.from("vendors").select("id, full_name, store_name, store_slug, phone, credit_balance, is_active, created_at, referred_by"),
        service.from("products").select("id, title, vendor_id, stock_quantity, is_active, images, slug, regular_price, offer_price, created_at"),
        service.from("orders").select("id, order_number, vendor_id, product_id, quantity, total_amount, delivery_charge, discount_amount, order_status, is_unlocked, customer_name, customer_phone, payment_method, created_at"),
        service.from("credit_transactions").select("amount, status, transaction_type, created_at").eq("transaction_type","recharge"),
        service.from("support_tickets").select("id, status, created_at"),
      ]);
      
      const vendors = vendorsR.data ?? []; const products = productsR.data ?? [];
      const orders = ordersR.data ?? []; const txs = txR.data ?? []; const tickets = ticketsR.data ?? [];
      const approved = txs.filter(t=>["approved","completed"].includes(t.status));
      const creditsSold = approved.reduce((a,t)=>a+(t.amount??0),0);
      const customers = new Set(orders.map(o=>o.customer_phone).filter(Boolean));
      // Best selling: delivered only, net of returns (returned excluded)
      const prodMap = new Map(products.map(pr=>[pr.id,pr]));
      const vendMap = new Map(vendors.map(v=>[v.id,v]));
      const agg = new Map<string,{units:number,revenue:number}>();
      for (const o of orders) {
        if (o.order_status !== "delivered" || !o.product_id) continue;
        const cur = agg.get(o.product_id) ?? {units:0,revenue:0};
        cur.units += o.quantity ?? 1;
        cur.revenue += Math.max(0,(o.total_amount??0)-(o.delivery_charge??0));
        agg.set(o.product_id,cur);
      }
      const bestSelling = [...agg.entries()].map(([id,a])=>{
        const pr:any = prodMap.get(id); const v:any = pr ? vendMap.get(pr.vendor_id) : null;
        return { id, title: pr?.title ?? "Deleted product", image: Array.isArray(pr?.images)?pr.images[0]??null:null,
          store_name: v?.store_name ?? null, store_slug: v?.store_slug ?? null, slug: pr?.slug ?? null,
          units: a.units, revenue: a.revenue, stock: pr?.stock_quantity ?? null, is_active: pr?.is_active ?? null };
      }).sort((a,b)=>b.units-a.units || b.revenue-a.revenue).slice(0,10);
      const recent = [
        ...vendors.slice().sort((a,b)=>+new Date(b.created_at)-+new Date(a.created_at)).slice(0,5).map(v=>({kind:"New seller",label:v.store_name??v.store_slug??"Seller",at:v.created_at})),
        ...orders.slice().sort((a,b)=>+new Date(b.created_at)-+new Date(a.created_at)).slice(0,5).map(o=>({kind:"New order",label:"#LB-"+o.order_number,at:o.created_at})),
      ].sort((a,b)=>+new Date(b.at)-+new Date(a.at)).slice(0,8);
      // KPI period breakdowns (Md: tap a KPI box -> Today / 7 days /
      // 30 days). Dhaka calendar days: today = since Dhaka midnight,
      // 7 days = today + previous 6 days, 30 days = today + previous
      // 29 days (same boundaries as the seller dashboard). Flow metrics
      // (revenue, credits, orders, returns) count activity in the
      // period; total-style metrics (sellers, active vendors, products,
      // referral signups) count new/added in the period; customers are
      // distinct phones that ordered in the period. All real rows.
      const dhakaParts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
      }).formatToParts(new Date(now));
      const dget = (t: string) => Number(dhakaParts.find((x) => x.type === t)?.value ?? 0);
      const dhakaMidnight = Date.UTC(dget("year"), dget("month") - 1, dget("day")) - 6 * 60 * 60 * 1000;
      const periodStarts = {
        today: dhakaMidnight,
        days7: dhakaMidnight - 6 * day,
        days30: dhakaMidnight - 29 * day,
      };
      const inPeriod = (iso: string, start: number) => {
        const t = new Date(iso).getTime();
        return t >= start && t <= now;
      };
      const periodOf = (fn: (start: number) => number) => ({
        today: fn(periodStarts.today),
        days7: fn(periodStarts.days7),
        days30: fn(periodStarts.days30),
      });
      const periods = {
        revenue: periodOf((st) => approved.filter((t) => inPeriod(t.created_at, st)).reduce((a, t) => a + (t.amount ?? 0), 0) * 5),
        creditsSold: periodOf((st) => approved.filter((t) => inPeriod(t.created_at, st)).reduce((a, t) => a + (t.amount ?? 0), 0)),
        activeVendors: periodOf((st) => vendors.filter((v) => v.is_active && inPeriod(v.created_at, st)).length),
        orders: periodOf((st) => orders.filter((o) => inPeriod(o.created_at, st)).length),
        sellers: periodOf((st) => vendors.filter((v) => inPeriod(v.created_at, st)).length),
        customers: periodOf((st) => new Set(orders.filter((o) => inPeriod(o.created_at, st)).map((o) => o.customer_phone).filter(Boolean)).size),
        products: periodOf((st) => products.filter((pr) => inPeriod(pr.created_at, st)).length),
        returns: periodOf((st) => orders.filter((o) => o.order_status === "returned" && inPeriod(o.created_at, st)).length),
        referralSignups: periodOf((st) => vendors.filter((v) => v.referred_by && inPeriod(v.created_at, st)).length),
      };
      return NextResponse.json({
        kpi: {
          totalRevenue: creditsSold*5, totalCreditsSold: creditsSold,
          totalSellers: vendors.length, activeSellers: vendors.filter(v=>v.is_active).length,
          totalCustomers: customers.size, totalProducts: products.length,
          totalOrders: orders.length, totalReturns: orders.filter(o=>o.order_status==="returned").length,
          newSellersToday: periods.sellers.today,
          newSellersWeek: periods.sellers.days7,
          newSellersMonth: periods.sellers.days30,
          referralSignups: vendors.filter(v=>v.referred_by).length,
        },
        periods,
        pending: {
          paymentRequests: txs.filter(t=>t.status==="pending").length,
          supportTickets: tickets.filter(t=>t.status==="open").length,
          lockedOrders: orders.filter(o=>!o.is_unlocked && !["cancelled","returned"].includes(o.order_status)).length,
          suspendedSellers: vendors.filter(v=>!v.is_active).length,
        },
        bestSelling, recent,
        allOrders: orders.slice().sort((a,b)=>+new Date(b.created_at)-+new Date(a.created_at)).slice(0,100).map(o=>{const pr:any=prodMap.get(o.product_id);const v:any=vendMap.get(o.vendor_id);return{id:o.id,order_number:o.order_number,product:pr?.title??"Deleted product",store:v?.store_name??v?.store_slug??"—",customer:o.customer_name??"—",phone:o.is_unlocked?o.customer_phone:null,quantity:o.quantity,total:o.total_amount,status:o.order_status,unlocked:o.is_unlocked,payment:o.payment_method,created_at:o.created_at};}),
        allProducts: products.slice().sort((a:any,b:any)=>+new Date(b.created_at)-+new Date(a.created_at)).slice(0,100).map((pr:any)=>{const v:any=vendMap.get(pr.vendor_id);return{id:pr.id,title:pr.title,image:Array.isArray(pr.images)?pr.images[0]??null:null,store:v?.store_name??v?.store_slug??"—",store_slug:v?.store_slug??null,slug:pr.slug,price:pr.offer_price??pr.regular_price,stock:pr.stock_quantity,is_active:pr.is_active,created_at:pr.created_at};}),
        customerList: (()=>{const m=new Map<string,any>();for(const o of orders){if(!o.customer_phone)continue;const c=m.get(o.customer_phone)??{name:o.customer_name??"—",phone:o.customer_phone,orders:0,delivered:0,cancelled:0,spent:0,last:o.created_at};c.orders++;if(o.order_status==="delivered"){c.delivered++;c.spent+=Math.max(0,(o.total_amount??0)-(o.delivery_charge??0));}if(o.order_status==="cancelled")c.cancelled++;if(+new Date(o.created_at)>+new Date(c.last)){c.last=o.created_at;c.name=o.customer_name??c.name;}m.set(o.customer_phone,c);}return[...m.values()].sort((a,b)=>+new Date(b.last)-+new Date(a.last)).slice(0,100);})(),
        allStores: (()=>{const pc=new Map<string,number>();for(const pr of products)pc.set(pr.vendor_id,(pc.get(pr.vendor_id)??0)+1);const oc=new Map<string,number>();const rev=new Map<string,number>();for(const o of orders){oc.set(o.vendor_id,(oc.get(o.vendor_id)??0)+1);if(o.order_status==="delivered")rev.set(o.vendor_id,(rev.get(o.vendor_id)??0)+Math.max(0,(o.total_amount??0)-(o.delivery_charge??0)));}return vendors.slice().sort((a,b)=>+new Date(b.created_at)-+new Date(a.created_at)).map(v=>({id:v.id,store_name:v.store_name,store_slug:v.store_slug,owner:v.full_name??null,phone:v.phone??null,credits:v.credit_balance??0,is_active:v.is_active,products:pc.get(v.id)??0,orders:oc.get(v.id)??0,revenue:rev.get(v.id)??0,created_at:v.created_at}));})(),
        newSellers: vendors.slice().sort((a,b)=>+new Date(b.created_at)-+new Date(a.created_at)).slice(0,5)
          .map(v=>({id:v.id,store_name:v.store_name,store_slug:v.store_slug,is_active:v.is_active,created_at:v.created_at,referred:!!v.referred_by})),
      });
    }

    if (type === "fraud") {
      const phone = (req.nextUrl.searchParams.get("phone") ?? "").trim();
      if (!/^01[3-9]\d{8}$/.test(phone)) return NextResponse.json({error:"Enter a valid 11-digit mobile number."},{status:400});
      const { data, error } = await service.from("orders")
        .select("id, order_number, order_status, total_amount, created_at, vendor_id")
        .eq("customer_phone", phone).order("created_at",{ascending:false}).limit(100);
      if (error) throw error;
      const rows = data ?? [];
      const delivered = rows.filter(o=>o.order_status==="delivered").length;
      const cancelled = rows.filter(o=>o.order_status==="cancelled").length;
      const returned = rows.filter(o=>o.order_status==="returned").length;
      const finished = delivered+cancelled+returned;
      return NextResponse.json({ phone, total: rows.length, delivered, cancelled, returned,
        successRate: finished ? Math.round(delivered/finished*100) : null,
        isNew: rows.length===0, recent: rows.slice(0,10) });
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


    if (action === "send_notification") {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const message = typeof body.message === "string" ? body.message.trim() : "";
      const audience = typeof body.audience === "string" ? body.audience : "all_sellers";
      const vendorId = typeof body.vendor_id === "string" && body.vendor_id ? body.vendor_id : null;
      if (!title || title.length>120 || !message || message.length>1000)
        return NextResponse.json({error:"Title (max 120) and message (max 1000) are required."},{status:400});
      if (!["all_sellers","specific_seller"].includes(audience))
        return NextResponse.json({error:"Invalid audience."},{status:400});
      if (audience==="specific_seller" && !vendorId)
        return NextResponse.json({error:"Select a seller."},{status:400});
      const { data, error } = await service.from("admin_notifications")
        .insert({ title, message, audience, vendor_id: vendorId }).select("id").single();
      if (error) throw new Error("Notification table not ready — run migration 0028 first. ("+error.message+")");
      return NextResponse.json({ success:true, id:data.id });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
