/**
 * Love Bazar — customer <-> seller chat: shared pure logic.
 *
 * No imports, no I/O: the same validation runs in the browser (instant
 * feedback) and in POST /api/chat (the authority). Kept dependency-
 * free so the focused chat checks can compile and exercise it alone.
 */

export const CHAT_BODY_MAX = 2000;
export const CHAT_NAME_MAX = 80;

/** Same BD mobile rule as orders/leads/signup: 01[3-9] + 8 digits. */
const BD_MOBILE_RE = /^01[3-9]\d{8}$/;

/**
 * Normalise a Bangladeshi mobile number to the local 11-digit form
 * (01XXXXXXXXX). Accepts spaces/dashes and +880 / 880 prefixes.
 * Returns "" when the input cannot be a BD mobile.
 */
export function normalizeBdPhone(raw: string): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  let local = digits;
  if (local.startsWith("880")) local = local.slice(3);
  if (local.length === 10 && local.startsWith("1")) local = `0${local}`;
  return BD_MOBILE_RE.test(local) ? local : "";
}

export function isValidBdPhone(raw: string): boolean {
  return normalizeBdPhone(raw) !== "";
}

/** Trim + collapse whitespace; "" when unusable as a display name. */
export function cleanCustomerName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > CHAT_NAME_MAX) return "";
  return name;
}

/** Trimmed message body, or "" when empty / over the cap. */
export function cleanChatBody(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const body = raw.trim();
  if (body.length < 1 || body.length > CHAT_BODY_MAX) return "";
  return body;
}

/** One-line preview for conversation lists (never the full body). */
export function chatPreview(body: string, max = 90): string {
  const oneLine = String(body ?? "").replace(/\s+/g, " ").trim();
  if (oneLine.length <= max) return oneLine;
  return `${oneLine.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * Access tokens are 32 random bytes, base64url (43 chars). The client
 * only ever holds the token itself; the server stores its SHA-256
 * hash (lib/chat-token.ts). This shape check rejects junk before any
 * database lookup.
 */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function isChatTokenShape(raw: unknown): raw is string {
  return typeof raw === "string" && TOKEN_RE.test(raw);
}

export type ChatSenderRole = "customer" | "seller";

export type ChatMessage = {
  id: string;
  sender_role: ChatSenderRole;
  body: string;
  created_at: string;
};

export type ChatConversationSummary = {
  id: string;
  store_name: string;
  store_slug: string;
  product_title: string;
  product_slug: string | null;
  product_image: string | null;
  last_message_at: string;
  last_message_preview: string;
  last_sender_role: ChatSenderRole | null;
  customer_unread_count: number;
};
