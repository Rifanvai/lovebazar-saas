"use client";
import { ProductGridSkeleton } from "@/components/skeleton";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import {
  PINK,
  ORANGE,
  GREEN,
  YELLOW,
  CREAM,
  COIN_TEXT,
  CANVAS,
  GOLD,
  PLACEHOLDERS,
  QUICK_ACTIONS,
  TABS,
  formatTaka,
} from "@/lib/daraz-products";
import type { TabKey } from "@/lib/daraz-products";
/* Real store products (Daraz model): same homepage card, real data.
 * Md's order (2026-12-12): the full previous homepage design and
 * options stay exactly as they were; ONLY the demo/sample products
 * are gone — every product slot shows real seller products. */
import {
  allocateHomepageSections,
  dedupeRealProducts,
  fetchRealProducts,
  matchesRealProduct,
  type RealProduct,
} from "@/lib/real-products";
import { createBrowserClient } from "@/lib/supabase/client";
import { CustomerInboxPanel } from "@/components/customer-chat";

export default function DarazCloneHomepage() {
  // Desktop visitors see the full-width layout by default; narrow screens
  // (phones) use the 480px app view. The toggle button still lets desktop
  // users switch to the mobile preview.
  const [view, setView] = useState<"mobile" | "desktop">("desktop");
  useEffect(() => {
    if (window.innerWidth < 1024) setView("mobile");
  }, []);
  const [query, setQuery] = useState("");
  const [phIdx, setPhIdx] = useState(0);
  /* Hero banner carousel (Md, 2026-12-13): original campaign banner
   * plus his 3 uploaded promo banners, rotating fast (every 2s).
   * Pauses while the visitor touches/hovers the banner. */
  const [bannerIdx, setBannerIdx] = useState(0);
  const [bannerPaused, setBannerPaused] = useState(false);
  useEffect(() => {
    if (bannerPaused) return;
    const id = window.setInterval(
      () => setBannerIdx((i) => (i + 1) % 4),
      2000
    );
    return () => window.clearInterval(id);
  }, [bannerPaused]);
  const [tab, setTab] = useState<TabKey>("foryou");
  /* Quick-action strip filter (Fashion / Beauty / Official Mobile /
   * Best Choice): a real category/keyword filter over the same
   * real grid, cleared by tapping a filter tab or searching. */
  const [quick, setQuick] = useState<string | null>(null);
  /* Voucher Max: product id -> a real applicable voucher exists
   * (checked through /api/coupons/available, same rules as
   * checkout). null = not checked yet. */
  const [voucherMap, setVoucherMap] = useState<Record<string, boolean> | null>(null);
  /* Real store products for the Daraz-model feed. Loaded once on
   * mount through the public read path (lib/real-products.ts); an
   * empty array on any failure. realLoaded separates "still
   * loading" from "genuinely no products yet" so the empty state
   * never flashes before the fetch lands. */
  const [realProducts, setRealProducts] = useState<RealProduct[]>([]);
  const [realLoaded, setRealLoaded] = useState(false);
  /* Visit seed for homepage variety (Md, 2026-12-12: same product
   * must not repeat, and each visit should look different). The
   * seed is kept in sessionStorage with today's date: stable when
   * navigating back within the visit, fresh on a new visit/day. */
  const [visitSeed, setVisitSeed] = useState("love-bazar");
  useEffect(() => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const saved = window.sessionStorage.getItem("lb_home_seed");
      if (saved && saved.startsWith(`${today}:`)) {
        setVisitSeed(saved);
      } else {
        const fresh = `${today}:${Math.random().toString(36).slice(2, 10)}`;
        window.sessionStorage.setItem("lb_home_seed", fresh);
        setVisitSeed(fresh);
      }
    } catch {
      /* storage unavailable — the default seed still dedupes */
    }
  }, []);
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const rows = await fetchRealProducts(createBrowserClient());
        if (!cancelled) setRealProducts(rows);
      } catch {
        if (!cancelled) setRealProducts((prev) => (prev.length ? prev : []));
      } finally {
        inFlight = false;
        if (!cancelled) setRealLoaded(true);
      }
    };
    void load();
    // A seller uploading a product must see it on the homepage
    // without a manual reload (Md, 2026-12-14): refetch when the
    // tab regains focus / becomes visible again.
    const onFocus = () => void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  useEffect(() => {
    if (tab !== "voucher" || voucherMap !== null || realProducts.length === 0) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        realProducts.map(async (r) => {
          try {
            const res = await fetch(
              `/api/coupons/available?vendor_id=${encodeURIComponent(r.vendorId)}&subtotal=${r.price}`
            );
            const data = (await res.json()) as { available?: boolean };
            return [r.id, data.available === true] as const;
          } catch {
            return [r.id, false] as const;
          }
        })
      );
      if (!cancelled) setVoucherMap(Object.fromEntries(entries));
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, voucherMap, realProducts]);
  const [cart, setCart] = useState<RealProduct[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [collected, setCollected] = useState(false);
  /* Floating login bar: guests only. Md's fix (2026-12-12): the bar
   * kept appearing even after login because it never checked the
   * auth session, and dismissal was not remembered. It starts
   * hidden and is shown ONLY after auth is positively confirmed as
   * guest: getSession() must return no session AND getUser() must
   * return no user. Any error/uncertainty keeps it hidden — a
   * signed-in seller must never see it (full-site check 2026-12-12
   * found it still showing in a signed-in session, so the old
   * "show on getSession error" fallback is gone). onAuthStateChange
   * hides it immediately on sign-in; guest dismissal is remembered
   * in localStorage. */
  const [loginBar, setLoginBar] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try {
      dismissed =
        window.localStorage.getItem("lb_login_bar_dismissed") === "1";
    } catch {
      /* storage unavailable — treat as not dismissed */
    }
    if (dismissed) return;
    try {
      const hasAuth = Object.keys(window.localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
      if (hasAuth) return;
    } catch {}
    let sb: ReturnType<typeof createBrowserClient>;
    try {
      sb = createBrowserClient();
    } catch {
      return; // cannot confirm guest — stay hidden
    }
    let cancelled = false;
    (async () => {
      try {
        const { data: sess } = await sb.auth.getSession();
        if (cancelled || sess.session) return;
        const { data: userData } = await sb.auth.getUser();
        /* login bar disabled */
      } catch {
        /* auth state unconfirmed — bar stays hidden */
      }
    })();
    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (session) setLoginBar(false);
      
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);
  const dismissLoginBar = () => {
    setLoginBar(false);
    try {
      window.localStorage.setItem("lb_login_bar_dismissed", "1");
    } catch {
      /* storage unavailable — dismissal lasts this visit only */
    }
  };
  const [countdown, setCountdown] = useState(15 * 3600 + 21 * 60 + 43);
  /* Messages bottom-nav: the customer's real seller-chat inbox
   * (Md, 2026-12-12) — saved conversations on this device, seller
   * replies included. Replaces the old fake support auto-reply. */
  const [chatOpen, setChatOpen] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rotating placeholder
  useEffect(() => {
    const t = setInterval(() => setPhIdx((i) => (i + 1) % PLACEHOLDERS.length), 2500);
    return () => clearInterval(t);
  }, []);

  // Live countdown (to midnight)
  useEffect(() => {
    const t = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 15 * 3600 + 21 * 60 + 43)), 1000);
    return () => clearInterval(t);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  };

  const hh = String(Math.floor(countdown / 3600)).padStart(2, "0");
  const mm = String(Math.floor((countdown % 3600) / 60)).padStart(2, "0");
  const ss = String(countdown % 60).padStart(2, "0");

  const q = query.trim().toLowerCase();
  const isSearching = query.trim().length > 0;

  /** Homepage sections + feed, deduped across the whole page
   * (Md, 2026-12-12): Daily Shera Deals, Flash Sale, Top Ranking
   * and the feed each get DIFFERENT products — every product
   * appears exactly once, first occurrence kept in section order.
   * The visit seed rotates which products land where on each new
   * visit/day, so the homepage looks different each time. */
  const sections = useMemo(
    () => allocateHomepageSections(realProducts, visitSeed),
    [realProducts, visitSeed]
  );
  /* Rotating showcase (Md, 2026-12-13): Daily Shera / Flash /
   * Top Ranking products change ONE BY ONE every few seconds with
   * a flip animation, so the homepage feels alive. Each swap
   * exchanges the slot's product with the head of the feed queue
   * and sends the old product to the back of that queue, so no
   * product ever repeats anywhere on the page (the feed below
   * filters out whatever is currently visible in the sections).
   * Pauses while searching, off-screen, touched/hovered, or when
   * the visitor prefers reduced motion. */
  const sectionSig = useMemo(
    () =>
      [...sections.deals, ...sections.flash, ...sections.ranking, ...sections.feed]
        .map((p) => p.id)
        .join(","),
    [sections]
  );
  type RotState = {
    sig: string;
    deals: RealProduct[];
    flash: RealProduct[];
    ranking: RealProduct[];
    queue: RealProduct[];
    pointer: number;
    tick: number;
  };
  const [rot, setRot] = useState<RotState>({
    sig: "",
    deals: [],
    flash: [],
    ranking: [],
    queue: [],
    pointer: 0,
    tick: 0,
  });
  useEffect(() => {
    setRot({
      sig: sectionSig,
      deals: sections.deals,
      flash: sections.flash,
      ranking: sections.ranking,
      queue: sections.feed,
      pointer: 0,
      tick: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionSig]);
  const rotActive = rot.sig === sectionSig && sectionSig !== "";
  const dealProducts = rotActive ? rot.deals : sections.deals;
  const flashProducts = rotActive ? rot.flash : sections.flash;
  const rankingProducts = rotActive ? rot.ranking : sections.ranking;
  const rotTick = rotActive ? rot.tick : 0;
  const visibleSectionIds = useMemo(
    () =>
      new Set(
        [...dealProducts, ...flashProducts, ...rankingProducts].map(
          (p) => p.id
        )
      ),
    [dealProducts, flashProducts, rankingProducts]
  );
  const [rotPaused, setRotPaused] = useState(false);
  const [rotVisible, setRotVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const rotWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    const el = rotWrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => setRotVisible(entries.some((e) => e.isIntersecting)),
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isSearching]);
  useEffect(() => {
    if (rotPaused || !rotVisible || reducedMotion || isSearching) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setRot((prev) => {
        if (prev.sig !== sectionSig || prev.queue.length === 0) return prev;
        const slots: { group: "deals" | "flash" | "ranking"; idx: number }[] = [
          ...prev.deals.map((_, idx) => ({ group: "deals" as const, idx })),
          ...prev.flash.map((_, idx) => ({ group: "flash" as const, idx })),
          // Only the first 3 ranking cards are on screen; rotate those.
          ...prev.ranking
            .slice(0, 3)
            .map((_, idx) => ({ group: "ranking" as const, idx })),
        ];
        if (slots.length === 0) return prev;
        const slot = slots[prev.pointer % slots.length];
        const incoming = prev.queue[0];
        const outgoing = prev[slot.group][slot.idx];
        if (!incoming || !outgoing || incoming.id === outgoing.id) return prev;
        const nextGroup = [...prev[slot.group]];
        nextGroup[slot.idx] = incoming;
        return {
          ...prev,
          [slot.group]: nextGroup,
          queue: [...prev.queue.slice(1), outgoing],
          pointer: prev.pointer + 1,
          tick: prev.tick + 1,
        };
      });
    }, 2400);
    return () => window.clearInterval(id);
  }, [rotPaused, rotVisible, reducedMotion, isSearching, sectionSig]);

  /** Real store products for the feed. The filter tabs filter this
   * real grid: For You shows the deduped feed remainder in this
   * visit's rotated order; Daily Deals only real discounts
   * (biggest first); Voucher Max only products with a real
   * applicable voucher; Fast Delivery sorts by the real
   * inside-Dhaka delivery charge (free first). Tab/quick views
   * exclude products already shown in the sections above, so no
   * product repeats anywhere on the homepage. Search finds every
   * matching real product whatever tab is active (the sections
   * are hidden while searching), because a search must find them
   * (products cannot live only inside stores). */
  const realMatched = useMemo(() => {
    if (q) return dedupeRealProducts(realProducts.filter((r) => matchesRealProduct(r, q)));
    if (quick) {
      if (quick === "Best Choice") {
        return dedupeRealProducts([...realProducts].sort(
          (a, b) =>
            b.sold - a.sold ||
            (b.rating?.avg ?? 0) - (a.rating?.avg ?? 0) ||
            b.discount - a.discount
        ));
      }
      const needle =
        quick === "Fashion"
          ? ["fashion", "clothing", "dress", "kurti", "saree", "panjabi", "t-shirt"]
          : quick === "Beauty"
            ? ["beauty", "skincare", "cosmetic", "serum"]
            : ["mobile", "phone", "electronics", "earbuds", "speaker", "watch"];
      return dedupeRealProducts(realProducts.filter((r) =>
        needle.some((n) => matchesRealProduct(r, n))
      ));
    }
    if (tab === "daily") {
      // Real strikethrough discount only, biggest discount first.
      return dedupeRealProducts(realProducts
        .filter((r) => r.discount > 0 && r.oldPrice !== null)
        .sort((a, b) => b.discount - a.discount));
    }
    if (tab === "voucher") {
      // Only products with a real applicable voucher (checked via
      // the coupons API). Never a discount dressed up as a voucher.
      if (voucherMap === null) return [];
      return dedupeRealProducts(realProducts.filter((r) => voucherMap[r.id] === true));
    }
    if (tab === "fast") {
      // Real delivery signal only: lowest inside-Dhaka delivery
      // charge first (free delivery first of all). No invented
      // delivery times; the card shows the real charge.
      const charge = (r: RealProduct) =>
        r.deliveryInside === 0 ||
        (r.freeDeliveryAbove !== null && r.price >= r.freeDeliveryAbove)
          ? 0
          : (r.deliveryInside ?? Number.POSITIVE_INFINITY);
      return dedupeRealProducts([...realProducts].sort((a, b) => charge(a) - charge(b)));
    }
    // For You feed = the rotation queue while rotating: a product
    // swapped OUT of a section goes to the back of the queue and
    // must stay visible in the feed, not vanish from the homepage
    // until its next turn (Md, 2026-12-14).
    return rotActive ? rot.queue : sections.feed;
  }, [q, tab, quick, voucherMap, realProducts, sections, rotActive, rot.queue]);

  /* What the feed actually renders: matched products minus any
   * already shown in the sections above (search excepted — the
   * sections are hidden then, so nothing can repeat). */
  const realFiltered = useMemo(
    () =>
      q
        ? realMatched
        : realMatched.filter((r) => !visibleSectionIds.has(r.id)),
    [q, realMatched, visibleSectionIds]
  );

  const totalFound = realFiltered.length;
  const matchedFound = realMatched.length;

  const cartTotal = cart.reduce((s, p) => s + p.price, 0);

  const onQuickAction = (label: string) => {
    setQuery("");
    if (label === "Mega Deals" || label === "12.12") {
      setQuick(null);
      setTab("daily");
    } else {
      setQuick(label);
    }
    feedRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const collectVouchers = () => {
    if (collected) return;
    setCollected(true);
    showToast("Vouchers collected! 15% OFF + Free Delivery applied.");
  };


  const goToDeals = () => {
    setQuick(null);
    setTab("daily");
    setQuery("");
    feedRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  /** One card in the homepage feed: a real store product rendered
   * through the SAME homepage card design — same tokens, same
   * layout, same badges and price style. The card links to the
   * product's store page (/[store_slug]/[product_slug]). No button
   * under the card (Md's order 2026-12-12). Never the storefront's card or
   * sections: the homepage keeps its own design. */
  type FeedCard = {
    key: string;
    href: string;
    img: string | null;
    aspect: string;
    badges: ("FREE DELIVERY" | "VOUCHER MAX")[];
    title: string;
    coinTag: boolean;
    price: number;
    /** 0 = no discount line (only when a real offer exists). */
    discount: number;
    coinSave?: number;
    /** Rating/sold line after the star, e.g. "4.8 (118) · 524 Sold".
     * Null = no real reviews/sales yet: the card shows "New" instead
     * — a rating is never invented for a real product. */
    metaText: string | null;
    /** False when metaText is a plain label ("5 Sold", "New") with no star. */
    metaStar: boolean;
    /** Real products only: which store sells it. */
    storeLine?: string;
  };

  const realToFeed = (r: RealProduct): FeedCard => ({
    key: `real-${r.id}`,
    href: `/${encodeURIComponent(r.storeSlug)}/${encodeURIComponent(r.slug)}`,
    img: r.img,
    aspect: "aspect-square",
    badges: [
      ...(voucherMap?.[r.id] ? (["VOUCHER MAX"] as const) : []),
      ...(r.deliveryInside === 0 ||
      (r.freeDeliveryAbove !== null && r.price >= r.freeDeliveryAbove)
        ? (["FREE DELIVERY"] as const)
        : []),
    ],
    title: r.title,
    coinTag: false,
    price: r.price,
    discount: r.discount,
    metaText: r.rating && r.rating.count > 0
      ? `${r.rating.avg.toFixed(1)} (${r.rating.count})${
          r.sold > 0 ? `\u00A0\u00B7\u00A0${r.sold} Sold` : ""
        }`
      : r.sold > 0
        ? `${r.sold} Sold`
        : null,
    metaStar: r.rating !== null && r.rating.count > 0,
    storeLine:
      !quick && tab === "fast"
        ? r.deliveryInside === 0 ||
          (r.freeDeliveryAbove !== null && r.price >= r.freeDeliveryAbove)
          ? "Free delivery inside Dhaka"
          : r.deliveryInside !== null
            ? `Delivery inside Dhaka ${formatTaka(r.deliveryInside)}`
            : `Sold by ${r.storeName}`
        : `Sold by ${r.storeName}`,
  });

  const feedCard = (f: FeedCard, idx = 0) => (
    <article key={f.key} className="lb-card lb-rise mb-2 break-inside-avoid overflow-hidden rounded-lg border border-gray-200 bg-white" style={{ animationDelay: `${Math.min(idx, 11) * 45}ms` }}>
      <Link href={f.href} className="block">
        <div className={`relative w-full overflow-hidden ${f.aspect} bg-gray-100`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {/* Above-the-fold images load eagerly so the grid is not blank on first paint; the rest stay lazy. */}
          {f.img ? (
            <img src={f.img} alt={f.title} className="h-full w-full object-cover" loading={idx < 6 ? "eager" : "lazy"} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[12px] font-bold text-gray-400">
              No image
            </span>
          )}
          <div className="absolute bottom-0 left-0 flex">
            {f.badges.includes("FREE DELIVERY") && (
              <span className="px-1.5 py-0.5 text-[9px] font-bold text-white" style={{ backgroundColor: GREEN }}>
                FREE DELIVERY
              </span>
            )}
            {f.badges.includes("VOUCHER MAX") && (
              <span className="border px-1.5 py-0.5 text-[9px] font-bold" style={{ backgroundColor: "#fff", color: PINK, borderColor: PINK }}>
                VOUCHER MAX
              </span>
            )}
          </div>
        </div>
        <div className="rounded-b-lg bg-white p-2">
          <h3 className="text-[12px] leading-snug text-[#212121] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
            {f.coinTag && (
              <span className="mr-1 rounded px-1 py-0.5 text-[9px] font-bold" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
                🪙 COINS
              </span>
            )}
            {" "}
            {f.title}
          </h3>
          {f.storeLine && (
            <p className="mt-0.5 text-[10px] text-[#757575]">{f.storeLine}</p>
          )}
          <p className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[15px] font-bold" style={{ color: ORANGE }}>
              {formatTaka(f.price)}
            </span>
            {f.discount > 0 && (
              <span className="text-[11px] text-[#757575]">-{f.discount}%</span>
            )}
          </p>
          {f.coinSave !== undefined && (
            <span className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px]" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
              Coins save {formatTaka(f.coinSave)}
            </span>
          )}
          <p className="mt-1 flex items-center text-[10px] text-[#757575]">
            {f.metaText === null ? (
              "New"
            ) : (
              <>
                {f.metaStar && (
                  <>
                    <span style={{ color: GOLD }}>★</span>&nbsp;
                  </>
                )}
                {f.metaText}
              </>
            )}
          </p>
        </div>
      </Link>
    </article>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      {/* Desktop view toggle — desktop only, never overlaps the mobile header */}
      <div className="fixed right-3 top-3 z-[60] hidden lg:flex">
        <button
          onClick={() => setView(view === "mobile" ? "desktop" : "mobile")}
          className="rounded-full bg-white px-3 py-1.5 text-[12px] font-bold shadow-lg"
          style={{ color: PINK }}
        >
          {view === "mobile" ? "Full Desktop View (1200px)" : "Mobile App View (480px)"}
        </button>
      </div>

      <div
        className="mx-auto min-h-screen bg-white"
        style={
          view === "mobile"
            ? { maxWidth: 480, boxShadow: "0 0 40px rgba(0,0,0,0.12)" }
            : { maxWidth: 1200 }
        }
      >
        {/* ===== Section A: Sticky Search Header ===== */}
        <header className="sticky top-0 z-50 px-3 py-2" style={{ background: "linear-gradient(90deg, #FF005A 0%, #FF4D8D 55%, #FFF0F5 130%)", boxShadow: "0 2px 12px rgba(255,0,90,0.25)" }}>
          <div className="flex items-center gap-2">
            <div className="flex h-[38px] flex-1 items-center overflow-hidden rounded-lg bg-white" style={{ border: "1.5px solid #fff", boxShadow: "0 1px 6px rgba(0,0,0,0.12)" }}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={PLACEHOLDERS[phIdx]}
                className="min-w-0 flex-1 px-3 text-[13px] outline-none placeholder:text-gray-400"
              />
              <button
                aria-label="Search by image"
                onClick={() => showToast("Visual Search: Upload an image to find matching products")}
                className="shrink-0 px-2 text-lg leading-none text-gray-400"
              >
                📷
              </button>
              <button
                className="m-[2px] shrink-0 rounded-md px-[14px] py-[7px] text-[13px] font-bold text-white"
                style={{ backgroundColor: PINK }}
              >
                Search
              </button>
            </div>
            <div className="flex h-[38px] w-[38px] shrink-0 flex-col items-center justify-center rounded-lg bg-white text-[8px] font-extrabold leading-tight" style={{ color: PINK }}>
              <span>DIGITAL</span>
              <span>GOODS</span>
            </div>
          </div>
        </header>

        {/* ===== Section B: Trust Strip ===== */}
        <div className="flex h-[28px] items-center justify-evenly text-[11px] text-white" style={{ backgroundColor: "#2E2E2E" }}>
          <span>🛡️ Safe Payment</span>
          <span className="opacity-40">|</span>
          <span>🚚 Fast Delivery</span>
          <span className="opacity-40">|</span>
          <span>↩️ Free Return</span>
        </div>

        {/* ===== Section C: Quick-Action Icon Strip ===== */}
        <div className="flex gap-1 overflow-x-auto bg-white px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {QUICK_ACTIONS.map((a) => (
            <button key={a.label} onClick={() => onQuickAction(a.label)} className={`lb-quick flex min-w-[72px] shrink-0 flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-center ${quick === a.label ? "bg-pink-50" : ""}`}>
              <span
                className="lb-quick-icon flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-extrabold"
                style={{
                  backgroundColor: a.label === "12.12" || a.label === "Best Choice" ? YELLOW : a.label === "Mega Deals" ? "#E6F7F3" : "#FFF0F3",
                  color: a.label === "12.12" || a.label === "Best Choice" ? "#111" : PINK,
                }}
              >
                {a.icon}
              </span>
              <span className="text-[11px] font-bold text-gray-800">{a.label}</span>
              <span className="text-[9px] text-gray-500">{a.sub}</span>
            </button>
          ))}
        </div>

        {/* ===== Sections D–H: hidden while searching (instant live search view) ===== */}
        {!isSearching && (
          <>
        {/* ===== Section D: New User Voucher Box ===== */}
        <section className="lb-rise mx-[10px] my-2 rounded-[10px] bg-white p-[10px]" style={{ border: "1.5px solid #FF85A1" }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-bold text-gray-900">
              Welcome: 15% OFF + Free Delivery{" "}
              <span className="ml-1 rounded px-1 py-0.5 text-[10px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                12.12
              </span>
            </p>
            <button className="shrink-0 text-[11px] font-bold" style={{ color: PINK }}>
              More Voucher ›
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex flex-1 items-center">
              <div className="flex-1">
                <p className="text-[15px] font-bold" style={{ color: PINK }}>
                  Up to ৳ 100
                </p>
                <p className="text-[10px] text-gray-500">New User Exclusive</p>
              </div>
              <div className="mx-2 h-8 border-l border-dashed border-gray-300" />
              <div className="flex-1">
                <p className="text-[15px] font-bold" style={{ color: GREEN }}>
                  ৳95
                </p>
                <p className="text-[10px] text-gray-500">Save on Delivery</p>
              </div>
            </div>
            <button
              onClick={collectVouchers}
              className="shrink-0 rounded-full px-4 py-2 text-[12px] font-bold text-white"
              style={{
                background: collected ? GREEN : `linear-gradient(90deg, ${ORANGE}, ${PINK})`,
              }}
            >
              {collected ? "Collected ✓" : "Collect All"}
            </button>
          </div>
        </section>

        {/* ===== Section E: Hero Banner Carousel =====
            Original campaign banner (slide 1, unchanged) + Md's 3
            uploaded promo banners, auto-rotating every 2 seconds. */}
        <section
          className="relative mx-[10px] mb-2 overflow-hidden rounded-[10px]"
          onMouseEnter={() => setBannerPaused(true)}
          onMouseLeave={() => setBannerPaused(false)}
          onTouchStart={() => setBannerPaused(true)}
          onTouchEnd={() => setBannerPaused(false)}
          aria-label="Promotions"
        >
          <div
            className="flex transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${bannerIdx * 100}%)` }}
          >
            {/* Slide 1: original banner, kept as it was */}
            <div
              className="lb-banner lb-shine relative aspect-[12/5] w-full shrink-0 overflow-hidden p-4 text-white"
              style={{ background: "linear-gradient(120deg, #F51957 0%, #FF005A 45%, #2563EB 100%)" }}
            >
              <div className="flex h-full items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-white/85">Love Bazar</p>
                  <p className="text-[18px] font-extrabold leading-tight">12.12 GRAND YEAR END SALE</p>
                  <span className="mt-2 inline-block rounded-full bg-black px-3 py-1 text-[10px] font-bold text-white">
                    CAMPAIGN STARTS @ 11 DEC (8PM)
                  </span>
                </div>
                <div className="shrink-0 text-center">
                  <div className="lb-float text-4xl">🛍️</div>
                  <span className="mt-1 inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold" style={{ color: PINK }}>
                    ADD TO CART
                  </span>
                </div>
              </div>
            </div>
            {/* Slides 2-4: Md's uploaded banners (/banners/1..3) */}
            {[
              { src: "/banners/1", alt: "Your Business Online — Open Free Store in 2 Minutes", href: "/signup" },
              { src: "/banners/2", alt: "Flash Sale — Limited Time, Order Now", href: "#flash-sale" },
              { src: "/banners/3", alt: "Your Own Store — 25 Free Credits, Start Selling", href: "/signup" },
            ].map((b) => (
              <Link key={b.src} href={b.href} className="block aspect-[12/5] w-full shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={b.src}
                  alt={b.alt}
                  className="h-full w-full object-cover"
                  loading="eager"
                  draggable={false}
                />
              </Link>
            ))}
          </div>
          {/* Dots */}
          <div className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <button
                key={i}
                type="button"
                aria-label={`Banner ${i + 1}`}
                onClick={() => setBannerIdx(i)}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: bannerIdx === i ? 16 : 6,
                  backgroundColor: bannerIdx === i ? "#fff" : "rgba(255,255,255,0.55)",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.35)",
                }}
              />
            ))}
          </div>
        </section>

        <div
          ref={rotWrapRef}
          onMouseEnter={() => setRotPaused(true)}
          onMouseLeave={() => setRotPaused(false)}
          onTouchStart={() => setRotPaused(true)}
          onTouchEnd={() => setRotPaused(false)}
        >
        {/* ===== Section F: Daily Shera Deals ===== */}
        <section className="lb-rise mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">
              Daily Shera Deals{" "}
              <span className="ml-1 rounded px-1.5 py-0.5 text-[10px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                LOVE BAZAR
              </span>
            </p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Shop Now | Free Gift! ›
            </span>
          </div>
          {dealProducts.length === 0 ? (
            <p className="mt-2 py-3 text-center text-[12px] text-gray-500">{realLoaded ? "No products yet — sellers are adding products." : ""}</p>
          ) : (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {dealProducts.map((d, di) => (
              <Link key={`${d.id}-${di}`} href={`/${encodeURIComponent(d.storeSlug)}/${encodeURIComponent(d.slug)}`} className="lb-card lb-swap block overflow-hidden rounded-md" style={{ animationDelay: rotTick === 0 ? `${di * 70}ms` : "0ms" }}>
                <div className="relative overflow-hidden rounded-md">
                  {d.img ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={d.img} alt={d.title} className="lb-kenburns aspect-square w-full object-cover" style={{ animationDelay: `${-di * 1.7}s` }} loading="lazy" />
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400">
                      No image
                    </span>
                  )}
                  <span className="lb-shine-bar" style={{ animationDelay: `${di * 1.3}s` }} />
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span key={d.id} className="lb-price text-[13px] font-bold text-gray-900">{formatTaka(d.price)}</span>
                  {d.discount > 0 && (
                    <span className="lb-badge inline-block rounded px-1 py-0.5 text-[10px] font-extrabold text-[#111]" style={{ backgroundColor: YELLOW, animationDelay: `${di * 0.3}s` }}>
                      -{d.discount}%
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
          )}
        </section>

        {/* ===== Section G: Flash Sale ===== */}
        <section id="flash-sale" className="lb-rise mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">
              <Zap className="lb-zap mr-1 inline h-4 w-4 align-[-2px]" style={{ color: ORANGE }} />
              Flash Sale{" "}
              <span className="ml-1 inline-flex items-center gap-0.5 text-[13px] font-bold" style={{ color: PINK }}>
                <span className="rounded bg-pink-100 px-1.5 py-0.5">{hh}</span>:
                <span className="rounded bg-pink-100 px-1.5 py-0.5">{mm}</span>:
                <span className="rounded bg-pink-100 px-1.5 py-0.5">{ss}</span>
              </span>
            </p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Shop More ›
            </span>
          </div>
          {flashProducts.length === 0 ? (
            <p className="mt-2 py-3 text-center text-[12px] text-gray-500">{realLoaded ? "No products yet — sellers are adding products." : ""}</p>
          ) : (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {flashProducts.map((f, fi) => (
              <Link key={`${f.id}-${fi}`} href={`/${encodeURIComponent(f.storeSlug)}/${encodeURIComponent(f.slug)}`} className="lb-card lb-swap block overflow-hidden rounded-lg border border-gray-200 bg-white" style={{ animationDelay: rotTick === 0 ? `${fi * 70}ms` : "0ms" }}>
                <div className="relative overflow-hidden">
                  {f.img ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={f.img} alt={f.title} className="lb-kenburns aspect-square w-full object-cover" style={{ animationDelay: `${-fi * 1.7 - 0.8}s` }} loading="lazy" />
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400">
                      No image
                    </span>
                  )}
                  <span className="lb-shine-bar" style={{ animationDelay: `${fi * 1.3 + 0.6}s` }} />
                  {f.discount > 0 && (
                    <span className="lb-badge absolute left-1 top-1 rounded px-1 py-0.5 text-[10px] font-extrabold text-white" style={{ backgroundColor: PINK, animationDelay: `${fi * 0.3}s` }}>
                      -{f.discount}%
                    </span>
                  )}
                </div>
                <p className="px-1.5 pb-1.5 pt-1 text-[13px] font-bold text-gray-900"><span key={f.id} className="lb-price">{formatTaka(f.price)}</span></p>
              </Link>
            ))}
          </div>
          )}
        </section>

        {/* ===== Section H: Top Ranking ===== */}
        <section className="lb-rise mx-[10px] mb-2 rounded-[10px] bg-white p-[10px]">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold text-gray-900">Top Ranking</p>
            <span className="text-[11px] font-bold" style={{ color: ORANGE }}>
              12.12 Discover More Rankings ›
            </span>
          </div>
          {rankingProducts.length === 0 ? (
            <p className="mt-2 py-3 text-center text-[12px] text-gray-500">{realLoaded ? "No products yet — sellers are adding products." : ""}</p>
          ) : (
          <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {rankingProducts.map((r, i) => (
              <Link key={`${r.id}-${i}`} href={`/${encodeURIComponent(r.storeSlug)}/${encodeURIComponent(r.slug)}`} className="lb-card lb-swap block w-[110px] shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-white" style={{ animationDelay: rotTick === 0 ? `${i * 70}ms` : "0ms" }}>
                <p className="truncate bg-gray-100 px-2 py-1 text-[11px] font-bold text-gray-700">{r.categoryName ?? r.storeName}</p>
                <div className="relative overflow-hidden">
                  {r.img ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={r.img} alt={r.title} className="lb-kenburns aspect-square w-full object-cover" style={{ animationDelay: `${-i * 1.7 - 1.6}s` }} loading="lazy" />
                  ) : (
                    <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400">
                      No image
                    </span>
                  )}
                  <span className="lb-shine-bar" style={{ animationDelay: `${i * 1.3 + 1.2}s` }} />
                  <span className="lb-badge absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-yellow-400 text-[11px] font-extrabold text-black shadow" style={{ animationDelay: `${i * 0.3}s` }}>
                    #{i + 1}
                  </span>
                </div>
              </Link>
            ))}
          </div>
          )}
        </section>
        </div>
          </>
        )}

        {/* Search Results header — shown instantly at the top while typing */}
        {isSearching && (
          <div className="mx-[10px] mt-2 flex items-center justify-between rounded-[10px] bg-white p-3" style={{ border: "1px solid #EAEAEA" }}>
            <p className="text-[14px] font-extrabold text-gray-900">
              Search Results for “{query.trim()}”
            </p>
            <span className="rounded-full px-2.5 py-1 text-[11px] font-bold text-white" style={{ backgroundColor: ORANGE }}>
              {`${totalFound} found`}
            </span>
          </div>
        )}

        {/* ===== Section I: Sticky Filter Tabs + Masonry Feed ===== */}
        <div ref={feedRef} className="sticky top-[54px] z-40 flex gap-1 overflow-x-auto bg-white px-2 py-2 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => { setQuick(null); setTab(t.key); }}
              className={`lb-tab shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold ${!quick && tab === t.key ? "border-b-2" : "text-gray-500"}`}
              style={!quick && tab === t.key ? { color: PINK, borderColor: PINK } : undefined}
            >
              {t.label}
            </button>
          ))}
        </div>

        <main className="columns-2 gap-2 px-[10px] pb-[110px] pt-2" style={{ backgroundColor: CANVAS }}>
          {!realLoaded && (
            <div className="mb-2 [column-span:all]">
              <ProductGridSkeleton count={8} />
            </div>
          )}
          {realLoaded && totalFound === 0 && isSearching && (
            <p className="mb-2 rounded-lg bg-white p-4 text-center text-[13px] text-gray-500 [column-span:all]">
              No products match “{query}”. Try another search.
            </p>
          )}
          {realLoaded && totalFound === 0 && !isSearching && realProducts.length > 0 && (
            <p className="mb-2 rounded-lg bg-white p-4 text-center text-[13px] text-gray-500 [column-span:all]">
              {matchedFound > 0 || (!quick && tab === "foryou")
                ? "All matching products are shown in the sections above."
                : quick
                ? `No ${quick} products yet.`
                : tab === "voucher"
                  ? voucherMap === null
                    ? "Checking vouchers…"
                    : "No voucher products yet."
                  : tab === "daily"
                    ? "No deals with a discount yet."
                    : "No products in this tab yet."}
            </p>
          )}
          {realLoaded && totalFound === 0 && !isSearching && realProducts.length === 0 && (
            <div className="mb-2 rounded-lg bg-white p-6 text-center shadow-sm [column-span:all]">
              <p className="text-[15px] font-extrabold text-gray-900">No products yet</p>
              <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                Sellers are setting up their shops on Love Bazar. New products will appear here soon.
              </p>
              <Link
                href="/account"
                className="mt-3 inline-block rounded-full px-4 py-2 text-[12px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                Open your free shop
              </Link>
            </div>
          )}
          {/* Real store products only (Daraz model). */}
          {realFiltered.map((r, i) => feedCard(realToFeed(r), i))}

        </main>

        {/* ===== Enterprise Trust Footer ===== */}
        {/* pb grows while the floating login bar is shown, so the bar never covers the footer. */}
        <footer className={loginBar ? "bg-white pb-[132px] pt-5" : "bg-white pb-[75px] pt-5"} style={{ borderTop: "1px solid #EAEAEA" }}>
          <div className="px-4">
            <p className="flex items-center gap-2 text-[16px] font-extrabold text-gray-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[13px] font-extrabold text-white" style={{ backgroundColor: ORANGE }}>
                LB
              </span>
              Love Bazar
            </p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-gray-500">
              বাংলাদেশের বিশ্বস্ত মাল্টি-ভেন্ডর অনলাইন মার্কেটপ্লেস
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <p className="text-[13px] font-extrabold text-gray-900">Customer Care</p>
                <ul className="mt-2 space-y-1.5 text-[12px] text-gray-600">
                  <li><Link href="/account" className="hover:text-[#FF005A]">Track My Order</Link></li>
                  <li><span>7-Day Easy Return</span></li>
                  <li><span>Open Box Delivery Policy</span></li>
                  <li><span>Help Center</span></li>
                </ul>
              </div>
              <div>
                <p className="text-[13px] font-extrabold text-gray-900">Earn With Love Bazar</p>
                <ul className="mt-2 space-y-1.5 text-[12px] text-gray-600">
                  <li><Link href="/account" className="hover:text-[#FF005A]">Become a Seller (0% Commission)</Link></li>
                  <li><span>Reseller Program</span></li>
                  <li><span>Seller Guidelines</span></li>
                </ul>
              </div>
            </div>
            <p className="mt-4 text-[12px] font-bold text-gray-700">We accept</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["bKash", "Nagad", "Rocket", "Cash on Delivery", "Visa / Mastercard"].map((pay) => (
                <span key={pay} className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-bold text-gray-700">
                  {pay}
                </span>
              ))}
            </div>
          </div>
          <p className="mt-5 border-t border-gray-100 px-4 pt-3 text-center text-[11px] text-gray-400">
            © 2026 Love Bazar Bangladesh. All Rights Reserved.
          </p>
        </footer>

        {/* ===== Section J: Floating Login Bar ===== */}
        {loginBar && (
          <div className="fixed left-1/2 z-40 flex w-[min(460px,calc(100%-16px))] -translate-x-1/2 items-center justify-between gap-2 rounded-full px-3 py-2 shadow-lg" style={{ bottom: "calc(62px + env(safe-area-inset-bottom))", backgroundColor: "rgba(28,28,28,0.94)" }}>
            <span className="text-[12px] text-white">Log in for exclusive deals &amp; faster checkout.</span>
            <span className="flex shrink-0 items-center gap-1">
              <a
                href="/account"
                className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                LOG IN NOW
              </a>
              <button onClick={dismissLoginBar} className="px-1 text-[16px] leading-none text-white" aria-label="Dismiss">
                ×
              </button>
            </span>
          </div>
        )}

        {/* ===== Fixed Bottom Navigation ===== */}
        <nav
          className="fixed bottom-0 left-1/2 z-50 flex w-[min(480px,100%)] -translate-x-1/2 items-center justify-around border-t border-gray-200 bg-white"
          style={{ minHeight: 54, paddingBottom: "env(safe-area-inset-bottom)" }}
          aria-label="Main"
        >
          <a href="/" className="flex flex-col items-center text-[10px] font-bold" style={{ color: ORANGE }}>
            <span className="text-lg leading-none">🏠</span>Home
          </a>
          <button onClick={() => setChatOpen(true)} className="flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">💬</span>Messages
          </button>
          <button
            onClick={goToDeals}
            className="relative -mt-6 flex h-12 w-12 flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-white text-white shadow-lg"
            style={{ background: `linear-gradient(135deg, ${ORANGE}, ${PINK})` }}
            aria-label="Today's deal"
          >
            <span className="text-[13px] font-extrabold leading-none">LB</span>
            <span className="text-[8px] font-bold leading-tight">DEALS</span>
          </button>
          <button onClick={() => setCartOpen(true)} className="relative flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">🛒</span>Cart
            {cart.length > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                {cart.length}
              </span>
            )}
          </button>
          <a href="/account" className="flex flex-col items-center text-[10px] text-gray-500">
            <span className="text-lg leading-none">👤</span>Account
          </a>
        </nav>

        {/* ===== Cart Drawer ===== */}
        {cartOpen && (
          <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40" onClick={() => setCartOpen(false)}>
            <div className="w-[min(480px,100%)] rounded-t-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-bold">Your Cart ({cart.length})</p>
                <button onClick={() => setCartOpen(false)} className="text-xl leading-none text-gray-500" aria-label="Close cart">
                  ×
                </button>
              </div>
              {cart.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-gray-500">Your cart is empty.</p>
              ) : (
                <>
                  <div className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
                    {cart.map((c, i) => (
                      <div key={`${c.id}-${i}`} className="flex items-center gap-2 rounded-lg border border-gray-100 p-2">
                        {c.img ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={c.img} alt={c.title} className="h-12 w-12 rounded object-cover" />
                        ) : (
                          <span className="flex h-12 w-12 items-center justify-center rounded bg-gray-100 text-[9px] font-bold text-gray-400">
                            No image
                          </span>
                        )}
                        <p className="min-w-0 flex-1 text-[12px] leading-snug">{c.title}</p>
                        <span className="text-[13px] font-bold" style={{ color: ORANGE }}>
                          {formatTaka(c.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t pt-3">
                    <span className="text-[13px] font-bold">Total</span>
                    <span className="text-[16px] font-extrabold" style={{ color: ORANGE }}>
                      {formatTaka(cartTotal)}
                    </span>
                  </div>
                  <button
                    onClick={() => showToast("Checkout is COD — place your order from the product page.")}
                    className="mt-3 w-full rounded-full py-2.5 text-[14px] font-bold text-white"
                    style={{ backgroundColor: ORANGE }}
                  >
                    Checkout (COD)
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* ===== Messages: customer seller-chat inbox (Md, 2026-12-12) ===== */}
        {chatOpen && <CustomerInboxPanel onClose={() => setChatOpen(false)} />}

        {/* ===== Toast ===== */}
        {toast && (
          <div className="fixed bottom-[120px] left-1/2 z-[80] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2.5 text-center text-[12px] text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
