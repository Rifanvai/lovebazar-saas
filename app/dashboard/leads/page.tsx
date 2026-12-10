"use client";

/**
 * Love Bazar Seller Dashboard — Incomplete Leads
 * Route: app/dashboard/leads/page.tsx
 *
 * A lead is a visitor who entered their name & phone on the checkout page
 * but did not click "Confirm Order". The vendor recovers them by calling
 * the customer or sharing the WELCOME10 discount offer.
 *
 * HONESTY RULES (Md):
 * - Nothing is "sent" automatically — there is no SMS gateway. Recovering
 *   a lead only marks it contacted and checks that the WELCOME10 code
 *   already exists (coupons are created on the Resellers & Coupons page
 *   only); the vendor sends the code to the customer themselves.
 * - Real data only: when there are no leads, an honest empty state.
 * - Lead tracking saves permanently only after migration 0007 is run in
 *   Supabase; until then leads work on this device (see SetupNote).
 */

import { useEffect, useMemo, useState } from "react";
import { Check, Clock, Copy, Percent, Phone, Search, User, X } from "lucide-react";
import { getDashboardSupabase, maskPhone, useDashboard } from "../_lib/data";
import { formatBdt, timeAgo } from "../_lib/helpers";
import type { LeadRow } from "../_lib/types";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  SetupNote,
  StatCard,
} from "../_lib/ui";

const OFFER_CODE = "WELCOME10";

export default function LeadsPage() {
  const d = useDashboard();
  const [query, setQuery] = useState("");

  const waitingCount = d.uncontactedLeads.length;
  const contactedCount = d.leads.length - waitingCount;

  /* Search by customer name, phone digits, or product title. Phone
   * matching compares digits only, so "1755" matches "01755…". */
  const filteredLeads = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return d.leads;
    const qDigits = q.replace(/\D/g, "");
    return d.leads.filter((lead) => {
      if (lead.customer_name.toLowerCase().includes(q)) return true;
      if (lead.product_title.toLowerCase().includes(q)) return true;
      if (qDigits && lead.customer_phone.replace(/\D/g, "").includes(qDigits)) return true;
      return false;
    });
  }, [d.leads, query]);

  /* Product each lead was about, by lead id (migration 0009
   * `leads.product_id`). The provider's lead rows don't carry it, so
   * this page reads it directly. Missing column (pre-0009) or a
   * failed lookup leaves the map empty and the title lookup below
   * applies. */
  const [leadProductIds, setLeadProductIds] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!d.vendor || !d.tablesReady.leads) return;
    const vendorId = d.vendor.id;
    let cancelled = false;
    void (async () => {
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase
          .from("leads")
          .select("id, product_id")
          .eq("vendor_id", vendorId);
        if (error) throw error;
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const row of (data ?? []) as Array<Record<string, unknown>>) {
          if (typeof row.product_id === "string" && row.product_id) {
            map[String(row.id)] = row.product_id;
          }
        }
        setLeadProductIds(map);
      } catch {
        /* product_id column missing (pre-0009) — title lookup applies. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [d.vendor, d.tablesReady.leads, d.leads.length]);

  /* Abandoned order value: the product's CURRENT price (offer or
   * regular). Looked up by product_id first — two products sharing a
   * title no longer return the first one's price, and a renamed
   * product still finds its price. Falls back to the title lookup
   * only when the lead has no product_id (older rows) or that product
   * is gone. Null when no product matches — never a guessed number. */
  const priceForLead = (lead: LeadRow): number | null => {
    const productId = leadProductIds[lead.id];
    if (productId) {
      const byId = d.products.find((prod) => prod.id === productId);
      if (byId) return byId.offer_price ?? byId.regular_price;
    }
    const norm = lead.product_title.trim().toLowerCase();
    const byTitle = d.products.find((prod) => prod.title.trim().toLowerCase() === norm);
    return byTitle ? (byTitle.offer_price ?? byTitle.regular_price) : null;
  };

  return (
    <div className="space-y-4 px-3 sm:px-0">
      <PageHeader
        title="Incomplete Leads"
        subtitle="Visitors who started checkout but didn't finish. Call them or share the WELCOME10 offer to turn them into confirmed orders."
      />

      {!d.tablesReady.leads && (
        <SetupNote>
          Lead tracking saves permanently once migration 0007 is run in
          Supabase — until then leads work on this device.
        </SetupNote>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard
          icon={<Clock size={16} />}
          iconBg="#FFF7ED"
          iconColor="#D97706"
          label="Waiting to recover"
          value={waitingCount}
          sub="Leads not contacted yet"
        />
        <StatCard
          icon={<Check size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Offer ready"
          value={contactedCount}
          sub="Leads marked as contacted"
        />
      </div>

      {/* Discount offer card — the code the vendor sends to the customer */}
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-r from-[#F85606] via-[#F51957] to-[#7C3AED] px-4 py-4 text-white sm:px-5">
          <p className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
              <Percent size={16} />
            </span>
            Recovery Offer — 10% OFF
          </p>
          <p className="mt-1.5 max-w-[560px] text-[12.5px] leading-relaxed text-white/90">
            When you recover a lead, this 10% off code is created (if it
            doesn&apos;t exist yet) and the lead is marked contacted. Love
            Bazar does not send messages automatically — copy the code and
            send it to the customer yourself.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="rounded-xl border border-dashed border-white/60 bg-white/10 px-4 py-2 font-mono text-[15px] font-extrabold tracking-[0.15em]">
              {OFFER_CODE}
            </span>
            <button
              type="button"
              onClick={() =>
                void d.handleCopy(
                  "welcome10",
                  OFFER_CODE,
                  "Offer code WELCOME10 copied — send it to the customer."
                )
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-bold text-[#F51957] shadow-sm transition hover:bg-gray-100 active:scale-[0.98]"
            >
              {d.copiedKey === "welcome10" ? (
                <>
                  <Check size={15} /> Copied!
                </>
              ) : (
                <>
                  <Copy size={15} /> Copy Code
                </>
              )}
            </button>
          </div>
        </div>
      </Card>

      {/* Search — by customer name, phone digits, or product title */}
      {d.leads.length > 0 && (
        <div className="relative">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search leads — name, phone, or product…"
            aria-label="Search leads by name, phone, or product"
            className="w-full rounded-full border border-gray-200 bg-white py-2.5 pl-10 pr-10 text-[13px] font-medium text-gray-900 outline-none placeholder:text-gray-400 focus:border-[#F85606]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {/* Leads list */}
      {d.leads.length === 0 ? (
        <EmptyState
          icon={<Clock size={28} />}
          title="No incomplete leads yet"
          body="No incomplete leads yet — leads appear when a customer starts checkout but doesn't finish."
        />
      ) : filteredLeads.length === 0 ? (
        <EmptyState
          icon={<Search size={28} />}
          title="No leads match your search"
          body={`No leads match "${query.trim()}" — try a different name, phone number, or product.`}
          action={
            <BtnOutline onClick={() => setQuery("")}>
              <X size={15} /> Clear search
            </BtnOutline>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredLeads.map((lead) => (
            <Card key={lead.id} className="p-4 transition hover:shadow-md sm:p-5">
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lead.product_img}
                  alt={lead.product_title}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-extrabold text-gray-900">
                    {lead.product_title}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-gray-500">
                    <span className="inline-flex items-center gap-1 font-semibold text-gray-700">
                      <User size={13} className="text-gray-400" />
                      {lead.customer_name}
                    </span>
                    <span aria-hidden="true" className="text-gray-300">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Phone size={13} className="text-gray-400" />
                      {maskPhone(lead.customer_phone)}
                    </span>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-gray-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} /> {timeAgo(lead.minutes_ago)}
                    </span>
                    {lead.contacted ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-[#008B74]">
                        <Check size={11} /> Offer ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">
                        Waiting to recover
                      </span>
                    )}
                  </p>
                  <p className="mt-1.5 text-[12.5px] font-bold text-gray-700">
                    Order value:{" "}
                    {(() => {
                      const value = priceForLead(lead);
                      return value !== null ? (
                        <>
                          {formatBdt(value)}{" "}
                          <span className="font-medium text-gray-400">(current price)</span>
                        </>
                      ) : (
                        <span className="font-medium text-gray-400">—</span>
                      );
                    })()}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <BtnPrimary
                  type="button"
                  disabled={lead.contacted}
                  onClick={() => void d.recoverLead(lead)}
                  className="w-full"
                >
                  {lead.contacted ? (
                    <>
                      <Check size={15} /> Offer Ready
                    </>
                  ) : (
                    "Recover Lead"
                  )}
                </BtnPrimary>
                <a
                  href={`tel:${lead.customer_phone.replace(/\D/g, "")}`}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 py-2.5 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                >
                  <Phone size={15} /> Call Customer
                </a>
              </div>
              {lead.contacted ? (
                <p className="mt-2.5 text-[12px] leading-relaxed text-gray-500">
                  Offer code {OFFER_CODE} is ready — copy it above and send
                  it to {lead.customer_name} yourself.
                </p>
              ) : (
                <p className="mt-2.5 text-[12px] leading-relaxed text-gray-500">
                  Recovering checks that the {OFFER_CODE} coupon (10% off)
                  exists and marks this lead contacted. If you have not made
                  the coupon yet, create it on the Resellers &amp; Coupons
                  page first. It does not message the customer — you share
                  the code with them yourself.
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
