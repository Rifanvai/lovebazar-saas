"use client";
import { ChatSkeleton, ListSkeleton } from "@/components/skeleton";

/**
 * Love Bazar — customer chat panels (pre-order seller messaging).
 *
 * ProductChatPanel: opened from the product-page Chat button. First
 * visit asks name + mobile + first message (no account); returning
 * customers (token in localStorage) go straight to the thread and
 * see seller replies. CustomerInboxPanel: homepage Messages — the
 * customer's saved conversations on this device.
 *
 * Recovery honesty: chats are saved on this device/browser only.
 * There is no phone-number-only recovery (anyone who knows a number
 * could otherwise read the threads) — the empty-state copy says so.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, MessageCircle, Send, X } from "lucide-react";
import {
  cleanChatBody,
  cleanCustomerName,
  normalizeBdPhone,
  type ChatConversationSummary,
  type ChatMessage,
} from "@/lib/chat-core";
import {
  fetchThread,
  findSavedChat,
  listMyChats,
  loadIdentity,
  loadSavedChats,
  saveChat,
  saveIdentity,
  sendChatMessage,
  startChat,
  type SavedChat,
} from "@/lib/customer-chat";

const ORANGE = "#F85606";

export type ChatContext = {
  storeSlug: string;
  storeName: string;
  productId: string | null;
  productTitle: string;
  productSlug: string | null;
  productImage: string | null;
};

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return sameDay
    ? time
    : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

function Sheet({
  title,
  subtitle,
  onClose,
  onBack,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="flex h-[78dvh] max-h-[720px] w-[min(480px,100%)] flex-col rounded-t-2xl bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="-ml-1 rounded-full p-1 text-gray-600"
              aria-label="Back to messages"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-extrabold text-gray-900">
              {title}
            </p>
            {subtitle && (
              <p className="truncate text-[12px] text-gray-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-gray-500"
            aria-label="Close chat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ThreadView({
  token,
  storeName,
  productTitle,
  productImage,
}: {
  token: string;
  storeName: string;
  productTitle: string;
  productImage: string | null;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetchThread(token);
    if (res.ok) {
      setMessages(res.data.messages);
      setError("");
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 15000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, loading]);

  const send = async () => {
    const body = cleanChatBody(input);
    if (!body || sending) return;
    setSending(true);
    setError("");
    const res = await sendChatMessage(token, body);
    setSending(false);
    if (res.ok) {
      setMessages((m) => [...m, res.data.message]);
      setInput("");
    } else {
      setError(res.error);
    }
  };

  return (
    <>
      {(productTitle || productImage) && (
        <div className="flex items-center gap-3 border-b border-gray-100 bg-orange-50/60 px-4 py-2.5">
          {productImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={productImage}
              alt=""
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-gray-400">
              <MessageCircle className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-gray-900">
              {productTitle || storeName}
            </p>
            <p className="truncate text-[11px] text-gray-500">
              Chat with {storeName}
            </p>
          </div>
        </div>
      )}
      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto bg-gray-50 px-4 py-3">
        {loading ? (
          <ChatSkeleton />
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-gray-500">
            No messages yet. Say hello to the seller.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.sender_role === "customer" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                  m.sender_role === "customer"
                    ? "rounded-br-sm text-white"
                    : "rounded-bl-sm bg-white text-gray-800 shadow-sm"
                }`}
                style={
                  m.sender_role === "customer"
                    ? { backgroundColor: ORANGE }
                    : undefined
                }
              >
                {m.sender_role === "seller" && (
                  <p
                    className="mb-0.5 text-[10px] font-bold"
                    style={{ color: "#008B74" }}
                  >
                    {storeName}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p
                  className={`mt-1 text-right text-[10px] ${
                    m.sender_role === "customer" ? "text-white/70" : "text-gray-400"
                  }`}
                >
                  {timeLabel(m.created_at)}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
      {error && (
        <p className="border-t border-red-100 bg-red-50 px-4 py-2 text-[12px] font-semibold text-red-600">
          {error}
        </p>
      )}
      <div
        className="flex items-end gap-2 border-t border-gray-100 p-3"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="Type your message…"
          rows={1}
          maxLength={2000}
          className="max-h-[96px] min-h-[44px] flex-1 resize-none rounded-2xl border border-gray-300 px-4 py-2.5 text-[13px] outline-none focus:border-[#F85606]"
          aria-label="Type your message"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || !input.trim()}
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40"
          style={{ backgroundColor: ORANGE }}
          aria-label="Send message"
        >
          <Send className="h-5 w-5" />
        </button>
      </div>
    </>
  );
}

export function ProductChatPanel({
  context,
  onClose,
}: {
  context: ChatContext;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState<SavedChat | null>(null);
  const [checked, setChecked] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setSaved(findSavedChat(context.storeSlug, context.productId));
    const identity = loadIdentity();
    setName(identity.name);
    setPhone(identity.phone);
    setChecked(true);
  }, [context.storeSlug, context.productId]);

  const start = async () => {
    const cleanName = cleanCustomerName(name);
    const cleanPhone = normalizeBdPhone(phone);
    const cleanMessage = cleanChatBody(message);
    if (!cleanName) return setError("Please enter your name.");
    if (!cleanPhone) return setError("Please enter a valid mobile number.");
    if (!cleanMessage) return setError("Please write a message.");
    setSending(true);
    setError("");
    const res = await startChat({
      name: cleanName,
      phone: cleanPhone,
      storeSlug: context.storeSlug,
      productId: context.productId,
      message: cleanMessage,
    });
    setSending(false);
    if (!res.ok) return setError(res.error);
    const chat: SavedChat = {
      token: res.data.token,
      conversationId: res.data.conversation.id,
      storeSlug: context.storeSlug,
      storeName: res.data.conversation.store_name || context.storeName,
      productId: context.productId,
      productTitle: res.data.conversation.product_title || context.productTitle,
      productSlug: res.data.conversation.product_slug,
      productImage: res.data.conversation.product_image ?? context.productImage,
      savedAt: new Date().toISOString(),
    };
    saveChat(chat);
    saveIdentity(cleanName, cleanPhone);
    setSaved(chat);
  };

  return (
    <Sheet
      title={`Chat with ${context.storeName}`}
      subtitle="The seller will reply here"
      onClose={onClose}
    >
      {!checked ? (
        <div className="px-4 py-6"><ListSkeleton rows={3} /></div>
      ) : saved ? (
        <ThreadView
          token={saved.token}
          storeName={saved.storeName || context.storeName}
          productTitle={saved.productTitle || context.productTitle}
          productImage={saved.productImage ?? context.productImage}
        />
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {(context.productTitle || context.productImage) && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl bg-orange-50/60 px-3 py-2.5">
              {context.productImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={context.productImage}
                  alt=""
                  className="h-11 w-11 shrink-0 rounded-lg object-cover"
                />
              )}
              <p className="min-w-0 text-[13px] font-bold leading-snug text-gray-900">
                {context.productTitle}
              </p>
            </div>
          )}
          <p className="text-[13px] leading-relaxed text-gray-600">
            {context.productTitle
              ? "Ask the seller anything about this product. No account needed — just your name and mobile number."
              : "Ask the seller anything about this store. No account needed — just your name and mobile number."}
          </p>
          <label className="mt-4 block text-[12px] font-bold text-gray-700">
            Your name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rahim Uddin"
              maxLength={80}
              className="mt-1.5 h-[46px] w-full rounded-xl border border-gray-300 px-3.5 text-[14px] font-normal outline-none focus:border-[#F85606]"
            />
          </label>
          <label className="mt-3 block text-[12px] font-bold text-gray-700">
            Mobile number
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              inputMode="tel"
              autoComplete="tel"
              className="mt-1.5 h-[46px] w-full rounded-xl border border-gray-300 px-3.5 text-[14px] font-normal outline-none focus:border-[#F85606]"
            />
          </label>
          <label className="mt-3 block text-[12px] font-bold text-gray-700">
            Message
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                context.productTitle
                  ? "Assalamu Alaikum, is this product available?"
                  : "Assalamu Alaikum, I have a question about your store."
              }
              rows={3}
              maxLength={2000}
              className="mt-1.5 w-full resize-none rounded-xl border border-gray-300 px-3.5 py-3 text-[14px] font-normal outline-none focus:border-[#F85606]"
            />
          </label>
          {error && (
            <p className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-600">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={() => void start()}
            disabled={sending}
            className="mt-4 h-[48px] w-full rounded-full text-[14px] font-bold text-white disabled:opacity-50"
            style={{ backgroundColor: ORANGE }}
          >
            {sending ? "Sending…" : "Send message"}
          </button>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-gray-400">
            Your chat is saved on this device so you can see the seller&apos;s
            reply here.
          </p>
        </div>
      )}
    </Sheet>
  );
}

export function CustomerInboxPanel({ onClose }: { onClose: () => void }) {
  const [saved, setSaved] = useState<SavedChat[]>([]);
  const [summaries, setSummaries] = useState<
    Record<string, ChatConversationSummary>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openChat, setOpenChat] = useState<SavedChat | null>(null);

  const load = useCallback(async () => {
    const chats = loadSavedChats();
    setSaved(chats);
    if (chats.length === 0) {
      setLoading(false);
      return;
    }
    const res = await listMyChats(chats.map((c) => c.token));
    if (res.ok) {
      const map: Record<string, ChatConversationSummary> = {};
      for (const s of res.data.conversations) map[s.id] = s;
      setSummaries(map);
      setError("");
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (openChat) {
    const summary = summaries[openChat.conversationId];
    return (
      <Sheet
        title={`Chat with ${summary?.store_name || openChat.storeName}`}
        subtitle="The seller will reply here"
        onClose={onClose}
        onBack={() => {
          setOpenChat(null);
          void load();
        }}
      >
        <ThreadView
          token={openChat.token}
          storeName={summary?.store_name || openChat.storeName}
          productTitle={summary?.product_title || openChat.productTitle}
          productImage={summary?.product_image ?? openChat.productImage}
        />
      </Sheet>
    );
  }

  const ordered = [...saved].sort((a, b) => {
    const at = summaries[a.conversationId]?.last_message_at ?? a.savedAt;
    const bt = summaries[b.conversationId]?.last_message_at ?? b.savedAt;
    return bt.localeCompare(at);
  });

  return (
    <Sheet title="Messages" subtitle="Your chats with sellers" onClose={onClose}>
      <div className="flex-1 overflow-y-auto bg-gray-50 px-4 py-3">
        {loading ? (
          <ChatSkeleton />
        ) : ordered.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-12 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
              <MessageCircle className="h-7 w-7" />
            </span>
            <p className="mt-4 text-[15px] font-extrabold text-gray-900">
              No messages yet
            </p>
            <p className="mt-1.5 max-w-[320px] text-[13px] leading-relaxed text-gray-500">
              Open any product and tap Chat to message the seller. Your chats
              are saved on this device, so seller replies will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {error && (
              <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-600">
                {error}
              </p>
            )}
            {ordered.map((chat) => {
              const s = summaries[chat.conversationId];
              const unread = s?.customer_unread_count ?? 0;
              return (
                <button
                  key={chat.conversationId}
                  type="button"
                  onClick={() => setOpenChat(chat)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white px-3.5 py-3 text-left shadow-sm"
                >
                  {(s?.product_image ?? chat.productImage) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={(s?.product_image ?? chat.productImage) as string}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#F85606]">
                      <MessageCircle className="h-6 w-6" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-extrabold text-gray-900">
                        {s?.store_name || chat.storeName}
                      </span>
                      {unread > 0 && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#F85606] px-1 text-[10px] font-extrabold text-white">
                          {unread}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[12px] text-gray-500">
                      {s?.product_title || chat.productTitle}
                    </span>
                    <span
                      className={`block truncate text-[12px] ${
                        unread > 0
                          ? "font-bold text-gray-900"
                          : "text-gray-500"
                      }`}
                    >
                      {s?.last_sender_role === "customer" ? "You: " : ""}
                      {s?.last_message_preview ?? "Tap to open chat"}
                    </span>
                  </span>
                  <span className="shrink-0 text-[10px] text-gray-400">
                    {s ? timeLabel(s.last_message_at) : ""}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Sheet>
  );
}
