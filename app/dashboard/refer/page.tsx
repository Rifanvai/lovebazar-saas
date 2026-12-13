"use client";

/**
 * Love Bazar Seller Dashboard — Refer & Earn
 * Route: app/dashboard/refer/page.tsx
 *
 * Lifetime Referral Credit System (Md, 2026-12-12; migration 0026):
 * every seller shares /signup?ref=<their store slug>. A new seller who
 * joins through that link is linked directly to them for life. Every
 * 2 order UNLOCKS by the referred seller earn the referrer +1 free
 * credit automatically (awarded inside the unlock RPC). Credits only
 * unlock orders — never cash, never withdrawable.
 *
 * History comes from the get_my_referrals() RPC (store name, join
 * date, qualifying unlock count, credits earned). Before migration
 * 0026 runs, the RPC does not exist: the page still shows the link
 * and an honest "not active yet" note — no crash, no fake numbers.
 */

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Coins,
  Copy,
  Gift,
  Share2,
  Unlock,
  Users,
} from "lucide-react";
import { getDashboardSupabase, useDashboard } from "../_lib/data";
import {
  BtnOutline,
  BtnPrimary,
  Card,
  EmptyState,
  PageHeader,
  SetupNote,
  Skeleton,
  StatCard,
} from "../_lib/ui";
import { formatDate } from "../_lib/helpers";
import {
  REFERRAL_CREDIT_REWARD,
  REFERRAL_UNLOCKS_PER_CREDIT,
} from "../../../lib/constants";

type ReferralRow = {
  referred_id: string;
  store_name: string;
  store_slug: string;
  joined_at: string;
  unlock_count: number;
  credits_earned: number;
};

export default function ReferPage() {
  const d = useDashboard();
  const [rows, setRows] = useState<ReferralRow[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [copied, setCopied] = useState(false);

  const slug = d.vendor?.store_slug ?? "";
  const referralLink = slug
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/signup?ref=${slug}`
    : "";

  const load = useCallback(async () => {
    try {
      const supabase = getDashboardSupabase();
      const { data, error } = await supabase.rpc("get_my_referrals");
      if (error) {
        // Migration 0026 not run yet (or RPC unavailable): honest
        // empty state, never invented history.
        setUnavailable(true);
        setRows([]);
        return;
      }
      setUnavailable(false);
      setRows((data ?? []) as ReferralRow[]);
    } catch {
      setUnavailable(true);
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const copyLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — the link stays visible to copy manually */
    }
  };

  const shareLink = async () => {
    if (!referralLink) return;
    const text = `Join Love Bazar and open your free store: ${referralLink}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Love Bazar", text, url: referralLink });
        return;
      }
    } catch {
      /* user cancelled share — fall through to copy */
    }
    await copyLink();
  };

  const totalCredits = (rows ?? []).reduce((s, r) => s + r.credits_earned, 0);
  const totalUnlocks = (rows ?? []).reduce((s, r) => s + r.unlock_count, 0);

  return (
    <div>
      <PageHeader
        title="Refer & Earn"
        subtitle={`Invite sellers with your link. Every ${REFERRAL_UNLOCKS_PER_CREDIT} orders they unlock earn you ${REFERRAL_CREDIT_REWARD} free credit — for life.`}
      />

      {unavailable && (
        <SetupNote>
          Referral rewards are not active yet. Your link below is ready to
          share — credits start counting once the referral system is
          switched on.
        </SetupNote>
      )}

      <Card className="p-4 sm:p-5">
        <p className="flex items-center gap-2 text-[13px] font-extrabold text-gray-900">
          <Gift size={16} className="text-[#FF005A]" /> Your Referral Link
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">
          Send this link to other sellers. When they open a store through
          it, they are linked to you. Every {REFERRAL_UNLOCKS_PER_CREDIT}{" "}
          orders they unlock add {REFERRAL_CREDIT_REWARD} free credit to
          your balance automatically — no expiry, for as long as they sell.
          Credits only unlock orders; they cannot be withdrawn as cash.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={referralLink}
            onFocus={(e) => e.target.select()}
            className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 text-[13px] text-gray-700 outline-none"
            aria-label="Your referral link"
          />
          <div className="flex gap-2">
            <BtnPrimary onClick={copyLink} disabled={!referralLink}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "Copied" : "Copy Link"}
            </BtnPrimary>
            <BtnOutline onClick={shareLink} disabled={!referralLink}>
              <Share2 size={15} /> Share
            </BtnOutline>
          </div>
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          icon={<Users size={16} />}
          iconBg="#FFF0F5"
          iconColor="#FF005A"
          label="Sellers You Referred"
          value={rows === null ? "…" : rows.length}
        />
        <StatCard
          icon={<Unlock size={16} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          label="Their Order Unlocks"
          value={rows === null ? "…" : totalUnlocks}
        />
        <StatCard
          icon={<Coins size={16} />}
          iconBg="#E6F7F3"
          iconColor="#008B74"
          label="Free Credits Earned"
          value={rows === null ? "…" : totalCredits}
          sub="Added to your balance automatically"
        />
      </div>

      <h2 className="mb-3 mt-6 text-[15px] font-extrabold text-gray-900">
        Referral History
      </h2>

      {rows === null ? (
        <Card className="space-y-3 p-4 sm:p-5">
          <Skeleton className="h-4 w-2/3 rounded" />
          <Skeleton className="h-4 w-1/2 rounded" />
          <Skeleton className="h-4 w-3/5 rounded" />
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Users size={26} />}
          title="No referred sellers yet"
          body="Share your referral link with other sellers. When someone opens a store through it, they will appear here with their unlocks and the credits you earn."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-gray-100 text-[11px] uppercase tracking-wide text-gray-400">
                  <th className="px-4 py-3 font-bold">Seller</th>
                  <th className="px-4 py-3 font-bold">Joined</th>
                  <th className="px-4 py-3 font-bold">Order Unlocks</th>
                  <th className="px-4 py-3 font-bold">Credits Earned</th>
                  <th className="px-4 py-3 font-bold">Next Credit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const remainder =
                    r.unlock_count % REFERRAL_UNLOCKS_PER_CREDIT;
                  const toNext =
                    remainder === 0
                      ? REFERRAL_UNLOCKS_PER_CREDIT
                      : REFERRAL_UNLOCKS_PER_CREDIT - remainder;
                  return (
                    <tr
                      key={r.referred_id}
                      className="border-b border-gray-50 last:border-0"
                    >
                      <td className="px-4 py-3">
                        <p className="font-bold text-gray-900">{r.store_name}</p>
                        <p className="text-[12px] text-gray-400">
                          /{r.store_slug}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {formatDate(r.joined_at)}
                      </td>
                      <td className="px-4 py-3 font-bold text-gray-900">
                        {r.unlock_count}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#008B74]">
                        {r.credits_earned}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {toNext} more unlock{toNext === 1 ? "" : "s"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
