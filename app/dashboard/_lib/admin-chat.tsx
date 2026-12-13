"use client";
/** Admin–Seller chat (Md, 2026-12-13): Messenger-like empty chat box.
 * Reuses support_tickets (one "Admin Chat" ticket per seller) +
 * ticket_replies. Admin replies from /admin Seller Chat section. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { getDashboardSupabase, useDashboard } from "./data";
import { Card } from "./ui";
import { formatDate } from "./helpers";

type Msg = { id: string; role: "admin" | "vendor"; body: string; at: string };
const SUBJECT = "Admin Chat";

export default function AdminChat() {
  const d = useDashboard();
  const vendorId = d.vendor?.id ?? null;
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!vendorId) return;
    try {
      const sb = getDashboardSupabase();
      const { data: tickets } = await sb.from("support_tickets")
        .select("id, message, created_at").eq("vendor_id", vendorId)
        .eq("subject", SUBJECT).order("created_at", { ascending: true }).limit(1);
      const t = tickets?.[0];
      if (!t) { setTicketId(null); setMsgs([]); return; }
      setTicketId(String(t.id));
      const first: Msg = { id: "first", role: "vendor", body: String(t.message ?? ""), at: String(t.created_at ?? "") };
      const { data: replies } = await sb.from("ticket_replies")
        .select("id, author_role, body, created_at").eq("ticket_id", t.id)
        .order("created_at", { ascending: true });
      setMsgs([first, ...((replies ?? []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id), role: r.author_role === "admin" ? "admin" as const : "vendor" as const,
        body: String(r.body ?? ""), at: String(r.created_at ?? ""),
      }))]);
    } catch { /* chat unavailable — box stays empty, send will surface error */ }
  }, [vendorId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    const id = window.setInterval(() => void load(), 30000);
    return () => { window.removeEventListener("focus", onFocus); window.clearInterval(id); };
  }, [load]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length]);

  async function send() {
    const body = draft.trim();
    if (!body || busy) return;
    if (!vendorId) { setError("Your store is still loading — try again in a moment."); return; }
    setBusy(true); setError(null);
    try {
      const sb = getDashboardSupabase();
      if (!ticketId) {
        const { data, error } = await sb.from("support_tickets")
          .insert({ vendor_id: vendorId, subject: SUBJECT, message: body, status: "open" })
          .select("id, created_at").single();
        if (error) throw error;
        setTicketId(String(data.id));
        setMsgs([{ id: String(data.id), role: "vendor", body, at: String(data.created_at ?? new Date().toISOString()) }]);
      } else {
        const { data, error } = await sb.from("ticket_replies")
          .insert({ ticket_id: ticketId, vendor_id: vendorId, author_role: "vendor", body })
          .select("id, created_at").single();
        if (error) throw error;
        setMsgs((m) => [...m, { id: String(data.id), role: "vendor", body, at: String(data.created_at ?? new Date().toISOString()) }]);
        await sb.from("support_tickets").update({ status: "open" }).eq("id", ticketId).eq("vendor_id", vendorId);
      }
      setDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F85606] text-[13px] font-extrabold text-white">LB</span>
        <div>
          <p className="text-[14px] font-extrabold text-gray-900">Love Bazar Admin</p>
          <p className="text-[11.5px] text-gray-500">Chat with us — we reply here</p>
        </div>
      </div>
      <div className="h-[320px] space-y-2 overflow-y-auto bg-white px-4 py-3">
        {msgs.length === 0 && (
          <p className="pt-16 text-center text-[12.5px] text-gray-400">No messages yet. Write below to start chatting.</p>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={`flex ${m.role === "vendor" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed ${m.role === "vendor" ? "bg-[#0084FF] text-white" : "bg-gray-100 text-gray-800"}`}>
              <p className="whitespace-pre-wrap">{m.body}</p>
              <p className={`mt-0.5 text-[10px] ${m.role === "vendor" ? "text-blue-100" : "text-gray-400"}`}>{formatDate(m.at)}</p>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      {error && <p className="px-4 pb-1 text-[12px] font-bold text-red-600">{error}</p>}
      <div className="flex items-center gap-2 border-t border-gray-100 px-3 py-2.5">
        <input value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
          placeholder="Type a message…" maxLength={2000}
          className="h-11 flex-1 rounded-full bg-gray-100 px-4 text-[13.5px] outline-none" />
        <button type="button" disabled={busy || !draft.trim()} onClick={() => void send()}
          aria-label="Send message"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0084FF] text-white disabled:opacity-50">
          <Send size={17} />
        </button>
      </div>
    </Card>
  );
}
