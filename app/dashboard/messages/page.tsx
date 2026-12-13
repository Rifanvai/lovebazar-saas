"use client";
import { ChatSkeleton, ListSkeleton } from "@/components/skeleton";

/**
 * Love Bazar Seller Dashboard — Messages
 * Route: app/dashboard/messages/page.tsx
 *
 * Pre-order customer chat (Md, 2026-12-12; no name/mobile since
 * 2026-12-13): customers message the seller from the product-page
 * Chat button with no account, name or mobile number — they appear
 * as "Guest Customer". The seller reads and replies here. Message
 * only — no calling option is offered to customers.
 *
 * Data: chat_conversations / chat_messages (migration 0024), read
 * and written directly under RLS — a seller only ever sees their
 * own store's conversations (vendor_id = auth.uid()).
 * Until 0024 runs, the page degrades honestly with a setup note.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, MessageCircle, Send } from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import { Card, EmptyState, PageHeader, SetupNote, TOKENS } from "../_lib/ui";
import { minutesSince, timeAgo } from "../_lib/helpers";
import { chatPreview, cleanChatBody } from "@/lib/chat-core";
import AdminChat from "../_lib/admin-chat";

type ConversationRow = {
  id: string;
  product_id: string | null;
  product_title: string;
  product_slug: string | null;
  product_image: string | null;
  customer_name: string;
  customer_phone: string;
  last_message_at: string;
  last_message_preview: string;
  last_sender_role: "customer" | "seller" | null;
  seller_unread_count: number;
  customer_unread_count: number;
  created_at: string;
};

type MessageRow = {
  id: string;
  sender_role: "customer" | "seller";
  body: string;
  created_at: string;
};

/** Tell the dashboard shell (layout.tsx) to re-read the unread total
 * NOW. Without this the sidebar badge only refreshed on route change,
 * window focus or its 60s poll — so it kept showing unread after the
 * seller had read/replied inside this page. */
function notifyUnreadChanged() {
  /* Event name shared with app/dashboard/layout.tsx. */
  window.dispatchEvent(new Event("lb:messages-unread-changed"));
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

export default function MessagesPage() {
  const d = useDashboard();
  const vendorId = d.vendor?.id ?? null;
  const storeSlug = d.vendor?.store_slug ?? "";

  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const selected =
    conversations.find((c) => c.id === selectedId) ?? null;

  const loadConversations = useCallback(async () => {
    if (!vendorId) return;
    try {
      const { data, error } = await getDashboardSupabase()
        .from("chat_conversations")
        .select(
          "id, product_id, product_title, product_slug, product_image, customer_name, customer_phone, last_message_at, last_message_preview, last_sender_role, seller_unread_count, customer_unread_count, created_at"
        )
        .eq("vendor_id", vendorId)
        .order("last_message_at", { ascending: false })
        .limit(100);
      if (error) {
        if (isMissingTableError(error)) {
          setTableMissing(true);
          setLoadError(null);
        } else {
          setTableMissing(false);
          setLoadError(error.message || "Could not load messages.");
        }
        return;
      }
      setTableMissing(false);
      setLoadError(null);
      setConversations((data ?? []) as ConversationRow[]);
    } catch {
      setLoadError("Could not load messages. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  const loadThread = useCallback(
    async (conversationId: string) => {
      setThreadLoading(true);
      try {
        const { data, error } = await getDashboardSupabase()
          .from("chat_messages")
          .select("id, sender_role, body, created_at")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) {
          setSendError(error.message || "Could not load this conversation.");
          return;
        }
        setMessages(((data ?? []) as MessageRow[]).slice().reverse());
      } catch {
        setSendError("Could not load this conversation. Please try again.");
      } finally {
        setThreadLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadConversations();
    const id = window.setInterval(() => void loadConversations(), 30000);
    const onFocus = () => void loadConversations();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadConversations]);

  /* Poll the open thread so new customer messages appear. */
  useEffect(() => {
    if (!selectedId) return;
    const id = window.setInterval(() => void loadThread(selectedId), 20000);
    return () => window.clearInterval(id);
  }, [selectedId, loadThread]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, selectedId]);

  /* Mark one conversation read in the DB, clear it locally and tell
   * the sidebar badge immediately. If the DB update fails, restore
   * the unread count locally (the 30s poll would resurrect it
   * anyway) and say so — never show "read" that did not save. */
  const markRead = useCallback(async (conv: ConversationRow) => {
    if (conv.seller_unread_count <= 0) return;
    setConversations((list) =>
      list.map((c) =>
        c.id === conv.id ? { ...c, seller_unread_count: 0 } : c
      )
    );
    const { error } = await getDashboardSupabase()
      .from("chat_conversations")
      .update({
        seller_unread_count: 0,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conv.id);
    if (error) {
      setConversations((list) =>
        list.map((c) =>
          c.id === conv.id
            ? { ...c, seller_unread_count: conv.seller_unread_count }
            : c
        )
      );
      setSendError("Could not mark this conversation as read. Please try again.");
    }
    notifyUnreadChanged();
  }, []);

  const openConversation = async (conv: ConversationRow) => {
    setSelectedId(conv.id);
    setSendError("");
    await loadThread(conv.id);
    await markRead(conv);
  };

  /* A customer message arriving while its thread is OPEN increments
   * seller_unread_count server-side; the seller is looking at it, so
   * clear it again instead of leaving the badge lit. */
  const selectedUnread = selected?.seller_unread_count ?? 0;
  const autoReadAttempt = useRef<string>("");
  useEffect(() => {
    if (!selected || selectedUnread <= 0) return;
    /* One attempt per (conversation, unread count): if marking read
     * fails and restores the count, do not retry in a loop — the
     * next poll / reopen will try again. */
    const attemptKey = `${selected.id}:${selectedUnread}:${selected.last_message_at}`;
    if (autoReadAttempt.current === attemptKey) return;
    autoReadAttempt.current = attemptKey;
    void markRead(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selectedUnread, markRead]);

  const sendReply = async () => {
    if (!selected || !vendorId || sending) return;
    const body = cleanChatBody(reply);
    if (!body) return;
    setSending(true);
    setSendError("");
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("chat_messages")
        .insert({
          conversation_id: selected.id,
          vendor_id: vendorId,
          sender_role: "seller",
          body,
        })
        .select("id, sender_role, body, created_at")
        .single();
      if (error || !data) {
        setSendError(
          isMissingTableError(error)
            ? "Messaging setup is not complete yet (migration 0024)."
            : error?.message || "Could not send the reply. Please try again."
        );
        return;
      }
      const now = new Date().toISOString();
      const { error: convError } = await supabase
        .from("chat_conversations")
        .update({
          last_message_at: now,
          last_message_preview: chatPreview(body),
          last_sender_role: "seller",
          seller_unread_count: 0,
          customer_unread_count: selected.customer_unread_count + 1,
          updated_at: now,
        })
        .eq("id", selected.id);
      setMessages((m) => [...m, data as MessageRow]);
      setReply("");
      if (convError) {
        /* The reply itself saved; only the conversation summary /
         * unread reset failed — say so honestly. */
        setSendError(
          "Reply sent, but the conversation could not be updated — the unread badge may stay until you reopen it."
        );
      }
      /* Replying means the thread is read: clear the sidebar badge
       * now, not on the next route change / 60s poll. */
      notifyUnreadChanged();
      void loadConversations();
    } catch {
      setSendError("Could not send the reply. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const unreadTotal = conversations.reduce(
    (sum, c) => sum + Number(c.seller_unread_count || 0),
    0
  );

  return (
    <div>
      <PageHeader
        title="Messages"
        subtitle="Customers message you from your product pages — reply here and they will see it when they return."
      />

      <div className="mb-4"><AdminChat /></div>
      {tableMissing && (
        <div className="mb-4">
          <SetupNote>
            Messaging setup is not complete yet. Run migration{" "}
            <strong>0024_customer_seller_chat.sql</strong> in the Supabase SQL
            Editor, then reload this page. Customer chats will appear here.
          </SetupNote>
        </div>
      )}
      {loadError && (
        <p className="mb-4 rounded-2xl bg-red-50 px-4 py-3 text-[13px] font-semibold text-red-600">
          {loadError}
        </p>
      )}

      {loading ? (
        <ListSkeleton rows={5} />
      ) : conversations.length === 0 ? (
        <EmptyState
          icon={<MessageCircle size={26} />}
          title="No messages yet"
          body="When a customer taps Chat on one of your product pages and sends a message, the conversation will appear here."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          {/* Conversation list */}
          <Card
            className={`overflow-hidden p-2 ${selected ? "hidden lg:block" : ""}`}
          >
            <p className="px-2 pb-2 pt-1 text-[12px] font-bold text-gray-500">
              {conversations.length} conversation
              {conversations.length === 1 ? "" : "s"}
              {unreadTotal > 0 ? ` · ${unreadTotal} unread` : ""}
            </p>
            <div className="max-h-[70vh] space-y-1 overflow-y-auto">
              {conversations.map((conv) => {
                const active = conv.id === selectedId;
                const unread = conv.seller_unread_count > 0;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => void openConversation(conv)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${
                      active ? "bg-orange-50" : "hover:bg-gray-50"
                    }`}
                  >
                    {conv.product_image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={conv.product_image}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]">
                        <MessageCircle size={20} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-extrabold text-gray-900">
                          {conv.customer_name}
                        </span>
                        {unread && (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#F85606] px-1 text-[10px] font-extrabold text-white">
                            {conv.seller_unread_count}
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[12px] text-gray-500">
                        {conv.product_title || "General question"}
                      </span>
                      <span
                        className={`block truncate text-[12px] ${
                          unread ? "font-bold text-gray-900" : "text-gray-500"
                        }`}
                      >
                        {conv.last_sender_role === "seller" ? "You: " : ""}
                        {conv.last_message_preview}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] text-gray-400">
                      {timeAgo(minutesSince(conv.last_message_at))}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Thread */}
          {selected ? (
            <Card className="flex max-h-[78vh] flex-col overflow-hidden">
              <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="-ml-1 rounded-full p-1 text-gray-600 lg:hidden"
                  aria-label="Back to conversations"
                >
                  <ChevronLeft size={20} />
                </button>
                {selected.product_image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selected.product_image}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-extrabold text-gray-900">
                    {selected.customer_name}
                    <span className="ml-2 text-[12px] font-semibold text-gray-500">
                      {selected.customer_phone}
                    </span>
                  </p>
                  {selected.product_title &&
                    (selected.product_slug && storeSlug ? (
                      <a
                        href={`/${storeSlug}/${selected.product_slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-[12px] font-semibold hover:underline"
                        style={{ color: TOKENS.brand }}
                      >
                        {selected.product_title}
                      </a>
                    ) : (
                      <p className="truncate text-[12px] text-gray-500">
                        {selected.product_title}
                      </p>
                    ))}
                </div>
              </div>

              <div
                ref={scrollRef}
                className="flex-1 space-y-2 overflow-y-auto bg-gray-50 px-4 py-3"
              >
                {threadLoading && messages.length === 0 ? (
                  <ChatSkeleton />
                ) : messages.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-gray-500">
                    No messages in this conversation yet.
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${
                        m.sender_role === "seller"
                          ? "justify-end"
                          : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                          m.sender_role === "seller"
                            ? "rounded-br-sm text-white"
                            : "rounded-bl-sm bg-white text-gray-800 shadow-sm"
                        }`}
                        style={
                          m.sender_role === "seller"
                            ? { backgroundColor: TOKENS.brand }
                            : undefined
                        }
                      >
                        {m.sender_role === "customer" && (
                          <p
                            className="mb-0.5 text-[10px] font-bold"
                            style={{ color: TOKENS.teal }}
                          >
                            {selected.customer_name}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap break-words">
                          {m.body}
                        </p>
                        <p
                          className={`mt-1 text-right text-[10px] ${
                            m.sender_role === "seller"
                              ? "text-white/70"
                              : "text-gray-400"
                          }`}
                        >
                          {timeAgo(minutesSince(m.created_at))}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {sendError && (
                <p className="border-t border-red-100 bg-red-50 px-4 py-2 text-[12px] font-semibold text-red-600">
                  {sendError}
                </p>
              )}
              <div className="flex items-end gap-2 border-t border-gray-100 p-3">
                <textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendReply();
                    }
                  }}
                  placeholder="Write a reply…"
                  rows={1}
                  maxLength={2000}
                  className="max-h-[96px] min-h-[44px] flex-1 resize-none rounded-2xl border border-gray-300 px-4 py-2.5 text-[13px] outline-none focus:border-[#F85606]"
                  aria-label="Write a reply"
                />
                <button
                  type="button"
                  onClick={() => void sendReply()}
                  disabled={sending || !reply.trim()}
                  className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40"
                  style={{ backgroundColor: TOKENS.brand }}
                  aria-label="Send reply"
                >
                  <Send size={18} />
                </button>
              </div>
            </Card>
          ) : (
            <Card className="hidden items-center justify-center px-6 py-16 text-center lg:flex">
              <div>
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
                  <MessageCircle size={26} />
                </span>
                <p className="mt-4 text-[15px] font-extrabold text-gray-900">
                  Select a conversation
                </p>
                <p className="mt-1 text-[13px] text-gray-500">
                  Customer messages and your replies will appear here.
                </p>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
