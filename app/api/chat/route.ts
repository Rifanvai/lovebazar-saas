/**
 * Love Bazar SaaS — customer <-> seller chat API (pre-order)
 * POST /api/chat with { action, ... }:
 *   start  { name, phone, store_slug, product_id?, message }
 *          -> { conversation, token, messages }   (token shown once)
 *   thread { token } -> { conversation, messages } (marks read)
 *   send   { token, message } -> { message }
 *   list   { tokens[] } -> { conversations[] }     (customer inbox)
 *
 * Guest customers have no account: the random access token issued at
 * `start` is the credential, sent in the POST body (never a URL).
 * Only its SHA-256 hash is stored. There is deliberately NO
 * phone-number-only recovery — anyone who knows a number could
 * otherwise read that customer's threads.
 *
 * Customers have no direct table access (migration 0024 grants anon
 * nothing); this route uses the service role after validating input
 * and the token. Sellers use the dashboard with RLS instead.
 * Customer phone numbers never leave this route: summaries exclude
 * name/phone/token hash.
 */

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  chatPreview,
  cleanChatBody,
  cleanCustomerName,
  isChatTokenShape,
  normalizeBdPhone,
  type ChatConversationSummary,
  type ChatMessage,
} from "@/lib/chat-core";
import { generateChatToken, hashChatToken } from "@/lib/chat-token";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function fail(status: number, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

function isMissingTableError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = (err as { code?: unknown }).code;
  if (code === "PGRST205" || code === "42P01") return true;
  const msg = (err as { message?: unknown }).message;
  return (
    typeof msg === "string" &&
    (/relation .* does not exist/i.test(msg) ||
      /Could not find the table/i.test(msg))
  );
}

const SETUP_ERROR =
  "Messaging is being set up. Please try again in a little while.";

/* Basic in-memory rate limit (per server instance — a speed bump
 * against spam, not a hard guarantee across instances). */
const rateBuckets = new Map<string, number[]>();
function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    rateBuckets.set(key, hits);
    return true;
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (v.every((t) => now - t >= windowMs)) rateBuckets.delete(k);
    }
  }
  return false;
}

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? "unknown").trim() || "unknown";
}

type ConversationRow = {
  id: string;
  vendor_id: string;
  product_id: string | null;
  product_title: string;
  product_slug: string | null;
  product_image: string | null;
  store_name: string;
  store_slug: string;
  customer_name: string;
  customer_phone: string;
  seller_unread_count: number;
  customer_unread_count: number;
  last_message_at: string;
  last_message_preview: string;
  last_sender_role: "customer" | "seller" | null;
};

const CONVERSATION_COLUMNS =
  "id, vendor_id, product_id, product_title, product_slug, product_image, store_name, store_slug, customer_name, customer_phone, seller_unread_count, customer_unread_count, last_message_at, last_message_preview, last_sender_role";

/** Public summary — NEVER includes customer name/phone or token hash. */
function toSummary(row: ConversationRow): ChatConversationSummary {
  return {
    id: row.id,
    store_name: row.store_name,
    store_slug: row.store_slug,
    product_title: row.product_title,
    product_slug: row.product_slug,
    product_image: row.product_image,
    last_message_at: row.last_message_at,
    last_message_preview: row.last_message_preview,
    last_sender_role: row.last_sender_role,
    customer_unread_count: row.customer_unread_count,
  };
}

type Supabase = ReturnType<typeof createAdminClient>;

async function conversationByToken(
  supabase: Supabase,
  token: string
): Promise<{ row: ConversationRow | null; setupMissing: boolean }> {
  const { data, error } = await supabase
    .from("chat_conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("access_token_hash", hashChatToken(token))
    .maybeSingle();
  if (error) {
    return { row: null, setupMissing: isMissingTableError(error) };
  }
  return { row: (data as ConversationRow | null) ?? null, setupMissing: false };
}

async function threadMessages(
  supabase: Supabase,
  conversationId: string
): Promise<ChatMessage[]> {
  const { data } = await supabase
    .from("chat_messages")
    .select("id, sender_role, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(500);
  return ((data ?? []) as ChatMessage[]).slice().reverse();
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

async function startChat(
  supabase: Supabase,
  req: NextRequest,
  body: Record<string, unknown>
) {
  const name = cleanCustomerName(body.name);
  const phone = normalizeBdPhone(
    typeof body.phone === "string" ? body.phone : ""
  );
  const storeSlug =
    typeof body.store_slug === "string" ? body.store_slug.trim() : "";
  const productId =
    typeof body.product_id === "string" && body.product_id.trim()
      ? body.product_id.trim()
      : null;
  const message = cleanChatBody(body.message);

  if (!name) return fail(400, "Please enter your name.");
  if (!phone) return fail(400, "Please enter a valid mobile number.");
  if (!storeSlug) return fail(400, "Store is missing.");
  if (productId && !UUID_RE.test(productId)) {
    return fail(400, "Product is invalid.");
  }
  if (!message) return fail(400, "Please write a message.");

  if (rateLimited(`start:${clientIp(req)}:${phone}`, 5, 10 * 60 * 1000)) {
    return fail(429, "Too many new chats. Please wait a little and try again.");
  }

  /* The store must exist and be public (active + published). Read via
   * service role but select ONLY public store fields — never
   * payment_details or tokens. */
  const { data: vendor, error: vErr } = await supabase
    .from("vendors")
    .select("id, store_name, store_slug, is_active, is_published")
    .eq("store_slug", storeSlug)
    .maybeSingle();
  if (vErr) return fail(500, "Could not reach the store. Please try again.");
  if (!vendor || vendor.is_active !== true || vendor.is_published === false) {
    return fail(404, "This store is not available.");
  }

  let productTitle = "";
  let productSlug: string | null = null;
  let productImage: string | null = null;
  if (productId) {
    const { data: product, error: pErr } = await supabase
      .from("products")
      .select("id, title, slug, images, is_active, vendor_id")
      .eq("id", productId)
      .eq("vendor_id", vendor.id)
      .maybeSingle();
    if (pErr) return fail(500, "Could not reach the product. Please try again.");
    if (!product || product.is_active !== true) {
      return fail(404, "This product is not available.");
    }
    productTitle = String(product.title ?? "");
    productSlug = typeof product.slug === "string" ? product.slug : null;
    const images = product.images as unknown;
    if (Array.isArray(images) && typeof images[0] === "string") {
      productImage = images[0];
    } else if (typeof images === "string" && images) {
      productImage = images;
    }
  }

  const token = generateChatToken();
  const now = new Date().toISOString();
  const { data: conversation, error: cErr } = await supabase
    .from("chat_conversations")
    .insert({
      vendor_id: vendor.id,
      product_id: productId,
      product_title: productTitle,
      product_slug: productSlug,
      product_image: productImage,
      store_name: String(vendor.store_name ?? ""),
      store_slug: String(vendor.store_slug ?? storeSlug),
      customer_name: name,
      customer_phone: phone,
      access_token_hash: hashChatToken(token),
      last_message_at: now,
      last_message_preview: chatPreview(message),
      last_sender_role: "customer",
      seller_unread_count: 1,
      customer_unread_count: 0,
      updated_at: now,
    })
    .select(CONVERSATION_COLUMNS)
    .single();
  if (cErr || !conversation) {
    if (isMissingTableError(cErr)) return fail(503, SETUP_ERROR);
    return fail(500, "Could not start the chat. Please try again.");
  }

  const row = conversation as ConversationRow;
  const { data: first, error: mErr } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: row.id,
      vendor_id: vendor.id,
      sender_role: "customer",
      body: message,
    })
    .select("id, sender_role, body, created_at")
    .single();
  if (mErr || !first) {
    /* Roll back the empty conversation — never leave a thread the
     * customer cannot see their message in. */
    await supabase.from("chat_conversations").delete().eq("id", row.id);
    if (isMissingTableError(mErr)) return fail(503, SETUP_ERROR);
    return fail(500, "Could not send the message. Please try again.");
  }

  return NextResponse.json(
    {
      success: true,
      conversation: toSummary(row),
      token,
      messages: [first as ChatMessage],
    },
    { status: 201 }
  );
}

async function getThread(supabase: Supabase, body: Record<string, unknown>) {
  if (!isChatTokenShape(body.token)) return fail(401, "Chat not found.");
  const { row, setupMissing } = await conversationByToken(supabase, body.token);
  if (setupMissing) return fail(503, SETUP_ERROR);
  if (!row) return fail(401, "Chat not found.");

  const messages = await threadMessages(supabase, row.id);
  if (row.customer_unread_count > 0) {
    await supabase
      .from("chat_conversations")
      .update({ customer_unread_count: 0, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    row.customer_unread_count = 0;
  }
  return NextResponse.json({
    success: true,
    conversation: toSummary(row),
    messages,
  });
}

async function sendMessage(
  supabase: Supabase,
  req: NextRequest,
  body: Record<string, unknown>
) {
  if (!isChatTokenShape(body.token)) return fail(401, "Chat not found.");
  const message = cleanChatBody(body.message);
  if (!message) return fail(400, "Please write a message.");
  if (
    rateLimited(`send:${hashChatToken(body.token)}`, 30, 60 * 1000) ||
    rateLimited(`send-ip:${clientIp(req)}`, 60, 60 * 1000)
  ) {
    return fail(429, "Sending too fast. Please wait a moment.");
  }

  const { row, setupMissing } = await conversationByToken(supabase, body.token);
  if (setupMissing) return fail(503, SETUP_ERROR);
  if (!row) return fail(401, "Chat not found.");

  const { data: inserted, error: mErr } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: row.id,
      vendor_id: row.vendor_id,
      sender_role: "customer",
      body: message,
    })
    .select("id, sender_role, body, created_at")
    .single();
  if (mErr || !inserted) {
    if (isMissingTableError(mErr)) return fail(503, SETUP_ERROR);
    return fail(500, "Could not send the message. Please try again.");
  }

  await supabase
    .from("chat_conversations")
    .update({
      last_message_at: new Date().toISOString(),
      last_message_preview: chatPreview(message),
      last_sender_role: "customer",
      seller_unread_count: row.seller_unread_count + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);

  return NextResponse.json(
    { success: true, message: inserted as ChatMessage },
    { status: 201 }
  );
}

async function listChats(supabase: Supabase, body: Record<string, unknown>) {
  const raw = Array.isArray(body.tokens) ? body.tokens : [];
  const tokens = raw.filter(isChatTokenShape).slice(0, 50);
  if (tokens.length === 0) {
    return NextResponse.json({ success: true, conversations: [] });
  }
  const { data, error } = await supabase
    .from("chat_conversations")
    .select(CONVERSATION_COLUMNS)
    .in("access_token_hash", tokens.map(hashChatToken))
    .order("last_message_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return fail(503, SETUP_ERROR);
    return fail(500, "Could not load your messages. Please try again.");
  }
  return NextResponse.json({
    success: true,
    conversations: ((data ?? []) as ConversationRow[]).map(toSummary),
  });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return fail(400, "Invalid request.");
  }

  let supabase: Supabase;
  try {
    supabase = createAdminClient();
  } catch {
    return fail(500, "Server is not configured. Please try again later.");
  }

  switch (body.action) {
    case "start":
      return startChat(supabase, req, body);
    case "thread":
      return getThread(supabase, body);
    case "send":
      return sendMessage(supabase, req, body);
    case "list":
      return listChats(supabase, body);
    default:
      return fail(400, "Unknown action.");
  }
}
