"use client";

/**
 * Love Bazar Seller Dashboard — Support Center
 * Route: app/dashboard/support/page.tsx
 *
 * FAQ accordion with the answers sellers ask most, plus a Submit Ticket
 * form that inserts into `support_tickets` (migration 0007). The table
 * does not exist yet, so until migration 0007 is run the ticket is kept
 * in a session-only list, clearly labelled as saved on this device only.
 * Ticket history reads from the table when it exists.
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
    a: "Open the Shipping & Courier page from the sidebar and add your real courier API credentials there (Steadfast, Pathao, RedX or eCourier). Once connected, you can ship orders and add the real tracking ID you get from the courier.",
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
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vendorId = d.vendor?.id ?? null;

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
      setTickets((prev) => {
        const localOnly = prev.filter((t) => t.localOnly);
        const saved = ((data ?? []) as Array<Record<string, unknown>>).map((t) => ({
          id: String(t.id),
          subject: String(t.subject ?? ""),
          message: String(t.message ?? ""),
          status: (t.status as TicketStatus) ?? "open",
          created_at: String(t.created_at ?? ""),
          localOnly: false,
        }));
        return [...localOnly, ...saved];
      });
    } catch {
      setTableMissing(true);
    }
  }, [vendorId]);

  useEffect(() => {
    void loadTickets();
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
      d.showToast("Ticket sent — our team replies within 24 hours.");
    } catch {
      // Table missing (migration 0007 not run) — keep it on this device only.
      setTableMissing(true);
      setTickets((prev) => [localTicket, ...prev]);
      d.showToast("Ticket saved on this device only — run migration 0007 to send it to support.");
    } finally {
      setSubject("");
      setMessage("");
      setBusy(false);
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
        <span>Our team replies within 24 hours.</span>
      </div>

      {tableMissing && (
        <SetupNote>
          Tickets save permanently once migration 0007 is run in Supabase.
          Until then, tickets you submit are kept on this device only.
        </SetupNote>
      )}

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
                {tickets.map((t) => (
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
                    <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-gray-500">
                      {t.message}
                    </p>
                    <p className="mt-2 text-[11px] font-bold text-gray-400">
                      {formatDate(t.created_at)}
                      {t.localOnly &&
                        " · Saved on this device only — run migration 0007 to send it to support."}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
