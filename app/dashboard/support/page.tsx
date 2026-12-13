"use client";

/**
 * Love Bazar Seller Dashboard — Support Center
 * Route: app/dashboard/support/page.tsx
 *
 * FAQ accordion with the answers sellers ask most, plus a Submit Ticket
 * form that inserts into `support_tickets`. Tickets that fail to send are
 * kept in a session-only list, clearly labelled as not sent and lost when
 * the vendor leaves the page. Ticket history reads from the table, and
 * each ticket shows its reply thread from `ticket_replies`
 * (migration 0008) — admin replies labelled "Support", vendor messages
 * labelled "You" — with a reply box on open/answered tickets.
 *
 * No support email or phone number is invented — support happens here,
 * through tickets.
 */

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Clock, LifeBuoy, Send } from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnPrimary,
  Card,
  EmptyState,
  Field,
  PageHeader,
  SetupNote,
  inputCls,
} from "../_lib/ui";
import { formatDate } from "../_lib/helpers";
import { cn } from "../../../lib/utils/cn";
import AdminChat from "../_lib/admin-chat";

type TicketStatus = "open" | "answered" | "closed";

type TicketRow = {
  id: string;
  subject: string;
  message: string;
  status: TicketStatus;
  created_at: string;
  /** True when the ticket only exists in this browser session. */
  localOnly: boolean;
};

/** One row of ticket_replies (migration 0008). */
type ReplyRow = {
  id: string;
  author_role: "admin" | "vendor";
  body: string;
  created_at: string;
};

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: "How do credits work?",
    a: "1 Credit = ৳5. Unlocking one order costs 1 Credit. You get 25 free credits (৳125 value) when you sign up — that's 25 free order unlocks. Listings, products, variants, coupons and landing pages are all free. There is 0% sales commission.",
  },
  {
    q: "How long does recharge approval take?",
    a: "After you send your bKash or Nagad payment and submit the Transaction ID, an admin approves it within a few hours. Your credits appear in your wallet as soon as it is approved.",
  },
  {
    q: "How do I connect a courier?",
    a: "Open the Shipping & Courier page from the sidebar and save your real courier credentials there (Steadfast, Pathao, RedX or eCourier). Shipping is manual — you create each parcel in the courier's own app, then paste the tracking ID you get from the courier here.",
  },
  {
    q: "How do customers find my store?",
    a: "Share your store link and QR code — both are in your dashboard header and on the Store Links page. Post the link on your Facebook page and ads; every visitor who opens it lands directly on your store.",
  },
  {
    q: "What is the commission?",
    a: "0%. Love Bazar takes no commission on your sales. You only pay 1 Credit (৳5) when you choose to unlock an order.",
  },
  {
    q: "How do I change my password?",
    a: "Go to the Settings page, open the Account & Security section, and set a new password there. You will stay signed in on this device after changing it.",
  },
  {
    q: "What if a customer returns a product?",
    a: "Mark the order as Returned from the Orders page and arrange the return with the customer directly. Returned orders are not charged again — the unlock credit was already used when you unlocked the order.",
  },
];

const TICKET_STATUS_STYLE: Record<TicketStatus, { bg: string; fg: string; label: string }> = {
  open: { bg: "#EFF6FF", fg: "#2563EB", label: "Open" },
  answered: { bg: "#E6F7F3", fg: "#008B74", label: "Answered" },
  closed: { bg: "#F3F4F6", fg: "#6B7280", label: "Closed" },
};

function TicketStatusPill({ status }: { status: TicketStatus }) {
  const s = TICKET_STATUS_STYLE[status] ?? TICKET_STATUS_STYLE.open;
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {s.label}
    </span>
  );
}

export default function SupportPage() {
  const d = useDashboard();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [tableMissing, setTableMissing] = useState(false);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  /** Replies keyed by ticket id, oldest first. */
  const [replies, setReplies] = useState<Record<string, ReplyRow[]>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusy, setReplyBusy] = useState<Record<string, boolean>>({});
  const [replyErrors, setReplyErrors] = useState<Record<string, string | null>>({});
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vendorId = d.vendor?.id ?? null;

  const loadReplies = useCallback(async (ticketIds: string[]) => {
    if (ticketIds.length === 0) return;
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("ticket_replies")
        .select("id, ticket_id, author_role, body, created_at")
        .in("ticket_id", ticketIds)
        .order("created_at", { ascending: true });
      if (error || !data) return; // Replies unavailable — tickets still show.
      const grouped: Record<string, ReplyRow[]> = {};
      (data as Array<Record<string, unknown>>).forEach((r) => {
        const tid = String(r.ticket_id ?? "");
        if (!tid) return;
        (grouped[tid] ??= []).push({
          id: String(r.id),
          author_role: r.author_role === "admin" ? "admin" : "vendor",
          body: String(r.body ?? ""),
          created_at: String(r.created_at ?? ""),
        });
      });
      setReplies(grouped);
    } catch {
      // Replies unavailable — tickets still show.
    }
  }, []);

  const loadTickets = useCallback(async () => {
    if (!vendorId) return;
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("support_tickets")
        .select("*")
        .eq("vendor_id", vendorId)
        .order("created_at", { ascending: false });
      if (error) {
        setTableMissing(true);
        return;
      }
      setTableMissing(false);
      const saved = ((data ?? []) as Array<Record<string, unknown>>).map((t) => ({
        id: String(t.id),
        subject: String(t.subject ?? ""),
        message: String(t.message ?? ""),
        status: (t.status as TicketStatus) ?? "open",
        created_at: String(t.created_at ?? ""),
        localOnly: false,
      }));
      setTickets((prev) => {
        const localOnly = prev.filter((t) => t.localOnly);
        return [...localOnly, ...saved];
      });
      void loadReplies(saved.map((t) => t.id));
    } catch {
      setTableMissing(true);
    }
  }, [vendorId, loadReplies]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  // An admin reply or status change is not visible without a refresh
  // otherwise — refetch when the page regains focus too.
  useEffect(() => {
    const onFocus = () => void loadTickets();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadTickets]);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 3) {
      setError("Please write a short subject for your ticket.");
      return;
    }
    if (cleanMessage.length < 10) {
      setError("Please describe the problem in a little more detail (at least 10 characters).");
      return;
    }
    if (!vendorId) {
      setError("Your store is still loading — please try again in a moment.");
      return;
    }
    setBusy(true);
    const localTicket: TicketRow = {
      id: `local-${Date.now()}`,
      subject: cleanSubject,
      message: cleanMessage,
      status: "open",
      created_at: new Date().toISOString(),
      localOnly: true,
    };
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("support_tickets")
        .insert({
          vendor_id: vendorId,
          subject: cleanSubject,
          message: cleanMessage,
          status: "open",
        })
        .select("id, created_at")
        .single();
      if (error) throw error;
      setTableMissing(false);
      setTickets((prev) => [
        {
          ...localTicket,
          id: String((data as { id?: unknown } | null)?.id ?? localTicket.id),
          created_at: String((data as { created_at?: unknown } | null)?.created_at ?? localTicket.created_at),
          localOnly: false,
        },
        ...prev,
      ]);
      d.showToast("Ticket sent — we aim to reply within 24 hours.");
    } catch (err) {
      // Ticket could not be sent — keep it in this browser session only,
      // labelled honestly, and show the real error.
      setTableMissing(true);
      setTickets((prev) => [localTicket, ...prev]);
      const msg = err instanceof Error ? err.message : "Could not send the ticket.";
      setError(msg);
      d.showToast("Ticket not sent — saved in this browser session only. It will be lost if you leave this page.");
    } finally {
      setSubject("");
      setMessage("");
      setBusy(false);
    }
  };

  const submitReply = async (ticketId: string) => {
    const body = (replyDrafts[ticketId] ?? "").trim();
    if (body.length < 2) {
      setReplyErrors((prev) => ({ ...prev, [ticketId]: "Write a short reply first." }));
      return;
    }
    if (!vendorId) {
      setReplyErrors((prev) => ({ ...prev, [ticketId]: "Your store is still loading — please try again in a moment." }));
      return;
    }
    setReplyErrors((prev) => ({ ...prev, [ticketId]: null }));
    setReplyBusy((prev) => ({ ...prev, [ticketId]: true }));
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase
        .from("ticket_replies")
        .insert({
          ticket_id: ticketId,
          vendor_id: vendorId,
          author_role: "vendor",
          body,
        })
        .select("id, created_at")
        .single();
      if (error) throw error;
      const row = data as { id?: unknown; created_at?: unknown } | null;
      setReplies((prev) => ({
        ...prev,
        [ticketId]: [
          ...(prev[ticketId] ?? []),
          {
            id: String(row?.id ?? `local-reply-${Date.now()}`),
            author_role: "vendor",
            body,
            created_at: String(row?.created_at ?? new Date().toISOString()),
          },
        ],
      }));
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      /* Re-open the ticket so it surfaces in the admin queue as
       * needing attention — an 'answered' ticket with a vendor
       * follow-up would otherwise sit there looking resolved. The
       * reply above is already saved; if this status update fails,
       * say so honestly instead of pretending it re-opened. */
      const { error: statusError } = await supabase
        .from("support_tickets")
        .update({ status: "open" })
        .eq("id", ticketId)
        .eq("vendor_id", vendorId);
      if (statusError) {
        setReplyErrors((prev) => ({
          ...prev,
          [ticketId]: `Reply saved, but the ticket could not be re-opened: ${statusError.message}`,
        }));
      } else {
        setTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, status: "open" } : t))
        );
        // Refetch so an admin reply/status change made meanwhile shows too.
        void loadTickets();
      }
      d.showToast("Reply sent.");
    } catch (err) {
      setReplyErrors((prev) => ({
        ...prev,
        [ticketId]: err instanceof Error ? err.message : "Could not send your reply.",
      }));
    } finally {
      setReplyBusy((prev) => ({ ...prev, [ticketId]: false }));
    }
  };

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Support Center"
        subtitle="Answers to the questions sellers ask most — and a way to reach our team when you need help."
      />

      <div className="flex items-start gap-2.5 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-[12.5px] leading-relaxed text-blue-800">
        <Clock size={16} className="mt-0.5 shrink-0" />
        <span>We aim to reply within 24 hours.</span>
      </div>

      {tableMissing && (
        <SetupNote>
          Tickets could not be loaded from the server — new tickets are kept
          in this browser session only and will be lost if you leave this
          page.
        </SetupNote>
      )}

      <AdminChat />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {/* FAQ */}
        <Card className="p-4 sm:p-5">
          <p className="text-[15px] font-extrabold text-gray-900">Frequently asked questions</p>
          <div className="mt-3 divide-y divide-gray-100">
            {FAQS.map((faq, i) => {
              const open = openFaq === i;
              return (
                <div key={faq.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : i)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-left"
                  >
                    <span className="text-[13.5px] font-bold leading-snug text-gray-800">
                      {faq.q}
                    </span>
                    <ChevronDown
                      size={17}
                      className={cn(
                        "shrink-0 text-gray-400 transition-transform",
                        open && "rotate-180 text-[#F85606]"
                      )}
                    />
                  </button>
                  {open && (
                    <p className="pb-4 pr-6 text-[13px] leading-relaxed text-gray-500">
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* Submit ticket + history */}
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <p className="text-[15px] font-extrabold text-gray-900">Submit a ticket</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
              Couldn&apos;t find your answer? Tell us what&apos;s wrong and we
              will get back to you.
            </p>
            <form onSubmit={submitTicket} className="mt-4 space-y-3">
              <Field label="Subject">
                <input
                  className={inputCls}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Recharge not approved yet"
                  maxLength={120}
                />
              </Field>
              <Field label="Message">
                <textarea
                  className={cn(inputCls, "h-auto min-h-[110px] resize-y py-3 leading-relaxed")}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe the problem — what happened, and what you expected to happen."
                  maxLength={2000}
                />
              </Field>
              {error && <p className="text-[12px] font-bold text-red-600">{error}</p>}
              <BtnPrimary type="submit" disabled={busy} className="w-full sm:w-auto">
                <Send size={15} /> {busy ? "Sending…" : "Send Ticket"}
              </BtnPrimary>
            </form>
          </Card>

          <Card className="p-4 sm:p-5">
            <p className="text-[15px] font-extrabold text-gray-900">Ticket history</p>
            {tickets.length === 0 ? (
              <div className="py-6 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
                  <LifeBuoy size={24} />
                </span>
                <p className="mt-3 text-[13.5px] font-extrabold text-gray-900">
                  No tickets yet
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
                  Your submitted tickets will appear here with their status.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {tickets.map((t) => {
                  const thread = replies[t.id] ?? [];
                  const canReply = !t.localOnly && (t.status === "open" || t.status === "answered");
                  return (
                  <div
                    key={t.id}
                    className="rounded-xl border border-gray-100 bg-gray-50/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[13.5px] font-bold leading-snug text-gray-800">
                        {t.subject}
                      </p>
                      <TicketStatusPill status={t.status} />
                    </div>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-gray-500">
                      <span className="font-bold text-gray-700">You · </span>
                      {t.message}
                    </p>
                    {thread.length > 0 && (
                      <div className="mt-2.5 space-y-2 border-t border-gray-200/70 pt-2.5">
                        {thread.map((r) => (
                          <div
                            key={r.id}
                            className={cn(
                              "rounded-lg px-3 py-2 text-[12.5px] leading-relaxed",
                              r.author_role === "admin"
                                ? "bg-blue-50 text-blue-900"
                                : "bg-white text-gray-600 ring-1 ring-gray-100"
                            )}
                          >
                            <p className="text-[11px] font-extrabold">
                              {r.author_role === "admin" ? "Support" : "You"}
                              <span className="ml-1.5 font-semibold text-gray-400">
                                {formatDate(r.created_at)}
                              </span>
                            </p>
                            <p className="mt-0.5">{r.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {canReply && (
                      <div className="mt-2.5 border-t border-gray-200/70 pt-2.5">
                        <textarea
                          className={cn(inputCls, "h-auto min-h-[64px] resize-y py-2.5 text-[12.5px] leading-relaxed")}
                          value={replyDrafts[t.id] ?? ""}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          placeholder="Write a follow-up reply…"
                          maxLength={2000}
                        />
                        {replyErrors[t.id] && (
                          <p className="mt-1.5 text-[12px] font-bold text-red-600">
                            {replyErrors[t.id]}
                          </p>
                        )}
                        <button
                          type="button"
                          disabled={replyBusy[t.id]}
                          onClick={() => void submitReply(t.id)}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#0A1B3D] px-3.5 py-2 text-[12px] font-bold text-white transition hover:bg-[#12295A] active:scale-[0.98] disabled:opacity-60"
                        >
                          <Send size={13} /> {replyBusy[t.id] ? "Sending…" : "Send Reply"}
                        </button>
                      </div>
                    )}
                    <p className="mt-2 text-[11px] font-bold text-gray-400">
                      {formatDate(t.created_at)}
                      {t.localOnly &&
                        " · Not sent — saved in this browser session only, it will be lost if you leave this page."}
                    </p>
                  </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
