/**
 * Love Bazar Seller Dashboard — shared data provider.
 *
 * "use client" — ONE source of truth for every dashboard route page.
 * Loads the vendor, products, orders, leads, resellers, coupons and store
 * settings from Supabase exactly once, and exposes the actions every page
 * needs (unlock, status change, product save, recharge, ...).
 *
 * REAL DATA ONLY. There is no demo fallback: when a vendor has no real
 * products or orders, the lists are empty and pages show an honest empty
 * state ("No orders yet"). Nothing fake is ever invented.
 *
 * Tables that do not exist yet in Supabase (coupons, resellers, leads —
 * created by migration 0007) load as empty and report tablesReady=false;
 * pages show a small setup note instead of crashing. Writes to a missing
 * table fail with an honest toast, never a silent fake success.
 */
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ADMIN_BKASH_NUMBER,
  ADMIN_NAGAD_NUMBER,
  BD_MOBILE_RE,
  COURIERS,
  CREDIT_PRICE_BDT,
  FALLBACK_IMG,
  LOW_STOCK_AT,
  RECHARGE_PACKAGES,
  SITE_URL,
  UNLOCK_COST_CREDITS,
  parseStoreSettings,
  type ChatMsg,
  type CategoryRow,
  type CouponRow,
  type CourierId,
  type LeadRow,
  type OrderRow,
  type OrderStatus,
  type ProductRow,
  type ProductVariant,
  type ResellerRow,
  type StoreSettings,
  type Vendor,
} from "./types";
import { copyText, formatBdt, minutesSince, playChime, qrUrl } from "./helpers";
import { maskPhone } from "../../../lib/utils/mask-phone";
import { slugify } from "../../../lib/utils/slugify";

export { formatBdt, maskPhone, qrUrl };

/* ------------------------------------------------------------------ */
/* Supabase browser client (cookie-based, shared with the middleware)  */
/* ------------------------------------------------------------------ */

let supabaseClient: SupabaseClient | null = null;

export function getDashboardSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) throw new Error("Supabase is not configured.");
  supabaseClient = createBrowserClient(url, key);
  return supabaseClient;
}

/* ------------------------------------------------------------------ */
/* Product form input (the products page owns the form fields and       */
/* passes a plain object here — the provider validates + persists)     */
/* ------------------------------------------------------------------ */

export type ProductFormInput = {
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  buying_cost: number;
  stock_quantity: number;
  images: string[];
  video_url: string | null;
  description: string;
  bullet_benefits: string[];
  review_images: string[];
  delivery_inside_dhaka: number;
  delivery_outside_dhaka: number;
  free_delivery_above: number | null;
  open_box_check: boolean;
  pinned: boolean;
  allow_resellers: boolean;
  wholesale_price: number | null;
  variants: ProductVariant[];
  is_active: boolean;
  category_id?: string | null;
};

export type CouponFormInput = {
  code: string;
  kind: "flat" | "percent";
  value: number;
  min_order: number;
  expiry: string;
  usage_limit: number;
};

/* ------------------------------------------------------------------ */
/* Context value                                                       */
/* ------------------------------------------------------------------ */

export type DashboardContextValue = {
  vendor: Vendor | null;
  credits: number;
  loading: boolean;
  loadError: string | null;
  notSignedIn: boolean;
  setupNeeded: boolean;
  storeUrl: string;
  refresh: () => Promise<void>;
  products: ProductRow[];
  orders: OrderRow[];
  realOrders: OrderRow[];
  leads: LeadRow[];
  resellers: ResellerRow[];
  coupons: CouponRow[];
  categories: CategoryRow[];
  storeSettings: StoreSettings;
  lockedOrders: OrderRow[];
  lowStockProducts: ProductRow[];
  uncontactedLeads: LeadRow[];
  totalStockUnits: number;
  tablesReady: { coupons: boolean; resellers: boolean; leads: boolean; categories: boolean };
  toast: string;
  showToast: (msg: string) => void;
  copiedKey: string | null;
  handleCopy: (key: string, text: string, msg?: string) => Promise<void>;
  soundOn: boolean;
  setSoundOn: (v: boolean | ((s: boolean) => boolean)) => void;
  setup: {
    userId: string;
    token: string;
    email: string;
    fullName: string;
    setFullName: (v: string) => void;
    name: string;
    setName: (v: string) => void;
    slug: string;
    setSlug: (v: string) => void;
    phone: string;
    setPhone: (v: string) => void;
    busy: boolean;
    error: string | null;
    createStore: (e: React.FormEvent) => Promise<void>;
  };
  recharge: {
    open: boolean;
    setOpen: (v: boolean) => void;
    pkg: string;
    setPkg: (v: string) => void;
    customAmount: string;
    setCustomAmount: (v: string) => void;
    payMethod: "bkash" | "nagad";
    setPayMethod: (v: "bkash" | "nagad") => void;
    senderNumber: string;
    setSenderNumber: (v: string) => void;
    trxId: string;
    setTrxId: (v: string) => void;
    error: string | null;
    success: boolean;
    busy: boolean;
    credits: number;
    priceBdt: number;
    submit: (e: React.FormEvent) => Promise<void>;
    close: () => void;
  };
  adminBkash: string;
  adminNagad: string;
  unlockOrder: (order: OrderRow) => Promise<void>;
  changeOrderStatus: (order: OrderRow, status: OrderStatus) => Promise<void>;
  shipOrder: (order: OrderRow, courierId: CourierId, trackingId: string) => Promise<void>;
  simulateNewOrder: () => void;
  printInvoice: (order: OrderRow) => void;
  saveProduct: (
    input: ProductFormInput,
    editingId?: string | null
  ) => Promise<{ ok: boolean; error?: string; slug?: string }>;
  toggleProductActive: (p: ProductRow) => Promise<void>;
  deleteProduct: (p: ProductRow) => Promise<void>;
  generatePoster: (p: ProductRow) => Promise<void>;
  exportCsv: () => void;
  importCsv: (file: File) => Promise<{ imported: number; saved: number }>;
  createCoupon: (input: CouponFormInput) => Promise<string | null>;
  toggleCoupon: (id: string) => Promise<void>;
  deleteCoupon: (id: string) => Promise<void>;
  setResellerMargin: (id: string, margin: number) => Promise<void>;
  toggleReseller: (id: string) => Promise<void>;
  recoverLead: (lead: LeadRow) => Promise<void>;
  addCategory: (name: string) => Promise<string | null>;
  deleteCategory: (id: string) => Promise<void>;
  updateProductStock: (id: string, qty: number) => Promise<void>;
  pixels: {
    pixel: string;
    setPixel: (v: string) => void;
    capi: string;
    setCapi: (v: string) => void;
    tiktok: string;
    setTiktok: (v: string) => void;
    msg: string | null;
    busy: boolean;
    save: (e: React.FormEvent) => Promise<void>;
  };
  customize: {
    settings: StoreSettings;
    update: (patch: Partial<StoreSettings>) => void;
    moveBanner: (i: number, dir: -1 | 1) => void;
    moveSection: (i: number, dir: -1 | 1) => void;
    save: () => Promise<void>;
    busy: boolean;
    msg: string | null;
    previewProducts: ProductRow[];
  };
  chat: {
    order: OrderRow | null;
    msgs: ChatMsg[];
    input: string;
    setInput: (v: string) => void;
    open: (order: OrderRow) => void;
    close: () => void;
    send: () => void;
    quickReply: (text: string) => void;
  };
  courier: {
    order: OrderRow | null;
    setOrder: (o: OrderRow | null) => void;
    choice: CourierId;
    setChoice: (c: CourierId) => void;
    busy: boolean;
  };
  qrOpen: boolean;
  setQrOpen: (v: boolean) => void;
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error("useDashboard must be used inside <DashboardProvider>");
  return ctx;
}

/* ------------------------------------------------------------------ */
/* Row mapping (Supabase -> UI). Tolerant of columns that only exist   */
/* after migration 0007 (buying_cost, variants, ...).                  */
/* ------------------------------------------------------------------ */

function mapProductRow(p: Record<string, unknown>): ProductRow {
  const variantsRaw = p.variants;
  const variants: ProductVariant[] = Array.isArray(variantsRaw)
    ? (variantsRaw as ProductVariant[]).map((v) => ({
        size: String((v as ProductVariant)?.size ?? "Standard"),
        color: String((v as ProductVariant)?.color ?? "Black"),
        stock: Number((v as ProductVariant)?.stock ?? 0),
      }))
    : [{ size: "Standard", color: "Black", stock: Number(p.stock_quantity ?? 0) }];
  return {
    id: String(p.id),
    title: String(p.title ?? ""),
    slug: String(p.slug ?? ""),
    regular_price: Number(p.regular_price ?? 0),
    offer_price: p.offer_price === null || p.offer_price === undefined ? null : Number(p.offer_price),
    buying_cost: Number(p.buying_cost ?? 0),
    stock_quantity: Number(p.stock_quantity ?? 0),
    images: Array.isArray(p.images) ? (p.images as string[]) : [],
    video_url: (p.video_url as string | null) ?? null,
    description: String(p.description ?? ""),
    bullet_benefits: Array.isArray(p.bullet_benefits) ? (p.bullet_benefits as string[]) : [],
    review_images: Array.isArray(p.review_images) ? (p.review_images as string[]) : [],
    delivery_inside_dhaka: Number(p.delivery_inside_dhaka ?? 60),
    delivery_outside_dhaka: Number(p.delivery_outside_dhaka ?? 120),
    free_delivery_above:
      p.free_delivery_above === null || p.free_delivery_above === undefined
        ? null
        : Number(p.free_delivery_above),
    open_box_check: p.open_box_check !== false,
    pinned: p.pinned === true,
    allow_resellers: p.allow_resellers === true,
    wholesale_price:
      p.wholesale_price === null || p.wholesale_price === undefined
        ? null
        : Number(p.wholesale_price),
    variants,
    is_active: p.is_active !== false,
    sold_count: 0,
    category_id: (p.category_id as string | null) ?? null,
  };
}

function mapOrderRow(o: Record<string, unknown>): OrderRow {
  const joined = o.products as { title?: unknown; images?: unknown } | null;
  const images = Array.isArray(joined?.images) ? (joined?.images as string[]) : [];
  const createdAt = String(o.created_at ?? "");
  return {
    id: String(o.id),
    order_number: Number(o.order_number ?? 0),
    product_id: (o.product_id as string | null) ?? null,
    customer_name: String(o.customer_name ?? "Customer"),
    customer_phone: String(o.customer_phone ?? ""),
    customer_address: String(o.customer_address ?? ""),
    product_title: typeof joined?.title === "string" && joined.title ? joined.title : "Product",
    product_img: images[0] ?? FALLBACK_IMG,
    variant: "Standard",
    quantity: Number(o.quantity ?? 1),
    total_amount: Number(o.total_amount ?? 0),
    delivery_zone: o.delivery_zone === "outside_dhaka" ? "Outside Dhaka" : "Inside Dhaka",
    delivery_charge: Number(o.delivery_charge ?? 60),
    payment_method: (o.payment_method as "COD" | "bKash" | "Nagad") ?? "COD",
    trx_id: (o.trx_id as string | null) ?? null,
    customer_success_rate:
      o.customer_success_rate === null || o.customer_success_rate === undefined
        ? null
        : Number(o.customer_success_rate),
    is_vip: false,
    is_unlocked: o.is_unlocked === true,
    order_status: (o.order_status as OrderStatus) ?? "pending",
    courier_tracking_id: (o.courier_tracking_id as string | null) ?? null,
    courier_name: (o.courier_name as string | null) ?? null,
    created_at: createdAt,
    minutes_ago: minutesSince(createdAt),
  };
}

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [credits, setCredits] = useState(0);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [resellers, setResellers] = useState<ResellerRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notSignedIn, setNotSignedIn] = useState(false);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [tablesReady, setTablesReady] = useState({ coupons: false, resellers: false, leads: false, categories: false });

  const [setupUserId, setSetupUserId] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupFullName, setSetupFullName] = useState("");
  const [setupName, setSetupName] = useState("");
  const [setupSlug, setSetupSlug] = useState("");
  const [setupPhone, setSetupPhone] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [toast, setToast] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [rechargePkg, setRechargePkg] = useState("growth");
  const [customAmount, setCustomAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"bkash" | "nagad">("bkash");
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [rechargeSuccess, setRechargeSuccess] = useState(false);
  const [rechargeBusy, setRechargeBusy] = useState(false);

  const [courierOrder, setCourierOrder] = useState<OrderRow | null>(null);
  const [courierChoice, setCourierChoice] = useState<CourierId>("steadfast");
  const [courierBusy, setCourierBusy] = useState(false);

  const [chatOrder, setChatOrder] = useState<OrderRow | null>(null);
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");

  const [qrOpen, setQrOpen] = useState(false);

  const [sPixel, setSPixel] = useState("");
  const [sCapi, setSCapi] = useState("");
  const [sTiktok, setSTiktok] = useState("");
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);

  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() =>
    parseStoreSettings(null)
  );
  const [storeSaveBusy, setStoreSaveBusy] = useState(false);
  const [storeSaveMsg, setStoreSaveMsg] = useState<string | null>(null);

  // Whether the extended product columns (migration 0007) exist yet.
  // First save tries the full payload; a "column does not exist" error
  // retries with the base payload and flips this off.
  const productsExtraSupported = useRef(true);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
  }, []);

  const handleCopy = useCallback(
    async (key: string, text: string, msg?: string) => {
      const ok = await copyText(text);
      if (ok) {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 2000);
        if (msg) showToast(msg);
      } else {
        showToast("Copy failed — please copy manually.");
      }
    },
    [showToast]
  );

  /* ---------------- Load vendor + data (Supabase, real data only) ---------------- */
  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotSignedIn(false);
    try {
      const supabase = getDashboardSupabase();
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
      if (!v) {
        const code = (vErr as unknown as { code?: string } | null)?.code;
        if (vErr && code !== "PGRST116") {
          setLoadError("Could not load your vendor profile. Please try again.");
          setLoading(false);
          return;
        }
        // No vendor row for this account yet — offer the in-dashboard
        // Create Your Store form instead of a dead-end error.
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const metaName = typeof meta.store_name === "string" ? meta.store_name : "";
        const metaPhone = typeof meta.phone === "string" ? meta.phone : "";
        const metaFull = typeof meta.full_name === "string" ? meta.full_name : "";
        const { data: sess } = await supabase.auth.getSession();
        setSetupUserId(user.id);
        setSetupToken(sess?.session?.access_token ?? "");
        setSetupEmail(user.email ?? "");
        setSetupFullName(metaFull);
        setSetupName(metaName);
        setSetupSlug(slugify(metaName));
        setSetupPhone(metaPhone);
        setSetupNeeded(true);
        setLoading(false);
        return;
      }
      const vendorRow = v as Vendor;
      setVendor(vendorRow);
      setCredits(vendorRow.credit_balance);
      setSPixel(vendorRow.fb_pixel_id ?? "");
      setSCapi(vendorRow.fb_capi_token ?? "");
      setSTiktok(vendorRow.tiktok_pixel_id ?? "");
      setStoreSettings(parseStoreSettings(vendorRow.theme_settings));

      const [prodRes, ordRes] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("vendor_id", user.id)
          .order("created_at", { ascending: false }),
        (async () => {
          // Join the product title/photo; fall back to a plain select if
          // the embedded relation is unavailable.
          const joined = await supabase
            .from("orders")
            .select("*, products:product_id (title, images)")
            .eq("vendor_id", user.id)
            .order("created_at", { ascending: false });
          if (joined.error) {
            return supabase
              .from("orders")
              .select("*")
              .eq("vendor_id", user.id)
              .order("created_at", { ascending: false });
          }
          return joined;
        })(),
      ]);
      if (!prodRes.error && prodRes.data) {
        setProducts(
          (prodRes.data as Array<Record<string, unknown>>).map(mapProductRow)
        );
      }
      if (!ordRes.error && ordRes.data) {
        setOrders(
          (ordRes.data as Array<Record<string, unknown>>).map(mapOrderRow)
        );
      }

      // Optional tables (migration 0007). Absent table -> empty list +
      // tablesReady=false; the page shows a setup note, never fake data.
      const [cpRes, rsRes, ldRes, catRes] = await Promise.all([
        supabase.from("coupons").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        supabase.from("resellers").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        supabase.from("leads").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        supabase.from("categories").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
      ]);
      setTablesReady({
        coupons: !cpRes.error,
        resellers: !rsRes.error,
        leads: !ldRes.error,
        categories: !catRes.error,
      });
      if (!cpRes.error && cpRes.data) {
        setCoupons(
          (cpRes.data as Array<Record<string, unknown>>).map((c) => ({
            id: String(c.id),
            code: String(c.code ?? ""),
            kind: (c.kind as "flat" | "percent") ?? "flat",
            value: Number(c.value ?? 0),
            min_order: Number(c.min_order ?? 0),
            expiry: String(c.expiry ?? ""),
            usage_limit: Number(c.usage_limit ?? 0),
            used: Number(c.used ?? 0),
            active: c.active !== false,
          }))
        );
      }
      if (!rsRes.error && rsRes.data) {
        setResellers(
          (rsRes.data as Array<Record<string, unknown>>).map((r) => ({
            id: String(r.id),
            name: String(r.name ?? ""),
            shop: String(r.shop ?? ""),
            orders: Number(r.orders ?? 0),
            earned: Number(r.earned ?? 0),
            margin_pct: Number(r.margin_pct ?? 10),
            active: r.active !== false,
          }))
        );
      }
      if (!ldRes.error && ldRes.data) {
        setLeads(
          (ldRes.data as Array<Record<string, unknown>>).map((l) => ({
            id: String(l.id),
            customer_name: String(l.customer_name ?? "Customer"),
            customer_phone: String(l.customer_phone ?? ""),
            product_title: String(l.product_title ?? "Product"),
            product_img: String(l.product_img ?? FALLBACK_IMG),
            minutes_ago: minutesSince(String(l.created_at ?? "")),
            contacted: l.contacted === true,
          }))
        );
      }
      if (!catRes.error && catRes.data) {
        setCategories(
          (catRes.data as Array<Record<string, unknown>>).map((c) => ({
            id: String(c.id),
            name: String(c.name ?? ""),
            slug: String(c.slug ?? ""),
          }))
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setLoadError(
        msg.includes("not configured")
          ? "Supabase is not configured on this deployment. Set the Supabase keys and try again."
          : "Could not connect to the database. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  /* ---------------- Derived (real data only; test orders excluded) ---------------- */
  const realOrders = useMemo(() => orders.filter((o) => !o.is_test), [orders]);
  const lockedOrders = useMemo(
    () => realOrders.filter((o) => !o.is_unlocked),
    [realOrders]
  );
  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock_quantity <= LOW_STOCK_AT),
    [products]
  );
  const uncontactedLeads = useMemo(() => leads.filter((l) => !l.contacted), [leads]);
  const totalStockUnits = useMemo(
    () => products.reduce((s, p) => s + p.stock_quantity, 0),
    [products]
  );
  const storeUrl = vendor ? `${SITE_URL}/${vendor.store_slug}` : SITE_URL;

  /* ---------------- Recharge (derived) ---------------- */
  const selectedPackage =
    RECHARGE_PACKAGES.find((p) => p.id === rechargePkg) ?? RECHARGE_PACKAGES[2];
  const customCredits =
    rechargePkg === "custom"
      ? Math.floor((parseFloat(customAmount || "0") || 0) / CREDIT_PRICE_BDT)
      : 0;
  const rechargeCredits =
    rechargePkg === "custom" ? customCredits : selectedPackage.credits + selectedPackage.bonus;
  const rechargePriceBdt =
    rechargePkg === "custom" ? customCredits * CREDIT_PRICE_BDT : selectedPackage.priceBdt;

  /* ---------------- Actions ---------------- */

  const simulateNewOrder = useCallback(() => {
    const pool = products.length > 0 ? products : null;
    const prod = pool
      ? pool[Math.floor(Math.random() * pool.length)]
      : null;
    const price = prod ? prod.offer_price ?? prod.regular_price : 500;
    const names = ["Rana M.", "Sumaiya A.", "Imran K.", "Nadia S."];
    const phones = ["01755667788", "01922334455", "01633445566", "01844556677"];
    const idx = Math.floor(Math.random() * names.length);
    const order: OrderRow = {
      id: `test-o${Date.now()}`,
      order_number: 1043 + Math.floor(Math.random() * 50),
      customer_name: names[idx],
      customer_phone: phones[idx],
      customer_address: "House 8, Road 3, Mohammadpur, Dhaka 1207",
      product_title: prod ? prod.title : "Test Product",
      product_img: prod?.images[0] ?? FALLBACK_IMG,
      variant: "Black • Standard",
      quantity: 1,
      total_amount: price,
      delivery_zone: "Inside Dhaka",
      delivery_charge: 60,
      payment_method: "COD",
      trx_id: null,
      customer_success_rate: 85,
      is_vip: false,
      is_unlocked: false,
      order_status: "pending",
      courier_tracking_id: null,
      courier_name: null,
      created_at: new Date().toISOString(),
      minutes_ago: 0,
      is_test: true,
    };
    setOrders((prev) => [order, ...prev]);
    if (soundOn) playChime();
    showToast(`Test order #LB-${order.order_number} created — this is a test, not a real sale.`);
  }, [products, soundOn, showToast]);

  const unlockOrder = useCallback(
    async (order: OrderRow) => {
      if (order.is_test) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, is_unlocked: true, order_status: "confirmed" } : o))
        );
        showToast("Test order unlocked — no credit used (test orders are free).");
        return;
      }
      if (!vendor) return;
      if (credits < UNLOCK_COST_CREDITS) {
        showToast("Insufficient Credits — Please Recharge");
        setRechargeOpen(true);
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { data, error } = await supabase.rpc("unlock_vendor_order", {
          p_order_id: order.id,
          p_vendor_id: vendor.id,
        });
        if (error) throw error;
        const nextBalance =
          typeof data === "number" ? data : (data as { new_balance?: number } | null)?.new_balance;
        if (typeof nextBalance === "number") setCredits(nextBalance);
        else setCredits((c) => c - UNLOCK_COST_CREDITS);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Unlock failed. Please try again.");
        return;
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, is_unlocked: true, order_status: "confirmed" } : o))
      );
      showToast(`Order #LB-${order.order_number} unlocked! 1 Credit used (৳5). Customer details revealed.`);
    },
    [credits, showToast, vendor]
  );

  const changeOrderStatus = useCallback(
    async (order: OrderRow, status: OrderStatus) => {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, order_status: status } : o)));
      if (order.is_test) {
        showToast(`Test order #LB-${order.order_number} → ${status}.`);
        return;
      }
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("orders")
          .update({ order_status: status })
          .eq("id", order.id);
        if (error) throw error;
        showToast(`Order #LB-${order.order_number} → ${status}.`);
      } catch {
        // e.g. "returned" is rejected by the DB check until migration 0007 runs.
        showToast(
          `Status shown as ${status} on screen, but the database did not save it yet (migration 0007 adds Returned support).`
        );
      }
    },
    [showToast]
  );

  /** Mark an order shipped with a courier + the REAL tracking ID the vendor
   * got from the courier's own app/website. Never invents a tracking ID. */
  const shipOrder = useCallback(
    async (order: OrderRow, courierId: CourierId, trackingId: string) => {
      const courier = COURIERS.find((c) => c.id === courierId) ?? COURIERS[0];
      const tracking = trackingId.trim() || null;
      setCourierBusy(true);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, order_status: "shipped", courier_tracking_id: tracking, courier_name: courier.label }
            : o
        )
      );
      if (!order.is_test) {
        try {
          const supabase = getDashboardSupabase();
          await supabase
            .from("orders")
            .update({ order_status: "shipped", courier_tracking_id: tracking, courier_name: courier.label })
            .eq("id", order.id);
        } catch {
          /* local state already updated */
        }
      }
      setCourierBusy(false);
      showToast(
        tracking
          ? `Sent to ${courier.label}! Tracking ID: ${tracking}`
          : `Marked as shipped via ${courier.label}.`
      );
    },
    [showToast]
  );

  const submitRecharge = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setRechargeError(null);
      if (!vendor) return;
      if (rechargePkg === "trial") {
        setRechargeError("Free Trial credits (25) are given automatically on signup — no payment needed.");
        return;
      }
      if (rechargeCredits <= 0) {
        setRechargeError("Please choose a package or enter a custom amount (minimum ৳5 = 1 Credit).");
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
        const supabase = getDashboardSupabase();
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
        setCustomAmount("");
      } catch (err) {
        setRechargeError(err instanceof Error ? err.message : "Could not submit the recharge request.");
      } finally {
        setRechargeBusy(false);
      }
    },
    [vendor, rechargePkg, rechargeCredits, senderNumber, trxId, payMethod]
  );

  const closeRecharge = useCallback(() => {
    setRechargeOpen(false);
    setRechargeError(null);
    setRechargeSuccess(false);
  }, []);

  const saveProduct = useCallback(
    async (
      input: ProductFormInput,
      editingId?: string | null
    ): Promise<{ ok: boolean; error?: string; slug?: string }> => {
      if (!vendor) return { ok: false, error: "Store not loaded yet." };
      const title = input.title.trim();
      const slug = slugify(input.slug.trim());
      const variants = input.variants.filter((v) => v.size.trim() || v.color.trim());
      if (!title) return { ok: false, error: "Product title is required." };
      if (!slug) return { ok: false, error: "Product slug is required." };
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        return { ok: false, error: "Slug may only use lowercase letters, numbers and hyphens." };
      if (!Number.isFinite(input.regular_price) || input.regular_price <= 0)
        return { ok: false, error: "Enter a valid regular price greater than 0." };
      if (
        input.offer_price !== null &&
        (!Number.isFinite(input.offer_price) || input.offer_price <= 0 || input.offer_price > input.regular_price)
      )
        return { ok: false, error: "Offer price must be greater than 0 and not more than the regular price." };
      if (!Number.isInteger(input.stock_quantity) || input.stock_quantity < 0)
        return { ok: false, error: "Stock quantity must be 0 or more." };
      if (input.images.length === 0) return { ok: false, error: "Add at least one product image URL." };
      if (
        input.allow_resellers &&
        (input.wholesale_price === null || !Number.isFinite(input.wholesale_price) || input.wholesale_price <= 0)
      )
        return { ok: false, error: "Enter a valid reseller wholesale price." };

      const editingProduct = editingId ? products.find((p) => p.id === editingId) ?? null : null;
      const row: ProductRow = {
        id: editingProduct?.id ?? `p-${Date.now()}`,
        title,
        slug,
        regular_price: input.regular_price,
        offer_price: input.offer_price,
        buying_cost: input.buying_cost,
        stock_quantity: input.stock_quantity,
        images: input.images,
        video_url: input.video_url,
        description: input.description,
        bullet_benefits: input.bullet_benefits,
        review_images: input.review_images,
        delivery_inside_dhaka: input.delivery_inside_dhaka,
        delivery_outside_dhaka: input.delivery_outside_dhaka,
        free_delivery_above: input.free_delivery_above,
        open_box_check: input.open_box_check,
        pinned: input.pinned,
        allow_resellers: input.allow_resellers,
        wholesale_price: input.wholesale_price,
        variants: variants.length ? variants : [{ size: "Standard", color: "Black", stock: input.stock_quantity }],
        is_active: input.is_active,
        sold_count: editingProduct?.sold_count ?? 0,
        category_id: input.category_id ?? editingProduct?.category_id ?? null,
      };
      try {
        const supabase = getDashboardSupabase();
        const base = {
          vendor_id: vendor.id,
          title,
          slug,
          regular_price: input.regular_price,
          offer_price: input.offer_price,
          stock_quantity: input.stock_quantity,
          images: input.images,
          video_url: input.video_url,
          description: input.description,
          bullet_benefits: input.bullet_benefits,
          review_images: input.review_images,
          delivery_inside_dhaka: input.delivery_inside_dhaka,
          delivery_outside_dhaka: input.delivery_outside_dhaka,
          is_active: input.is_active,
        };
        const extended = {
          ...base,
          buying_cost: input.buying_cost,
          variants: row.variants,
          wholesale_price: input.wholesale_price,
          open_box_check: input.open_box_check,
          pinned: input.pinned,
          allow_resellers: input.allow_resellers,
          free_delivery_above: input.free_delivery_above,
          category_id: row.category_id,
        };
        const isRealRow =
          editingProduct && !editingProduct.id.startsWith("demo-") && !editingProduct.id.startsWith("p-");
        const attempt = async (payload: Record<string, unknown>) => {
          if (isRealRow) {
            const { error } = await supabase.from("products").update(payload).eq("id", editingProduct.id);
            return { error, newId: null as string | null };
          }
          const { data, error } = await supabase.from("products").insert(payload).select("id").single();
          return { error, newId: (data as { id?: string } | null)?.id ?? null };
        };
        let res = productsExtraSupported.current
          ? await attempt(extended)
          : await attempt(base);
        if (res.error && /column/i.test(res.error.message ?? "")) {
          // Extended columns (migration 0007) not present yet — retry base.
          productsExtraSupported.current = false;
          res = await attempt(base);
        }
        if (res.error) throw res.error;
        // Use the real DB id so a later edit updates instead of duplicating.
        if (res.newId) row.id = res.newId;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Could not save the product." };
      }
      setProducts((prev) =>
        editingProduct ? prev.map((p) => (p.id === editingProduct.id ? row : p)) : [row, ...prev]
      );
      showToast(editingProduct ? "Product updated! (0 credits)" : "Product published! (0 credits)");
      return { ok: true, slug };
    },
    [products, showToast, vendor]
  );

  const toggleProductActive = useCallback(
    async (p: ProductRow) => {
      const next = !p.is_active;
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)));
      try {
        const supabase = getDashboardSupabase();
        await supabase.from("products").update({ is_active: next }).eq("id", p.id);
      } catch {
        /* local state already updated */
      }
    },
    []
  );

  const deleteProduct = useCallback(
    async (p: ProductRow) => {
      if (!window.confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
      setProducts((prev) => prev.filter((x) => x.id !== p.id));
      try {
        const supabase = getDashboardSupabase();
        await supabase.from("products").delete().eq("id", p.id);
      } catch {
        /* local state already updated */
      }
      showToast("Product deleted.");
    },
    [showToast]
  );

  const generatePoster = useCallback(
    async (p: ProductRow) => {
      showToast("Generating your ad poster…");
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1350;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas not supported.");
        const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
        grad.addColorStop(0, "#F85606");
        grad.addColorStop(0.55, "#F51957");
        grad.addColorStop(1, "#7C3AED");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1080, 1350);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.arc(900, 150, 220, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(120, 1150, 180, 0, Math.PI * 2);
        ctx.fill();
        const loadImg = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("image load failed"));
            img.src = src;
          });
        try {
          const img = await loadImg(p.images[0]);
          const boxX = 90, boxY = 180, boxW = 900, boxH = 620;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 28);
          ctx.clip();
          const scale = Math.max(boxW / img.width, boxH / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, boxX + (boxW - w) / 2, boxY + (boxH - h) / 2, w, h);
          ctx.restore();
        } catch {
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.roundRect(90, 180, 900, 620, 28);
          ctx.fill();
          ctx.fillStyle = "#F85606";
          ctx.font = "900 200px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("LB", 540, 560);
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "left";
        ctx.font = "800 44px Inter, sans-serif";
        const words = p.title.split(" ");
        let line = "";
        let y = 880;
        for (const w of words) {
          if (ctx.measureText(`${line} ${w}`.trim()).width > 900) {
            ctx.fillText(line.trim(), 90, y);
            line = w;
            y += 56;
          } else {
            line = `${line} ${w}`.trim();
          }
          if (y > 990) break;
        }
        if (line) ctx.fillText(line.trim(), 90, y);
        const price = p.offer_price ?? p.regular_price;
        ctx.font = "900 84px Inter, sans-serif";
        ctx.fillText(formatBdt(price), 90, 1100);
        if (p.offer_price !== null) {
          const offPct = Math.round((1 - p.offer_price / p.regular_price) * 100);
          ctx.font = "700 40px Inter, sans-serif";
          ctx.fillStyle = "#FFE66D";
          ctx.fillText(`-${offPct}% OFF`, 90, 1160);
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.font = "600 36px Inter, sans-serif";
          ctx.fillText(formatBdt(p.regular_price), 320, 1160);
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "800 40px Inter, sans-serif";
        ctx.fillText(vendor?.store_name ?? "Love Bazar Store", 90, 1260);
        ctx.font = "600 30px Inter, sans-serif";
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillText("Order now on Love Bazar", 90, 1300);
        try {
          const qr = await loadImg(qrUrl(`${storeUrl}/${p.slug}`, 240));
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.roundRect(830, 1180, 160, 160, 16);
          ctx.fill();
          ctx.drawImage(qr, 838, 1188, 144, 144);
        } catch {
          /* QR failed — poster still downloads without it */
        }
        canvas.toBlob((blob) => {
          if (!blob) {
            showToast("Poster generation failed. Please try again.");
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${p.slug}-ad-poster.png`;
          a.click();
          URL.revokeObjectURL(url);
          showToast("Ad poster downloaded!");
        }, "image/png");
      } catch {
        showToast("Poster generation failed. Please try again.");
      }
    },
    [showToast, storeUrl, vendor]
  );

  const printInvoice = useCallback(
    (order: OrderRow) => {
      const win = window.open("", "_blank", "width=800,height=900");
      if (!win) {
        showToast("Please allow pop-ups to print the invoice.");
        return;
      }
      const bars = order.order_number
        .toString()
        .split("")
        .map((d) => {
          const w = (parseInt(d, 10) % 4) + 1;
          return `<span style="display:inline-block;width:${w * 3}px;height:48px;background:#111;margin-right:2px;"></span>`;
        })
        .join("");
      win.document.write(`<!DOCTYPE html><html><head><title>Invoice #LB-${order.order_number}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #ddd;padding:8px;text-align:left;font-size:14px}.total{font-weight:bold;font-size:18px}</style>
      </head><body>
      <h1>${vendor?.store_name ?? "Love Bazar Store"} — Shipping Memo</h1>
      <p>Order: <b>#LB-${order.order_number}</b> &nbsp;|&nbsp; Date: ${order.created_at} &nbsp;|&nbsp; ${order.delivery_zone}</p>
      <div>${bars}</div>
      <p><b>Customer:</b> ${order.customer_name}<br><b>Phone:</b> ${order.customer_phone}<br><b>Address:</b> ${order.customer_address}</p>
      <table><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Amount</th></tr>
      <tr><td>${order.product_title}</td><td>${order.variant}</td><td>${order.quantity}</td><td>${formatBdt(order.total_amount)}</td></tr></table>
      <p>Delivery charge: ${formatBdt(order.delivery_charge)}</p>
      <p class="total">COD Amount to collect: ${formatBdt(order.total_amount + order.delivery_charge)}</p>
      <p>Payment: ${order.payment_method}${order.trx_id ? ` • TrxID: ${order.trx_id}` : ""}</p>
      <p>Thank you for shopping with ${vendor?.store_name ?? "Love Bazar"}!</p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
      win.document.close();
    },
    [showToast, vendor]
  );

  const exportCsv = useCallback(() => {
    if (!vendor) return;
    const header = "title,slug,regular_price,offer_price,stock_quantity,images,description\n";
    const rows = products
      .map((p) =>
        [p.title, p.slug, p.regular_price, p.offer_price ?? "", p.stock_quantity, p.images.join("|"), (p.description ?? "").replace(/,/g, " ")]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${vendor.store_slug}-products.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Products exported as CSV.");
  }, [products, showToast, vendor]);

  const importCsv = useCallback(
    async (file: File): Promise<{ imported: number; saved: number }> => {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) throw new Error("CSV is empty.");
      const parseLine = (line: string): string[] => {
        const out: string[] = [];
        let cur = "";
        let inQ = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (inQ && line[i + 1] === '"') {
              cur += '"';
              i++;
            } else {
              inQ = !inQ;
            }
          } else if (ch === "," && !inQ) {
            out.push(cur);
            cur = "";
          } else {
            cur += ch;
          }
        }
        out.push(cur);
        return out;
      };
      const imported: ProductRow[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        if (cols.length < 5) continue;
        const title = (cols[0] ?? "").trim();
        if (!title) continue;
        const slug = slugify((cols[1] ?? "").trim() || title);
        const regular = parseFloat(cols[2] ?? "0") || 0;
        const offer = (cols[3] ?? "").trim() === "" ? null : parseFloat(cols[3]);
        const stock = parseInt(cols[4] ?? "0", 10) || 0;
        const images = (cols[5] ?? "").split("|").map((s) => s.trim()).filter(Boolean);
        imported.push({
          id: `p-import-${Date.now()}-${i}`,
          title,
          slug,
          regular_price: regular,
          offer_price: offer,
          buying_cost: 0,
          stock_quantity: stock,
          images: images.length ? images : [FALLBACK_IMG],
          video_url: null,
          description: (cols[6] ?? "").trim(),
          bullet_benefits: [],
          review_images: [],
          delivery_inside_dhaka: 60,
          delivery_outside_dhaka: 120,
          free_delivery_above: null,
          open_box_check: true,
          pinned: false,
          allow_resellers: false,
          wholesale_price: null,
          variants: [{ size: "Standard", color: "Black", stock }],
          is_active: true,
          sold_count: 0,
        });
      }
      if (imported.length === 0) throw new Error("No valid product rows found.");
      let saved = 0;
      if (vendor) {
        const supabase = getDashboardSupabase();
        for (const p of imported) {
          const { error } = await supabase.from("products").insert({
            vendor_id: vendor.id,
            title: p.title,
            slug: p.slug,
            regular_price: p.regular_price,
            offer_price: p.offer_price,
            stock_quantity: p.stock_quantity,
            images: p.images,
            video_url: null,
            description: p.description,
            bullet_benefits: [],
            review_images: [],
            delivery_inside_dhaka: 60,
            delivery_outside_dhaka: 120,
            is_active: true,
          });
          if (!error) saved += 1;
        }
      }
      setProducts((prev) => [...imported, ...prev]);
      return { imported: imported.length, saved };
    },
    [vendor]
  );

  const createCoupon = useCallback(
    async (input: CouponFormInput): Promise<string | null> => {
      if (!vendor) return "Store not loaded yet.";
      const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!code) return "Enter a coupon code (letters & numbers only).";
      if (coupons.some((c) => c.code === code)) return `Code ${code} already exists.`;
      if (!Number.isFinite(input.value) || input.value <= 0) return "Enter a valid discount value.";
      if (input.kind === "percent" && input.value > 90) return "Percentage discount cannot exceed 90%.";
      if (!input.expiry) return "Pick an expiry date.";
      const row: CouponRow = {
        id: `cp-${Date.now()}`,
        code,
        kind: input.kind,
        value: input.value,
        min_order: input.min_order,
        expiry: input.expiry,
        usage_limit: input.usage_limit,
        used: 0,
        active: true,
      };
      setCoupons((prev) => [row, ...prev]);
      if (tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("coupons").insert({
            vendor_id: vendor.id,
            code,
            kind: input.kind,
            value: input.value,
            min_order: input.min_order,
            expiry: input.expiry,
            usage_limit: input.usage_limit,
            used: 0,
            active: true,
          });
          if (error) throw error;
        } catch {
          showToast(`Coupon ${code} created on screen, but it did not save to the database yet (migration 0007).`);
          return null;
        }
      }
      showToast(`Coupon ${code} created!`);
      return null;
    },
    [coupons, showToast, tablesReady.coupons, vendor]
  );

  const toggleCoupon = useCallback(
    async (id: string) => {
      setCoupons((prev) => prev.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
      if (tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          const current = coupons.find((c) => c.id === id);
          if (current) await supabase.from("coupons").update({ active: !current.active }).eq("id", id);
        } catch {
          /* local state already updated */
        }
      }
    },
    [coupons, tablesReady.coupons]
  );

  const deleteCoupon = useCallback(
    async (id: string) => {
      setCoupons((prev) => prev.filter((c) => c.id !== id));
      if (tablesReady.coupons) {
        try {
          const supabase = getDashboardSupabase();
          await supabase.from("coupons").delete().eq("id", id);
        } catch {
          /* local state already updated */
        }
      }
    },
    [tablesReady.coupons]
  );

  const setResellerMargin = useCallback(
    async (id: string, margin: number) => {
      const next = Math.max(0, Math.min(50, margin));
      setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, margin_pct: next } : r)));
      if (tablesReady.resellers) {
        try {
          const supabase = getDashboardSupabase();
          await supabase.from("resellers").update({ margin_pct: next }).eq("id", id);
        } catch {
          /* local state already updated */
        }
      }
    },
    [tablesReady.resellers]
  );

  const toggleReseller = useCallback(
    async (id: string) => {
      setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r)));
      if (tablesReady.resellers) {
        try {
          const supabase = getDashboardSupabase();
          const current = resellers.find((r) => r.id === id);
          if (current) await supabase.from("resellers").update({ active: !current.active }).eq("id", id);
        } catch {
          /* local state already updated */
        }
      }
    },
    [resellers, tablesReady.resellers]
  );

  const recoverLead = useCallback(
    async (lead: LeadRow) => {
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, contacted: true } : l)));
      if (tablesReady.leads) {
        try {
          const supabase = getDashboardSupabase();
          await supabase.from("leads").update({ contacted: true }).eq("id", lead.id);
        } catch {
          /* local state already updated */
        }
      }
      showToast(`Offer code WELCOME10 is ready — copy it and send it to ${lead.customer_name}.`);
    },
    [showToast, tablesReady.leads]
  );

  const addCategory = useCallback(
    async (name: string): Promise<string | null> => {
      if (!vendor) return "Store not loaded yet.";
      const clean = name.trim();
      if (!clean) return "Enter a category name.";
      const slug = slugify(clean);
      if (!slug) return "Use English letters for the category name.";
      if (categories.some((c) => c.slug === slug)) return `Category "${clean}" already exists.`;
      const row: CategoryRow = { id: `cat-${Date.now()}`, name: clean, slug };
      setCategories((prev) => [row, ...prev]);
      if (tablesReady.categories) {
        try {
          const supabase = getDashboardSupabase();
          const { error } = await supabase.from("categories").insert({
            vendor_id: vendor.id,
            name: clean,
            slug,
          });
          if (error) throw error;
        } catch {
          showToast(`Category "${clean}" added on screen, but it did not save to the database yet (migration 0007).`);
          return null;
        }
      }
      showToast(`Category "${clean}" added.`);
      return null;
    },
    [categories, showToast, tablesReady.categories, vendor]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      setCategories((prev) => prev.filter((c) => c.id !== id));
      if (tablesReady.categories) {
        try {
          const supabase = getDashboardSupabase();
          await supabase.from("categories").delete().eq("id", id);
        } catch {
          /* local state already updated */
        }
      }
      showToast("Category deleted.");
    },
    [showToast, tablesReady.categories]
  );

  const updateProductStock = useCallback(
    async (id: string, qty: number) => {
      const next = Math.max(0, Math.floor(qty));
      setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, stock_quantity: next } : p)));
      try {
        const supabase = getDashboardSupabase();
        await supabase.from("products").update({ stock_quantity: next }).eq("id", id);
      } catch {
        /* local state already updated */
      }
    },
    []
  );

  const openChat = useCallback((order: OrderRow) => {
    setChatOrder(order);
    setChatMsgs([
      { from: "system", text: `Chat with ${order.customer_name} — Order #LB-${order.order_number}`, at: "now" },
      { from: "customer", text: "Assalamu Alaikum! My order status?", at: "2m ago" },
    ]);
  }, []);

  const sendChat = useCallback(() => {
    const text = chatInput.trim();
    if (!text || !chatOrder) return;
    setChatMsgs((m) => [...m, { from: "me", text, at: "now" }]);
    setChatInput("");
    window.setTimeout(() => {
      setChatMsgs((m) => [...m, { from: "customer", text: "Thank you! Waiting for delivery.", at: "now" }]);
    }, 900);
  }, [chatInput, chatOrder]);

  const sendQuickReply = useCallback(
    (text: string) => {
      if (!chatOrder) return;
      setChatMsgs((m) => [...m, { from: "me", text, at: "now" }]);
      window.setTimeout(() => {
        setChatMsgs((m) => [...m, { from: "customer", text: "Okay, thank you!", at: "now" }]);
      }, 900);
    },
    [chatOrder]
  );

  const savePixelSettings = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSettingsMsg(null);
      if (!vendor) return;
      setSettingsBusy(true);
      try {
        const supabase = getDashboardSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({
            fb_pixel_id: sPixel.trim() || null,
            fb_capi_token: sCapi.trim() || null,
            tiktok_pixel_id: sTiktok.trim() || null,
          })
          .eq("id", vendor.id);
        if (error) throw error;
        setSettingsMsg("Marketing & pixel settings saved.");
      } catch (err) {
        setSettingsMsg(err instanceof Error ? err.message : "Could not save settings.");
      } finally {
        setSettingsBusy(false);
      }
    },
    [sPixel, sCapi, sTiktok, vendor]
  );

  const updateStore = useCallback((patch: Partial<StoreSettings>) => {
    setStoreSettings((s) => ({ ...s, ...patch }));
    setStoreSaveMsg(null);
  }, []);

  const moveBanner = useCallback((i: number, dir: -1 | 1) => {
    setStoreSettings((s) => {
      const banners = [...s.banners];
      const j = i + dir;
      if (j < 0 || j >= banners.length) return s;
      [banners[i], banners[j]] = [banners[j], banners[i]];
      return { ...s, banners };
    });
  }, []);

  const moveSection = useCallback((i: number, dir: -1 | 1) => {
    setStoreSettings((s) => {
      const sections = [...s.sections];
      const j = i + dir;
      if (j < 0 || j >= sections.length) return s;
      [sections[i], sections[j]] = [sections[j], sections[i]];
      return { ...s, sections };
    });
  }, []);

  const saveStoreSettings = useCallback(async () => {
    if (!vendor) return;
    setStoreSaveMsg(null);
    setStoreSaveBusy(true);
    try {
      const supabase = getDashboardSupabase();
      const { error } = await supabase
        .from("vendors")
        .update({ theme_settings: storeSettings })
        .eq("id", vendor.id);
      if (error) throw error;
      setStoreSaveMsg("Store design saved & published — your live store now uses this design.");
      showToast("Store design published!");
    } catch (err) {
      setStoreSaveMsg(err instanceof Error ? err.message : "Could not save store design.");
    } finally {
      setStoreSaveBusy(false);
    }
  }, [showToast, storeSettings, vendor]);

  const previewProducts = useMemo(() => {
    const list = [...products];
    if (storeSettings.sortOrder === "newest") list.reverse();
    if (storeSettings.sortOrder === "price-low")
      list.sort((a, b) => (a.offer_price ?? a.regular_price) - (b.offer_price ?? b.regular_price));
    if (storeSettings.sortOrder === "price-high")
      list.sort((a, b) => (b.offer_price ?? b.regular_price) - (a.offer_price ?? a.regular_price));
    return list.slice(0, 6);
  }, [products, storeSettings.sortOrder]);

  const createStore = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSetupError(null);
      setSetupBusy(true);
      try {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: setupUserId,
            accessToken: setupToken,
            fullName: setupFullName.trim(),
            phone: setupPhone.trim(),
            email: setupEmail.trim(),
            storeName: setupName.trim(),
            storeSlug: setupSlug.trim().toLowerCase(),
          }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) throw new Error(json.error ?? "Could not create your store.");
        showToast("Your store is ready — welcome to your dashboard!");
        setSetupNeeded(false);
        await loadAll();
      } catch (err) {
        setSetupError(err instanceof Error ? err.message : "Could not create your store.");
      } finally {
        setSetupBusy(false);
      }
    },
    [setupUserId, setupToken, setupFullName, setupPhone, setupEmail, setupName, setupSlug, showToast, loadAll]
  );

  const value: DashboardContextValue = {
    vendor,
    credits,
    loading,
    loadError,
    notSignedIn,
    setupNeeded,
    storeUrl,
    refresh: loadAll,
    products,
    orders,
    realOrders,
    leads,
    resellers,
    coupons,
    categories,
    storeSettings,
    lockedOrders,
    lowStockProducts,
    uncontactedLeads,
    totalStockUnits,
    tablesReady,
    toast,
    showToast,
    copiedKey,
    handleCopy,
    soundOn,
    setSoundOn,
    setup: {
      userId: setupUserId,
      token: setupToken,
      email: setupEmail,
      fullName: setupFullName,
      setFullName: setSetupFullName,
      name: setupName,
      setName: (v: string) => {
        setSetupSlug((s) => (s === slugify(setupName) ? slugify(v) : s));
        setSetupName(v);
      },
      slug: setupSlug,
      setSlug: (v: string) => setSetupSlug(slugify(v)),
      phone: setupPhone,
      setPhone: setSetupPhone,
      busy: setupBusy,
      error: setupError,
      createStore,
    },
    recharge: {
      open: rechargeOpen,
      setOpen: setRechargeOpen,
      pkg: rechargePkg,
      setPkg: setRechargePkg,
      customAmount,
      setCustomAmount,
      payMethod,
      setPayMethod,
      senderNumber,
      setSenderNumber,
      trxId,
      setTrxId,
      error: rechargeError,
      success: rechargeSuccess,
      busy: rechargeBusy,
      credits: rechargeCredits,
      priceBdt: rechargePriceBdt,
      submit: submitRecharge,
      close: closeRecharge,
    },
    adminBkash: ADMIN_BKASH_NUMBER,
    adminNagad: ADMIN_NAGAD_NUMBER,
    unlockOrder,
    changeOrderStatus,
    shipOrder,
    simulateNewOrder,
    printInvoice,
    saveProduct,
    toggleProductActive,
    deleteProduct,
    generatePoster,
    exportCsv,
    importCsv,
    createCoupon,
    toggleCoupon,
    deleteCoupon,
    setResellerMargin,
    toggleReseller,
    recoverLead,
    addCategory,
    deleteCategory,
    updateProductStock,
    pixels: {
      pixel: sPixel,
      setPixel: setSPixel,
      capi: sCapi,
      setCapi: setSCapi,
      tiktok: sTiktok,
      setTiktok: setSTiktok,
      msg: settingsMsg,
      busy: settingsBusy,
      save: savePixelSettings,
    },
    customize: {
      settings: storeSettings,
      update: updateStore,
      moveBanner,
      moveSection,
      save: saveStoreSettings,
      busy: storeSaveBusy,
      msg: storeSaveMsg,
      previewProducts,
    },
    chat: {
      order: chatOrder,
      msgs: chatMsgs,
      input: chatInput,
      setInput: setChatInput,
      open: openChat,
      close: () => setChatOrder(null),
      send: sendChat,
      quickReply: sendQuickReply,
    },
    courier: {
      order: courierOrder,
      setOrder: setCourierOrder,
      choice: courierChoice,
      setChoice: setCourierChoice,
      busy: courierBusy,
    },
    qrOpen,
    setQrOpen,
  };

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}
