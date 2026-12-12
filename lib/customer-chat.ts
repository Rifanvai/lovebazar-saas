/**
 * Love Bazar — customer chat: browser-side storage + API client.
 *
 * Guest customers have no account. When a conversation starts, the
 * server issues a random access token; this module keeps it (plus the
 * name/phone the customer typed, for prefill) in localStorage so the
 * customer returns straight to their thread and sees seller replies.
 *
 * Recovery honesty: there is deliberately NO phone-number-only
 * recovery. Anyone who knows a phone number could otherwise read
 * that customer's threads. Chats live on the device/browser that
 * started them; the UI copy says so plainly.
 */
import type { ChatConversationSummary, ChatMessage } from "./chat-core";

export type SavedChat = {
  token: string;
  conversationId: string;
  storeSlug: string;
  storeName: string;
  productId: string | null;
  productTitle: string;
  productSlug: string | null;
  productImage: string | null;
  savedAt: string;
};

const CHATS_KEY = "lb_customer_chats_v1";
const IDENTITY_KEY = "lb_customer_identity_v1";

export function loadSavedChats(): SavedChat[] {
  try {
    const raw = window.localStorage.getItem(CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is SavedChat =>
        typeof c === "object" &&
        c !== null &&
        typeof (c as SavedChat).token === "string" &&
        typeof (c as SavedChat).conversationId === "string"
    );
  } catch {
    return [];
  }
}

export function saveChat(chat: SavedChat): void {
  try {
    const existing = loadSavedChats().filter(
      (c) => c.conversationId !== chat.conversationId
    );
    window.localStorage.setItem(
      CHATS_KEY,
      JSON.stringify([chat, ...existing].slice(0, 50))
    );
  } catch {
    /* storage unavailable — chat still works this visit */
  }
}

export function forgetChat(conversationId: string): void {
  try {
    window.localStorage.setItem(
      CHATS_KEY,
      JSON.stringify(
        loadSavedChats().filter((c) => c.conversationId !== conversationId)
      )
    );
  } catch {
    /* ignore */
  }
}

/** The saved chat for this store+product, if the customer has one. */
export function findSavedChat(
  storeSlug: string,
  productId: string | null
): SavedChat | null {
  return (
    loadSavedChats().find(
      (c) => c.storeSlug === storeSlug && (c.productId ?? null) === productId
    ) ?? null
  );
}

export function loadIdentity(): { name: string; phone: string } {
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    if (!raw) return { name: "", phone: "" };
    const parsed = JSON.parse(raw) as { name?: unknown; phone?: unknown };
    return {
      name: typeof parsed.name === "string" ? parsed.name : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
    };
  } catch {
    return { name: "", phone: "" };
  }
}

export function saveIdentity(name: string, phone: string): void {
  try {
    window.localStorage.setItem(IDENTITY_KEY, JSON.stringify({ name, phone }));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* API client — every call is POST /api/chat with an action, so the   */
/* access token travels in the body, never in a URL (logs/history).   */
/* ------------------------------------------------------------------ */

export type ChatApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

async function chatApi<T>(
  payload: Record<string, unknown>
): Promise<ChatApiResult<T>> {
  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    return {
      ok: false,
      error: "Network error. Please check your connection and try again.",
      status: 0,
    };
  }
  let json: { success?: boolean; error?: string } & Record<string, unknown>;
  try {
    json = (await res.json()) as typeof json;
  } catch {
    return {
      ok: false,
      error: "Something went wrong. Please try again.",
      status: res.status,
    };
  }
  if (!res.ok || json.success !== true) {
    return {
      ok: false,
      error:
        typeof json.error === "string" && json.error
          ? json.error
          : "Something went wrong. Please try again.",
      status: res.status,
    };
  }
  return { ok: true, data: json as T };
}

export type StartChatResponse = {
  conversation: ChatConversationSummary;
  token: string;
  messages: ChatMessage[];
};

export function startChat(input: {
  name: string;
  phone: string;
  storeSlug: string;
  productId: string | null;
  message: string;
}): Promise<ChatApiResult<StartChatResponse>> {
  return chatApi<StartChatResponse>({
    action: "start",
    name: input.name,
    phone: input.phone,
    store_slug: input.storeSlug,
    product_id: input.productId,
    message: input.message,
  });
}

export type ThreadResponse = {
  conversation: ChatConversationSummary;
  messages: ChatMessage[];
};

export function fetchThread(
  token: string
): Promise<ChatApiResult<ThreadResponse>> {
  return chatApi<ThreadResponse>({ action: "thread", token });
}

export function sendChatMessage(
  token: string,
  message: string
): Promise<ChatApiResult<{ message: ChatMessage }>> {
  return chatApi<{ message: ChatMessage }>({
    action: "send",
    token,
    message,
  });
}

export function listMyChats(
  tokens: string[]
): Promise<ChatApiResult<{ conversations: ChatConversationSummary[] }>> {
  return chatApi<{ conversations: ChatConversationSummary[] }>({
    action: "list",
    tokens,
  });
}
