"use client";

/**
 * Love Bazar SaaS — Part 4: Vendor Dashboard
 * Route: app/dashboard/page.tsx
 *
 * The logged-in vendor is the Supabase Auth user (auth.uid() = vendors.id).
 * Wallet + stats, bKash/Nagad credit recharge, Add Product + instant link
 * generator, and Marketing & Pixel settings — all in one page.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

// Base URL used for every public link this dashboard generates.
// Set NEXT_PUBLIC_SITE_URL to the real domain in production.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://platform.com";

// TODO (admin): replace these with the REAL admin bKash / Nagad numbers
// that vendors must send money to. Vendors copy them from the modal.
const ADMIN_BKASH_NUMBER = "01XXXXXXXXX";
const ADMIN_NAGAD_NUMBER = "01XXXXXXXXX";

// 1 Credit = ৳1
const CREDIT_PRICE_BDT = 1;

type RechargePackage = {
  id: string;
  label: string;
  credits: number;
  bonus: number;
  priceBdt: number;
};

const RECHARGE_PACKAGES: RechargePackage[] = [
  { id: "starter", label: "Starter Pack", credits: 100, bonus: 0, priceBdt: 100 },
  { id: "growth", label: "Growth Pack", credits: 500, bonus: 25, priceBdt: 500 },
  { id: "pro", label: "Pro Pack", credits: 1000, bonus: 100, priceBdt: 1000 },
  { id: "custom", label: "Custom Amount", credits: 0, bonus: 0, priceBdt: 0 },
];

const BD_MOBILE_RE = /^01[3-9]\d{8}$/;

/* ------------------------------------------------------------------ */
/* Types (match the Part 1 schema exactly)                             */
/* ------------------------------------------------------------------ */

type Vendor = {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  store_name: string | null;
  store_slug: string;
  logo_url: string | null;
  credit_balance: number;
  fb_pixel_id: string | null;
  fb_capi_token: string | null;
  tiktok_pixel_id: string | null;
  whatsapp_number: string | null;
  is_active: boolean;
};

type ProductRow = {
  id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[];
};

type OrderRow = {
  id: string;
  is_unlocked: boolean;
  order_status: string;
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

let supabaseClient: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
  // Cookie-based client (@supabase/ssr) — the session is shared with
  // the middleware, so the /dashboard guard sees a logged-in vendor.
  // (The plain supabase-js client keeps its session in localStorage,
  // which the middleware cannot read.)
  supabaseClient = createBrowserClient(url, key);
  return supabaseClient;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

function formatBdt(n: number): string {
  return `৳${n.toLocaleString("en-IN")}`;
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function VendorDashboardPage() {
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notSignedIn, setNotSignedIn] = useState(false);

  const [activeTab, setActiveTab] = useState<"add" | "products" | "pixels">(
    "add"
  );

  /* ---------- Recharge modal state ---------- */
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [rechargePkg, setRechargePkg] = useState<string>("growth");
  const [customCredits, setCustomCredits] = useState("");
  const [payMethod, setPayMethod] = useState<"bkash" | "nagad">("bkash");
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [rechargeSuccess, setRechargeSuccess] = useState(false);
  const [rechargeBusy, setRechargeBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  /* ---------- Add Product form state ---------- */
  const [pTitle, setPTitle] = useState("");
  const [pSlug, setPSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [pRegular, setPRegular] = useState("");
  const [pOffer, setPOffer] = useState("");
  const [pStock, setPStock] = useState("10");
  const [pImages, setPImages] = useState<string[]>([""]);
  const [pVideo, setPVideo] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pBullets, setPBullets] = useState<string[]>([""]);
  const [pReviewImages, setPReviewImages] = useState<string[]>([""]);
  const [pDelIn, setPDelIn] = useState("60");
  const [pDelOut, setPDelOut] = useState("120");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [savedLinks, setSavedLinks] = useState<{
    landing: string;
    store: string;
    title: string;
  } | null>(null);

  /* ---------- Pixel settings form state ---------- */
  const [sPixel, setSPixel] = useState("");
  const [sCapi, setSCapi] = useState("");
  const [sTiktok, setSTiktok] = useState("");
  const [sWhatsapp, setSWhatsapp] = useState("");
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);

  /* ---------- Load vendor + data ---------- */
  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotSignedIn(false);
    try {
      const supabase = getSupabase();
      const { data: auth } = await supabase.auth.getUser();
      const user = auth?.user;
      if (!user) {
        setNotSignedIn(true);
        setLoading(false);
        return;
      }
      const { data: v, error: vErr } = await supabase
        .from("vendors")
        .select("*")
        .eq("id", user.id)
        .single();
      if (vErr || !v) {
        setLoadError(
          "Could not load your vendor profile. Please complete your store setup first."
        );
        setLoading(false);
        return;
      }
      const vendorRow = v as Vendor;
      setVendor(vendorRow);
      setSPixel(vendorRow.fb_pixel_id ?? "");
      setSCapi(vendorRow.fb_capi_token ?? "");
      setSTiktok(vendorRow.tiktok_pixel_id ?? "");
      setSWhatsapp(vendorRow.whatsapp_number ?? "");

      const [prodRes, ordRes] = await Promise.all([
        supabase
          .from("products")
          .select("id,title,slug,regular_price,offer_price,stock_quantity,images")
          .eq("vendor_id", user.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("orders")
          .select("id,is_unlocked,order_status")
          .eq("vendor_id", user.id),
      ]);
      if (!prodRes.error && prodRes.data) setProducts(prodRes.data as ProductRow[]);
      if (!ordRes.error && ordRes.data) setOrders(ordRes.data as OrderRow[]);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  /* ---------- Derived stats ---------- */
  const stats = useMemo(() => {
    return {
      totalOrders: orders.length,
      unlockedOrders: orders.filter((o) => o.is_unlocked).length,
      pendingOrders: orders.filter((o) => o.order_status === "pending").length,
      totalProducts: products.length,
    };
  }, [orders, products]);

  const selectedPackage =
    RECHARGE_PACKAGES.find((p) => p.id === rechargePkg) ?? RECHARGE_PACKAGES[1];

  const rechargeCredits =
    rechargePkg === "custom"
      ? Math.max(0, parseInt(customCredits || "0", 10) || 0)
      : selectedPackage.credits + selectedPackage.bonus;

  const rechargePriceBdt =
    rechargePkg === "custom"
      ? rechargeCredits * CREDIT_PRICE_BDT
      : selectedPackage.priceBdt;

  /* ---------- Copy helper with feedback ---------- */
  const handleCopy = async (key: string, text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  /* ---------- Recharge submit ---------- */
  const submitRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setRechargeError(null);
    if (!vendor) return;
    if (rechargeCredits <= 0) {
      setRechargeError("Please choose a package or enter a custom credit amount.");
      return;
    }
    if (!BD_MOBILE_RE.test(senderNumber.trim())) {
      setRechargeError("Enter a valid 11-digit sender mobile number (01XXXXXXXXX).");
      return;
    }
    if (!trxId.trim()) {
      setRechargeError("Enter the Transaction ID (TrxID) from your bKash/Nagad payment.");
      return;
    }
    setRechargeBusy(true);
    try {
      const supabase = getSupabase();
      const { error } = await supabase.from("credit_transactions").insert({
        vendor_id: vendor.id,
        amount: rechargeCredits,
        transaction_type: "recharge",
        payment_method: payMethod,
        sender_number: senderNumber.trim(),
        trx_id: trxId.trim(),
        status: "pending",
      });
      if (error) throw error;
      setRechargeSuccess(true);
      setSenderNumber("");
      setTrxId("");
      setCustomCredits("");
    } catch (err) {
      setRechargeError(
        err instanceof Error ? err.message : "Could not submit the recharge request."
      );
    } finally {
      setRechargeBusy(false);
    }
  };

  const closeRecharge = () => {
    setRechargeOpen(false);
    setRechargeError(null);
    setRechargeSuccess(false);
  };

  /* ---------- Add Product: title -> slug ---------- */
  const onTitleChange = (value: string) => {
    setPTitle(value);
    if (!slugTouched) setPSlug(slugify(value));
  };

  const updateListItem = (
    list: string[],
    setList: (v: string[]) => void,
    index: number,
    value: string
  ) => {
    const next = [...list];
    next[index] = value;
    setList(next);
  };

  const addListItem = (list: string[], setList: (v: string[]) => void) => {
    setList([...list, ""]);
  };

  const removeListItem = (
    list: string[],
    setList: (v: string[]) => void,
    index: number
  ) => {
    if (list.length <= 1) {
      setList([""]);
      return;
    }
    setList(list.filter((_, i) => i !== index));
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSavedLinks(null);
    if (!vendor) return;

    const title = pTitle.trim();
    const slug = slugify(pSlug.trim());
    const regular = parseFloat(pRegular);
    const offer = pOffer.trim() === "" ? null : parseFloat(pOffer);
    const stock = parseInt(pStock || "0", 10);
    const delIn = parseFloat(pDelIn || "0");
    const delOut = parseFloat(pDelOut || "0");
    const images = pImages.map((s) => s.trim()).filter(Boolean);
    const bullets = pBullets.map((s) => s.trim()).filter(Boolean);
    const reviewImages = pReviewImages.map((s) => s.trim()).filter(Boolean);

    if (!title) return setSaveError("Product title is required.");
    if (!slug) return setSaveError("Product slug is required.");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
      return setSaveError("Slug may only use lowercase letters, numbers and hyphens.");
    if (!Number.isFinite(regular) || regular <= 0)
      return setSaveError("Enter a valid regular price greater than 0.");
    if (offer !== null && (!Number.isFinite(offer) || offer <= 0 || offer > regular))
      return setSaveError("Offer price must be greater than 0 and not more than the regular price.");
    if (!Number.isInteger(stock) || stock < 0)
      return setSaveError("Stock quantity must be 0 or more.");
    if (images.length === 0)
      return setSaveError("Add at least one product image URL.");
    if (!Number.isFinite(delIn) || delIn < 0 || !Number.isFinite(delOut) || delOut < 0)
      return setSaveError("Delivery charges must be 0 or more.");

    setSaveBusy(true);
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from("products")
        .insert({
          vendor_id: vendor.id,
          title,
          slug,
          regular_price: regular,
          offer_price: offer,
          stock_quantity: stock,
          images,
          video_url: pVideo.trim() || null,
          description: pDesc.trim(),
          bullet_benefits: bullets,
          review_images: reviewImages,
          delivery_inside_dhaka: delIn,
          delivery_outside_dhaka: delOut,
          is_active: true,
        })
        .select("id,title,slug,regular_price,offer_price,stock_quantity,images")
        .single();
      if (error) {
        if (error.code === "23505")
          throw new Error("A product with this slug already exists. Change the slug and try again.");
        throw error;
      }
      const row = data as ProductRow;
      setProducts((prev) => [row, ...prev]);
      setSavedLinks({
        landing: `${SITE_URL}/${vendor.store_slug}/${slug}`,
        store: `${SITE_URL}/${vendor.store_slug}`,
        title,
      });
      // Reset the form but keep the success link box visible.
      setPTitle("");
      setPSlug("");
      setSlugTouched(false);
      setPRegular("");
      setPOffer("");
      setPStock("10");
      setPImages([""]);
      setPVideo("");
      setPDesc("");
      setPBullets([""]);
      setPReviewImages([""]);
      setPDelIn("60");
      setPDelOut("120");
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not save the product."
      );
    } finally {
      setSaveBusy(false);
    }
  };

  /* ---------- Pixel settings save ---------- */
  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    if (!vendor) return;
    setSettingsBusy(true);
    try {
      const supabase = getSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({
          fb_pixel_id: sPixel.trim() || null,
          fb_capi_token: sCapi.trim() || null,
          tiktok_pixel_id: sTiktok.trim() || null,
          whatsapp_number: sWhatsapp.trim() || null,
        })
        .eq("id", vendor.id);
      if (error) throw error;
      setVendor((prev) =>
        prev
          ? {
              ...prev,
              fb_pixel_id: sPixel.trim() || null,
              fb_capi_token: sCapi.trim() || null,
              tiktok_pixel_id: sTiktok.trim() || null,
              whatsapp_number: sWhatsapp.trim() || null,
            }
          : prev
      );
      setSettingsMsg("Pixel & WhatsApp settings saved.");
    } catch (err) {
      setSettingsMsg(
        err instanceof Error ? err.message : "Could not save settings."
      );
    } finally {
      setSettingsBusy(false);
    }
  };

  /* ---------- Render states ---------- */
  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <p className="text-center text-sm text-gray-500">Loading your dashboard…</p>
      </main>
    );
  }

  if (notSignedIn) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-gray-900">Please sign in</h1>
          <p className="mt-2 text-sm text-gray-600">
            You need a vendor account to open the dashboard.
          </p>
          <a
            href="/login"
            className="mt-5 inline-block rounded-full bg-[#F85606] px-6 py-3 text-sm font-semibold text-white"
          >
            Go to Login
          </a>
        </div>
      </main>
    );
  }

  if (loadError || !vendor) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <h1 className="text-xl font-bold text-red-800">Something went wrong</h1>
          <p className="mt-2 text-sm text-red-700">{loadError ?? "Vendor profile not found."}</p>
          <button
            onClick={loadAll}
            className="mt-5 rounded-full bg-gray-900 px-6 py-3 text-sm font-semibold text-white"
          >
            Try Again
          </button>
        </div>
      </main>
    );
  }

  const storeLink = `${SITE_URL}/${vendor.store_slug}`;

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      {/* ---------- Header ---------- */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">
            {vendor.store_name ?? "My Store"}
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Welcome back, {vendor.full_name ?? "Seller"} ·{" "}
            <a
              href={storeLink}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[#F85606] underline"
            >
              {storeLink.replace("https://", "")}
            </a>
          </p>
        </div>
        <a
          href={storeLink}
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700"
        >
          View My Store
        </a>
      </div>

      {/* ---------- 1. Wallet & quick stats ---------- */}
      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-gray-900 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Credit Balance
          </p>
          <p className="mt-2 text-4xl font-extrabold">
            {vendor.credit_balance}
            <span className="ml-2 text-base font-semibold text-gray-300">Credits</span>
          </p>
          <p className="mt-1 text-xs text-gray-400">
            1 Credit = ৳1 · 5 Credits unlocks one order
          </p>
          <button
            onClick={() => setRechargeOpen(true)}
            className="mt-4 w-full rounded-full bg-[#F85606] px-5 py-3 text-sm font-bold text-white hover:bg-[#e04d05]"
          >
            Recharge Credits
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:col-span-2">
          {[
            { label: "Total Orders", value: stats.totalOrders },
            { label: "Unlocked Orders", value: stats.unlockedOrders },
            { label: "Pending Orders", value: stats.pendingOrders },
            { label: "Total Products", value: stats.totalProducts },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
            >
              <p className="text-3xl font-extrabold text-gray-900">{s.value}</p>
              <p className="mt-1 text-xs font-medium text-gray-500">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Tabs ---------- */}
      <div className="mt-8 flex gap-2 overflow-x-auto border-b border-gray-200 pb-px">
        {(
          [
            { id: "add", label: "Add Product" },
            { id: "products", label: "My Products" },
            { id: "pixels", label: "Marketing & Pixels" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`whitespace-nowrap rounded-t-lg px-4 py-2.5 text-sm font-semibold ${
              activeTab === t.id
                ? "border-b-2 border-[#F85606] text-[#F85606]"
                : "text-gray-500 hover:text-gray-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ---------- 3. Add Product form ---------- */}
      {activeTab === "add" && (
        <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-gray-900">Add Product & Build Landing Page</h2>
          <p className="mt-1 text-sm text-gray-600">
            Fill in the product details. When you save, we generate your
            high-converting landing page link instantly.
          </p>

          {savedLinks && (
            <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4">
              <p className="font-bold text-green-800">
                Product published: {savedLinks.title}
              </p>
              <p className="mt-1 text-sm text-green-700">
                Share these links on Facebook / TikTok to start getting orders.
              </p>
              <div className="mt-3 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-green-800">
                    Single-Product Landing Page Link
                  </p>
                  <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                    <input
                      readOnly
                      value={savedLinks.landing}
                      className="min-w-0 flex-1 rounded-lg border border-green-300 bg-white px-3 py-2 text-sm text-gray-800"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleCopy("landing", savedLinks.landing)}
                        className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white"
                      >
                        {copiedKey === "landing" ? "Copied!" : "Copy"}
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Order now: ${savedLinks.landing}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-[#25D366] px-4 py-2 text-sm font-semibold text-white"
                      >
                        WhatsApp Share
                      </a>
                    </div>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-green-800">Full Store Link</p>
                  <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                    <input
                      readOnly
                      value={savedLinks.store}
                      className="min-w-0 flex-1 rounded-lg border border-green-300 bg-white px-3 py-2 text-sm text-gray-800"
                    />
                    <button
                      onClick={() => handleCopy("store", savedLinks.store)}
                      className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white"
                    >
                      {copiedKey === "store" ? "Copied!" : "Copy"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={saveProduct} className="mt-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Product Title *</span>
                <input
                  value={pTitle}
                  onChange={(e) => onTitleChange(e.target.value)}
                  placeholder="e.g. Premium Leather Wallet"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">
                  Product Slug * <span className="font-normal text-gray-400">(auto-generated, editable)</span>
                </span>
                <input
                  value={pSlug}
                  onChange={(e) => {
                    setPSlug(e.target.value);
                    setSlugTouched(true);
                  }}
                  placeholder="premium-leather-wallet"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Regular Price (৳) *</span>
                <input
                  value={pRegular}
                  onChange={(e) => setPRegular(e.target.value)}
                  inputMode="decimal"
                  placeholder="1200"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Offer Price (৳)</span>
                <input
                  value={pOffer}
                  onChange={(e) => setPOffer(e.target.value)}
                  inputMode="decimal"
                  placeholder="899 (leave empty for no offer)"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Stock Quantity *</span>
                <input
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  inputMode="numeric"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Video URL (YouTube / Facebook)</span>
                <input
                  value={pVideo}
                  onChange={(e) => setPVideo(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Inside Dhaka Delivery Charge (৳)</span>
                <input
                  value={pDelIn}
                  onChange={(e) => setPDelIn(e.target.value)}
                  inputMode="decimal"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">Outside Dhaka Delivery Charge (৳)</span>
                <input
                  value={pDelOut}
                  onChange={(e) => setPDelOut(e.target.value)}
                  inputMode="decimal"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Short Description</span>
              <textarea
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                rows={4}
                placeholder="Describe the product, its material, and why customers will love it."
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </label>

            <div>
              <span className="text-sm font-semibold text-gray-700">Product Image URLs *</span>
              <div className="mt-1 space-y-2">
                {pImages.map((img, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      value={img}
                      onChange={(e) => updateListItem(pImages, setPImages, i, e.target.value)}
                      placeholder="https://.../product-image.jpg"
                      className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeListItem(pImages, setPImages, i)}
                      className="rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => addListItem(pImages, setPImages)}
                className="mt-2 text-sm font-semibold text-[#F85606]"
              >
                + Add another image URL
              </button>
            </div>

            <div>
              <span className="text-sm font-semibold text-gray-700">Bullet Benefits (one per line)</span>
              <div className="mt-1 space-y-2">
                {pBullets.map((b, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      value={b}
                      onChange={(e) => updateListItem(pBullets, setPBullets, i, e.target.value)}
                      placeholder="e.g. 100% genuine leather"
                      className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeListItem(pBullets, setPBullets, i)}
                      className="rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => addListItem(pBullets, setPBullets)}
                className="mt-2 text-sm font-semibold text-[#F85606]"
              >
                + Add another benefit
              </button>
            </div>

            <div>
              <span className="text-sm font-semibold text-gray-700">Review Image URLs (customer review screenshots)</span>
              <div className="mt-1 space-y-2">
                {pReviewImages.map((img, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      value={img}
                      onChange={(e) => updateListItem(pReviewImages, setPReviewImages, i, e.target.value)}
                      placeholder="https://.../review-screenshot.jpg"
                      className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => removeListItem(pReviewImages, setPReviewImages, i)}
                      className="rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => addListItem(pReviewImages, setPReviewImages)}
                className="mt-2 text-sm font-semibold text-[#F85606]"
              >
                + Add another review image
              </button>
            </div>

            {saveError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                {saveError}
              </p>
            )}

            <button
              type="submit"
              disabled={saveBusy}
              className="w-full rounded-full bg-[#F85606] px-6 py-3.5 text-sm font-bold text-white disabled:opacity-50 sm:w-auto"
            >
              {saveBusy ? "Publishing…" : "Publish Product & Generate Link"}
            </button>
          </form>
        </section>
      )}

      {/* ---------- My Products ---------- */}
      {activeTab === "products" && (
        <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-gray-900">My Products</h2>
          {products.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">
              You have no products yet. Add your first product from the Add Product tab.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100">
              {products.map((p) => {
                const link = `${SITE_URL}/${vendor.store_slug}/${p.slug}`;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                    {p.images?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.images[0]}
                        alt={p.title}
                        className="h-12 w-12 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 text-xs font-bold text-gray-500">
                        No img
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-900">{p.title}</p>
                      <p className="text-xs text-gray-500">
                        {p.offer_price ? (
                          <>
                            <span className="font-bold text-[#F85606]">{formatBdt(p.offer_price)}</span>{" "}
                            <s>{formatBdt(p.regular_price)}</s>
                          </>
                        ) : (
                          <span className="font-bold text-gray-900">{formatBdt(p.regular_price)}</span>
                        )}{" "}
                        · Stock: {p.stock_quantity}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleCopy(`p-${p.id}`, link)}
                        className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700"
                      >
                        {copiedKey === `p-${p.id}` ? "Copied!" : "Copy Link"}
                      </button>
                      <a
                        href={link}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white"
                      >
                        View Page
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* ---------- 4. Marketing & Pixel Settings ---------- */}
      {activeTab === "pixels" && (
        <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-gray-900">Marketing & Pixel Settings</h2>
          <p className="mt-1 text-sm text-gray-600">
            These IDs are used on your store and landing pages to track
            PageView and Purchase events for your Facebook and TikTok ads.
            Leave a field empty to disable it.
          </p>
          <form onSubmit={saveSettings} className="mt-5 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">Facebook Pixel ID</span>
              <input
                value={sPixel}
                onChange={(e) => setSPixel(e.target.value)}
                placeholder="e.g. 123456789012345"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">
                Facebook Conversion API (CAPI) Token
              </span>
              <input
                value={sCapi}
                onChange={(e) => setSCapi(e.target.value)}
                placeholder="Paste your CAPI access token"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
              <span className="text-xs text-gray-400">
                Keep this token private — it is stored on your vendor row only.
              </span>
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">TikTok Pixel ID</span>
              <input
                value={sTiktok}
                onChange={(e) => setSTiktok(e.target.value)}
                placeholder="e.g. C1234567890ABCDEF"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">
                WhatsApp Support Number
              </span>
              <input
                value={sWhatsapp}
                onChange={(e) => setSWhatsapp(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
              />
              <span className="text-xs text-gray-400">
                Customers see this number on your store and landing pages.
              </span>
            </label>
            {settingsMsg && (
              <p
                className={`rounded-lg px-3 py-2 text-sm font-medium ${
                  settingsMsg.includes("saved")
                    ? "bg-green-50 text-green-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {settingsMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={settingsBusy}
              className="rounded-full bg-[#F85606] px-6 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {settingsBusy ? "Saving…" : "Save Settings"}
            </button>
          </form>
        </section>
      )}

      {/* ---------- 2. Credit Recharge Modal ---------- */}
      {rechargeOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Recharge Credits</h2>
                <p className="mt-1 text-sm text-gray-600">
                  1 Credit = ৳1 · 5 Credits unlock one order. Pay with bKash or
                  Nagad, then submit the TrxID for admin approval.
                </p>
              </div>
              <button
                onClick={closeRecharge}
                aria-label="Close"
                className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-600"
              >
                X
              </button>
            </div>

            {rechargeSuccess ? (
              <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-center">
                <p className="font-bold text-green-800">Recharge request submitted</p>
                <p className="mt-1 text-sm text-green-700">
                  We received your payment details. The admin will verify the
                  TrxID and approve your {rechargeCredits} credits shortly.
                </p>
                <button
                  onClick={closeRecharge}
                  className="mt-4 rounded-full bg-gray-900 px-6 py-2.5 text-sm font-semibold text-white"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitRecharge} className="mt-5 space-y-5">
                {/* Package selector */}
                <div>
                  <span className="text-sm font-semibold text-gray-700">Choose a package</span>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {RECHARGE_PACKAGES.map((pkg) => {
                      const total = pkg.credits + pkg.bonus;
                      const selected = rechargePkg === pkg.id;
                      return (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => setRechargePkg(pkg.id)}
                          className={`rounded-xl border-2 p-3 text-left ${
                            selected
                              ? "border-[#F85606] bg-orange-50"
                              : "border-gray-200 bg-white"
                          }`}
                        >
                          <span className="block text-sm font-bold text-gray-900">
                            {pkg.id === "custom" ? "Custom Amount" : `${total} Credits`}
                          </span>
                          <span className="mt-0.5 block text-xs text-gray-500">
                            {pkg.id === "custom"
                              ? "Type any amount below"
                              : pkg.bonus > 0
                                ? `${pkg.credits} + ${pkg.bonus} Bonus · ${formatBdt(pkg.priceBdt)}`
                                : `${formatBdt(pkg.priceBdt)} · ${total} orders`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {rechargePkg === "custom" && (
                    <label className="mt-3 block">
                      <span className="text-sm font-semibold text-gray-700">
                        Custom credits (1 Credit = ৳1)
                      </span>
                      <input
                        value={customCredits}
                        onChange={(e) => setCustomCredits(e.target.value.replace(/[^0-9]/g, ""))}
                        inputMode="numeric"
                        placeholder="e.g. 250"
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                      />
                    </label>
                  )}
                  <p className="mt-2 rounded-lg bg-orange-50 px-3 py-2 text-sm font-semibold text-gray-800">
                    You will get {rechargeCredits} credits · You pay {formatBdt(rechargePriceBdt)}
                  </p>
                </div>

                {/* Admin numbers */}
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                  <p className="text-sm font-semibold text-gray-700">
                    Send money to the admin number below
                  </p>
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-gray-700">
                        bKash (Personal): <b>{ADMIN_BKASH_NUMBER}</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy("bkash", ADMIN_BKASH_NUMBER)}
                        className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm ring-1 ring-gray-200"
                      >
                        {copiedKey === "bkash" ? "Copied!" : "Copy Number"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-gray-700">
                        Nagad (Personal): <b>{ADMIN_NAGAD_NUMBER}</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy("nagad", ADMIN_NAGAD_NUMBER)}
                        className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm ring-1 ring-gray-200"
                      >
                        {copiedKey === "nagad" ? "Copied!" : "Copy Number"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Payment form */}
                <div className="space-y-3">
                  <div>
                    <span className="text-sm font-semibold text-gray-700">Payment Method *</span>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      {(["bkash", "nagad"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPayMethod(m)}
                          className={`rounded-lg border-2 px-3 py-2.5 text-sm font-bold capitalize ${
                            payMethod === m
                              ? "border-[#F85606] bg-orange-50 text-[#F85606]"
                              : "border-gray-200 text-gray-600"
                          }`}
                        >
                          {m === "bkash" ? "bKash" : "Nagad"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="block">
                    <span className="text-sm font-semibold text-gray-700">
                      Sender Mobile Number *
                    </span>
                    <input
                      value={senderNumber}
                      onChange={(e) => setSenderNumber(e.target.value.replace(/[^0-9]/g, ""))}
                      inputMode="numeric"
                      maxLength={11}
                      placeholder="01XXXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm font-semibold text-gray-700">
                      Transaction ID (TrxID) *
                    </span>
                    <input
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value)}
                      placeholder="e.g. 9HX7K2M4PQ"
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                    />
                  </label>
                </div>

                {rechargeError && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                    {rechargeError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={rechargeBusy}
                  className="w-full rounded-full bg-[#F85606] px-6 py-3.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {rechargeBusy ? "Submitting…" : "Submit Recharge Request"}
                </button>
                <p className="text-center text-xs text-gray-400">
                  Credits are added after the admin verifies your payment.
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
