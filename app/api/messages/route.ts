/**
 * Love Bazar SaaS — Messages API (in-app chat, per order)
 * POST /api/messages — send one message on an order's thread.
 * GET  /api/messages?order_id=…&vendor_id=… — the order's messages,
 *                     oldest first.
 *
 * The order_id is the credential: a customer can only write to (or
 * read) the thread of an order that exists and belongs to the given
 * vendor_id — the same trust model as the public track-by-number page.
 * No phone check is required.
 *
 * Uses the Supabase service-role key (SUPABASE_SERVICE_ROLE_KEY) —
 * never expose this key to the client.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase server env vars are not set.");
  }
  return createClient(url, key);
}

type MessageBody = {
  order_id?: unknown;
  vendor_id?: unknown;
  sender_role?: unknown;
  sender_name?: unknown;
  body?: unknown;
};

function badRequest(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 400 });
}

function serverError(message: string) {
  return NextResponse.json({ success: false, error: message }, { status: 500 });
}

function getClient() {
  try {
    return { supabase: serviceClient(), error: null as null | NextResponse };
  } catch {
    return {
      supabase: null,
      error: serverError("Server is not configured. Please try again later."),
    };
  }
}

export async function POST(req: NextRequest) {
  let body: MessageBody;
  try {
    body = (await req.json()) as MessageBody;
  } catch {
    return badRequest("Invalid JSON body.");
  }

  const orderId = typeof body.order_id === "string" ? body.order_id.trim() : "";
  const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
  const senderRole =
    typeof body.sender_role === "string" ? body.sender_role.trim() : "";
  const senderName =
    typeof body.sender_name === "string" ? body.sender_name.trim() : "";
  const messageBody = typeof body.body === "string" ? body.body.trim() : "";

  /* ---- Field validation ---- */
  if (!orderId) return badRequest("order_id is required.");
  if (!vendorId) return badRequest("vendor_id is required.");
  if (senderRole !== "customer" && senderRole !== "vendor") {
    return badRequest("sender_role must be 'customer' or 'vendor'.");
  }
  if (messageBody.length < 1 || messageBody.length > 2000) {
    return badRequest("Message must be between 1 and 2000 characters.");
  }

  const { supabase, error } = getClient();
  if (error || !supabase) return error as NextResponse;

  /* ---- The order must exist AND belong to this vendor ---- */
  const { data: order, error: oErr } = await supabase
    .from("orders")
    .select("id")
    .eq("id", orderId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (oErr) return serverError("Could not verify the order. Please try again.");
  if (!order) {
    return NextResponse.json(
      { success: false, error: "Order not found." },
      { status: 404 }
    );
  }

  const { data: message, error: insErr } = await supabase
    .from("messages")
    .insert({
      order_id: orderId,
      vendor_id: vendorId,
      sender_role: senderRole,
      sender_name: senderName,
      body: messageBody,
    })
    .select("id")
    .single();

  if (insErr || !message) {
    return serverError("Could not send the message. Please try again.");
  }

  return NextResponse.json(
    { success: true, message_id: message.id },
    { status: 201 }
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const orderId = (searchParams.get("order_id") ?? "").trim();
  const vendorId = (searchParams.get("vendor_id") ?? "").trim();
  if (!orderId) return badRequest("order_id is required.");
  if (!vendorId) return badRequest("vendor_id is required.");

  const { supabase, error } = getClient();
  if (error || !supabase) return error as NextResponse;

  // Scoped by BOTH order_id and vendor_id, so a thread can never be
  // read through another vendor's id.
  const { data, error: qErr } = await supabase
    .from("messages")
    .select("sender_role, sender_name, body, created_at")
    .eq("order_id", orderId)
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: true });

  if (qErr) {
    return serverError("Could not load messages. Please try again.");
  }

  return NextResponse.json({ success: true, messages: data ?? [] });
}
