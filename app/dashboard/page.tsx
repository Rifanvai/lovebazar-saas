"use client";

/**
 * Love Bazar SaaS — Enterprise Vendor / Seller Command Dashboard
 * Route: app/dashboard/page.tsx
 *
 * NEW CREDIT MODEL (decided by Md, 2026-12-10): 1 Credit = ৳5.
 * - New vendor signup bonus: 25 Free Credits (৳125 value) = 25 free orders.
 * - Unlocking one order costs 1 Credit (৳5). RPC: unlock_vendor_order
 *   (see supabase/migrations/0005_credit_model_v2.sql — run it in Supabase
 *   so the database deducts 1 credit, matching this dashboard).
 * - Recharge packages: Starter 20cr/৳100, Growth 100+5 bonus/৳500,
 *   Pro 200+20 bonus/৳1,000, Custom ৳ ÷ 5 = credits.
 * - Adding products, variants, coupons and landing pages costs 0 credits.
 * - 0% sales commission.
 *
 * The dashboard connects to Supabase tables (vendors, products, orders,
 * credit_transactions) and falls back to rich, realistic Bangladeshi demo
 * data so every module renders and works 100% interactively even before
 * Supabase env keys are added.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Banknote,
  BarChart3,
  Bell,
  Box,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Download,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Gift,
  Globe,
  Heart,
  Home,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Monitor,
  Package,
  Palette,
  Percent,
  Phone,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Tag,
  Target,
  Ticket,
  Trash2,
  TrendingUp,
  Truck,
  Unlock,
  Upload,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wallet,
  X,
  XCircle,
  Zap,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Credit model (NEW — 1 Credit = ৳5)                                  */
/* ------------------------------------------------------------------ */

const CREDIT_PRICE_BDT = 5; // 1 Credit = ৳5
const UNLOCK_COST_CREDITS = 1; // unlocking one order costs 1 Credit
const SIGNUP_BONUS_CREDITS = 25; // 25 Free Credits = ৳125 value = 25 free orders

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://lovebazar-saas.vercel.app";

// Admin bKash / Nagad numbers vendors send recharge money to.
// TODO (admin): replace with Md's real admin numbers before real sellers recharge.
const ADMIN_BKASH_NUMBER = "01XXXXXXXXX";
const ADMIN_NAGAD_NUMBER = "01XXXXXXXXX";

const BD_MOBILE_RE = /^01[3-9]\d{8}$/;

type RechargePackage = {
  id: string;
  label: string;
  credits: number;
  bonus: number;
  priceBdt: number;
  note: string;
};

const RECHARGE_PACKAGES: RechargePackage[] = [
  { id: "trial", label: "Free Trial", credits: 25, bonus: 0, priceBdt: 0, note: "25 Orders Free on Signup" },
  { id: "starter", label: "Starter Pack", credits: 20, bonus: 0, priceBdt: 100, note: "20 Orders" },
  { id: "growth", label: "Growth Pack", credits: 100, bonus: 5, priceBdt: 500, note: "105 Orders" },
  { id: "pro", label: "Pro Pack", credits: 200, bonus: 20, priceBdt: 1000, note: "220 Orders" },
  { id: "custom", label: "Custom Amount", credits: 0, bonus: 0, priceBdt: 0, note: "Amount in ৳ ÷ 5 = Total Credits" },
];

const COURIERS = [
  { id: "steadfast", label: "Steadfast", prefix: "SF" },
  { id: "pathao", label: "Pathao", prefix: "PT" },
  { id: "redx", label: "RedX", prefix: "RX" },
] as const;

type CourierId = (typeof COURIERS)[number]["id"];

/* ------------------------------------------------------------------ */
/* Types (match the Part 1 schema; extended for the dashboard UI)      */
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
  theme_settings: unknown;
  is_active: boolean;
};

type ProductVariant = { size: string; color: string; stock: number };

type ProductRow = {
  id: string;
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
  sold_count: number;
};

type OrderStatus = "pending" | "confirmed" | "shipped" | "delivered" | "cancelled" | "returned";

type OrderRow = {
  id: string;
  order_number: number;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  product_title: string;
  product_img: string;
  variant: string;
  quantity: number;
  total_amount: number;
  delivery_zone: "Inside Dhaka" | "Outside Dhaka";
  delivery_charge: number;
  payment_method: "COD" | "bKash" | "Nagad";
  trx_id: string | null;
  customer_success_rate: number | null;
  is_vip: boolean;
  is_unlocked: boolean;
  order_status: OrderStatus;
  courier_tracking_id: string | null;
  courier_name: string | null;
  created_at: string;
  minutes_ago: number;
};

type LeadRow = {
  id: string;
  customer_name: string;
  customer_phone: string;
  product_title: string;
  product_img: string;
  minutes_ago: number;
  contacted: boolean;
};

type ResellerRow = {
  id: string;
  name: string;
  shop: string;
  orders: number;
  earned: number;
  margin_pct: number;
  active: boolean;
};

type CouponRow = {
  id: string;
  code: string;
  kind: "flat" | "percent";
  value: number;
  min_order: number;
  expiry: string;
  usage_limit: number;
  used: number;
  active: boolean;
};

type ChatMsg = { from: "me" | "customer" | "system"; text: string; at: string };

type TabKey = "orders" | "leads" | "products" | "resellers" | "customize";
type OrderFilter = "locked" | "unlocked" | "shipped" | "delivered" | "returns" | "all";

/* ------------------------------------------------------------------ */
/* Demo fallback data (rich, realistic Bangladeshi e-commerce)         */
/* ------------------------------------------------------------------ */

const DEMO_VENDOR: Vendor = {
  id: "demo-vendor-1",
  full_name: "Rafi Uddin",
  phone: "01712345678",
  email: "gadgetzone@example.com",
  store_name: "Gadget Zone BD",
  store_slug: "gadget-zone-bd",
  logo_url: null,
  credit_balance: 25,
  fb_pixel_id: null,
  fb_capi_token: null,
  tiktok_pixel_id: null,
  theme_settings: null,
  is_active: true,
};

const CAMERA_IMG = "https://media-cdn.bnn.in.th/359673/TP-Link-Tapo-C200-square_medium.jpg";
const GRINDER_IMG = "https://storage.liggohub.ru/products/f1f80937-e709-46a4-a26f-59e5773d9b07.webp";
const EARBUDS_IMG = "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=400&q=80";
const ROUTER_IMG = "https://afriniait.com/wp-content/uploads/2026/02/router-for-connecting-and-distributing-wi-fi-inter-2026-01-06-10-34-28-utc-1536x1024.jpg";
const WATCH_IMG = "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=400&q=80";
const POWERBANK_IMG = "https://m.media-amazon.com/images/I/61bIv0+lU9L.jpg_BO30,255,255,255_UF750,750_SR1910,1000,0,C_QL100_.jpg";
const INK_IMG = "https://m.media-amazon.com/images/I/711sgVwHjVL.SS700.jpg";
const TROUSER_IMG = "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=400&q=80";
const SANDALS_IMG = "https://images.unsplash.com/photo-1603487742131-4160ec999306?auto=format&fit=crop&w=400&q=80";
const RINGLIGHT_IMG = "https://m.media-amazon.com/images/I/61ETE+Ksx6L.jpg";

const DEMO_ORDERS: OrderRow[] = [
  {
    id: "demo-o1", order_number: 1042, customer_name: "Tanvir Ahmed", customer_phone: "01712345689",
    customer_address: "House 12, Road 5, Dhanmondi, Dhaka 1205",
    product_title: "Dual Lens Mini PTZ WiFi IP Camera 6MP (3MP+3MP)", product_img: CAMERA_IMG,
    variant: "Black • Standard", quantity: 1, total_amount: 2462,
    delivery_zone: "Inside Dhaka", delivery_charge: 60, payment_method: "COD", trx_id: null,
    customer_success_rate: 94, is_vip: true, is_unlocked: false, order_status: "pending",
    courier_tracking_id: null, courier_name: null, created_at: "2026-12-10 09:54", minutes_ago: 12,
  },
  {
    id: "demo-o2", order_number: 1041, customer_name: "Rahim Uddin", customer_phone: "01798765432",
    customer_address: "Block C, Road 2, Mirpur 10, Dhaka 1216",
    product_title: "Stainless Steel Electric Grinder & Blender 950W", product_img: GRINDER_IMG,
    variant: "Silver • Standard", quantity: 1, total_amount: 636,
    delivery_zone: "Inside Dhaka", delivery_charge: 60, payment_method: "bKash", trx_id: "9H7K2L8M1P",
    customer_success_rate: 88, is_vip: false, is_unlocked: false, order_status: "pending",
    courier_tracking_id: null, courier_name: null, created_at: "2026-12-10 09:38", minutes_ago: 28,
  },
  {
    id: "demo-o3", order_number: 1040, customer_name: "Fatema Khatun", customer_phone: "01855667788",
    customer_address: "Agrabad, Chattogram 4100",
    product_title: "TWS Wireless Bluetooth 5.3 Earbuds with LED Display", product_img: EARBUDS_IMG,
    variant: "White • Standard", quantity: 2, total_amount: 1098,
    delivery_zone: "Outside Dhaka", delivery_charge: 120, payment_method: "COD", trx_id: null,
    customer_success_rate: 76, is_vip: false, is_unlocked: false, order_status: "pending",
    courier_tracking_id: null, courier_name: null, created_at: "2026-12-10 09:06", minutes_ago: 60,
  },
  {
    id: "demo-o4", order_number: 1039, customer_name: "Nusrat Jahan", customer_phone: "01911223344",
    customer_address: "Sector 4, Uttara, Dhaka 1230",
    product_title: "Silicone New Fashion Digital LED Sports Watch", product_img: WATCH_IMG,
    variant: "Black • Standard", quantity: 1, total_amount: 85,
    delivery_zone: "Inside Dhaka", delivery_charge: 60, payment_method: "COD", trx_id: null,
    customer_success_rate: 42, is_vip: false, is_unlocked: false, order_status: "pending",
    courier_tracking_id: null, courier_name: null, created_at: "2026-12-10 08:06", minutes_ago: 120,
  },
  {
    id: "demo-o5", order_number: 1038, customer_name: "Sakib Mahmud", customer_phone: "01699887766",
    customer_address: "Zindabazar, Sylhet 3100",
    product_title: "Dual Band WiFi Router 1200Mbps with 4 Antennas", product_img: ROUTER_IMG,
    variant: "White • Standard", quantity: 1, total_amount: 1450,
    delivery_zone: "Outside Dhaka", delivery_charge: 120, payment_method: "Nagad", trx_id: "7K2M9P4Q8R",
    customer_success_rate: 91, is_vip: true, is_unlocked: true, order_status: "confirmed",
    courier_tracking_id: null, courier_name: null, created_at: "2026-12-10 07:06", minutes_ago: 180,
  },
  {
    id: "demo-o6", order_number: 1037, customer_name: "Shamim Akter", customer_phone: "01744556677",
    customer_address: "Sonadanga, Khulna 9100",
    product_title: "EPSON 057 Original Ink Bottle Full Set (6 Colors)", product_img: INK_IMG,
    variant: "Original • Full Set", quantity: 1, total_amount: 4132,
    delivery_zone: "Outside Dhaka", delivery_charge: 120, payment_method: "COD", trx_id: null,
    customer_success_rate: 82, is_vip: false, is_unlocked: true, order_status: "shipped",
    courier_tracking_id: "SF-884210", courier_name: "Steadfast", created_at: "2026-12-10 05:06", minutes_ago: 300,
  },
  {
    id: "demo-o7", order_number: 1036, customer_name: "Rina Begum", customer_phone: "01566778899",
    customer_address: "Shaheb Bazar, Rajshahi 6000",
    product_title: "Premium Sports Trouser for Men (Stretchable)", product_img: TROUSER_IMG,
    variant: "Navy • L", quantity: 2, total_amount: 600,
    delivery_zone: "Outside Dhaka", delivery_charge: 120, payment_method: "bKash", trx_id: "3H8J5K2M9N",
    customer_success_rate: 95, is_vip: true, is_unlocked: true, order_status: "delivered",
    courier_tracking_id: "PT-552109", courier_name: "Pathao", created_at: "2026-12-09 10:06", minutes_ago: 1440,
  },
  {
    id: "demo-o8", order_number: 1035, customer_name: "Kamal Hossain", customer_phone: "01322334455",
    customer_address: "Nathullabad, Barishal 8200",
    product_title: "Lee Cooper Comfortable Summer Sandals for Men", product_img: SANDALS_IMG,
    variant: "Brown • 42", quantity: 1, total_amount: 662,
    delivery_zone: "Outside Dhaka", delivery_charge: 120, payment_method: "COD", trx_id: null,
    customer_success_rate: 38, is_vip: false, is_unlocked: true, order_status: "returned",
    courier_tracking_id: "RX-771203", courier_name: "RedX", created_at: "2026-12-09 09:06", minutes_ago: 1500,
  },
  {
    id: "demo-o9", order_number: 1034, customer_name: "Tanvir Ahmed", customer_phone: "01712345689",
    customer_address: "House 12, Road 5, Dhanmondi, Dhaka 1205",
    product_title: "20000mAh Fast Charging Power Bank with LED Display", product_img: POWERBANK_IMG,
    variant: "Black • 20000mAh", quantity: 1, total_amount: 899,
    delivery_zone: "Inside Dhaka", delivery_charge: 60, payment_method: "COD", trx_id: null,
    customer_success_rate: 94, is_vip: true, is_unlocked: true, order_status: "delivered",
    courier_tracking_id: "SF-880114", courier_name: "Steadfast", created_at: "2026-12-08 10:06", minutes_ago: 2880,
  },
  {
    id: "demo-o10", order_number: 1033, customer_name: "Arif Hasan", customer_phone: "01833445566",
    customer_address: "Kandirpar, Cumilla 3500",
    product_title: "LED Ring Light 10 Inch with Tripod Stand & Phone Holder", product_img: RINGLIGHT_IMG,
    variant: "White • 10 Inch", quantity: 1, total_amount: 750,
    delivery_zone: "Outside Dhaka", delivery_charge: 120, payment_method: "COD", trx_id: null,
    customer_success_rate: 71, is_vip: false, is_unlocked: false, order_status: "pending",
    courier_tracking_id: null, courier_name: null, created_at: "2026-12-08 08:06", minutes_ago: 3000,
  },
];

const DEMO_LEADS: LeadRow[] = [
  { id: "lead-1", customer_name: "Mahmud Sunny", customer_phone: "01777889900", product_title: "Dual Lens Mini PTZ WiFi IP Camera 6MP", product_img: CAMERA_IMG, minutes_ago: 8, contacted: false },
  { id: "lead-2", customer_name: "Priya Rahman", customer_phone: "01966554433", product_title: "Stainless Steel Electric Grinder & Blender 950W", product_img: GRINDER_IMG, minutes_ago: 22, contacted: false },
  { id: "lead-3", customer_name: "Hasan Mahmud", customer_phone: "01611223344", product_title: "TWS Wireless Bluetooth 5.3 Earbuds", product_img: EARBUDS_IMG, minutes_ago: 64, contacted: false },
  { id: "lead-4", customer_name: "Shabnam Tasnim", customer_phone: "01899001122", product_title: "Silicone Digital LED Sports Watch", product_img: WATCH_IMG, minutes_ago: 190, contacted: true },
];

const DEMO_PRODUCTS: ProductRow[] = [
  {
    id: "demo-p1", title: "Dual Lens Mini PTZ WiFi IP Camera 6MP (3MP+3MP)", slug: "dual-lens-mini-ptz-wifi-ip-camera",
    regular_price: 4476, offer_price: 2462, buying_cost: 1850, stock_quantity: 24,
    images: [CAMERA_IMG], video_url: null,
    description: "Dual lens 6MP WiFi IP camera with 360° pan-tilt, night vision and two-way audio.",
    bullet_benefits: ["Dual lens 6MP — wide view + zoom", "360° pan + tilt with motion tracking", "Full HD night vision up to 30m", "Two-way audio & mobile app control"],
    review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120, free_delivery_above: 500,
    open_box_check: true, pinned: true, allow_resellers: true, wholesale_price: 2100,
    variants: [{ size: "Standard", color: "Black", stock: 14 }, { size: "Standard", color: "White", stock: 10 }],
    is_active: true, sold_count: 524,
  },
  {
    id: "demo-p2", title: "Stainless Steel Electric Grinder & Blender 950W", slug: "stainless-steel-electric-grinder-blender-950w",
    regular_price: 1413, offer_price: 636, buying_cost: 480, stock_quantity: 4,
    images: [GRINDER_IMG], video_url: null,
    description: "Heavy-duty 950W copper motor grinder with stainless steel jars for spices and blending.",
    bullet_benefits: ["950W heavy-duty copper motor", "Food-grade stainless steel jars", "Overheat auto-cut protection", "Open box delivery guarantee"],
    review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120, free_delivery_above: 500,
    open_box_check: true, pinned: false, allow_resellers: true, wholesale_price: 540,
    variants: [{ size: "Standard", color: "Silver", stock: 4 }],
    is_active: true, sold_count: 1700,
  },
  {
    id: "demo-p3", title: "TWS Wireless Bluetooth 5.3 Earbuds with LED Display", slug: "tws-wireless-bluetooth-earbuds",
    regular_price: 1569, offer_price: 549, buying_cost: 380, stock_quantity: 58,
    images: [EARBUDS_IMG], video_url: null,
    description: "True wireless earbuds with Bluetooth 5.3, LED charging case and deep bass.",
    bullet_benefits: ["Bluetooth 5.3 fast pairing", "LED battery display case", "Up to 24h total playtime"],
    review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120, free_delivery_above: null,
    open_box_check: false, pinned: false, allow_resellers: false, wholesale_price: null,
    variants: [{ size: "Standard", color: "Black", stock: 32 }, { size: "Standard", color: "White", stock: 26 }],
    is_active: true, sold_count: 5400,
  },
  {
    id: "demo-p4", title: "Dual Band WiFi Router 1200Mbps with 4 Antennas", slug: "dual-band-wifi-router-1200mbps",
    regular_price: 2200, offer_price: 1450, buying_cost: 1100, stock_quantity: 3,
    images: [ROUTER_IMG], video_url: null,
    description: "Dual band 1200Mbps WiFi router with 4 high-gain antennas for home and office.",
    bullet_benefits: ["1200Mbps dual band speed", "4 high-gain antennas", "Easy setup with mobile app"],
    review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120, free_delivery_above: null,
    open_box_check: true, pinned: false, allow_resellers: false, wholesale_price: null,
    variants: [{ size: "Standard", color: "White", stock: 3 }],
    is_active: true, sold_count: 320,
  },
  {
    id: "demo-p5", title: "Silicone New Fashion Digital LED Sports Watch", slug: "silicone-digital-led-sports-watch",
    regular_price: 218, offer_price: 85, buying_cost: 55, stock_quantity: 120,
    images: [WATCH_IMG], video_url: null,
    description: "Lightweight silicone digital sports watch with LED display and water resistance.",
    bullet_benefits: ["LED digital display", "Water resistant", "Lightweight silicone strap"],
    review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120, free_delivery_above: null,
    open_box_check: false, pinned: false, allow_resellers: false, wholesale_price: null,
    variants: [{ size: "Standard", color: "Black", stock: 70 }, { size: "Standard", color: "Blue", stock: 50 }],
    is_active: true, sold_count: 3200,
  },
  {
    id: "demo-p6", title: "20000mAh Fast Charging Power Bank with LED Display", slug: "20000mah-fast-charging-power-bank",
    regular_price: 1500, offer_price: 899, buying_cost: 650, stock_quantity: 41,
    images: [POWERBANK_IMG], video_url: null,
    description: "20000mAh fast charging power bank with LED display and dual USB output.",
    bullet_benefits: ["20000mAh real capacity", "22.5W fast charging", "LED power display"],
    review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120, free_delivery_above: 500,
    open_box_check: false, pinned: false, allow_resellers: true, wholesale_price: 760,
    variants: [{ size: "20000mAh", color: "Black", stock: 41 }],
    is_active: false, sold_count: 2100,
  },
];

const DEMO_RESELLERS: ResellerRow[] = [
  { id: "res-1", name: "Rafi's Gadget Shop", shop: "facebook.com/rafisgadget", orders: 42, earned: 8400, margin_pct: 15, active: true },
  { id: "res-2", name: "Dhaka Deals BD", shop: "facebook.com/dhakadealsbd", orders: 31, earned: 6200, margin_pct: 12, active: true },
  { id: "res-3", name: "Tech Bazar CTG", shop: "facebook.com/techbazarctg", orders: 18, earned: 3600, margin_pct: 10, active: true },
  { id: "res-4", name: "Online Shop Sylhet", shop: "facebook.com/onlineshopsylhet", orders: 9, earned: 1800, margin_pct: 10, active: false },
];

const DEMO_COUPONS: CouponRow[] = [
  { id: "cp-1", code: "EID100", kind: "flat", value: 100, min_order: 500, expiry: "2026-12-31", usage_limit: 100, used: 23, active: true },
  { id: "cp-2", code: "WELCOME10", kind: "percent", value: 10, min_order: 300, expiry: "2027-01-31", usage_limit: 200, used: 57, active: true },
  { id: "cp-3", code: "FREESHIP", kind: "flat", value: 0, min_order: 1000, expiry: "2026-12-25", usage_limit: 50, used: 12, active: false },
];

/* ------------------------------------------------------------------ */
/* Store Customize — theme & design settings (Module 5)                */
/* Saved as JSON in vendors.theme_settings (migration 0006). In demo   */
/* mode it persists to localStorage so sellers can try it fully.       */
/* NO WhatsApp anywhere: orders and chats stay inside Love Bazar.      */
/* ------------------------------------------------------------------ */

type BannerSlide = {
  image: string;
  headline: string;
  subtext: string;
  buttonText: string;
  buttonLink: string;
};

type StoreSectionItem = {
  id: string;
  label: string;
  enabled: boolean;
  title: string;
};

type StoreSettings = {
  logoUrl: string;
  storeName: string;
  slogan: string;
  about: string;
  announcementEnabled: boolean;
  announcementText: string;
  themeId: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  banners: BannerSlide[];
  sections: StoreSectionItem[];
  gridCols: number;
  showFreeDeliveryBadge: boolean;
  showDiscountBadge: boolean;
  showRating: boolean;
  showSold: boolean;
  sortOrder: string;
  facebookUrl: string;
  tiktokUrl: string;
  youtubeUrl: string;
  inAppChatEnabled: boolean;
  showReturnPolicy: boolean;
  showDeliveryPolicy: boolean;
  showWarranty: boolean;
  showPaymentBadges: boolean;
  seoTitle: string;
  seoDescription: string;
  shareImage: string;
};

const THEME_PRESETS: Array<{ id: string; name: string; tagline: string; primary: string; accent: string; swatch: string[] }> = [
  { id: "daraz", name: "Daraz Orange", tagline: "Bold & trusted — the marketplace look", primary: "#F85606", accent: "#FF6A00", swatch: ["#F85606", "#FF6A00", "#FFF1E6"] },
  { id: "emerald", name: "Emerald", tagline: "Fresh & calm — grocery, organic, health", primary: "#059669", accent: "#10B981", swatch: ["#059669", "#10B981", "#ECFDF5"] },
  { id: "pink", name: "Royal Pink", tagline: "Soft & premium — fashion, beauty, ladies", primary: "#DB2777", accent: "#EC4899", swatch: ["#DB2777", "#EC4899", "#FDF2F8"] },
  { id: "dark", name: "Dark Premium", tagline: "Luxury look — gadgets, watches, premium", primary: "#111827", accent: "#F59E0B", swatch: ["#111827", "#F59E0B", "#F3F4F6"] },
];

const FONT_OPTIONS: Array<{ id: string; name: string; stack: string }> = [
  { id: "default", name: "Modern Sans (Default)", stack: "Inter, system-ui, sans-serif" },
  { id: "jakarta", name: "Plus Jakarta Sans", stack: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" },
  { id: "hind", name: "Hind Siliguri (Bengali-friendly)", stack: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif" },
];

const DEFAULT_SECTIONS: StoreSectionItem[] = [
  { id: "featured", label: "Featured Products", enabled: true, title: "Featured Products" },
  { id: "best", label: "Best Sellers", enabled: true, title: "Best Sellers" },
  { id: "new", label: "New Arrivals", enabled: true, title: "New Arrivals" },
  { id: "deals", label: "Flash Deals", enabled: true, title: "⚡ Flash Deals — Today Only" },
  { id: "video", label: "Store Video", enabled: false, title: "Watch Our Store" },
  { id: "story", label: "Brand Story", enabled: true, title: "Our Story" },
  { id: "reviews", label: "Customer Reviews", enabled: true, title: "What Customers Say" },
];

const DEFAULT_STORE_SETTINGS: StoreSettings = {
  logoUrl: "",
  storeName: "Gadget Zone BD",
  slogan: "Original gadgets • Best price in Bangladesh",
  about: "We sell 100% original gadgets with official warranty and cash on delivery all over Bangladesh. Every product is checked before shipping.",
  announcementEnabled: true,
  announcementText: "🎉 Eid Offer — Flat 10% OFF on all cameras • Free delivery on ৳1,000+ orders",
  themeId: "daraz",
  primaryColor: "#F85606",
  accentColor: "#FF6A00",
  fontFamily: "default",
  banners: [
    { image: CAMERA_IMG, headline: "Mini PTZ Camera — See Everything", subtext: "6MP dual lens • Night vision • ৳2,462 only", buttonText: "Shop Now", buttonLink: "" },
    { image: GRINDER_IMG, headline: "Kitchen Grinder — Power in Your Hand", subtext: "Heavy duty motor • 1 year warranty", buttonText: "Order Now", buttonLink: "" },
    { image: EARBUDS_IMG, headline: "Wireless Earbuds — Sound That Moves You", subtext: "30h battery • Deep bass • ৳1,299 only", buttonText: "Buy Now", buttonLink: "" },
  ],
  sections: DEFAULT_SECTIONS.map((s) => ({ ...s })),
  gridCols: 2,
  showFreeDeliveryBadge: true,
  showDiscountBadge: true,
  showRating: true,
  showSold: true,
  sortOrder: "featured",
  facebookUrl: "https://facebook.com/gadgetzonebd",
  tiktokUrl: "",
  youtubeUrl: "",
  inAppChatEnabled: true,
  showReturnPolicy: true,
  showDeliveryPolicy: true,
  showWarranty: true,
  showPaymentBadges: true,
  seoTitle: "Gadget Zone BD — Original Gadgets at Best Price",
  seoDescription: "Buy original cameras, earbuds, watches & more from Gadget Zone BD. Cash on delivery all over Bangladesh.",
  shareImage: "",
};

/** Merge saved JSON over the defaults so old or missing keys never break the UI. */
function parseStoreSettings(raw: unknown): StoreSettings {
  const base = JSON.parse(JSON.stringify(DEFAULT_STORE_SETTINGS)) as StoreSettings;
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<StoreSettings>;
  const merged: StoreSettings = { ...base, ...r };
  if (Array.isArray(r.banners) && r.banners.length > 0) {
    merged.banners = r.banners.slice(0, 5).map((b) => ({
      image: String((b as BannerSlide | null)?.image ?? ""),
      headline: String((b as BannerSlide | null)?.headline ?? ""),
      subtext: String((b as BannerSlide | null)?.subtext ?? ""),
      buttonText: String((b as BannerSlide | null)?.buttonText ?? ""),
      buttonLink: String((b as BannerSlide | null)?.buttonLink ?? ""),
    }));
  }
  if (Array.isArray(r.sections) && r.sections.length > 0) {
    const byId = new Map(r.sections.map((s) => [s?.id, s]));
    merged.sections = DEFAULT_SECTIONS.map((d) => {
      const s = byId.get(d.id);
      return s
        ? { id: d.id, label: d.label, enabled: s.enabled !== false, title: String(s.title ?? d.title) }
        : { ...d };
    });
  }
  if (merged.gridCols !== 2 && merged.gridCols !== 3) merged.gridCols = 2;
  return merged;
}

function loadLocalStoreSettings(): unknown {
  try {
    const raw = window.localStorage.getItem("lb-store-settings");
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

let supabaseClient: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !key) {
    throw new Error("Supabase is not configured.");
  }
  supabaseClient = createBrowserClient(url, key);
  return supabaseClient;
}

function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function formatBdt(n: number): string {
  return `৳${Math.round(n).toLocaleString("en-IN")}`;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 11) return "017XX-XXXX89";
  return `${digits.slice(0, 3)}XX-XXXX${digits.slice(-2)}`;
}

function timeAgo(minutes: number): string {
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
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

/** Pleasant cash-register chime, synthesized with Web Audio (no audio file needed). */
function playChime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const notes: Array<[number, number]> = [
      [1318.5, 0],
      [1568, 0.09],
      [2093, 0.18],
    ];
    notes.forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.5);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* audio not available — ignore */
  }
}

function randomTracking(prefix: string): string {
  return `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;
}

function qrUrl(data: string, size = 220): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(data)}`;
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function VendorDashboardPage() {
  const [view, setView] = useState<"mobile" | "desktop">("mobile");
  const [vendor, setVendor] = useState<Vendor>(DEMO_VENDOR);
  const [credits, setCredits] = useState<number>(DEMO_VENDOR.credit_balance);
  const [products, setProducts] = useState<ProductRow[]>(DEMO_PRODUCTS);
  const [orders, setOrders] = useState<OrderRow[]>(DEMO_ORDERS);
  const [leads, setLeads] = useState<LeadRow[]>(DEMO_LEADS);
  const [resellers, setResellers] = useState<ResellerRow[]>(DEMO_RESELLERS);
  const [coupons, setCoupons] = useState<CouponRow[]>(DEMO_COUPONS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  /* ---------- In-dashboard store setup (no vendor row yet) ---------- */
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [setupUserId, setSetupUserId] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupFullName, setSetupFullName] = useState("");
  const [setupName, setSetupName] = useState("");
  const [setupSlug, setSetupSlug] = useState("");
  const [setupPhone, setSetupPhone] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [notSignedIn, setNotSignedIn] = useState(false);
  const [demoMode, setDemoMode] = useState(true);

  const [activeTab, setActiveTab] = useState<TabKey>("orders");
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("locked");
  const [productSearch, setProductSearch] = useState("");
  const [toast, setToast] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const [bellOpen, setBellOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ordersRef = useRef<HTMLDivElement>(null);
  const leadsRef = useRef<HTMLDivElement>(null);
  const productsRef = useRef<HTMLDivElement>(null);

  /* ---------- Recharge modal ---------- */
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [rechargePkg, setRechargePkg] = useState<string>("growth");
  const [customAmount, setCustomAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"bkash" | "nagad">("bkash");
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [rechargeError, setRechargeError] = useState<string | null>(null);
  const [rechargeSuccess, setRechargeSuccess] = useState(false);
  const [rechargeBusy, setRechargeBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  /* ---------- Product modal ---------- */
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [fTitle, setFTitle] = useState("");
  const [fSlug, setFSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [fRegular, setFRegular] = useState("");
  const [fOffer, setFOffer] = useState("");
  const [fBuying, setFBuying] = useState("");
  const [fStock, setFStock] = useState("10");
  const [fImages, setFImages] = useState<string[]>([""]);
  const [fVideo, setFVideo] = useState("");
  const [fDesc, setFDesc] = useState("");
  const [fBullets, setFBullets] = useState<string[]>([""]);
  const [fReviewImages, setFReviewImages] = useState<string[]>([""]);
  const [fDelIn, setFDelIn] = useState("60");
  const [fDelOut, setFDelOut] = useState("120");
  const [fFreeAbove, setFFreeAbove] = useState("");
  const [fOpenBox, setFOpenBox] = useState(true);
  const [fPinned, setFPinned] = useState(false);
  const [fAllowResellers, setFAllowResellers] = useState(false);
  const [fWholesale, setFWholesale] = useState("");
  const [fVariants, setFVariants] = useState<ProductVariant[]>([{ size: "Standard", color: "Black", stock: 10 }]);
  const [fActive, setFActive] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [savedLinks, setSavedLinks] = useState<{ landing: string; store: string; title: string } | null>(null);

  /* ---------- Courier modal ---------- */
  const [courierOrder, setCourierOrder] = useState<OrderRow | null>(null);
  const [courierChoice, setCourierChoice] = useState<CourierId>("steadfast");
  const [courierBusy, setCourierBusy] = useState(false);

  /* ---------- Invoice ---------- */
  const [invoiceOrder, setInvoiceOrder] = useState<OrderRow | null>(null);

  /* ---------- Chat drawer ---------- */
  const [chatOrder, setChatOrder] = useState<OrderRow | null>(null);
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");

  /* ---------- QR modal ---------- */
  const [qrOpen, setQrOpen] = useState(false);

  /* ---------- CSV modal ---------- */
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ---------- Coupon form ---------- */
  const [cCode, setCCode] = useState("");
  const [cKind, setCKind] = useState<"flat" | "percent">("flat");
  const [cValue, setCValue] = useState("");
  const [cMinOrder, setCMinOrder] = useState("500");
  const [cExpiry, setCExpiry] = useState("2026-12-31");
  const [cLimit, setCLimit] = useState("100");
  const [couponError, setCouponError] = useState<string | null>(null);

  /* ---------- Pixel settings ---------- */
  const [sPixel, setSPixel] = useState("");
  const [sCapi, setSCapi] = useState("");
  const [sTiktok, setSTiktok] = useState("");
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);

  /* ---------- Store Customize ---------- */
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [storeSaveBusy, setStoreSaveBusy] = useState(false);
  const [storeSaveMsg, setStoreSaveMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3000);
  };

  const handleCopy = async (key: string, text: string, msg?: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
      if (msg) showToast(msg);
    } else {
      showToast("Copy failed — please copy manually.");
    }
  };

  /* ---------- Load vendor + data (Supabase, demo fallback) ---------- */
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
      if (!v) {
        const code = (vErr as unknown as { code?: string } | null)?.code;
        if (vErr && code !== "PGRST116") {
          // A real read failure (network/permission) — not a missing store.
          setLoadError("Could not load your vendor profile. Please try again.");
          setLoading(false);
          return;
        }
        // No vendor row for this account yet. The Account page shows the
        // store name from auth metadata, so it LOOKS like the store
        // exists — but the dashboard needs a real vendor row. Offer to
        // create it right here instead of a dead-end error.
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
      setDemoMode(false);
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
        supabase
          .from("orders")
          .select("*")
          .eq("vendor_id", user.id)
          .order("created_at", { ascending: false }),
      ]);
      if (!prodRes.error && prodRes.data && prodRes.data.length > 0) {
        setProducts(
          (prodRes.data as Array<Record<string, unknown>>).map((p) => ({
            id: String(p.id),
            title: String(p.title ?? ""),
            slug: String(p.slug ?? ""),
            regular_price: Number(p.regular_price ?? 0),
            offer_price: p.offer_price === null ? null : Number(p.offer_price),
            buying_cost: 0,
            stock_quantity: Number(p.stock_quantity ?? 0),
            images: Array.isArray(p.images) ? (p.images as string[]) : [],
            video_url: (p.video_url as string | null) ?? null,
            description: String(p.description ?? ""),
            bullet_benefits: Array.isArray(p.bullet_benefits) ? (p.bullet_benefits as string[]) : [],
            review_images: Array.isArray(p.review_images) ? (p.review_images as string[]) : [],
            delivery_inside_dhaka: Number(p.delivery_inside_dhaka ?? 60),
            delivery_outside_dhaka: Number(p.delivery_outside_dhaka ?? 120),
            free_delivery_above: null,
            open_box_check: true,
            pinned: false,
            allow_resellers: false,
            wholesale_price: null,
            variants: [{ size: "Standard", color: "Black", stock: Number(p.stock_quantity ?? 0) }],
            is_active: p.is_active !== false,
            sold_count: 0,
          }))
        );
      }
      if (!ordRes.error && ordRes.data && ordRes.data.length > 0) {
        setOrders(
          (ordRes.data as Array<Record<string, unknown>>).map((o) => ({
            id: String(o.id),
            order_number: Number(o.order_number ?? 0),
            customer_name: String(o.customer_name ?? "Customer"),
            customer_phone: String(o.customer_phone ?? ""),
            customer_address: String(o.customer_address ?? ""),
            product_title: "Product",
            product_img: CAMERA_IMG,
            variant: "Standard",
            quantity: Number(o.quantity ?? 1),
            total_amount: Number(o.total_amount ?? 0),
            delivery_zone: o.delivery_zone === "outside" ? "Outside Dhaka" : "Inside Dhaka",
            delivery_charge: Number(o.delivery_charge ?? 60),
            payment_method: (o.payment_method as "COD" | "bKash" | "Nagad") ?? "COD",
            trx_id: null,
            customer_success_rate: o.customer_success_rate === null ? null : Number(o.customer_success_rate),
            is_vip: false,
            is_unlocked: o.is_unlocked === true,
            order_status: (o.order_status as OrderStatus) ?? "pending",
            courier_tracking_id: (o.courier_tracking_id as string | null) ?? null,
            courier_name: null,
            created_at: String(o.created_at ?? ""),
            minutes_ago: 60,
          }))
        );
      }
    } catch {
      // Supabase not configured or unreachable — demo mode keeps everything working.
      setDemoMode(true);
      setVendor(DEMO_VENDOR);
      setCredits(DEMO_VENDOR.credit_balance);
      setProducts(DEMO_PRODUCTS);
      setOrders(DEMO_ORDERS);
      setLeads(DEMO_LEADS);
      setResellers(DEMO_RESELLERS);
      setCoupons(DEMO_COUPONS);
      setStoreSettings(parseStoreSettings(loadLocalStoreSettings()));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  /* ---------- Derived stats ---------- */
  const lockedOrders = useMemo(() => orders.filter((o) => !o.is_unlocked), [orders]);
  const lowStockProducts = useMemo(() => products.filter((p) => p.stock_quantity <= 5), [products]);
  const uncontactedLeads = useMemo(() => leads.filter((l) => !l.contacted), [leads]);
  const totalStockUnits = useMemo(() => products.reduce((s, p) => s + p.stock_quantity, 0), [products]);
  const totalOrdersCount = 250;
  const deliveredCount = useMemo(() => orders.filter((o) => o.order_status === "delivered").length, [orders]);
  const monthlyRevenue = 185400;
  const monthlyBuyingCost = 111250;
  const monthlyProfit = monthlyRevenue - monthlyBuyingCost; // ৳74,150
  const monthlyGoal = 200000;
  const goalPct = Math.round((monthlyRevenue / monthlyGoal) * 1000) / 10; // 92.7%
  const successRate = 92.6;
  const failRate = 7.4;

  const storeUrl = `${SITE_URL}/${vendor.store_slug}`;

  const filteredOrders = useMemo(() => {
    switch (orderFilter) {
      case "locked":
        return orders.filter((o) => !o.is_unlocked);
      case "unlocked":
        return orders.filter((o) => o.is_unlocked && o.order_status === "confirmed");
      case "shipped":
        return orders.filter((o) => o.order_status === "shipped");
      case "delivered":
        return orders.filter((o) => o.order_status === "delivered");
      case "returns":
        return orders.filter((o) => o.order_status === "returned" || o.order_status === "cancelled");
      default:
        return orders;
    }
  }, [orders, orderFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = [...products].sort((a, b) => Number(b.pinned) - Number(a.pinned));
    return q ? list.filter((p) => p.title.toLowerCase().includes(q) || p.slug.includes(q)) : list;
  }, [products, productSearch]);

  const selectedPackage = RECHARGE_PACKAGES.find((p) => p.id === rechargePkg) ?? RECHARGE_PACKAGES[2];
  const customCredits = rechargePkg === "custom" ? Math.floor((parseFloat(customAmount || "0") || 0) / CREDIT_PRICE_BDT) : 0;
  const rechargeCredits = rechargePkg === "custom" ? customCredits : selectedPackage.credits + selectedPackage.bonus;
  const rechargePriceBdt = rechargePkg === "custom" ? customCredits * CREDIT_PRICE_BDT : selectedPackage.priceBdt;

  /* ---------- Sound + simulate new order ---------- */
  const simulateNewOrder = () => {
    const id = `demo-o${Date.now()}`;
    const names = ["Rana M.", "Sumaiya A.", "Imran K.", "Nadia S."];
    const phones = ["01755667788", "01922334455", "01633445566", "01844556677"];
    const idx = Math.floor(Math.random() * names.length);
    const productsPool = [DEMO_PRODUCTS[0], DEMO_PRODUCTS[2], DEMO_PRODUCTS[4]];
    const prod = productsPool[Math.floor(Math.random() * productsPool.length)];
    const price = prod.offer_price ?? prod.regular_price;
    const order: OrderRow = {
      id, order_number: 1043 + Math.floor(Math.random() * 50),
      customer_name: names[idx], customer_phone: phones[idx],
      customer_address: "House 8, Road 3, Mohammadpur, Dhaka 1207",
      product_title: prod.title, product_img: prod.images[0] ?? CAMERA_IMG,
      variant: "Black • Standard", quantity: 1, total_amount: price,
      delivery_zone: "Inside Dhaka", delivery_charge: 60, payment_method: "COD", trx_id: null,
      customer_success_rate: 85, is_vip: false, is_unlocked: false, order_status: "pending",
      courier_tracking_id: null, courier_name: null, created_at: "just now", minutes_ago: 0,
    };
    setOrders((prev) => [order, ...prev]);
    if (soundOn) playChime();
    showToast(`🔔 New order #LB-${order.order_number} — ${prod.title.slice(0, 30)}…`);
    setActiveTab("orders");
    setOrderFilter("locked");
  };

  /* ---------- Unlock order (1 Credit) ---------- */
  const unlockOrder = async (order: OrderRow) => {
    if (credits < UNLOCK_COST_CREDITS) {
      showToast("Insufficient Credits — Please Recharge");
      setRechargeOpen(true);
      return;
    }
    if (!demoMode) {
      try {
        const supabase = getSupabase();
        const { data, error } = await supabase.rpc("unlock_vendor_order", {
          p_order_id: order.id,
          p_vendor_id: vendor.id,
        });
        if (error) throw error;
        const nextBalance = typeof data === "number" ? data : (data as { new_balance?: number } | null)?.new_balance;
        if (typeof nextBalance === "number") setCredits(nextBalance);
        else setCredits((c) => c - UNLOCK_COST_CREDITS);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Unlock failed. Please try again.");
        return;
      }
    } else {
      setCredits((c) => c - UNLOCK_COST_CREDITS);
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === order.id ? { ...o, is_unlocked: true, order_status: "confirmed" } : o))
    );
    showToast(`🔓 Order #LB-${order.order_number} unlocked! 1 Credit used (৳5). Customer details revealed.`);
  };

  /* ---------- Order status change ---------- */
  const changeOrderStatus = async (order: OrderRow, status: OrderStatus) => {
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, order_status: status } : o)));
    if (!demoMode) {
      try {
        const supabase = getSupabase();
        await supabase.from("orders").update({ order_status: status }).eq("id", order.id);
      } catch {
        /* local state already updated */
      }
    }
    showToast(`Order #LB-${order.order_number} → ${status}.`);
  };

  /* ---------- Courier entry ---------- */
  const sendToCourier = async () => {
    if (!courierOrder) return;
    setCourierBusy(true);
    const courier = COURIERS.find((c) => c.id === courierChoice) ?? COURIERS[0];
    const tracking = randomTracking(courier.prefix);
    await new Promise((r) => setTimeout(r, 600));
    setOrders((prev) =>
      prev.map((o) =>
        o.id === courierOrder.id
          ? { ...o, order_status: "shipped", courier_tracking_id: tracking, courier_name: courier.label }
          : o
      )
    );
    if (!demoMode) {
      try {
        const supabase = getSupabase();
        await supabase
          .from("orders")
          .update({ order_status: "shipped", courier_tracking_id: tracking })
          .eq("id", courierOrder.id);
      } catch {
        /* local state already updated */
      }
    }
    setCourierBusy(false);
    setCourierOrder(null);
    showToast(`🚚 Sent to ${courier.label}! Tracking ID: ${tracking}`);
  };

  /* ---------- Recharge submit ---------- */
  const submitRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setRechargeError(null);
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
      if (!demoMode) {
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
      }
      setRechargeSuccess(true);
      setSenderNumber("");
      setTrxId("");
      setCustomAmount("");
    } catch (err) {
      setRechargeError(err instanceof Error ? err.message : "Could not submit the recharge request.");
    } finally {
      setRechargeBusy(false);
    }
  };

  const closeRecharge = () => {
    setRechargeOpen(false);
    setRechargeError(null);
    setRechargeSuccess(false);
  };

  /* ---------- Product form ---------- */
  const openAddProduct = () => {
    setEditingProduct(null);
    setFTitle("");
    setFSlug("");
    setSlugTouched(false);
    setFRegular("");
    setFOffer("");
    setFBuying("");
    setFStock("10");
    setFImages([""]);
    setFVideo("");
    setFDesc("");
    setFBullets([""]);
    setFReviewImages([""]);
    setFDelIn("60");
    setFDelOut("120");
    setFFreeAbove("");
    setFOpenBox(true);
    setFPinned(false);
    setFAllowResellers(false);
    setFWholesale("");
    setFVariants([{ size: "Standard", color: "Black", stock: 10 }]);
    setFActive(true);
    setSaveError(null);
    setSavedLinks(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: ProductRow) => {
    setEditingProduct(p);
    setFTitle(p.title);
    setFSlug(p.slug);
    setSlugTouched(true);
    setFRegular(String(p.regular_price));
    setFOffer(p.offer_price === null ? "" : String(p.offer_price));
    setFBuying(String(p.buying_cost));
    setFStock(String(p.stock_quantity));
    setFImages(p.images.length ? [...p.images] : [""]);
    setFVideo(p.video_url ?? "");
    setFDesc(p.description);
    setFBullets(p.bullet_benefits.length ? [...p.bullet_benefits] : [""]);
    setFReviewImages(p.review_images.length ? [...p.review_images] : [""]);
    setFDelIn(String(p.delivery_inside_dhaka));
    setFDelOut(String(p.delivery_outside_dhaka));
    setFFreeAbove(p.free_delivery_above === null ? "" : String(p.free_delivery_above));
    setFOpenBox(p.open_box_check);
    setFPinned(p.pinned);
    setFAllowResellers(p.allow_resellers);
    setFWholesale(p.wholesale_price === null ? "" : String(p.wholesale_price));
    setFVariants(p.variants.length ? [...p.variants] : [{ size: "Standard", color: "Black", stock: 10 }]);
    setFActive(p.is_active);
    setSaveError(null);
    setSavedLinks(null);
    setProductModalOpen(true);
  };

  const updateList = (list: string[], setList: (v: string[]) => void, i: number, v: string) => {
    const next = [...list];
    next[i] = v;
    setList(next);
  };
  const addListItem = (list: string[], setList: (v: string[]) => void) => setList([...list, ""]);
  const removeListItem = (list: string[], setList: (v: string[]) => void, i: number) => {
    if (list.length <= 1) {
      setList([""]);
      return;
    }
    setList(list.filter((_, x) => x !== i));
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSavedLinks(null);
    const title = fTitle.trim();
    const slug = slugify(fSlug.trim());
    const regular = parseFloat(fRegular);
    const offer = fOffer.trim() === "" ? null : parseFloat(fOffer);
    const buying = fBuying.trim() === "" ? 0 : parseFloat(fBuying);
    const stock = parseInt(fStock || "0", 10);
    const delIn = parseFloat(fDelIn || "0");
    const delOut = parseFloat(fDelOut || "0");
    const freeAbove = fFreeAbove.trim() === "" ? null : parseFloat(fFreeAbove);
    const wholesale = fWholesale.trim() === "" ? null : parseFloat(fWholesale);
    const images = fImages.map((s) => s.trim()).filter(Boolean);
    const bullets = fBullets.map((s) => s.trim()).filter(Boolean);
    const reviewImages = fReviewImages.map((s) => s.trim()).filter(Boolean);
    const variants = fVariants.filter((v) => v.size.trim() || v.color.trim());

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
    if (fAllowResellers && (wholesale === null || !Number.isFinite(wholesale) || wholesale <= 0))
      return setSaveError("Enter a valid reseller wholesale price.");

    setSaveBusy(true);
    try {
      const row: ProductRow = {
        id: editingProduct?.id ?? `p-${Date.now()}`,
        title, slug, regular_price: regular, offer_price: offer, buying_cost: buying,
        stock_quantity: stock, images, video_url: fVideo.trim() || null,
        description: fDesc.trim(), bullet_benefits: bullets, review_images: reviewImages,
        delivery_inside_dhaka: delIn, delivery_outside_dhaka: delOut,
        free_delivery_above: freeAbove, open_box_check: fOpenBox, pinned: fPinned,
        allow_resellers: fAllowResellers, wholesale_price: wholesale,
        variants: variants.length ? variants : [{ size: "Standard", color: "Black", stock }],
        is_active: fActive, sold_count: editingProduct?.sold_count ?? 0,
      };
      if (!demoMode) {
        const supabase = getSupabase();
        const payload = {
          vendor_id: vendor.id, title, slug, regular_price: regular, offer_price: offer,
          stock_quantity: stock, images, video_url: fVideo.trim() || null,
          description: fDesc.trim(), bullet_benefits: bullets, review_images: reviewImages,
          delivery_inside_dhaka: delIn, delivery_outside_dhaka: delOut, is_active: fActive,
        };
        if (editingProduct && !editingProduct.id.startsWith("demo-") && !editingProduct.id.startsWith("p-")) {
          const { error } = await supabase.from("products").update(payload).eq("id", editingProduct.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("products").insert(payload);
          if (error) throw error;
        }
      }
      setProducts((prev) =>
        editingProduct ? prev.map((p) => (p.id === editingProduct.id ? row : p)) : [row, ...prev]
      );
      setSavedLinks({
        landing: `${storeUrl}/${slug}`,
        store: storeUrl,
        title,
      });
      showToast(editingProduct ? "Product updated! (0 credits)" : "Product published! (0 credits)");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save the product.");
    } finally {
      setSaveBusy(false);
    }
  };

  const toggleProductActive = async (p: ProductRow) => {
    const next = !p.is_active;
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)));
    if (!demoMode) {
      try {
        const supabase = getSupabase();
        await supabase.from("products").update({ is_active: next }).eq("id", p.id);
      } catch {
        /* local state already updated */
      }
    }
  };

  const deleteProduct = async (p: ProductRow) => {
    if (!window.confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
    setProducts((prev) => prev.filter((x) => x.id !== p.id));
    if (!demoMode) {
      try {
        const supabase = getSupabase();
        await supabase.from("products").delete().eq("id", p.id);
      } catch {
        /* local state already updated */
      }
    }
    showToast("Product deleted.");
  };

  /* ---------- Ad poster (canvas → PNG download) ---------- */
  const generatePoster = async (p: ProductRow) => {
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

      // Product photo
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

      // Title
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

      // Price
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

      // Store + QR
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 40px Inter, sans-serif";
      ctx.fillText(vendor.store_name ?? "Love Bazar Store", 90, 1260);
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
        showToast("🖼️ Ad poster downloaded!");
      }, "image/png");
    } catch {
      showToast("Poster generation failed. Please try again.");
    }
  };

  /* ---------- Print invoice (new window) ---------- */
  const printInvoice = (order: OrderRow) => {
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
      <h1>${vendor.store_name ?? "Love Bazar Store"} — Shipping Memo</h1>
      <p>Order: <b>#LB-${order.order_number}</b> &nbsp;|&nbsp; Date: ${order.created_at} &nbsp;|&nbsp; ${order.delivery_zone}</p>
      <div>${bars}</div>
      <p><b>Customer:</b> ${order.customer_name}<br><b>Phone:</b> ${order.customer_phone}<br><b>Address:</b> ${order.customer_address}</p>
      <table><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Amount</th></tr>
      <tr><td>${order.product_title}</td><td>${order.variant}</td><td>${order.quantity}</td><td>${formatBdt(order.total_amount)}</td></tr></table>
      <p>Delivery charge: ${formatBdt(order.delivery_charge)}</p>
      <p class="total">COD Amount to collect: ${formatBdt(order.total_amount + order.delivery_charge)}</p>
      <p>Payment: ${order.payment_method}${order.trx_id ? ` • TrxID: ${order.trx_id}` : ""}</p>
      <p>Thank you for shopping with ${vendor.store_name ?? "Love Bazar"}!</p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    win.document.close();
    setInvoiceOrder(null);
  };

  /* ---------- CSV import / export ---------- */
  const exportCsv = () => {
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
    showToast("📥 Products exported as CSV.");
  };

  const importCsv = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? "");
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
            title, slug, regular_price: regular, offer_price: offer, buying_cost: 0,
            stock_quantity: stock, images: images.length ? images : [CAMERA_IMG],
            video_url: null, description: (cols[6] ?? "").trim(), bullet_benefits: [],
            review_images: [], delivery_inside_dhaka: 60, delivery_outside_dhaka: 120,
            free_delivery_above: null, open_box_check: true, pinned: false,
            allow_resellers: false, wholesale_price: null,
            variants: [{ size: "Standard", color: "Black", stock }],
            is_active: true, sold_count: 0,
          });
        }
        if (imported.length === 0) throw new Error("No valid product rows found.");
        setProducts((prev) => [...imported, ...prev]);
        setCsvMsg(`✅ Imported ${imported.length} product(s).`);
        showToast(`📥 Imported ${imported.length} product(s).`);
      } catch (err) {
        setCsvMsg(err instanceof Error ? err.message : "Import failed.");
      }
    };
    reader.readAsText(file);
  };

  /* ---------- Coupons ---------- */
  const createCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError(null);
    const code = cCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const value = parseFloat(cValue);
    const minOrder = parseFloat(cMinOrder || "0");
    const limit = parseInt(cLimit || "0", 10);
    if (!code) return setCouponError("Enter a coupon code (letters & numbers only).");
    if (coupons.some((c) => c.code === code)) return setCouponError(`Code ${code} already exists.`);
    if (!Number.isFinite(value) || value <= 0) return setCouponError("Enter a valid discount value.");
    if (cKind === "percent" && value > 90) return setCouponError("Percentage discount cannot exceed 90%.");
    if (!cExpiry) return setCouponError("Pick an expiry date.");
    setCoupons((prev) => [
      { id: `cp-${Date.now()}`, code, kind: cKind, value, min_order: minOrder, expiry: cExpiry, usage_limit: limit, used: 0, active: true },
      ...prev,
    ]);
    setCCode("");
    setCValue("");
    showToast(`🎟️ Coupon ${code} created!`);
  };

  const toggleCoupon = (id: string) => {
    setCoupons((prev) => prev.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
  };

  const deleteCoupon = (id: string) => {
    setCoupons((prev) => prev.filter((c) => c.id !== id));
  };

  /* ---------- Resellers ---------- */
  const setResellerMargin = (id: string, margin: number) => {
    setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, margin_pct: Math.max(0, Math.min(50, margin)) } : r)));
  };

  const toggleReseller = (id: string) => {
    setResellers((prev) => prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r)));
  };

  /* ---------- Leads ---------- */
  const recoverLead = (lead: LeadRow) => {
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, contacted: true } : l)));
    showToast(`💬 Discount offer sent to ${lead.customer_name} (${maskPhone(lead.customer_phone)}) — 10% OFF code WELCOME10.`);
  };

  /* ---------- Chat ---------- */
  const openChat = (order: OrderRow) => {
    setChatOrder(order);
    setChatMsgs([
      { from: "system", text: `Chat with ${order.customer_name} — Order #LB-${order.order_number}`, at: "now" },
      { from: "customer", text: "Assalamu Alaikum! My order status?", at: "2m ago" },
    ]);
  };

  const sendChat = () => {
    const text = chatInput.trim();
    if (!text || !chatOrder) return;
    setChatMsgs((m) => [...m, { from: "me", text, at: "now" }]);
    setChatInput("");
    window.setTimeout(() => {
      setChatMsgs((m) => [...m, { from: "customer", text: "Thank you! Waiting for delivery.", at: "now" }]);
    }, 900);
  };

  const sendQuickReply = (text: string) => {
    if (!chatOrder) return;
    setChatMsgs((m) => [...m, { from: "me", text, at: "now" }]);
    window.setTimeout(() => {
      setChatMsgs((m) => [...m, { from: "customer", text: "Okay, thank you!", at: "now" }]);
    }, 900);
  };

  /* ---------- Settings ---------- */
  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    setSettingsBusy(true);
    try {
      if (!demoMode) {
        const supabase = getSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({
            fb_pixel_id: sPixel.trim() || null,
            fb_capi_token: sCapi.trim() || null,
            tiktok_pixel_id: sTiktok.trim() || null,
          })
          .eq("id", vendor.id);
        if (error) throw error;
      }
      setSettingsMsg("✅ Marketing & pixel settings saved.");
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setSettingsBusy(false);
    }
  };

  /* ---------- Store Customize save ---------- */
  const saveStoreSettings = async () => {
    setStoreSaveMsg(null);
    setStoreSaveBusy(true);
    try {
      if (!demoMode) {
        const supabase = getSupabase();
        const { error } = await supabase
          .from("vendors")
          .update({ theme_settings: storeSettings })
          .eq("id", vendor.id);
        if (error) throw error;
      } else {
        try {
          window.localStorage.setItem("lb-store-settings", JSON.stringify(storeSettings));
        } catch {
          /* storage unavailable — in-memory save still applies */
        }
      }
      setStoreSaveMsg("✅ Store design saved & published — your live store now uses this design.");
      showToast("🎨 Store design published!");
    } catch (err) {
      setStoreSaveMsg(err instanceof Error ? err.message : "Could not save store design.");
    } finally {
      setStoreSaveBusy(false);
    }
  };

  const updateStore = (patch: Partial<StoreSettings>) => {
    setStoreSettings((s) => ({ ...s, ...patch }));
    setStoreSaveMsg(null);
  };

  const moveBanner = (i: number, dir: -1 | 1) => {
    setStoreSettings((s) => {
      const banners = [...s.banners];
      const j = i + dir;
      if (j < 0 || j >= banners.length) return s;
      [banners[i], banners[j]] = [banners[j], banners[i]];
      return { ...s, banners };
    });
  };

  const moveSection = (i: number, dir: -1 | 1) => {
    setStoreSettings((s) => {
      const sections = [...s.sections];
      const j = i + dir;
      if (j < 0 || j >= sections.length) return s;
      [sections[i], sections[j]] = [sections[j], sections[i]];
      return { ...s, sections };
    });
  };

  /** Products shown in the live store preview, honouring the sort setting. */
  const previewProducts = useMemo(() => {
    const list = [...products];
    if (storeSettings.sortOrder === "newest") list.reverse();
    if (storeSettings.sortOrder === "price-low")
      list.sort((a, b) => (a.offer_price ?? a.regular_price) - (b.offer_price ?? b.regular_price));
    if (storeSettings.sortOrder === "price-high")
      list.sort((a, b) => (b.offer_price ?? b.regular_price) - (a.offer_price ?? a.regular_price));
    return list.slice(0, 6);
  }, [products, storeSettings.sortOrder]);

  /* ---------- Create store from the dashboard ---------- */
  const createStore = async (e: React.FormEvent) => {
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
      showToast("🎉 Your store is ready — welcome to your dashboard!");
      setSetupNeeded(false);
      await loadAll();
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : "Could not create your store.");
    } finally {
      setSetupBusy(false);
    }
  };

  const goToTab = (tab: TabKey, ref?: React.RefObject<HTMLDivElement>) => {
    setActiveTab(tab);
    window.setTimeout(() => ref?.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };

  const unreadCount = lockedOrders.length;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#F85606] border-t-transparent" />
          <p className="mt-3 text-[14px] font-semibold text-gray-600">Loading your command dashboard…</p>
        </div>
      </div>
    );
  }

  if (notSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4">
        <div className="w-full max-w-[420px] rounded-2xl bg-white p-6 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
          <p className="text-[18px] font-extrabold text-gray-900">Please sign in</p>
          <p className="mt-2 text-[13px] leading-relaxed text-gray-500">
            The Seller Command Dashboard is for registered vendors. Sign in from your Account to open your store.
          </p>
          <Link href="/account" className="mt-5 inline-block rounded-full bg-[#F85606] px-6 py-2.5 text-[14px] font-bold text-white">
            Go to Account →
          </Link>
        </div>
      </div>
    );
  }

  if (setupNeeded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4 py-8">
        <div className="w-full max-w-[440px] rounded-2xl bg-white p-6 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
          <p className="text-center text-[22px]">🏪</p>
          <p className="mt-2 text-center text-[18px] font-extrabold text-gray-900">Create Your Store</p>
          <p className="mt-1.5 text-center text-[13px] leading-relaxed text-gray-500">
            Your account is ready — finish your store setup to open your dashboard. You get{" "}
            <b style={{ color: "#F85606" }}>25 free credits</b> (৳125 value) to unlock your first 25 orders.
          </p>
          <form onSubmit={createStore} className="mt-5 space-y-3">
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Your Full Name *</span>
              <input value={setupFullName} onChange={(e) => setSetupFullName(e.target.value)} placeholder="e.g. Md Rifan" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
            </label>
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Store Name *</span>
              <input
                value={setupName}
                onChange={(e) => {
                  const next = e.target.value;
                  setSetupSlug((s) => (s === slugify(setupName) ? slugify(next) : s));
                  setSetupName(next);
                }}
                placeholder="e.g. Bismillah Mart"
                className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] font-bold outline-none focus:border-[#F85606]"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Store Link (slug) *</span>
              <input value={setupSlug} onChange={(e) => setSetupSlug(slugify(e.target.value))} placeholder="bismillah-mart" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
              <span className="mt-1 block text-[11px] text-gray-400">
                Your store link: lovebazar-saas.vercel.app/{setupSlug || "your-store"}
              </span>
            </label>
            <label className="block">
              <span className="text-[12px] font-bold text-gray-600">Mobile Number *</span>
              <input value={setupPhone} onChange={(e) => setSetupPhone(e.target.value)} placeholder="01XXXXXXXXX" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
            </label>
            {setupError && <p className="text-[12px] font-bold text-red-600">{setupError}</p>}
            <button type="submit" disabled={setupBusy} className="w-full rounded-full bg-[#F85606] py-3 text-[14px] font-bold text-white disabled:opacity-60">
              {setupBusy ? "Creating your store…" : "🎉 Create My Store — Get 25 Free Credits"}
            </button>
          </form>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-gray-400">
            Already have a store under a different login? Log out and log in with that account instead.
          </p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4">
        <div className="w-full max-w-[420px] rounded-2xl bg-white p-6 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
          <p className="text-[18px] font-extrabold text-gray-900">Could not load your store</p>
          <p className="mt-2 text-[13px] leading-relaxed text-gray-500">{loadError}</p>
          <button onClick={() => void loadAll()} className="mt-5 rounded-full bg-[#F85606] px-6 py-2.5 text-[14px] font-bold text-white">
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode; count?: number }> = [
    { key: "orders", label: "Orders", icon: <ShoppingCart size={18} />, count: orders.length },
    { key: "leads", label: "Incomplete Leads", icon: <Clock size={18} />, count: uncontactedLeads.length },
    { key: "products", label: "Products", icon: <Package size={18} />, count: products.length },
    { key: "resellers", label: "Resellers & Coupons", icon: <Users size={18} />, count: resellers.filter((r) => r.active).length },
    { key: "customize", label: "Store Customize", icon: <Palette size={18} /> },
  ];

  const orderFilters: Array<{ key: OrderFilter; label: string }> = [
    { key: "locked", label: `🔓 Locked / New (${lockedOrders.length})` },
    { key: "unlocked", label: "✅ Unlocked / Confirmed" },
    { key: "shipped", label: "🚚 Shipped" },
    { key: "delivered", label: "📦 Delivered" },
    { key: "returns", label: "↩️ Returns / Exchange" },
    { key: "all", label: `All (${orders.length})` },
  ];

  const successBadge = (rate: number | null) => {
    if (rate === null) return <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-500">Not checked yet</span>;
    if (rate >= 70)
      return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#008B74]">🟢 {rate}% Delivery Success</span>;
    if (rate >= 50)
      return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">🟡 {rate}% Delivery Success</span>;
    return <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">🔴 High Risk: {rate}% Return</span>;
  };

  const orderCard = (o: OrderRow) => (
    <article key={o.id} className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-extrabold text-gray-900">
            #LB-{o.order_number}
            {o.is_vip && (
              <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">👑 Repeat Buyer</span>
            )}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-400">
            <Clock size={11} /> {o.created_at} • {timeAgo(o.minutes_ago)}
          </p>
        </div>
        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize"
          style={{
            backgroundColor:
              o.order_status === "delivered" ? "#E6F7F3" : o.order_status === "shipped" ? "#EFF6FF" : o.order_status === "returned" || o.order_status === "cancelled" ? "#FEF2F2" : "#FFF7ED",
            color:
              o.order_status === "delivered" ? "#008B74" : o.order_status === "shipped" ? "#2563EB" : o.order_status === "returned" || o.order_status === "cancelled" ? "#DC2626" : "#D97706",
          }}
        >
          {o.order_status}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={o.product_img} alt={o.product_title} className="h-14 w-14 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-gray-900">{o.product_title}</p>
          <p className="mt-0.5 text-[12px] text-gray-500">{o.variant} • Qty {o.quantity}</p>
          <p className="mt-0.5 text-[14px] font-extrabold" style={{ color: "#F85606" }}>
            {formatBdt(o.total_amount)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded-full bg-gray-100 px-2 py-1 font-semibold text-gray-600">
          {o.delivery_zone} • {formatBdt(o.delivery_charge)}
        </span>
        <span className="rounded-full bg-gray-100 px-2 py-1 font-semibold text-gray-600">
          {o.payment_method === "COD" ? "💵 COD" : `✅ Direct ${o.payment_method}${o.trx_id ? ` • TrxID: ${o.trx_id}` : ""}`}
        </span>
        {successBadge(o.customer_success_rate)}
      </div>

      {o.is_unlocked ? (
        <div className="mt-3 rounded-xl bg-emerald-50 p-3" style={{ border: "1px solid #A7F3D0" }}>
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-gray-900">
            <span>👤</span> {o.customer_name}
          </p>
          <p className="mt-1 flex items-center gap-2 text-[13px] text-gray-700">
            <Phone size={13} /> {o.customer_phone}
            <a href={`tel:${o.customer_phone.replace(/\D/g, "")}`} className="rounded-full bg-[#008B74] px-2.5 py-0.5 text-[11px] font-bold text-white">
              Call
            </a>
          </p>
          <p className="mt-1 flex items-start gap-1.5 text-[12px] leading-relaxed text-gray-600">
            <span className="mt-0.5">📍</span> {o.customer_address}
          </p>
          {o.courier_tracking_id && (
            <p className="mt-1.5 text-[12px] font-bold text-gray-700">
              🚚 {o.courier_name} • Tracking: {o.courier_tracking_id}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 rounded-xl bg-gray-50 p-3" style={{ border: "1px dashed #D1D5DB" }}>
          <p className="text-[13px] font-bold text-gray-700">
            👤 {o.customer_name.split(" ")[0]} {o.customer_name.split(" ")[1]?.[0] ?? ""}. • 📞 {maskPhone(o.customer_phone)}
          </p>
          <p className="mt-1 text-[12px] text-gray-500">📍 [Address Locked — Unlock to View]</p>
        </div>
      )}

      {o.is_unlocked ? (
        <div className="mt-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                setCourierChoice("steadfast");
                setCourierOrder(o);
              }}
              className="flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] py-2.5 text-[12px] font-bold text-white"
            >
              <Truck size={14} /> 1-Click Courier Entry
            </button>
            <button
              onClick={() => printInvoice(o)}
              className="flex items-center justify-center gap-1.5 rounded-full border py-2.5 text-[12px] font-bold text-gray-700"
              style={{ borderColor: "#D1D5DB" }}
            >
              <Printer size={14} /> Print POS/A4 Invoice
            </button>
            <button
              onClick={() => openChat(o)}
              className="flex items-center justify-center gap-1.5 rounded-full border py-2.5 text-[12px] font-bold text-gray-700"
              style={{ borderColor: "#D1D5DB" }}
            >
              <MessageCircle size={14} /> In-App Chat
            </button>
            <div className="relative">
              <select
                value={o.order_status}
                onChange={(e) => void changeOrderStatus(o, e.target.value as OrderStatus)}
                className="w-full appearance-none rounded-full border py-2.5 pl-3 pr-8 text-[12px] font-bold text-gray-700 outline-none"
                style={{ borderColor: "#D1D5DB" }}
                aria-label="Update order status"
              >
                <option value="confirmed">✅ Confirmed</option>
                <option value="shipped">🚚 Shipped</option>
                <option value="delivered">📦 Delivered</option>
                <option value="cancelled">❌ Cancelled</option>
                <option value="returned">↩️ Returned</option>
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
          </div>
        </div>
      ) : (
        <button
          onClick={() => void unlockOrder(o)}
          className="mt-3 w-full animate-pulse rounded-full py-3 text-[13px] font-extrabold text-white"
          style={{ backgroundColor: "#F85606" }}
        >
          🔓 Tap to Unlock Order (1 Credit / ৳5)
        </button>
      )}
    </article>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#F4F5F7", fontFamily: "'Inter','Plus Jakarta Sans',system-ui,sans-serif" }}>
      {/* Desktop view toggle — desktop only, never overlaps the mobile header */}
      <div className="fixed right-3 top-3 z-[60] hidden lg:flex">
        <button
          onClick={() => setView(view === "mobile" ? "desktop" : "mobile")}
          className="rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-[#F51957] shadow-lg"
        >
          {view === "mobile" ? "Full Desktop Pro View (1280px)" : "Mobile App View (480px)"}
        </button>
      </div>

      <div
        className="mx-auto min-h-screen"
        style={view === "mobile" ? { maxWidth: 480 } : { maxWidth: 1280 }}
      >
        <div className={view === "desktop" ? "flex items-start gap-4 px-4 py-3" : ""}>
          {/* ===== Desktop sidebar (desktop view only) ===== */}
          {view === "desktop" && (
            <aside className="sticky top-3 hidden w-[240px] shrink-0 rounded-2xl bg-white p-4 shadow-sm lg:block" style={{ border: "1px solid #EAEAEA" }}>
              <div className="flex items-center gap-2.5">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl text-[15px] font-extrabold text-white" style={{ backgroundColor: "#F85606" }}>
                  {vendor.store_name?.slice(0, 2).toUpperCase() ?? "LB"}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-extrabold text-gray-900">{vendor.store_name}</p>
                  <p className="flex items-center gap-1 text-[11px] font-bold text-[#008B74]">
                    <BadgeCheck size={12} /> Verified Official Store
                  </p>
                </div>
              </div>
              <div className="mt-4 rounded-xl bg-gradient-to-r from-[#F85606] to-[#F51957] p-3 text-white">
                <p className="text-[11px] font-semibold text-white/85">Order Credits Wallet</p>
                <p className="mt-0.5 text-[22px] font-extrabold">{credits} Credits</p>
                <p className="text-[11px] text-white/85">Value: {formatBdt(credits * CREDIT_PRICE_BDT)} • 1 Credit = ৳5/Order</p>
                <button
                  onClick={() => setRechargeOpen(true)}
                  className="mt-2.5 w-full rounded-full bg-white py-2 text-[12px] font-extrabold text-[#F85606]"
                >
                  + Recharge Credits
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setActiveTab(t.key)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-bold ${
                      activeTab === t.key ? "bg-orange-50 text-[#F85606]" : "text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">{t.icon}{t.label}</span>
                    {typeof t.count === "number" && (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-extrabold text-gray-600">{t.count}</span>
                    )}
                  </button>
                ))}
                <Link href={`/${vendor.store_slug}`} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-bold text-gray-600 hover:bg-gray-50">
                  <Store size={18} /> View Live Store
                </Link>
                <Link href="/" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-bold text-gray-600 hover:bg-gray-50">
                  <Home size={18} /> Shop Home
                </Link>
                <Link href="/account" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-bold text-gray-600 hover:bg-gray-50">
                  <Settings size={18} /> Account & Settings
                </Link>
              </nav>
              <p className="mt-4 border-t border-gray-100 pt-3 text-center text-[11px] text-gray-400">
                0% Sales Commission • Love Bazar
              </p>
            </aside>
          )}

          <div className="min-w-0 flex-1 pb-24">
            {/* ===== Section 1: Sticky Store Header ===== */}
            <header className="sticky top-0 z-40 bg-white px-3 py-2.5 shadow-sm" style={{ borderBottom: "1px solid #EAEAEA" }}>
              <div className="flex items-center gap-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[13px] font-extrabold text-white" style={{ backgroundColor: "#F85606" }}>
                  {vendor.store_name?.slice(0, 2).toUpperCase() ?? "LB"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-[14px] font-extrabold text-gray-900">
                    {vendor.store_name}
                    <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-extrabold text-[#008B74]">
                      <BadgeCheck size={10} /> Verified
                    </span>
                  </p>
                  <p className="text-[11px] font-bold text-gray-500">
                    <span className="rounded-full bg-orange-50 px-1.5 py-0.5 text-[10px] font-extrabold text-[#F85606]">0% Commission</span>
                    {demoMode && <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-700">DEMO MODE</span>}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setSoundOn((s) => !s);
                    if (!soundOn) playChime();
                  }}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold ${soundOn ? "bg-emerald-50 text-[#008B74]" : "bg-gray-100 text-gray-500"}`}
                  aria-label="Toggle order sound"
                >
                  {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  <span className="hidden sm:inline">Sound: {soundOn ? "ON" : "OFF"}</span>
                </button>
                <div className="relative shrink-0">
                  <button
                    onClick={() => setBellOpen((b) => !b)}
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
                      {lockedOrders.length === 0 ? (
                        <p className="mt-2 text-[12px] text-gray-500">No new locked orders. You are all caught up! 🎉</p>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {lockedOrders.slice(0, 3).map((o) => (
                            <button
                              key={o.id}
                              onClick={() => {
                                setBellOpen(false);
                                goToTab("orders", ordersRef);
                                setOrderFilter("locked");
                              }}
                              className="w-full rounded-xl bg-orange-50 p-2.5 text-left"
                            >
                              <p className="text-[12px] font-bold text-gray-900">🔔 New order #LB-{o.order_number} — {formatBdt(o.total_amount)}</p>
                              <p className="text-[11px] text-gray-500">{o.product_title.slice(0, 40)}… • {timeAgo(o.minutes_ago)}</p>
                            </button>
                          ))}
                        </div>
                      )}
                      <button
                        onClick={simulateNewOrder}
                        className="mt-2.5 w-full rounded-full bg-[#F85606] py-2 text-[12px] font-bold text-white"
                      >
                        🔊 Test New Order Sound
                      </button>
                    </div>
                  )}
                </div>
                <Link
                  href={`/${vendor.store_slug}`}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-[#F85606] px-3 py-2 text-[12px] font-bold text-white"
                >
                  View Live Store <ExternalLink size={13} />
                </Link>
              </div>
            </header>

            <div className="space-y-3 px-3 pt-3">
              {/* ===== Share URLs & QR Code Card ===== */}
              <section className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                <p className="flex items-center gap-1.5 text-[13px] font-extrabold text-gray-900">
                  <Share2 size={15} style={{ color: "#F85606" }} /> Share Your Store
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <div className="flex h-[42px] min-w-0 flex-1 items-center rounded-xl border border-gray-200 bg-gray-50 px-3">
                    <Globe size={14} className="mr-2 shrink-0 text-gray-400" />
                    <span className="truncate text-[13px] font-semibold text-gray-700">{storeUrl}</span>
                  </div>
                  <button
                    onClick={() => void handleCopy("store", storeUrl, "Store link copied!")}
                    className="flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#F85606] px-3.5 text-[12px] font-bold text-white"
                  >
                    {copiedKey === "store" ? <Check size={14} /> : <Copy size={14} />} {copiedKey === "store" ? "Copied!" : "Copy Store Link"}
                  </button>
                  <button
                    onClick={() => setQrOpen(true)}
                    className="flex h-[42px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-[12px] font-bold text-gray-700"
                    style={{ borderColor: "#D1D5DB" }}
                  >
                    <QrCode size={15} /> QR Code
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
                  Share this link on Facebook & TikTok — customers order directly from your mini-store. Print the QR code on your packaging and shop banner.
                </p>
              </section>

              {/* ===== Smart To-Do Action Center ===== */}
              <section className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  onClick={() => {
                    goToTab("orders", ordersRef);
                    setOrderFilter("locked");
                  }}
                  className="flex shrink-0 items-center gap-2 rounded-full bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm"
                  style={{ border: "1px solid #FED7AA" }}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[13px]">🔓</span>
                  {lockedOrders.length} Locked Orders Waiting
                </button>
                <button
                  onClick={() => goToTab("leads", leadsRef)}
                  className="flex shrink-0 items-center gap-2 rounded-full bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm"
                  style={{ border: "1px solid #FDE68A" }}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-[13px]">⏳</span>
                  {uncontactedLeads.length} Incomplete Leads
                </button>
                <button
                  onClick={() => goToTab("products", productsRef)}
                  className="flex shrink-0 items-center gap-2 rounded-full bg-white px-3.5 py-2.5 text-[12px] font-bold text-gray-800 shadow-sm"
                  style={{ border: "1px solid #FECACA" }}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100 text-[13px]">⚠️</span>
                  {lowStockProducts.length} Low Stock Items
                </button>
              </section>

              {/* ===== Section 2: Executive Metrics (4-card grid) ===== */}
              <section className={`grid gap-3 ${view === "desktop" ? "grid-cols-2 xl:grid-cols-4" : "grid-cols-2"}`}>
                <div className="rounded-2xl p-4 text-white shadow-sm" style={{ background: "linear-gradient(135deg,#F85606,#F51957)" }}>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-white/90">
                    <Wallet size={14} /> Order Credits Wallet
                  </p>
                  <p className="mt-1.5 text-[26px] font-extrabold leading-none">{credits} Credits</p>
                  <p className="mt-1.5 text-[11px] font-semibold text-white/85">
                    Value: {formatBdt(credits * CREDIT_PRICE_BDT)} • 1 Credit = ৳5/Order
                  </p>
                  <button
                    onClick={() => setRechargeOpen(true)}
                    className="mt-3 w-full rounded-full bg-white py-2 text-[12px] font-extrabold text-[#F85606]"
                  >
                    + Recharge Credits
                  </button>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-gray-500">
                    <TrendingUp size={14} style={{ color: "#008B74" }} /> Monthly Sales
                  </p>
                  <p className="mt-1.5 text-[22px] font-extrabold leading-none text-gray-900">{formatBdt(monthlyRevenue)}</p>
                  <p className="mt-1.5 text-[12px] font-semibold text-[#008B74]">Net Profit: {formatBdt(monthlyProfit)}</p>
                  <div className="mt-2.5">
                    <div className="flex justify-between text-[11px] font-bold text-gray-500">
                      <span>Monthly Goal {formatBdt(monthlyGoal)}</span>
                      <span style={{ color: "#F85606" }}>{goalPct}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(goalPct, 100)}%`, background: "linear-gradient(90deg,#F85606,#F51957)" }} />
                    </div>
                    <p className="mt-1 text-[11px] text-gray-400">{goalPct}% of {formatBdt(monthlyGoal)} Goal</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-gray-500">
                    <BarChart3 size={14} style={{ color: "#F85606" }} /> Order Funnel
                  </p>
                  <p className="mt-1.5 text-[22px] font-extrabold leading-none text-gray-900">
                    {totalOrdersCount} <span className="text-[13px] font-bold text-gray-400">Total Orders</span>
                  </p>
                  <div className="mt-2.5 flex h-2.5 overflow-hidden rounded-full">
                    <div style={{ width: `${successRate}%`, backgroundColor: "#008B74" }} />
                    <div style={{ width: `${failRate}%`, backgroundColor: "#E11D48" }} />
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] font-bold">
                    <span style={{ color: "#008B74" }}>✓ {successRate}% Delivery Success</span>
                    <span style={{ color: "#E11D48" }}>{failRate}% Fail / Return</span>
                  </div>
                  <p className="mt-1 text-[11px] text-gray-400">{deliveredCount} delivered in this view • {orders.filter((o) => o.order_status === "returned").length} returned</p>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-gray-500">
                    <Box size={14} style={{ color: "#F85606" }} /> Live Inventory
                  </p>
                  <p className="mt-1.5 text-[22px] font-extrabold leading-none text-gray-900">
                    {totalStockUnits} <span className="text-[13px] font-bold text-gray-400">Units in Stock</span>
                  </p>
                  {lowStockProducts.length > 0 ? (
                    <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-extrabold text-red-600">
                      <AlertTriangle size={12} /> {lowStockProducts.length} Low Stock (≤ 5)
                    </p>
                  ) : (
                    <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-[#008B74]">
                      <CheckCircle2 size={12} /> All stock healthy
                    </p>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                    {products.length} products • {products.filter((p) => p.is_active).length} active • {products.filter((p) => !p.is_active).length} draft
                  </p>
                </div>
              </section>

              {/* ===== Section 3: Main Navigation Tabs ===== */}
              <nav className="sticky top-[60px] z-30 -mx-3 flex gap-1.5 overflow-x-auto bg-[#F4F5F7] px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setActiveTab(t.key)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-extrabold shadow-sm ${
                      activeTab === t.key ? "text-white" : "bg-white text-gray-600"
                    }`}
                    style={activeTab === t.key ? { backgroundColor: "#F85606" } : { border: "1px solid #EAEAEA" }}
                  >
                    {t.icon}
                    {t.label}
                    {typeof t.count === "number" && t.count > 0 && (
                      <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${activeTab === t.key ? "bg-white/25 text-white" : "bg-orange-100 text-[#F85606]"}`}>
                        {t.count}
                      </span>
                    )}
                  </button>
                ))}
              </nav>

              {/* ===== MODULE 1: Orders & Tap-to-Unlock ===== */}
              {activeTab === "orders" && (
                <section ref={ordersRef} className="space-y-3">
                  <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {orderFilters.map((f) => (
                      <button
                        key={f.key}
                        onClick={() => setOrderFilter(f.key)}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold ${
                          orderFilter === f.key ? "text-white" : "bg-white text-gray-600"
                        }`}
                        style={orderFilter === f.key ? { backgroundColor: "#F51957" } : { border: "1px solid #EAEAEA" }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {filteredOrders.length === 0 ? (
                    <div className="rounded-2xl bg-white p-8 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                      <Inbox size={32} className="mx-auto text-gray-300" />
                      <p className="mt-2 text-[14px] font-bold text-gray-700">No orders in this view</p>
                      <p className="mt-1 text-[12px] text-gray-400">New orders will appear here as soon as customers order from your store.</p>
                    </div>
                  ) : (
                    filteredOrders.map((o) => orderCard(o))
                  )}
                </section>
              )}

              {/* ===== MODULE 2: Incomplete Orders & Abandoned Lead Recovery ===== */}
              {activeTab === "leads" && (
                <section ref={leadsRef} className="space-y-3">
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <Clock size={16} style={{ color: "#F85606" }} /> Abandoned Lead Recovery
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      These visitors entered their name & phone on your checkout page but did not click “Confirm Order”.
                      Send them a discount offer and turn them into confirmed orders.
                    </p>
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700">
                      <Sparkles size={12} /> {uncontactedLeads.length} leads waiting • Recovery rate up to 30%
                    </p>
                  </div>
                  {leads.length === 0 ? (
                    <div className="rounded-2xl bg-white p-8 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                      <CheckCircle2 size={32} className="mx-auto text-[#008B74]" />
                      <p className="mt-2 text-[14px] font-bold text-gray-700">No incomplete orders</p>
                      <p className="mt-1 text-[12px] text-gray-400">Every visitor completed their order. Great job!</p>
                    </div>
                  ) : (
                    leads.map((l) => (
                      <article key={l.id} className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                        <div className="flex items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={l.product_img} alt={l.product_title} className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-bold text-gray-900">{l.product_title}</p>
                            <p className="mt-0.5 text-[12px] text-gray-500">
                              👤 {l.customer_name} • 📞 {l.customer_phone}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-400">
                              <Clock size={11} /> {timeAgo(l.minutes_ago)}
                              {l.contacted && (
                                <span className="ml-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">Offer sent ✓</span>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button
                            onClick={() => recoverLead(l)}
                            disabled={l.contacted}
                            className="rounded-full bg-[#F85606] py-2.5 text-[12px] font-bold text-white disabled:opacity-50"
                          >
                            {l.contacted ? "✓ Offer Sent" : "💬 Recover Lead / Send Discount Offer"}
                          </button>
                          <a
                            href={`tel:${l.customer_phone.replace(/\D/g, "")}`}
                            className="flex items-center justify-center gap-1.5 rounded-full border py-2.5 text-[12px] font-bold text-gray-700"
                            style={{ borderColor: "#D1D5DB" }}
                          >
                            <Phone size={13} /> Call Customer
                          </a>
                        </div>
                      </article>
                    ))
                  )}
                </section>
              )}

              {/* ===== MODULE 3: Products, Variants & Landing Page Builder ===== */}
              {activeTab === "products" && (
                <section ref={productsRef} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-[42px] min-w-0 flex-1 items-center rounded-xl border border-gray-200 bg-white px-3">
                      <Search size={15} className="mr-2 shrink-0 text-gray-400" />
                      <input
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Search your products…"
                        className="w-full bg-transparent text-[13px] outline-none placeholder:text-gray-400"
                      />
                    </div>
                    <button
                      onClick={openAddProduct}
                      className="flex h-[42px] shrink-0 items-center gap-1 rounded-xl bg-[#F85606] px-3.5 text-[12px] font-bold text-white"
                    >
                      <Plus size={15} /> Add Product (Free)
                    </button>
                    <button
                      onClick={() => {
                        setCsvMsg(null);
                        setCsvOpen(true);
                      }}
                      className="flex h-[42px] shrink-0 items-center gap-1 rounded-xl border bg-white px-3 text-[12px] font-bold text-gray-700"
                      style={{ borderColor: "#D1D5DB" }}
                      aria-label="Bulk CSV import/export"
                    >
                      <Upload size={15} /> CSV
                    </button>
                  </div>

                  {filteredProducts.length === 0 ? (
                    <div className="rounded-2xl bg-white p-8 text-center shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                      <Package size={32} className="mx-auto text-gray-300" />
                      <p className="mt-2 text-[14px] font-bold text-gray-700">No products found</p>
                      <p className="mt-1 text-[12px] text-gray-400">Add your first product — it costs 0 credits.</p>
                      <button onClick={openAddProduct} className="mt-4 rounded-full bg-[#F85606] px-5 py-2.5 text-[12px] font-bold text-white">
                        + Add Product (Free)
                      </button>
                    </div>
                  ) : (
                    filteredProducts.map((p) => {
                      const price = p.offer_price ?? p.regular_price;
                      const offPct = p.offer_price !== null ? Math.round((1 - p.offer_price / p.regular_price) * 100) : 0;
                      const lowStock = p.stock_quantity <= 5;
                      return (
                        <article key={p.id} className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                          <div className="flex items-start gap-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.images[0]} alt={p.title} className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 text-[13px] font-bold leading-snug text-gray-900">{p.title}</p>
                              <p className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className="text-[15px] font-extrabold" style={{ color: "#F85606" }}>{formatBdt(price)}</span>
                                {p.offer_price !== null && (
                                  <>
                                    <span className="text-[12px] text-gray-400 line-through">{formatBdt(p.regular_price)}</span>
                                    <span className="rounded bg-[#FFE66D] px-1.5 py-0.5 text-[11px] font-extrabold text-gray-900">-{offPct}%</span>
                                  </>
                                )}
                              </p>
                              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className={`rounded-full px-2 py-0.5 font-bold ${lowStock ? "bg-red-50 text-red-600" : "bg-gray-100 text-gray-600"}`}>
                                  {lowStock ? "⚠️ Low Stock" : "Stock"}: {p.stock_quantity}
                                </span>
                                <span className="rounded-full bg-gray-100 px-2 py-0.5 font-bold text-gray-600">Sold: {p.sold_count.toLocaleString("en-IN")}</span>
                                {p.pinned && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-700">📌 Pinned</span>}
                                {p.open_box_check && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-[#008B74]">✅ Open Box</span>}
                                {p.allow_resellers && <span className="rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-600">🤝 Resellers</span>}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-center gap-1">
                              <button
                                onClick={() => void toggleProductActive(p)}
                                className={`relative h-6 w-11 rounded-full transition-colors ${p.is_active ? "bg-[#008B74]" : "bg-gray-300"}`}
                                aria-label={p.is_active ? "Deactivate product" : "Activate product"}
                              >
                                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${p.is_active ? "left-[22px]" : "left-0.5"}`} />
                              </button>
                              <span className="text-[10px] font-bold text-gray-500">{p.is_active ? "Active" : "Draft"}</span>
                              <button onClick={() => openEditProduct(p)} className="mt-1 rounded-full bg-gray-100 p-1.5 text-gray-600" aria-label="Edit product">
                                <Edit size={13} />
                              </button>
                              <button onClick={() => void deleteProduct(p)} className="rounded-full bg-red-50 p-1.5 text-red-500" aria-label="Delete product">
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                          <div className="mt-3 grid grid-cols-3 gap-2">
                            <button
                              onClick={() => void handleCopy(`ad-${p.id}`, `${storeUrl}/${p.slug}`, "Ad landing page link copied!")}
                              className="flex items-center justify-center gap-1 rounded-full bg-[#F85606] py-2 text-[11px] font-bold text-white"
                            >
                              {copiedKey === `ad-${p.id}` ? <Check size={13} /> : <Zap size={13} />} Ad Landing Page
                            </button>
                            <button
                              onClick={() => void handleCopy(`link-${p.id}`, `${storeUrl}/${p.slug}`, "Product link copied!")}
                              className="flex items-center justify-center gap-1 rounded-full border py-2 text-[11px] font-bold text-gray-700"
                              style={{ borderColor: "#D1D5DB" }}
                            >
                              {copiedKey === `link-${p.id}` ? <Check size={13} /> : <Copy size={13} />} Copy Product Link
                            </button>
                            <button
                              onClick={() => void generatePoster(p)}
                              className="flex items-center justify-center gap-1 rounded-full border py-2 text-[11px] font-bold text-gray-700"
                              style={{ borderColor: "#D1D5DB" }}
                            >
                              <ImageIcon size={13} /> Ad Poster
                            </button>
                          </div>
                          {p.variants.length > 1 && (
                            <p className="mt-2 text-[11px] text-gray-400">
                              Variants: {p.variants.map((v) => `${v.size} • ${v.color} (${v.stock})`).join("  |  ")}
                            </p>
                          )}
                        </article>
                      );
                    })
                  )}

                  {/* Marketing & Pixel settings */}
                  <form onSubmit={saveSettings} className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <Megaphone size={16} style={{ color: "#F85606" }} /> Marketing & Pixel Settings
                    </p>
                    <div className="mt-3 space-y-2.5">
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Facebook Pixel ID</span>
                        <input value={sPixel} onChange={(e) => setSPixel(e.target.value)} placeholder="e.g. 123456789012345" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Facebook CAPI Token (secret)</span>
                        <input value={sCapi} onChange={(e) => setSCapi(e.target.value)} placeholder="Paste your CAPI access token" type="password" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">TikTok Pixel ID</span>
                        <input value={sTiktok} onChange={(e) => setSTiktok(e.target.value)} placeholder="e.g. C1234567890" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                    </div>
                    {settingsMsg && <p className="mt-2.5 text-[12px] font-bold text-[#008B74]">{settingsMsg}</p>}
                    <button type="submit" disabled={settingsBusy} className="mt-3 w-full rounded-full bg-[#F85606] py-2.5 text-[13px] font-bold text-white disabled:opacity-60">
                      {settingsBusy ? "Saving…" : "Save Settings"}
                    </button>
                  </form>
                </section>
              )}

              {/* ===== MODULE 4: Reseller Network & Store Coupon Maker ===== */}
              {activeTab === "resellers" && (
                <section className="space-y-3">
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <Users size={16} style={{ color: "#F85606" }} /> Reseller Leaderboard
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                      Resellers promote your products on their own Facebook pages and bring you orders.
                      Set each reseller&apos;s wholesale margin — they earn the margin on every order they bring.
                    </p>
                    <div className="mt-3 space-y-2.5">
                      {resellers
                        .slice()
                        .sort((a, b) => b.orders - a.orders)
                        .map((r, i) => (
                          <div key={r.id} className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold text-white ${
                                i === 0 ? "bg-amber-500" : i === 1 ? "bg-gray-400" : i === 2 ? "bg-orange-700" : "bg-gray-300"
                              }`}
                            >
                              {i + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 truncate text-[13px] font-bold text-gray-900">
                                {i === 0 && <Crown size={13} className="text-amber-500" />}
                                {r.name}
                                {!r.active && <span className="rounded-full bg-gray-200 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">Paused</span>}
                              </p>
                              <p className="truncate text-[11px] text-gray-500">{r.shop} • {r.orders} orders • Earned {formatBdt(r.earned)}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <label className="flex items-center gap-1 text-[11px] font-bold text-gray-500">
                                Margin
                                <input
                                  type="number"
                                  min={0}
                                  max={50}
                                  value={r.margin_pct}
                                  onChange={(e) => setResellerMargin(r.id, parseInt(e.target.value || "0", 10))}
                                  className="w-14 rounded-lg border border-gray-200 px-1.5 py-1 text-center text-[12px] font-bold outline-none"
                                />
                                %
                              </label>
                              <button
                                onClick={() => toggleReseller(r.id)}
                                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${r.active ? "bg-[#008B74]" : "bg-gray-300"}`}
                                aria-label={r.active ? "Pause reseller" : "Activate reseller"}
                              >
                                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${r.active ? "left-[22px]" : "left-0.5"}`} />
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                    <p className="mt-3 rounded-xl bg-blue-50 p-3 text-[12px] leading-relaxed text-blue-700">
                      🤝 Tip: turn on <b>“Allow Love Bazar Resellers”</b> on a product (Products tab) and set its wholesale price —
                      resellers can then sell it and earn their margin automatically.
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <Ticket size={16} style={{ color: "#F85606" }} /> Store Promo & Coupon Code Maker
                    </p>
                    <p className="mt-1 text-[12px] text-gray-500">Create discount codes for your store — customers apply them at checkout. Costs 0 credits.</p>
                    <form onSubmit={createCoupon} className="mt-3 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">Coupon Code</span>
                          <input value={cCode} onChange={(e) => setCCode(e.target.value.toUpperCase())} placeholder="e.g. EID100" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] font-extrabold uppercase outline-none focus:border-[#F85606]" />
                        </label>
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">Discount Type</span>
                          <select value={cKind} onChange={(e) => setCKind(e.target.value as "flat" | "percent")} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]">
                            <option value="flat">Flat ৳ OFF</option>
                            <option value="percent">% OFF</option>
                          </select>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">{cKind === "flat" ? "Discount (৳)" : "Discount (%)"}</span>
                          <input type="number" min={1} value={cValue} onChange={(e) => setCValue(e.target.value)} placeholder={cKind === "flat" ? "100" : "10"} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">Min. Order (৳)</span>
                          <input type="number" min={0} value={cMinOrder} onChange={(e) => setCMinOrder(e.target.value)} placeholder="500" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">Expiry Date</span>
                          <input type="date" value={cExpiry} onChange={(e) => setCExpiry(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">Usage Limit</span>
                          <input type="number" min={1} value={cLimit} onChange={(e) => setCLimit(e.target.value)} placeholder="100" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                      </div>
                      {couponError && <p className="text-[12px] font-bold text-red-600">{couponError}</p>}
                      <button type="submit" className="w-full rounded-full bg-[#F85606] py-2.5 text-[13px] font-bold text-white">
                        <Gift size={14} className="mr-1 inline" /> Create Coupon (Free)
                      </button>
                    </form>

                    <div className="mt-4 space-y-2">
                      {coupons.map((c) => (
                        <div key={c.id} className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-[15px]">🎟️</span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-extrabold text-gray-900">
                              {c.code}
                              <span className="ml-2 text-[12px] font-bold text-[#F85606]">
                                {c.kind === "flat" ? (c.value === 0 ? "FREE Delivery" : `${formatBdt(c.value)} OFF`) : `${c.value}% OFF`}
                              </span>
                            </p>
                            <p className="text-[11px] text-gray-500">
                              Min {formatBdt(c.min_order)} • Expires {c.expiry} • Used {c.used}/{c.usage_limit}
                            </p>
                          </div>
                          <button
                            onClick={() => toggleCoupon(c.id)}
                            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${c.active ? "bg-[#008B74]" : "bg-gray-300"}`}
                            aria-label={c.active ? "Deactivate coupon" : "Activate coupon"}
                          >
                            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${c.active ? "left-[22px]" : "left-0.5"}`} />
                          </button>
                          <button onClick={() => deleteCoupon(c.id)} className="shrink-0 rounded-full bg-red-50 p-1.5 text-red-500" aria-label="Delete coupon">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* ===== MODULE 5: Store Customize — design your store like Daraz / Amazon / Shopify ===== */}
              {activeTab === "customize" && (
                <section className="space-y-3">
                  {/* Header + publish */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="flex flex-wrap items-center gap-1.5 text-[15px] font-extrabold text-gray-900">
                          <Palette size={17} style={{ color: "#F85606" }} /> Store Customize
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-[#008B74]">FREE</span>
                          <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold text-[#F85606]">NO DESIGNER NEEDED</span>
                        </p>
                        <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
                          Design your store like Daraz, Amazon &amp; Shopify. Pick a theme, add banners, arrange sections, and preview live before publishing — customers see the new design on your store instantly.
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setStoreSettings(JSON.parse(JSON.stringify(DEFAULT_STORE_SETTINGS)) as StoreSettings);
                          setStoreSaveMsg(null);
                        }}
                        className="shrink-0 rounded-full bg-gray-100 px-3 py-1.5 text-[11px] font-bold text-gray-600"
                      >
                        Reset
                      </button>
                    </div>
                    <button onClick={saveStoreSettings} disabled={storeSaveBusy} className="mt-3 w-full rounded-full bg-[#F85606] py-2.5 text-[13px] font-bold text-white disabled:opacity-60">
                      {storeSaveBusy ? "Publishing…" : "💾 Save & Publish Design"}
                    </button>
                    {storeSaveMsg && <p className="mt-2 text-[12px] font-bold text-[#008B74]">{storeSaveMsg}</p>}
                  </div>

                  {/* 1. Theme presets */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="text-[14px] font-extrabold text-gray-900">🎨 1-Click Professional Themes</p>
                    <p className="mt-0.5 text-[12px] text-gray-500">Ready-made looks — Shopify charges for themes, here they are free.</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {THEME_PRESETS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => updateStore({ themeId: t.id, primaryColor: t.primary, accentColor: t.accent })}
                          className={`rounded-2xl border-2 p-3 text-left ${storeSettings.themeId === t.id ? "border-[#F85606] bg-orange-50" : "border-gray-200 bg-white"}`}
                        >
                          <span className="flex gap-1">
                            {t.swatch.map((c) => (
                              <span key={c} className="h-6 w-6 rounded-full border border-black/10" style={{ backgroundColor: c }} />
                            ))}
                          </span>
                          <p className="mt-2 text-[13px] font-extrabold text-gray-900">
                            {t.name} {storeSettings.themeId === t.id && "✓"}
                          </p>
                          <p className="text-[11px] leading-snug text-gray-500">{t.tagline}</p>
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Primary Color</span>
                        <span className="mt-1 flex items-center gap-2">
                          <input type="color" value={storeSettings.primaryColor} onChange={(e) => updateStore({ primaryColor: e.target.value, themeId: "custom" })} className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1" aria-label="Primary color" />
                          <input value={storeSettings.primaryColor} onChange={(e) => updateStore({ primaryColor: e.target.value, themeId: "custom" })} className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] font-bold uppercase outline-none focus:border-[#F85606]" />
                        </span>
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Accent Color</span>
                        <span className="mt-1 flex items-center gap-2">
                          <input type="color" value={storeSettings.accentColor} onChange={(e) => updateStore({ accentColor: e.target.value, themeId: "custom" })} className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1" aria-label="Accent color" />
                          <input value={storeSettings.accentColor} onChange={(e) => updateStore({ accentColor: e.target.value, themeId: "custom" })} className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] font-bold uppercase outline-none focus:border-[#F85606]" />
                        </span>
                      </label>
                    </div>
                    <label className="mt-2.5 block">
                      <span className="text-[12px] font-bold text-gray-600">Font</span>
                      <select value={storeSettings.fontFamily} onChange={(e) => updateStore({ fontFamily: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-[13px] outline-none focus:border-[#F85606]">
                        {FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>{f.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* 2. Store identity */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="text-[14px] font-extrabold text-gray-900">🏪 Store Identity</p>
                    <div className="mt-3 space-y-2.5">
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Store Logo (image URL)</span>
                        <span className="mt-1 flex items-center gap-2">
                          {storeSettings.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={storeSettings.logoUrl} alt="Store logo preview" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[18px] font-extrabold text-white" style={{ backgroundColor: storeSettings.primaryColor }}>
                              {(storeSettings.storeName || "S").trim().charAt(0).toUpperCase()}
                            </span>
                          )}
                          <input value={storeSettings.logoUrl} onChange={(e) => updateStore({ logoUrl: e.target.value })} placeholder="https://…/logo.png (leave empty to use store initial)" className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </span>
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Store Name</span>
                        <input value={storeSettings.storeName} onChange={(e) => updateStore({ storeName: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] font-bold outline-none focus:border-[#F85606]" />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Slogan / Tagline</span>
                        <input value={storeSettings.slogan} onChange={(e) => updateStore({ slogan: e.target.value })} placeholder="e.g. Original gadgets • Best price in Bangladesh" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">About Your Store</span>
                        <textarea value={storeSettings.about} onChange={(e) => updateStore({ about: e.target.value })} rows={3} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
                        <div>
                          <p className="text-[13px] font-bold text-gray-900">📢 Announcement Bar</p>
                          <p className="text-[11px] text-gray-500">Shown at the very top of your store</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateStore({ announcementEnabled: !storeSettings.announcementEnabled })}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${storeSettings.announcementEnabled ? "bg-[#F85606]" : "bg-gray-300"}`}
                          aria-label="Toggle announcement bar"
                        >
                          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${storeSettings.announcementEnabled ? "left-[22px]" : "left-0.5"}`} />
                        </button>
                      </div>
                      {storeSettings.announcementEnabled && (
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">Announcement Text</span>
                          <input value={storeSettings.announcementText} onChange={(e) => updateStore({ announcementText: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                      )}
                    </div>
                  </div>

                  {/* 3. Banner slides */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[14px] font-extrabold text-gray-900">🖼️ Banner Slides ({storeSettings.banners.length}/5)</p>
                        <p className="mt-0.5 text-[12px] text-gray-500">Hero banners on your store — first slide shows first.</p>
                      </div>
                      <button
                        type="button"
                        disabled={storeSettings.banners.length >= 5}
                        onClick={() => updateStore({ banners: [...storeSettings.banners, { image: "", headline: "New Offer", subtext: "", buttonText: "Shop Now", buttonLink: "" }] })}
                        className="flex shrink-0 items-center gap-1 rounded-full bg-[#F85606] px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50"
                      >
                        <Plus size={14} /> Add Slide
                      </button>
                    </div>
                    <div className="mt-3 space-y-3">
                      {storeSettings.banners.map((b, idx) => (
                        <div key={idx} className="rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[12px] font-extrabold text-gray-900">Slide {idx + 1}</p>
                            <span className="flex items-center gap-1">
                              <button type="button" onClick={() => moveBanner(idx, -1)} disabled={idx === 0} className="rounded-full bg-white p-1.5 text-gray-600 shadow-sm disabled:opacity-40" aria-label="Move slide up">
                                <ArrowUp size={13} />
                              </button>
                              <button type="button" onClick={() => moveBanner(idx, 1)} disabled={idx === storeSettings.banners.length - 1} className="rounded-full bg-white p-1.5 text-gray-600 shadow-sm disabled:opacity-40" aria-label="Move slide down">
                                <ArrowDown size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={storeSettings.banners.length <= 1}
                                onClick={() => updateStore({ banners: storeSettings.banners.filter((_, bi) => bi !== idx) })}
                                className="rounded-full bg-red-50 p-1.5 text-red-500 disabled:opacity-40"
                                aria-label="Delete slide"
                              >
                                <Trash2 size={13} />
                              </button>
                            </span>
                          </div>
                          <div className="mt-2 flex gap-2">
                            {b.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={b.image} alt={`Slide ${idx + 1} preview`} className="h-16 w-24 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-gray-200 text-[11px] font-bold text-gray-500">No image</span>
                            )}
                            <label className="min-w-0 flex-1">
                              <span className="text-[11px] font-bold text-gray-600">Image URL</span>
                              <input
                                value={b.image}
                                onChange={(e) => setStoreSettings((s) => ({ ...s, banners: s.banners.map((bb, bi) => (bi === idx ? { ...bb, image: e.target.value } : bb)) }))}
                                placeholder="https://…/banner.jpg"
                                className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                              />
                            </label>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <label className="block">
                              <span className="text-[11px] font-bold text-gray-600">Headline</span>
                              <input
                                value={b.headline}
                                onChange={(e) => setStoreSettings((s) => ({ ...s, banners: s.banners.map((bb, bi) => (bi === idx ? { ...bb, headline: e.target.value } : bb)) }))}
                                className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[11px] font-bold text-gray-600">Button Text</span>
                              <input
                                value={b.buttonText}
                                onChange={(e) => setStoreSettings((s) => ({ ...s, banners: s.banners.map((bb, bi) => (bi === idx ? { ...bb, buttonText: e.target.value } : bb)) }))}
                                className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                              />
                            </label>
                          </div>
                          <label className="mt-2 block">
                            <span className="text-[11px] font-bold text-gray-600">Subtext</span>
                            <input
                              value={b.subtext}
                              onChange={(e) => setStoreSettings((s) => ({ ...s, banners: s.banners.map((bb, bi) => (bi === idx ? { ...bb, subtext: e.target.value } : bb)) }))}
                              className="mt-0.5 h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-[12px] outline-none focus:border-[#F85606]"
                            />
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 4. Section builder */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="text-[14px] font-extrabold text-gray-900">🧩 Section Builder</p>
                    <p className="mt-0.5 text-[12px] text-gray-500">Turn sections on/off, rename them, and move them up or down — your store shows them in this order.</p>
                    <div className="mt-3 space-y-2">
                      {storeSettings.sections.map((sec, idx) => (
                        <div key={sec.id} className={`flex items-center gap-2 rounded-xl p-2.5 ${sec.enabled ? "bg-white" : "bg-gray-50 opacity-70"}`} style={{ border: "1px solid #EAEAEA" }}>
                          <span className="flex shrink-0 flex-col">
                            <button type="button" onClick={() => moveSection(idx, -1)} disabled={idx === 0} className="text-gray-500 disabled:opacity-30" aria-label="Move section up">
                              <ArrowUp size={13} />
                            </button>
                            <button type="button" onClick={() => moveSection(idx, 1)} disabled={idx === storeSettings.sections.length - 1} className="text-gray-500 disabled:opacity-30" aria-label="Move section down">
                              <ArrowDown size={13} />
                            </button>
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-bold text-gray-500">{sec.label}</p>
                            <input
                              value={sec.title}
                              disabled={!sec.enabled}
                              onChange={(e) => setStoreSettings((s) => ({ ...s, sections: s.sections.map((ss, si) => (si === idx ? { ...ss, title: e.target.value } : ss)) }))}
                              className="mt-0.5 h-9 w-full rounded-lg border border-gray-200 px-2.5 text-[13px] font-bold outline-none focus:border-[#F85606] disabled:bg-gray-50"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setStoreSettings((s) => ({ ...s, sections: s.sections.map((ss, si) => (si === idx ? { ...ss, enabled: !ss.enabled } : ss)) }))}
                            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${sec.enabled ? "bg-[#F85606]" : "bg-gray-300"}`}
                            aria-label={`Toggle ${sec.label}`}
                          >
                            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${sec.enabled ? "left-[22px]" : "left-0.5"}`} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 5. Product display */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <LayoutGrid size={16} style={{ color: "#F85606" }} /> Product Display
                    </p>
                    <div className="mt-3">
                      <p className="text-[12px] font-bold text-gray-600">Grid Style</p>
                      <div className="mt-1.5 grid grid-cols-2 gap-2">
                        {([2, 3] as const).map((cols) => (
                          <button
                            key={cols}
                            type="button"
                            onClick={() => updateStore({ gridCols: cols })}
                            className={`rounded-xl border-2 py-2.5 text-[13px] font-extrabold ${storeSettings.gridCols === cols ? "border-[#F85606] bg-orange-50 text-[#F85606]" : "border-gray-200 text-gray-600"}`}
                          >
                            {cols} Columns
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 space-y-2">
                      {([
                        ["showFreeDeliveryBadge", "FREE DELIVERY badge", "Show free-delivery badge on eligible products"],
                        ["showDiscountBadge", "Discount % badge", "Show -20% style discount badge on offer products"],
                        ["showRating", "Star rating", "Show ★ rating under each product"],
                        ["showSold", "Sold count", "Show how many units sold under each product"],
                      ] as const).map(([key, label, note]) => (
                        <div key={key} className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
                          <div>
                            <p className="text-[13px] font-bold text-gray-900">{label}</p>
                            <p className="text-[11px] text-gray-500">{note}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => updateStore({ [key]: !storeSettings[key] } as Partial<StoreSettings>)}
                            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${storeSettings[key] ? "bg-[#F85606]" : "bg-gray-300"}`}
                            aria-label={`Toggle ${label}`}
                          >
                            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${storeSettings[key] ? "left-[22px]" : "left-0.5"}`} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <label className="mt-3 block">
                      <span className="text-[12px] font-bold text-gray-600">Default Sort Order</span>
                      <select value={storeSettings.sortOrder} onChange={(e) => updateStore({ sortOrder: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-[13px] outline-none focus:border-[#F85606]">
                        <option value="featured">Featured (as listed)</option>
                        <option value="best">Best Sellers first</option>
                        <option value="newest">Newest first</option>
                        <option value="price-low">Price: Low to High</option>
                        <option value="price-high">Price: High to Low</option>
                      </select>
                    </label>
                  </div>

                  {/* 6. Trust & social — NO WhatsApp */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <ShieldCheck size={16} style={{ color: "#F85606" }} /> Trust &amp; Social
                    </p>
                    <p className="mt-0.5 text-[12px] text-gray-500">Customers chat and order inside Love Bazar — no WhatsApp, so no order ever leaves your store.</p>
                    <div className="mt-3 space-y-2.5">
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Facebook Page URL</span>
                        <input value={storeSettings.facebookUrl} onChange={(e) => updateStore({ facebookUrl: e.target.value })} placeholder="https://facebook.com/yourstore" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">TikTok URL</span>
                          <input value={storeSettings.tiktokUrl} onChange={(e) => updateStore({ tiktokUrl: e.target.value })} placeholder="https://tiktok.com/@yourstore" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                        <label className="block">
                          <span className="text-[12px] font-bold text-gray-600">YouTube URL</span>
                          <input value={storeSettings.youtubeUrl} onChange={(e) => updateStore({ youtubeUrl: e.target.value })} placeholder="https://youtube.com/@yourstore" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        </label>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2.5" style={{ border: "1px solid #A7F3D0" }}>
                        <div>
                          <p className="flex items-center gap-1 text-[13px] font-bold text-gray-900">
                            <MessageCircle size={14} style={{ color: "#008B74" }} /> Love Bazar In-App Chat
                          </p>
                          <p className="text-[11px] text-gray-500">Customers message you inside Love Bazar — chats and orders stay here.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateStore({ inAppChatEnabled: !storeSettings.inAppChatEnabled })}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${storeSettings.inAppChatEnabled ? "bg-[#008B74]" : "bg-gray-300"}`}
                          aria-label="Toggle in-app chat"
                        >
                          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${storeSettings.inAppChatEnabled ? "left-[22px]" : "left-0.5"}`} />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {([
                          ["showReturnPolicy", "↩️ Return Policy"],
                          ["showDeliveryPolicy", "🚚 Delivery Info"],
                          ["showWarranty", "🛡️ Warranty"],
                        ] as const).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => updateStore({ [key]: !storeSettings[key] } as Partial<StoreSettings>)}
                            className={`rounded-xl border-2 py-2.5 text-[12px] font-extrabold ${storeSettings[key] ? "border-[#F85606] bg-orange-50 text-[#F85606]" : "border-gray-200 text-gray-500"}`}
                          >
                            {label} {storeSettings[key] ? "✓" : ""}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
                        <div>
                          <p className="text-[13px] font-bold text-gray-900">💳 Payment Badges</p>
                          <p className="text-[11px] text-gray-500">Show bKash / Nagad / COD / Visa badges on your store</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateStore({ showPaymentBadges: !storeSettings.showPaymentBadges })}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${storeSettings.showPaymentBadges ? "bg-[#F85606]" : "bg-gray-300"}`}
                          aria-label="Toggle payment badges"
                        >
                          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${storeSettings.showPaymentBadges ? "left-[22px]" : "left-0.5"}`} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 7. SEO & share */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                      <Globe size={16} style={{ color: "#F85606" }} /> SEO &amp; Share
                    </p>
                    <p className="mt-0.5 text-[12px] text-gray-500">How your store looks on Google and when shared on Facebook.</p>
                    <div className="mt-3 space-y-2.5">
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Store Title (Google)</span>
                        <input value={storeSettings.seoTitle} onChange={(e) => updateStore({ seoTitle: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Store Description</span>
                        <textarea value={storeSettings.seoDescription} onChange={(e) => updateStore({ seoDescription: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-bold text-gray-600">Share Image URL (Facebook preview)</span>
                        <input value={storeSettings.shareImage} onChange={(e) => updateStore({ shareImage: e.target.value })} placeholder="https://…/share.jpg" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      </label>
                    </div>
                  </div>

                  {/* 8. Live preview */}
                  <div className="rounded-2xl bg-white p-4 shadow-sm" style={{ border: "1px solid #EAEAEA" }}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                        <Eye size={16} style={{ color: "#F85606" }} /> Live Preview
                      </p>
                      <span className="flex overflow-hidden rounded-full border border-gray-200">
                        <button type="button" onClick={() => setPreviewDevice("mobile")} className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${previewDevice === "mobile" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"}`}>
                          <Smartphone size={13} /> Mobile
                        </button>
                        <button type="button" onClick={() => setPreviewDevice("desktop")} className={`flex items-center gap-1 px-3 py-1.5 text-[12px] font-bold ${previewDevice === "desktop" ? "bg-[#F85606] text-white" : "bg-white text-gray-600"}`}>
                          <Monitor size={13} /> Desktop
                        </button>
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-gray-500">This is exactly how customers will see your store. Edit anything above — the preview updates instantly.</p>
                    <div className={`mx-auto mt-3 overflow-hidden rounded-2xl bg-white shadow-md ${previewDevice === "mobile" ? "max-w-[390px]" : "max-w-full"}`} style={{ border: "1px solid #EAEAEA", fontFamily: FONT_OPTIONS.find((f) => f.id === storeSettings.fontFamily)?.stack }}>
                      {storeSettings.announcementEnabled && storeSettings.announcementText.trim() !== "" && (
                        <p className="px-3 py-2 text-center text-[11px] font-bold text-white" style={{ backgroundColor: storeSettings.primaryColor }}>
                          {storeSettings.announcementText}
                        </p>
                      )}
                      <div className="flex items-center gap-2.5 border-b border-gray-100 px-3 py-3">
                        {storeSettings.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={storeSettings.logoUrl} alt="Store logo" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[16px] font-extrabold text-white" style={{ backgroundColor: storeSettings.primaryColor }}>
                            {(storeSettings.storeName || "S").trim().charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-extrabold text-gray-900">{storeSettings.storeName || "Your Store"}</p>
                          <p className="truncate text-[11px] text-gray-500">{storeSettings.slogan}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-extrabold text-green-700">✓ Verified</span>
                      </div>
                      {storeSettings.banners.length > 0 && storeSettings.banners[0].image && (
                        <div className="relative">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={storeSettings.banners[0].image} alt={storeSettings.banners[0].headline || "Store banner"} className="aspect-[16/8] w-full object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                          <div className="absolute inset-x-3 bottom-3">
                            <p className="text-[14px] font-extrabold leading-tight text-white">{storeSettings.banners[0].headline}</p>
                            {storeSettings.banners[0].subtext && <p className="mt-0.5 text-[11px] text-white/85">{storeSettings.banners[0].subtext}</p>}
                            {storeSettings.banners[0].buttonText && (
                              <span className="mt-2 inline-block rounded-full px-3.5 py-1.5 text-[11px] font-bold text-white" style={{ backgroundColor: storeSettings.primaryColor }}>
                                {storeSettings.banners[0].buttonText}
                              </span>
                            )}
                          </div>
                          {storeSettings.banners.length > 1 && (
                            <span className="absolute bottom-2 right-2 flex gap-1">
                              {storeSettings.banners.map((_, bi) => (
                                <span key={bi} className={`h-1.5 w-1.5 rounded-full ${bi === 0 ? "bg-white" : "bg-white/50"}`} />
                              ))}
                            </span>
                          )}
                        </div>
                      )}
                      {storeSettings.sections
                        .filter((s) => s.enabled)
                        .map((s) => (
                          <div key={s.id} className="border-b border-gray-50 px-3 py-3">
                            <p className="text-[13px] font-extrabold text-gray-900">{s.title}</p>
                            {s.id === "story" ? (
                              <p className="mt-1 text-[12px] leading-relaxed text-gray-600">{storeSettings.about || "Tell customers why your store is special."}</p>
                            ) : s.id === "video" ? (
                              <div className="mt-2 flex h-24 items-center justify-center rounded-xl bg-gray-900 text-white">
                                <span className="flex items-center gap-2 text-[12px] font-bold">
                                  <Video size={15} /> Your store video plays here
                                </span>
                              </div>
                            ) : s.id === "reviews" ? (
                              <div className="mt-2 space-y-2">
                                {[
                                  ["Tanvir A.", "★★★★★", "Product is 100% original. Delivery was fast, packing was perfect."],
                                  ["Rahim U.", "★★★★★", "Best price I found online. Seller replied quickly on chat."],
                                ].map(([name, stars, text]) => (
                                  <div key={name} className="rounded-xl bg-gray-50 p-2.5">
                                    <p className="text-[11px] font-bold text-gray-900">
                                      {name} <span className="ml-1 text-amber-500">{stars}</span>
                                    </p>
                                    <p className="mt-0.5 text-[11px] leading-relaxed text-gray-600">{text}</p>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className={`mt-2 grid gap-2 ${storeSettings.gridCols === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                                {previewProducts.map((p) => (
                                  <div key={p.id} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                                    {p.images?.[0] ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img src={p.images[0]} alt={p.title} className="aspect-square w-full object-cover" />
                                    ) : (
                                      <span className="flex aspect-square w-full items-center justify-center bg-gray-100 text-[11px] font-bold text-gray-400">No image</span>
                                    )}
                                    <div className="p-2">
                                      <p className="line-clamp-2 min-h-[2rem] text-[11px] font-semibold leading-snug text-gray-900">{p.title}</p>
                                      <p className="mt-1 text-[13px] font-extrabold" style={{ color: storeSettings.primaryColor }}>
                                        {formatBdt(p.offer_price ?? p.regular_price)}
                                      </p>
                                      {p.offer_price && storeSettings.showDiscountBadge && (
                                        <span className="mt-0.5 inline-block rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-extrabold text-red-600">
                                          -{Math.max(1, Math.round((1 - p.offer_price / p.regular_price) * 100))}%
                                        </span>
                                      )}
                                      {storeSettings.showRating && <p className="mt-0.5 text-[10px] text-amber-500">★★★★★ 4.8</p>}
                                      {storeSettings.showSold && <p className="text-[10px] text-gray-400">1.2k sold</p>}
                                      {storeSettings.showFreeDeliveryBadge && (
                                        <p className="mt-0.5 text-[10px] font-bold text-[#008B74]">🚚 FREE DELIVERY</p>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      <div className="px-3 py-3">
                        <p className="text-[11px] font-bold text-gray-500">Follow us</p>
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {storeSettings.facebookUrl && (
                            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700">Facebook</span>
                          )}
                          {storeSettings.tiktokUrl && (
                            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-700">TikTok</span>
                          )}
                          {storeSettings.youtubeUrl && (
                            <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">YouTube</span>
                          )}
                          {storeSettings.inAppChatEnabled && (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-[#008B74]">💬 Chat in Love Bazar</span>
                          )}
                          {!storeSettings.facebookUrl && !storeSettings.tiktokUrl && !storeSettings.youtubeUrl && !storeSettings.inAppChatEnabled && (
                            <span className="text-[11px] text-gray-400">No social links set yet</span>
                          )}
                        </p>
                        {(storeSettings.showReturnPolicy || storeSettings.showDeliveryPolicy || storeSettings.showWarranty) && (
                          <p className="mt-2 flex flex-wrap gap-1.5">
                            {storeSettings.showReturnPolicy && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">↩️ 7-Day Return</span>}
                            {storeSettings.showDeliveryPolicy && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">🚚 Fast Delivery</span>}
                            {storeSettings.showWarranty && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-600">🛡️ Warranty</span>}
                          </p>
                        )}
                        {storeSettings.showPaymentBadges && (
                          <p className="mt-2 flex flex-wrap gap-1.5">
                            {["bKash", "Nagad", "Rocket", "COD", "Visa"].map((m) => (
                              <span key={m} className="rounded-md border border-gray-200 px-2 py-0.5 text-[10px] font-extrabold text-gray-500">{m}</span>
                            ))}
                          </p>
                        )}
                        <p className="mt-3 text-center text-[10px] text-gray-400">Powered by Love Bazar • Cash on Delivery available</p>
                      </div>
                    </div>
                    <p className="mt-2 text-center text-[11px] text-gray-400">Preview shows sample ratings — real ratings appear when customers review your products.</p>
                    <button onClick={saveStoreSettings} disabled={storeSaveBusy} className="mt-3 w-full rounded-full bg-[#F85606] py-2.5 text-[13px] font-bold text-white disabled:opacity-60">
                      {storeSaveBusy ? "Publishing…" : "💾 Save & Publish Design"}
                    </button>
                  </div>
                </section>
              )}

              <p className="pb-2 pt-1 text-center text-[11px] text-gray-400">
                Love Bazar Seller Command Dashboard • 0% Commission • 1 Credit = ৳5 • Unlock 1 Credit / Order
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ===== Recharge Credits Modal ===== */}
      {rechargeOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={closeRecharge}>
          <div
            className="max-h-[92vh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[16px] font-extrabold text-gray-900">
                <Wallet size={18} style={{ color: "#F85606" }} /> Recharge Credits
              </p>
              <button onClick={closeRecharge} className="rounded-full bg-gray-100 p-1.5 text-gray-500" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <p className="mt-1 text-[12px] text-gray-500">
              Current balance: <b style={{ color: "#F85606" }}>{credits} Credits</b> (Value {formatBdt(credits * CREDIT_PRICE_BDT)}) • 1 Credit = ৳5 = 1 order unlock.
            </p>
            {rechargeSuccess ? (
              <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-center" style={{ border: "1px solid #A7F3D0" }}>
                <CheckCircle2 size={36} className="mx-auto text-[#008B74]" />
                <p className="mt-2 text-[15px] font-extrabold text-gray-900">Recharge request submitted!</p>
                <p className="mt-1 text-[12px] leading-relaxed text-gray-600">
                  {rechargeCredits} Credits ({formatBdt(rechargePriceBdt)}) will be added after admin approval.
                  You will see them in your wallet shortly.
                </p>
                <button onClick={closeRecharge} className="mt-3 w-full rounded-full bg-[#008B74] py-2.5 text-[13px] font-bold text-white">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitRecharge} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {RECHARGE_PACKAGES.map((pkg) => {
                    const claimed = pkg.id === "trial";
                    const selected = rechargePkg === pkg.id;
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        disabled={claimed}
                        onClick={() => setRechargePkg(pkg.id)}
                        className={`rounded-2xl border-2 p-3 text-left ${selected ? "border-[#F85606] bg-orange-50" : "border-gray-200 bg-white"} ${claimed ? "opacity-60" : ""}`}
                      >
                        <p className="text-[13px] font-extrabold text-gray-900">{pkg.label}</p>
                        <p className="mt-0.5 text-[15px] font-extrabold" style={{ color: "#F85606" }}>
                          {pkg.credits + pkg.bonus} Credits
                        </p>
                        <p className="text-[12px] font-bold text-gray-600">{pkg.priceBdt === 0 ? "FREE" : formatBdt(pkg.priceBdt)}</p>
                        <p className="mt-0.5 text-[11px] text-gray-400">{claimed ? "Already claimed on signup ✓" : pkg.note}</p>
                        {pkg.bonus > 0 && <p className="mt-0.5 text-[11px] font-bold text-[#008B74]">+{pkg.bonus} Bonus Credits</p>}
                      </button>
                    );
                  })}
                </div>

                {rechargePkg === "custom" && (
                  <div className="rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
                    <label className="block text-[12px] font-bold text-gray-600">Amount in ৳ (÷ 5 = Credits)</label>
                    <input
                      type="number"
                      min={5}
                      step={5}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder="e.g. 500"
                      className="mt-1.5 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-[14px] font-bold outline-none focus:border-[#F85606]"
                    />
                    <p className="mt-1.5 text-[13px] font-bold text-gray-700">
                      You will get: <span style={{ color: "#F85606" }}>{customCredits} Credits</span>
                      {customCredits > 0 && ` = ${customCredits} order unlocks`}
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
                        onClick={() => setPayMethod(m)}
                        className={`rounded-xl border-2 py-2.5 text-[13px] font-extrabold capitalize ${payMethod === m ? "border-[#F51957] bg-pink-50 text-[#F51957]" : "border-gray-200 text-gray-600"}`}
                      >
                        {m === "bkash" ? "bKash" : "Nagad"} (Send Money)
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2.5" style={{ border: "1px solid #EAEAEA" }}>
                    <p className="text-[12px] text-gray-600">
                      Send <b>{formatBdt(rechargePriceBdt)}</b> to <b>{payMethod === "bkash" ? ADMIN_BKASH_NUMBER : ADMIN_NAGAD_NUMBER}</b>
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`admin-${payMethod}`, payMethod === "bkash" ? ADMIN_BKASH_NUMBER : ADMIN_NAGAD_NUMBER, "Admin number copied!")}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#F85606] shadow-sm"
                    >
                      {copiedKey === `admin-${payMethod}` ? <Check size={12} /> : <Copy size={12} />} Copy Number
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="text-[12px] font-bold text-gray-600">Sender Mobile Number</span>
                    <input value={senderNumber} onChange={(e) => setSenderNumber(e.target.value)} placeholder="01XXXXXXXXX" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                  </label>
                  <label className="block">
                    <span className="text-[12px] font-bold text-gray-600">Transaction ID (TrxID)</span>
                    <input value={trxId} onChange={(e) => setTrxId(e.target.value)} placeholder="e.g. 9H7K2L8M1P" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                  </label>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-orange-50 px-3 py-2.5">
                  <p className="text-[12px] font-bold text-gray-700">Total to pay</p>
                  <p className="text-[15px] font-extrabold" style={{ color: "#F85606" }}>
                    {formatBdt(rechargePriceBdt)} → {rechargeCredits} Credits
                  </p>
                </div>

                {rechargeError && <p className="text-[12px] font-bold text-red-600">{rechargeError}</p>}
                <button type="submit" disabled={rechargeBusy || rechargeCredits <= 0} className="w-full rounded-full bg-[#F85606] py-3 text-[14px] font-bold text-white disabled:opacity-50">
                  {rechargeBusy ? "Submitting…" : "Submit Recharge Request"}
                </button>
                <p className="text-center text-[11px] leading-relaxed text-gray-400">
                  Admin approves within a few hours. Credits are added only after approval. Keep your TrxID safe.
                </p>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ===== Add / Edit Product Modal ===== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setProductModalOpen(false)}>
          <div
            className="max-h-[92vh] w-full max-w-[520px] overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-[16px] font-extrabold text-gray-900">
                {editingProduct ? "Edit Product" : "+ Add Product"} <span className="text-[11px] font-bold text-[#008B74]">• FREE • 0 Credits</span>
              </p>
              <button onClick={() => setProductModalOpen(false)} className="rounded-full bg-gray-100 p-1.5 text-gray-500" aria-label="Close">
                <X size={16} />
              </button>
            </div>

            {savedLinks ? (
              <div className="mt-4 rounded-2xl bg-emerald-50 p-4" style={{ border: "1px solid #A7F3D0" }}>
                <p className="flex items-center gap-1.5 text-[14px] font-extrabold text-gray-900">
                  <CheckCircle2 size={17} className="text-[#008B74]" /> Product saved!
                </p>
                <p className="mt-1 text-[12px] text-gray-600">Your landing page is live — share it in your Facebook/TikTok ads.</p>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">{savedLinks.landing}</span>
                    <button onClick={() => void handleCopy("saved-landing", savedLinks.landing, "Landing page link copied!")} className="shrink-0 rounded-full bg-[#F85606] px-3 py-1.5 text-[11px] font-bold text-white">
                      {copiedKey === "saved-landing" ? "Copied!" : "Copy Ad Link"}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-700">{savedLinks.store}</span>
                    <button onClick={() => void handleCopy("saved-store", savedLinks.store, "Store link copied!")} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-gray-700 shadow-sm">
                      {copiedKey === "saved-store" ? "Copied!" : "Copy Store Link"}
                    </button>
                  </div>
                </div>
                <button onClick={() => setProductModalOpen(false)} className="mt-3 w-full rounded-full bg-[#008B74] py-2.5 text-[13px] font-bold text-white">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={saveProduct} className="mt-4 space-y-3">
                <label className="block">
                  <span className="text-[12px] font-bold text-gray-600">Product Title *</span>
                  <input value={fTitle} onChange={(e) => { setFTitle(e.target.value); if (!slugTouched) setFSlug(slugify(e.target.value)); }} placeholder="e.g. Dual Lens Mini PTZ WiFi IP Camera" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-bold text-gray-600">Slug (auto-generated, editable)</span>
                  <input value={fSlug} onChange={(e) => { setFSlug(e.target.value); setSlugTouched(true); }} placeholder="dual-lens-mini-ptz-wifi-ip-camera" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                  <span className="text-[11px] text-gray-400">Landing page: {storeUrl}/{fSlug || "your-product"}</span>
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  <label className="block">
                    <span className="text-[12px] font-bold text-gray-600">Regular Price ৳ *</span>
                    <input type="number" min={1} value={fRegular} onChange={(e) => setFRegular(e.target.value)} placeholder="4476" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                  </label>
                  <label className="block">
                    <span className="text-[12px] font-bold text-gray-600">Offer Price ৳</span>
                    <input type="number" min={1} value={fOffer} onChange={(e) => setFOffer(e.target.value)} placeholder="2462" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                  </label>
                  <label className="block">
                    <span className="text-[12px] font-bold text-gray-600">Buying Cost ৳ (hidden)</span>
                    <input type="number" min={0} value={fBuying} onChange={(e) => setFBuying(e.target.value)} placeholder="1850" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                  </label>
                </div>
                <label className="block">
                  <span className="text-[12px] font-bold text-gray-600">Stock Quantity *</span>
                  <input type="number" min={0} value={fStock} onChange={(e) => setFStock(e.target.value)} placeholder="10" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                </label>

                <div>
                  <p className="text-[12px] font-bold text-gray-600">Size & Color Variant Matrix</p>
                  <div className="mt-1.5 space-y-2">
                    {fVariants.map((v, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input value={v.size} onChange={(e) => setFVariants(fVariants.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))} placeholder="Size (M / L / XL)" className="h-10 w-full min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        <input value={v.color} onChange={(e) => setFVariants(fVariants.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} placeholder="Color" className="h-10 w-full min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                        <input type="number" min={0} value={v.stock} onChange={(e) => setFVariants(fVariants.map((x, j) => (j === i ? { ...x, stock: parseInt(e.target.value || "0", 10) } : x)))} placeholder="Stock" className="h-10 w-20 shrink-0 rounded-xl border border-gray-200 px-2 text-center text-[13px] outline-none focus:border-[#F85606]" />
                        <button type="button" onClick={() => setFVariants(fVariants.filter((_, j) => j !== i))} className="shrink-0 rounded-full bg-red-50 p-2 text-red-500" aria-label="Remove variant">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button type="button" onClick={() => setFVariants([...fVariants, { size: "", color: "", stock: 0 }])} className="rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700">
                      + Add Variant
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-[12px] font-bold text-gray-600">Product Images (URLs, one per line) *</p>
                  {fImages.map((img, i) => (
                    <div key={i} className="mt-1.5 flex items-center gap-2">
                      <input value={img} onChange={(e) => updateList(fImages, setFImages, i, e.target.value)} placeholder="https://…" className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      <button type="button" onClick={() => removeListItem(fImages, setFImages, i)} className="shrink-0 rounded-full bg-red-50 p-2 text-red-500" aria-label="Remove image">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addListItem(fImages, setFImages)} className="mt-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700">
                    + Add Image URL
                  </button>
                </div>

                <label className="block">
                  <span className="text-[12px] font-bold text-gray-600">Demo Video URL (YouTube / Facebook)</span>
                  <input value={fVideo} onChange={(e) => setFVideo(e.target.value)} placeholder="https://youtube.com/…" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                </label>
                <label className="block">
                  <span className="text-[12px] font-bold text-gray-600">Description</span>
                  <textarea value={fDesc} onChange={(e) => setFDesc(e.target.value)} rows={3} placeholder="Describe the product, its quality, and why customers will love it…" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[13px] outline-none focus:border-[#F85606]" />
                </label>

                <div>
                  <p className="text-[12px] font-bold text-gray-600">Bullet Benefits</p>
                  {fBullets.map((b, i) => (
                    <div key={i} className="mt-1.5 flex items-center gap-2">
                      <input value={b} onChange={(e) => updateList(fBullets, setFBullets, i, e.target.value)} placeholder="e.g. 360° pan + tilt" className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      <button type="button" onClick={() => removeListItem(fBullets, setFBullets, i)} className="shrink-0 rounded-full bg-red-50 p-2 text-red-500" aria-label="Remove benefit">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addListItem(fBullets, setFBullets)} className="mt-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700">
                    + Add Benefit
                  </button>
                </div>

                <div>
                  <p className="text-[12px] font-bold text-gray-600">Review Screenshot URLs</p>
                  {fReviewImages.map((img, i) => (
                    <div key={i} className="mt-1.5 flex items-center gap-2">
                      <input value={img} onChange={(e) => updateList(fReviewImages, setFReviewImages, i, e.target.value)} placeholder="https://…" className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                      <button type="button" onClick={() => removeListItem(fReviewImages, setFReviewImages, i)} className="shrink-0 rounded-full bg-red-50 p-2 text-red-500" aria-label="Remove review image">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addListItem(fReviewImages, setFReviewImages)} className="mt-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700">
                    + Add Review Image
                  </button>
                </div>

                <div>
                  <p className="text-[12px] font-bold text-gray-600">Custom Shipping Rules</p>
                  <div className="mt-1.5 grid grid-cols-3 gap-2.5">
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-500">Inside Dhaka ৳</span>
                      <input type="number" min={0} value={fDelIn} onChange={(e) => setFDelIn(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-500">Outside Dhaka ৳</span>
                      <input type="number" min={0} value={fDelOut} onChange={(e) => setFDelOut(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-bold text-gray-500">Free above ৳ (optional)</span>
                      <input type="number" min={0} value={fFreeAbove} onChange={(e) => setFFreeAbove(e.target.value)} placeholder="500" className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none focus:border-[#F85606]" />
                    </label>
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl bg-gray-50 p-3" style={{ border: "1px solid #EAEAEA" }}>
                  <p className="text-[12px] font-bold text-gray-600">Growth & Trust Toggles</p>
                  <label className="flex items-center justify-between text-[13px] font-semibold text-gray-700">
                    <span className="flex items-center gap-2">✅ Open Box Delivery Check</span>
                    <input type="checkbox" checked={fOpenBox} onChange={(e) => setFOpenBox(e.target.checked)} className="h-5 w-5 accent-[#F85606]" />
                  </label>
                  <label className="flex items-center justify-between text-[13px] font-semibold text-gray-700">
                    <span className="flex items-center gap-2">📌 Pin Product to Top of Store</span>
                    <input type="checkbox" checked={fPinned} onChange={(e) => setFPinned(e.target.checked)} className="h-5 w-5 accent-[#F85606]" />
                  </label>
                  <label className="flex items-center justify-between text-[13px] font-semibold text-gray-700">
                    <span className="flex items-center gap-2">🤝 Allow Love Bazar Resellers</span>
                    <input type="checkbox" checked={fAllowResellers} onChange={(e) => setFAllowResellers(e.target.checked)} className="h-5 w-5 accent-[#F85606]" />
                  </label>
                  {fAllowResellers && (
                    <label className="block">
                      <span className="text-[12px] font-bold text-gray-600">Reseller Wholesale Price ৳</span>
                      <input type="number" min={1} value={fWholesale} onChange={(e) => setFWholesale(e.target.value)} placeholder="2100" className="mt-1 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-[13px] outline-none focus:border-[#F85606]" />
                    </label>
                  )}
                  <label className="flex items-center justify-between text-[13px] font-semibold text-gray-700">
                    <span className="flex items-center gap-2"><Eye size={15} /> Product Active (visible in store)</span>
                    <input type="checkbox" checked={fActive} onChange={(e) => setFActive(e.target.checked)} className="h-5 w-5 accent-[#008B74]" />
                  </label>
                </div>

                {saveError && <p className="text-[12px] font-bold text-red-600">{saveError}</p>}
                <button type="submit" disabled={saveBusy} className="w-full rounded-full bg-[#F85606] py-3 text-[14px] font-bold text-white disabled:opacity-60">
                  {saveBusy ? "Saving…" : editingProduct ? "Update Product (Free)" : "Publish Product (Free)"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ===== Courier Entry Modal ===== */}
      {courierOrder && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setCourierOrder(null)}>
          <div className="w-full max-w-[440px] rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[16px] font-extrabold text-gray-900">
                <Truck size={18} style={{ color: "#F85606" }} /> 1-Click Courier Entry
              </p>
              <button onClick={() => setCourierOrder(null)} className="rounded-full bg-gray-100 p-1.5 text-gray-500" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="mt-3 rounded-xl bg-gray-50 p-3 text-[13px] leading-relaxed text-gray-700" style={{ border: "1px solid #EAEAEA" }}>
              <p><b>Order:</b> #LB-{courierOrder.order_number} • {formatBdt(courierOrder.total_amount + courierOrder.delivery_charge)} (incl. delivery)</p>
              <p><b>Customer:</b> {courierOrder.customer_name} • {courierOrder.customer_phone}</p>
              <p><b>Address:</b> {courierOrder.customer_address}</p>
              <p><b>Product:</b> {courierOrder.product_title} × {courierOrder.quantity}</p>
            </div>
            <p className="mt-3 text-[12px] font-bold text-gray-600">Choose courier</p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {COURIERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCourierChoice(c.id)}
                  className={`rounded-xl border-2 py-3 text-[13px] font-extrabold ${courierChoice === c.id ? "border-[#F85606] bg-orange-50 text-[#F85606]" : "border-gray-200 text-gray-600"}`}
                >
                  🚚 {c.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
              A tracking ID will be auto-generated and the order status will change to <b>Shipped</b>.
            </p>
            <button onClick={() => void sendToCourier()} disabled={courierBusy} className="mt-3 w-full rounded-full bg-[#F85606] py-3 text-[14px] font-bold text-white disabled:opacity-60">
              {courierBusy ? "Sending…" : `Send to ${COURIERS.find((c) => c.id === courierChoice)?.label}`}
            </button>
          </div>
        </div>
      )}

      {/* ===== QR Code Modal ===== */}
      {qrOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={() => setQrOpen(false)}>
          <div className="w-full max-w-[340px] rounded-3xl bg-white p-5 text-center" onClick={(e) => e.stopPropagation()}>
            <p className="text-[16px] font-extrabold text-gray-900">Your Store QR Code</p>
            <p className="mt-1 text-[12px] text-gray-500">Print it on packaging, shop banners & visiting cards.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrUrl(storeUrl, 260)} alt="Store QR code" className="mx-auto mt-4 h-[220px] w-[220px] rounded-2xl border border-gray-200 p-2" />
            <p className="mt-3 text-[13px] font-bold text-gray-800">{vendor.store_name}</p>
            <p className="text-[12px] text-gray-500">{storeUrl}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const win = window.open("", "_blank", "width=500,height=600");
                  if (!win) return;
                  win.document.write(`<html><head><title>Store QR</title></head><body style="text-align:center;font-family:Arial;padding:24px"><h2>${vendor.store_name}</h2><img src="${qrUrl(storeUrl, 400)}" style="width:320px;height:320px"><p>${storeUrl}</p><p>Scan to visit our store</p><script>window.onload=function(){window.print();}</script></body></html>`);
                  win.document.close();
                }}
                className="flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] py-2.5 text-[12px] font-bold text-white"
              >
                <Printer size={14} /> Print QR
              </button>
              <button
                onClick={() => void handleCopy("qr-link", storeUrl, "Store link copied!")}
                className="flex items-center justify-center gap-1.5 rounded-full border py-2.5 text-[12px] font-bold text-gray-700"
                style={{ borderColor: "#D1D5DB" }}
              >
                <Copy size={14} /> Copy Link
              </button>
            </div>
            <button onClick={() => setQrOpen(false)} className="mt-2.5 w-full rounded-full bg-gray-100 py-2.5 text-[12px] font-bold text-gray-600">
              Close
            </button>
          </div>
        </div>
      )}

      {/* ===== Bulk CSV Modal ===== */}
      {csvOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setCsvOpen(false)}>
          <div className="w-full max-w-[440px] rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[16px] font-extrabold text-gray-900">
                <Upload size={18} style={{ color: "#F85606" }} /> Bulk CSV Import / Export
              </p>
              <button onClick={() => setCsvOpen(false)} className="rounded-full bg-gray-100 p-1.5 text-gray-500" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-gray-500">
              Export all your products, edit them in Excel/Sheets, then import the file back.
              CSV columns: <b>title, slug, regular_price, offer_price, stock_quantity, images, description</b>
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importCsv(f);
                e.target.value = "";
              }}
            />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={exportCsv} className="flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] py-3 text-[13px] font-bold text-white">
                <Download size={15} /> Export CSV
              </button>
              <button onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center gap-1.5 rounded-full border py-3 text-[13px] font-bold text-gray-700" style={{ borderColor: "#D1D5DB" }}>
                <Upload size={15} /> Import CSV
              </button>
            </div>
            {csvMsg && <p className="mt-3 text-[12px] font-bold text-[#008B74]">{csvMsg}</p>}
          </div>
        </div>
      )}

      {/* ===== In-App Chat Drawer ===== */}
      {chatOrder && (
        <div className="fixed inset-0 z-[70] bg-black/40" onClick={() => setChatOrder(null)}>
          <div
            className="absolute bottom-0 right-0 flex h-[78vh] w-full max-w-[420px] flex-col rounded-t-3xl bg-white shadow-2xl sm:bottom-4 sm:right-4 sm:h-[560px] sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-gray-100 px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F85606] text-[12px] font-extrabold text-white">
                {chatOrder.customer_name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-extrabold text-gray-900">{chatOrder.customer_name}</p>
                <p className="text-[11px] text-gray-400">Order #LB-{chatOrder.order_number} • In-App Chat</p>
              </div>
              <button onClick={() => setChatOrder(null)} className="rounded-full bg-gray-100 p-1.5 text-gray-500" aria-label="Close chat">
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#F4F5F7] px-4 py-3">
              {chatMsgs.map((m, i) => (
                <div key={i} className={`flex ${m.from === "me" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[80%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
                      m.from === "me" ? "bg-[#F85606] text-white" : m.from === "system" ? "bg-gray-200 text-gray-600" : "bg-white text-gray-800 shadow-sm"
                    }`}
                  >
                    {m.text}
                    <span className="ml-2 text-[10px] opacity-60">{m.at}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-gray-100 px-3 py-2">
              <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  "Your order is confirmed! ✅ We will ship it today.",
                  "Your parcel is on the way 🚚 Tracking will be shared soon.",
                  "Thank you for shopping with us! ❤️",
                ].map((q) => (
                  <button key={q} onClick={() => sendQuickReply(q)} className="shrink-0 rounded-full bg-orange-50 px-3 py-1.5 text-[11px] font-bold text-[#F85606]">
                    {q}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") sendChat();
                  }}
                  placeholder="Type a message…"
                  className="h-11 min-w-0 flex-1 rounded-full border border-gray-200 px-4 text-[13px] outline-none focus:border-[#F85606]"
                />
                <button onClick={sendChat} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F85606] text-white" aria-label="Send message">
                  <Send size={17} />
                </button>
              </div>
              <p className="mt-1.5 text-center text-[10px] text-gray-400">Chatting inside Love Bazar keeps your customer & future orders safe.</p>
            </div>
          </div>
        </div>
      )}

      {/* ===== Toast ===== */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[80] w-[calc(100%-32px)] max-w-[440px] -translate-x-1/2 rounded-2xl bg-gray-900 px-4 py-3 text-center text-[13px] font-bold text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
