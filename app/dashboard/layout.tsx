/**
 * Love Bazar Seller Dashboard — shared layout for ALL dashboard routes.
 *
 * Navy sidebar (desktop fixed left, mobile hamburger -> slide-in drawer),
 * sticky header, toast, recharge modal and QR modal — all global chrome.
 * Route pages only render their own content inside <main>.
 *
 * Loading / sign-in / create-store / error states are handled here so no
 * route page has to repeat them.
 */
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Menu,
  Printer,
  Store,
  User,
  Wallet,
  X,
} from "lucide-react";
import { DashboardProvider, getDashboardSupabase, useDashboard } from "./_lib/data";
import { NAV_FOOTER_ITEMS, NAV_ITEMS, Skeleton, SkeletonCard, TOKENS } from "./_lib/ui";
import { RECHARGE_PACKAGES } from "./_lib/types";
import { formatBdt, qrUrl, timeAgo } from "./_lib/helpers";
import {
  applyNotifPrefs,
  buildNotifications,
  loadReadIds,
  NOTIF_PREFS_KEY,
  NOTIF_READ_KEY,
  readNotifPrefs,
  saveReadIds,
  unreadCount as countUnread,
  type NotifItem,
  type NotifPrefs,
} from "./_lib/notifications";
import { cn } from "../../lib/utils/cn";

/** Escape text for interpolation into print HTML (store QR modal) —
 * vendor-controlled store data must never break out of the markup. */
function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

/* ------------------------------------------------------------------ */
/* M1 (Dashboard upgrade, §03/§04): ONE definition of store status,   */
/* shared by the shell header below and the Dashboard Store Overview   */
/* card (page.tsx imports these). Live = is_active AND is_published    */
/* both true; Unpublished = active but not published; Paused =         */
/* is_active false (admin suspend / vendor pause) regardless of the    */
/* publish switch. is_published is optional — absent (pre-migration   */
/* 0014) means published, the column default.                          */
/* ------------------------------------------------------------------ */

export type StoreStatus = "live" | "unpublished" | "paused";

export function storeStatus(
  isActive: boolean,
  isPublished?: boolean | null
): StoreStatus {
  if (!isActive) return "paused";
  if (isPublished === false) return "unpublished";
  return "live";
}

const STORE_STATUS_META: Record<
  StoreStatus,
  { label: string; bg: string; fg: string; dot: string }
> = {
  live: { label: "Live", bg: "#E6F7F3", fg: "#008B74", dot: "#008B74" },
  unpublished: { label: "Unpublished", bg: "#FFFBEB", fg: "#B45309", dot: "#D97706" },
  paused: { label: "Paused", bg: "#FEF2F2", fg: "#DC2626", dot: "#DC2626" },
};

export function StoreStatusPill({ status }: { status: StoreStatus }) {
  const meta = STORE_STATUS_META[status];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold"
      style={{ backgroundColor: meta.bg, color: meta.fg }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
      {meta.label}
    </span>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const d = useDashboard();
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  // M1 (§03): seller profile/avatar menu state. Like every other hook
  // in this component it MUST stay above the gate early-returns below.
  const [profileOpen, setProfileOpen] = useState(false);
  /* Messages unread badge (Md, 2026-12-12): total unread customer
   * messages across this store's pre-order chats. Hook above the
   * gates like every other; 0 (no badge) until data lands or while
   * migration 0024 has not run yet — never a fake number. */
  const [messagesUnread, setMessagesUnread] = useState(0);
  const vendorIdForMessages = d.vendor?.id ?? null;
  useEffect(() => {
    if (!vendorIdForMessages) {
      setMessagesUnread(0);
      return;
    }
    let cancelled = false;
    const loadUnread = async () => {
      try {
        const { data, error } = await getDashboardSupabase()
          .from("chat_conversations")
          .select("seller_unread_count")
          .eq("vendor_id", vendorIdForMessages)
          .gt("seller_unread_count", 0);
        if (cancelled) return;
        if (error) {
          setMessagesUnread(0);
          return;
        }
        setMessagesUnread(
          (data ?? []).reduce(
            (sum, r) => sum + Number(r.seller_unread_count || 0),
            0
          )
        );
      } catch {
        if (!cancelled) setMessagesUnread(0);
      }
    };
    void loadUnread();
    const id = window.setInterval(() => void loadUnread(), 60000);
    window.addEventListener("focus", loadUnread);
    /* The Messages page fires this the moment a conversation is read
     * or replied to, so the badge clears immediately instead of
     * waiting for a route change, focus or the 60s poll. */
    window.addEventListener("lb:messages-unread-changed", loadUnread);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("focus", loadUnread);
      window.removeEventListener("lb:messages-unread-changed", loadUnread);
    };
  }, [vendorIdForMessages, pathname]);

  const counts: Record<string, number> = {
    orders: d.realOrders.length,
    locked: d.lockedOrders.length,
    leads: d.uncontactedLeads.length,
    products: d.products.length,
    resellers: d.resellers.filter((r) => r.active).length,
    messages: messagesUnread,
  };

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : pathname === href || pathname.startsWith(`${href}/`);

  /* Keep order data fresh while the dashboard sits open: the provider
   * otherwise loads only on mount, so a new order would never be
   * noticed (and the new-order chime could never fire). Refresh
   * silently — no full-screen loading flash — on window focus and
   * every 60 seconds. Skipped until a vendor is loaded. */
  const vendorForRefresh = d.vendor;
  useEffect(() => {
    if (!vendorForRefresh) return;
    const refreshNow = () => {
      void d.refresh({ silent: true });
    };
    window.addEventListener("focus", refreshNow);
    const id = window.setInterval(refreshNow, 60000);
    return () => {
      window.removeEventListener("focus", refreshNow);
      window.clearInterval(id);
    };
  }, [d.refresh, vendorForRefresh]);

  // Bell badge + dropdown share the notifications module with the
  // notifications page, so all three always agree. Read state persists
  // in localStorage; the Settings toggles filter what shows here too.
  //
  // These hooks MUST live above the gate early-returns below. The first
  // render is loading=true, so any hook placed after a gate changes the
  // hook count between renders and React throws "Rendered more hooks
  // than during the previous render" — the crash every vendor saw on
  // /dashboard after the fix pass. The values are safe to compute while
  // loading (the provider starts with empty arrays and credits 0, so
  // the bell is simply empty until the data arrives).
  const [bellReadIds, setBellReadIds] = useState<ReadonlySet<string>>(new Set());
  const [bellPrefs, setBellPrefs] = useState<NotifPrefs>(() => readNotifPrefs());
  useEffect(() => {
    const refresh = () => {
      setBellReadIds(loadReadIds());
      setBellPrefs(readNotifPrefs());
    };
    refresh();
    window.addEventListener("focus", refresh);
    // The layout does not remount on SPA navigation, so marking items
    // read on the Notifications page would otherwise leave the bell red
    // until the next focus/refresh. Listen for both the cross-tab
    // 'storage' event (keys lb-notif-read / lb-notif-prefs) and the
    // in-page 'lb-notif-changed' CustomEvent dispatched after saving
    // read ids/prefs.
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === NOTIF_READ_KEY || e.key === NOTIF_PREFS_KEY) {
        refresh();
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("lb-notif-changed", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("lb-notif-changed", refresh);
    };
  }, []);
  const bellItems = useMemo(
    () => applyNotifPrefs(buildNotifications(d), bellPrefs),
    [d, bellPrefs]
  );

  /* M1 (§03): close the header menus on navigation so a dropdown never
     stays open over the next page. Hook — must stay above the gates. */
  useEffect(() => {
    setProfileOpen(false);
    setBellOpen(false);
  }, [pathname]);

  /* M7 (§15/D11): dismiss state for the silent-refresh error banner.
     Hook — must stay above the gates like every other hook here. A
     NEW refresh failure re-shows the banner even if an old one was
     dismissed. */
  const [refreshBannerDismissed, setRefreshBannerDismissed] = useState(false);
  useEffect(() => {
    setRefreshBannerDismissed(false);
  }, [d.refreshError]);

  /* ---------------- Gate states ---------------- */
  /* M7 (§15/D11): initial load shows a skeleton dashboard shell
     (sidebar + header + content blocks built from the shared
     Skeleton/SkeletonCard in _lib/ui.tsx) — neutral grey pulse
     blocks, no fake numbers or text. Screen readers get a status
     label only — no visible loading text (owner rule). */
  if (d.loading) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: TOKENS.pageBg }}>
        <p className="sr-only" role="status">Dashboard</p>
        <div className="flex">
          {/* Sidebar skeleton (desktop only — the mobile drawer is hidden until opened) */}
          <div className="hidden w-[260px] shrink-0 flex-col gap-3 p-4 lg:flex" aria-hidden="true">
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-11 w-11 rounded-xl" />
              <Skeleton className="h-4 w-28 rounded" />
            </div>
            <Skeleton className="h-[86px] w-full rounded-2xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
          </div>
          <div className="min-w-0 flex-1">
            {/* Header skeleton */}
            <div className="border-b border-[#EAEAEA] bg-white px-3 py-2.5" aria-hidden="true">
              <div className="mx-auto flex w-full max-w-[1200px] items-center gap-2">
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-4 w-32 max-w-full rounded" />
                  <Skeleton className="mt-1.5 h-3 w-20 max-w-full rounded" />
                </div>
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                <Skeleton className="hidden h-9 w-24 shrink-0 rounded-full sm:block" />
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
              </div>
            </div>
            {/* Content skeleton — mirrors the overview's shape: page
                header, Store Overview card, 4 KPI cards, chart +
                performance, recent orders + top sellers. */}
            <main className="mx-auto w-full max-w-[1200px] space-y-4 px-3 pb-24 pt-4 sm:px-5 sm:pt-5" aria-hidden="true">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Skeleton className="h-6 w-44 max-w-full rounded" />
                  <Skeleton className="mt-2 h-3.5 w-64 max-w-full rounded" />
                </div>
                <Skeleton className="h-10 w-32 shrink-0 rounded-full" />
              </div>
              <Skeleton className="h-[104px] w-full rounded-2xl" />
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
              <div className="grid gap-4 lg:grid-cols-3">
                <Skeleton className="h-[280px] w-full rounded-2xl lg:col-span-2" />
                <Skeleton className="h-[280px] w-full rounded-2xl" />
              </div>
              <div className="grid gap-4 lg:grid-cols-3">
                <Skeleton className="h-[220px] w-full rounded-2xl lg:col-span-2" />
                <Skeleton className="h-[220px] w-full rounded-2xl" />
              </div>
            </main>
          </div>
        </div>
      </div>
    );
  }

  if (d.notSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4" style={{ backgroundColor: TOKENS.pageBg }}>
        <div className="w-full max-w-[420px] rounded-2xl bg-white p-6 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
          <p className="text-[18px] font-extrabold text-gray-900">Please sign in</p>
          <p className="mt-2 text-[13px] leading-relaxed text-gray-500">
            The Seller Dashboard is for registered vendors. Sign in from your Account to open your store.
          </p>
          <Link href="/account" className="mt-5 inline-block rounded-full bg-[#F85606] px-6 py-2.5 text-[14px] font-bold text-white">
            Go to Account
          </Link>
        </div>
      </div>
    );
  }

  if (d.setupNeeded) {
    const s = d.setup;
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-8" style={{ backgroundColor: TOKENS.pageBg }}>
        <div className="w-full max-w-[440px] rounded-2xl bg-white p-6 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
            <Store size={24} />
          </span>
          <p className="mt-3 text-center text-[18px] font-extrabold text-gray-900">Create Your Store</p>
          <p className="mt-1.5 text-center text-[13px] leading-relaxed text-gray-500">
            Your account is ready — finish your store setup to open your dashboard. You get{" "}
            <b style={{ color: "#F85606" }}>25 free credits</b> (৳125 value) to unlock your first 25 orders.
          </p>
          <form onSubmit={(e) => void s.createStore(e)} className="mt-5 space-y-3">
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Your Full Name *</span>
              <input value={s.fullName} onChange={(e) => s.setFullName(e.target.value)} placeholder="e.g. Md Rifan" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
            </label>
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Store Name *</span>
              <input value={s.name} onChange={(e) => s.setName(e.target.value)} placeholder="e.g. Bismillah Mart" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] font-bold outline-none focus:border-[#F85606]" />
            </label>
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Store Link (slug) *</span>
              <input value={s.slug} onChange={(e) => s.setSlug(e.target.value)} placeholder="bismillah-mart" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
              <span className="mt-1 block text-[11px] text-gray-400">
                Your store link: lovebazar-saas.vercel.app/{s.slug || "your-store"}
              </span>
            </label>
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Mobile Number *</span>
              <input value={s.phone} onChange={(e) => s.setPhone(e.target.value)} placeholder="01XXXXXXXXX" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
            </label>
            {s.error && <p className="text-[12px] font-bold text-red-600">{s.error}</p>}
            <button type="submit" disabled={s.busy} className="w-full rounded-full bg-[#F85606] py-3 text-[14px] font-bold text-white disabled:opacity-60">
              {s.busy ? "Creating your store…" : "Create My Store — Get 25 Free Credits"}
            </button>
          </form>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-gray-400">
            Already have a store under a different login? Log out and log in with that account instead.
          </p>
        </div>
      </div>
    );
  }

  if (d.loadError || !d.vendor) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4" style={{ backgroundColor: TOKENS.pageBg }}>
        <div className="w-full max-w-[420px] rounded-2xl bg-white p-6 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
          <p className="text-[18px] font-extrabold text-gray-900">Could not load your store</p>
          <p className="mt-2 text-[13px] leading-relaxed text-gray-500">{d.loadError ?? "Something went wrong."}</p>
          <button onClick={() => void d.refresh()} className="mt-5 rounded-full bg-[#F85606] px-6 py-2.5 text-[14px] font-bold text-white">
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const vendor = d.vendor;
  const monogram = vendor.store_name?.slice(0, 2).toUpperCase() ?? "LB";
  /* M1 (§03/§04): the ONE store-status definition (storeStatus above).
     The old amber dot on the Visit Store button checked is_published
     only and missed a paused store — this covers both flags. */
  const vendorStatus = storeStatus(vendor.is_active, d.customize.isPublished);

  const unreadCount = countUnread(bellItems, bellReadIds);
  const unreadPreview = bellItems.filter((i) => !bellReadIds.has(i.id)).slice(0, 3);

  const openBellItem = (item: NotifItem) => {
    const next = new Set(bellReadIds).add(item.id);
    setBellReadIds(next);
    saveReadIds(next);
    setBellOpen(false);
    if (item.target === "orders") router.push("/dashboard/orders");
    else if (item.target === "inventory") router.push("/dashboard/inventory");
    else d.recharge.setOpen(true);
  };

  const navList = (onNavigate?: () => void) => (
    <nav className="mt-4 space-y-1">
      {NAV_ITEMS.map((item) => {
        const active = !item.directStore && isActive(item.href);
        const href = item.directStore ? `/${vendor.store_slug}` : item.href;
        const count = item.countKey ? counts[item.countKey] : undefined;
        return (
          <Link
            key={item.key}
            href={href}
            onClick={onNavigate}
            className={cn(
              "flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-bold transition",
              active
                ? "text-white shadow-sm"
                : "text-white/70 hover:bg-white/10 hover:text-white"
            )}
            style={active ? { background: "linear-gradient(90deg,#F85606,#F51957)" } : undefined}
          >
            <span className="flex items-center gap-2.5">
              {item.icon}
              {item.label}
            </span>
            {typeof count === "number" && count > 0 && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-extrabold",
                  active ? "bg-white/25 text-white" : "bg-white/10 text-white/80"
                )}
              >
                {count}
              </span>
            )}
          </Link>
        );
      })}
      <div className="my-3 border-t border-white/10" />
      {NAV_FOOTER_ITEMS.map((item) => {
        const href = item.key === "live-store" ? `/${vendor.store_slug}` : item.href;
        return (
          <Link
            key={item.key}
            href={href}
            onClick={onNavigate}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-bold text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            {item.icon}
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: TOKENS.pageBg, fontFamily: "'Inter','Plus Jakarta Sans',system-ui,sans-serif" }}>
      {/* ===== Desktop sidebar (navy, fixed) ===== */}
      <aside
        className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col p-4 lg:flex"
        style={{ backgroundColor: TOKENS.navy }}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F85606] text-[15px] font-extrabold text-white">
            {monogram}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-extrabold text-white">{vendor.store_name}</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-gradient-to-r from-[#F85606] to-[#F51957] p-3.5 text-white shadow-lg">
          <p className="text-[11px] font-semibold text-white/85">Order Credits Wallet</p>
          <p className="mt-0.5 text-[22px] font-extrabold leading-none">{d.credits} Credits</p>
          <p className="mt-1 text-[11px] text-white/85">Value: {formatBdt(d.credits * 5)} • 1 Credit = ৳5/Order</p>
          <button
            onClick={() => d.recharge.setOpen(true)}
            className="mt-2.5 w-full rounded-full bg-white py-2 text-[12px] font-extrabold text-[#F85606] transition active:scale-[0.98]"
          >
            + Recharge Credits
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {navList()}
        </div>

        <p className="mt-3 border-t border-white/10 pt-3 text-center text-[11px] font-semibold text-white/50">
          0% Sales Commission • Love Bazar
        </p>
      </aside>

      {/* ===== Mobile drawer (navy, slide-in) ===== */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <button aria-label="Close menu" onClick={() => setDrawerOpen(false)} className="absolute inset-0 bg-black/50" />
          <div
            className="absolute left-0 top-0 flex h-full w-[280px] flex-col p-4 shadow-2xl"
            style={{ backgroundColor: TOKENS.navy }}
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F85606] text-[15px] font-extrabold text-white">
                {monogram}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-extrabold text-white">{vendor.store_name}</p>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white" aria-label="Close menu">
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {navList(() => setDrawerOpen(false))}
            </div>
            <p className="mt-3 border-t border-white/10 pt-3 text-center text-[11px] font-semibold text-white/50">
              0% Sales Commission • Love Bazar
            </p>
          </div>
        </div>
      )}

      {/* ===== Content column ===== */}
      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-40 bg-white px-3 py-2.5 shadow-sm" style={{ borderBottom: "1px solid #EAEAEA" }}>
          <div className="mx-auto flex w-full max-w-[1200px] items-center gap-2">
            <button onClick={() => setDrawerOpen(true)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-700 lg:hidden" aria-label="Open menu">
              <Menu size={18} />
            </button>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F85606] text-[13px] font-extrabold text-white">
              {monogram}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-extrabold text-gray-900">
                {vendor.store_name}
              </p>
              <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-gray-500">
                <span className="whitespace-nowrap rounded-full bg-orange-50 px-1.5 py-0.5 text-[10px] font-extrabold text-[#F85606]">
                  0% Commission
                </span>
                {/* M1 (§03): real store status pill — Live / Unpublished /
                    Paused from is_active + is_published (storeStatus). */}
                <StoreStatusPill status={vendorStatus} />
              </p>
            </div>
            {/* Order sound lives in Settings → Notification Preferences
                only — the header has no second toggle for it. */}
            <div className="relative shrink-0">
              <button
                onClick={() => {
                  setBellOpen((b) => !b);
                  setProfileOpen(false);
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-600"
                aria-label="Notifications"
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {bellOpen && (
                <div className="absolute right-0 top-11 w-[280px] rounded-2xl bg-white p-3 shadow-xl" style={{ border: "1px solid #EAEAEA" }}>
                  <p className="text-[13px] font-extrabold text-gray-900">Notifications</p>
                  {unreadPreview.length === 0 ? (
                    <p className="mt-2 text-[12px] leading-relaxed text-gray-500">No unread notifications. You are all caught up!</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {unreadPreview.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => openBellItem(item)}
                          className="w-full rounded-xl bg-orange-50 p-2.5 text-left"
                        >
                          <p className="text-[12px] font-bold text-gray-900">{item.title}</p>
                          <p className="truncate text-[11px] text-gray-500">
                            {item.minutesAgo === null ? "Ongoing" : timeAgo(item.minutesAgo)}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => {
                      setBellOpen(false);
                      router.push("/dashboard/notifications");
                    }}
                    className="mt-2.5 w-full rounded-full border py-2 text-[12px] font-bold text-gray-700"
                    style={{ borderColor: "#D1D5DB" }}
                  >
                    View All Notifications
                  </button>
                </div>
              )}
            </div>
            <Link
              href={`/${vendor.store_slug}`}
              title={
                vendorStatus === "live"
                  ? "View your live store"
                  : vendorStatus === "paused"
                    ? "Your store is paused — visitors see “Store not available” until it is active again"
                    : "Your store is unpublished — visitors see “Store not available” until it is published again"
              }
              aria-label={
                vendorStatus === "live"
                  ? "View Live Store"
                  : vendorStatus === "paused"
                    ? "View Live Store — your store is paused, visitors see “Store not available”"
                    : "View Live Store — your store is unpublished, visitors see “Store not available”"
              }
              className="flex shrink-0 items-center gap-1 rounded-full bg-[#F85606] px-2.5 py-2 text-[11px] font-bold text-white sm:px-3 sm:text-[12px]"
            >
              {/* M1: amber dot while the store is not live (unpublished
                * OR paused) — the old check looked at is_published
                * only and missed a paused store. The link still opens,
                * but the public sees "Store not available" until the
                * store is live again. */}
              {vendorStatus !== "live" && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-300" aria-hidden="true" />
              )}
              {/* M7 (§13): icon-only below sm — the full "View Live
                  Store" label + bell + avatar + store name did not fit
                  at ~390px. The same destination stays one tap away in
                  the profile menu's "View Live Store" item. */}
              <span className="hidden sm:inline">View Live Store</span> <ExternalLink size={13} />
            </Link>
            {/* M1 (§03): seller profile/avatar menu — monogram button
                opening a small dropdown with REAL existing routes
                only. My Account → /account (logout lives there — no
                new logout flow is built here). View Live Store opens
                the real public storefront in a new tab. */}
            <div className="relative shrink-0">
              <button
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setBellOpen(false);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F85606] text-[12px] font-extrabold text-white"
                aria-label="Account menu"
                aria-expanded={profileOpen}
              >
                {monogram}
                <ChevronDown size={11} className="-mr-0.5 ml-0.5 hidden sm:block" />
              </button>
              {profileOpen && (
                <>
                  <button
                    aria-label="Close account menu"
                    onClick={() => setProfileOpen(false)}
                    className="fixed inset-0 z-40 cursor-default bg-transparent"
                  />
                  <div
                    className="absolute right-0 top-11 z-50 w-[220px] rounded-2xl bg-white p-2 shadow-xl"
                    style={{ border: "1px solid #EAEAEA" }}
                  >
                    <div className="px-2.5 pb-1.5 pt-2">
                      <p className="truncate text-[13px] font-extrabold text-gray-900">{vendor.store_name}</p>
                      {(vendor.email ?? vendor.phone) && (
                        <p className="truncate text-[11px] text-gray-500">{vendor.email ?? vendor.phone}</p>
                      )}
                    </div>
                    <Link
                      href="/account"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50"
                    >
                      <User size={15} /> My Account
                    </Link>
                    <a
                      href={`/${vendor.store_slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50"
                    >
                      <ExternalLink size={15} /> View Live Store
                    </a>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] px-3 pb-24 pt-4 sm:px-5 sm:pt-5">
          {/* M7 (§15/D11): a failed SILENT background refresh (60s poll
              / window focus) must not flip the dashboard to the
              full-screen error gate — the data on screen is still
              good. Show a small dismissible banner with the time the
              data was last loaded and a Retry that re-runs the silent
              refresh. Only an initial-load failure reaches the
              full-screen gate above. */}
          {d.refreshError && !refreshBannerDismissed && (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3" role="alert">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
              <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-amber-800">
                Couldn&apos;t refresh — showing data from{" "}
                {d.lastLoadedAt
                  ? new Date(d.lastLoadedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                  : "earlier"}
                .
              </p>
              <button
                onClick={() => void d.retryRefresh()}
                className="shrink-0 rounded-full bg-amber-600 px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-amber-700"
              >
                Retry
              </button>
              <button
                onClick={() => setRefreshBannerDismissed(true)}
                aria-label="Dismiss"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-amber-700 transition hover:bg-amber-100"
              >
                <X size={15} />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* ===== Toast ===== */}
      {d.toast && (
        <div className="fixed bottom-5 left-1/2 z-[90] -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2.5 text-[13px] font-bold text-white shadow-xl">
          {d.toast}
        </div>
      )}

      {/* ===== Global modals ===== */}
      {d.recharge.open && <RechargeModal />}
      {d.qrOpen && <QrModal />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Recharge modal (global — opened from the sidebar wallet, overview   */
/* and payments page)                                                  */
/* ------------------------------------------------------------------ */

function RechargeModal() {
  const d = useDashboard();
  const r = d.recharge;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center" onClick={r.close}>
      <div
        className="max-h-[92vh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[16px] font-extrabold text-gray-900">
            <Wallet size={18} style={{ color: "#F85606" }} /> Recharge Credits
          </p>
          <button onClick={r.close} className="rounded-full bg-gray-100 p-1.5 text-gray-500" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
          Current balance: <b style={{ color: "#F85606" }}>{d.credits} Credits</b> (Value {formatBdt(d.credits * 5)}) • 1 Credit = ৳5 = 1 order unlock.
        </p>
        {r.success ? (
          <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-center" style={{ border: "1px solid #A7F3D0" }}>
            <CheckCircle2 size={36} className="mx-auto text-[#008B74]" />
            <p className="mt-2 text-[15px] font-extrabold text-gray-900">Recharge request submitted!</p>
            <p className="mt-1 text-[12px] leading-relaxed text-gray-600">
              {r.credits} Credits ({formatBdt(r.priceBdt)}) will be added after admin approval.
              You will see them in your wallet shortly.
            </p>
            <button onClick={r.close} className="mt-3 w-full rounded-full bg-[#008B74] py-2.5 text-[13px] font-bold text-white">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void r.submit(e)} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {RECHARGE_PACKAGES.map((pkg) => {
                const claimed = pkg.id === "trial";
                const selected = r.pkg === pkg.id;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    disabled={claimed}
                    onClick={() => r.setPkg(pkg.id)}
                    className={cn(
                      "rounded-2xl border-2 p-3 text-left",
                      selected ? "border-[#F85606] bg-orange-50" : "border-gray-200 bg-white",
                      claimed ? "opacity-60" : ""
                    )}
                  >
                    <p className="text-[13px] font-extrabold text-gray-900">{pkg.label}</p>
                    <p className="mt-0.5 text-[15px] font-extrabold" style={{ color: "#F85606" }}>
                      {pkg.credits + pkg.bonus} Credits
                    </p>
                    <p className="text-[12px] font-bold text-gray-600">{pkg.priceBdt === 0 ? "FREE" : formatBdt(pkg.priceBdt)}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-400">
                      {claimed ? (
                        <>
                          Already claimed on signup <Check size={11} className="text-[#008B74]" />
                        </>
                      ) : (
                        pkg.note
                      )}
                    </p>
                    {pkg.bonus > 0 && <p className="mt-0.5 text-[11px] font-bold text-[#008B74]">+{pkg.bonus} Bonus Credits</p>}
                  </button>
                );
              })}
            </div>

            {r.pkg === "custom" && (
              <div className="rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
                <label className="block text-[12px] font-bold text-gray-600">Amount in ৳ (÷ 5 = Credits)</label>
                <input
                  type="number"
                  min={5}
                  step={5}
                  value={r.customAmount}
                  onChange={(e) => r.setCustomAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="mt-1.5 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-[14px] font-bold outline-none focus:border-[#F85606]"
                />
                <p className="mt-1.5 text-[13px] font-bold text-gray-700">
                  You will get: <span style={{ color: "#F85606" }}>{r.credits} Credits</span>
                  {r.credits > 0 && ` = ${r.credits} order unlocks`}
                </p>
              </div>
            )}

            <div>
              <p className="text-[12px] font-bold text-gray-600">Pay via</p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(["bkash", "nagad"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => r.setPayMethod(m)}
                    className={cn(
                      "rounded-xl border-2 py-2.5 text-[13px] font-extrabold capitalize",
                      r.payMethod === m ? "border-[#F51957] bg-pink-50 text-[#F51957]" : "border-gray-200 text-gray-600"
                    )}
                  >
                    {m === "bkash" ? "bKash" : "Nagad"} (Send Money)
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
                <p className="min-w-0 text-[12px] leading-relaxed text-gray-600">
                  Send <b>{formatBdt(r.priceBdt)}</b> to <b>{r.payMethod === "bkash" ? d.adminBkash : d.adminNagad}</b>
                </p>
                <button
                  type="button"
                  onClick={() => void d.handleCopy(`admin-${r.payMethod}`, r.payMethod === "bkash" ? d.adminBkash : d.adminNagad, "Admin number copied!")}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#F85606] shadow-sm"
                >
                  {d.copiedKey === `admin-${r.payMethod}` ? <Check size={12} /> : <Copy size={12} />} Copy Number
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[12px] font-bold text-gray-600">Sender Mobile Number</span>
                <input value={r.senderNumber} onChange={(e) => r.setSenderNumber(e.target.value)} placeholder="01XXXXXXXXX" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
              </label>
              <label className="block">
                <span className="text-[12px] font-bold text-gray-600">Transaction ID (TrxID)</span>
                <input value={r.trxId} onChange={(e) => r.setTrxId(e.target.value)} placeholder="e.g. 9H7K2L8M1P" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-orange-50 px-3 py-2.5">
              <p className="text-[12px] font-bold text-gray-700">Total to pay</p>
              <p className="text-[15px] font-extrabold" style={{ color: "#F85606" }}>
                {formatBdt(r.priceBdt)} → {r.credits} Credits
              </p>
            </div>

            {r.error && <p className="text-[12px] font-bold text-red-600">{r.error}</p>}
            <button type="submit" disabled={r.busy || r.credits <= 0} className="w-full rounded-full bg-[#F85606] py-3 text-[14px] font-bold text-white disabled:opacity-50">
              {r.busy ? "Submitting…" : "Submit Recharge Request"}
            </button>
            <p className="text-center text-[11px] leading-relaxed text-gray-400">
              Admin approves within a few hours. Credits are added only after approval. Keep your TrxID safe.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Store QR modal (global — opened from overview + links page)         */
/* ------------------------------------------------------------------ */

function QrModal() {
  const d = useDashboard();
  const storeUrl = d.storeUrl;
  const storeName = d.vendor?.store_name ?? "Love Bazar Store";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" onClick={() => d.setQrOpen(false)}>
      <div className="w-full max-w-[340px] rounded-3xl bg-white p-5 text-center" onClick={(e) => e.stopPropagation()}>
        <p className="text-[16px] font-extrabold text-gray-900">Your Store QR Code</p>
        <p className="mt-1 text-[12px] text-gray-500">Print it on packaging, shop banners & visiting cards.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qrUrl(storeUrl, 260)} alt="Store QR code" className="mx-auto mt-4 h-[220px] w-[220px] rounded-2xl border border-gray-200 p-2" />
        <p className="mt-3 text-[13px] font-bold text-gray-800">{storeName}</p>
        <p className="text-[12px] text-gray-500">{storeUrl}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              const win = window.open("", "_blank", "width=500,height=600");
              if (!win) return;
              // Store name/URL are vendor-controlled: escape them so a
              // crafted store name cannot break out of this print HTML
              // (stored XSS in the dashboard origin).
              win.document.write(`<html><head><title>Store QR</title></head><body style="text-align:center;font-family:Arial;padding:24px"><h2>${escapeHtml(storeName)}</h2><img src="${escapeHtml(qrUrl(storeUrl, 400))}" style="width:320px;height:320px"><p>${escapeHtml(storeUrl)}</p><p>Scan to visit our store</p><script>window.onload=function(){window.print();}</script></body></html>`);
              win.document.close();
            }}
            className="flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] py-2.5 text-[12px] font-bold text-white"
          >
            <Printer size={14} /> Print QR
          </button>
          <button
            onClick={() => void d.handleCopy("qr-link", storeUrl, "Store link copied!")}
            className="flex items-center justify-center gap-1.5 rounded-full border py-2.5 text-[12px] font-bold text-gray-700"
            style={{ borderColor: "#D1D5DB" }}
          >
            <Copy size={14} /> Copy Link
          </button>
        </div>
        <button onClick={() => d.setQrOpen(false)} className="mt-2.5 w-full rounded-full bg-gray-100 py-2.5 text-[12px] font-bold text-gray-600">
          Close
        </button>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardProvider>
      <Shell>{children}</Shell>
    </DashboardProvider>
  );
}
