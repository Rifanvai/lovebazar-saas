/**
 * Love Bazar Seller Dashboard — shared UI primitives & navigation.
 *
 * Every route page composes from here so the whole dashboard shares ONE
 * visual language. Do not invent one-off card/button styles in pages —
 * extend these primitives instead.
 *
 * DESIGN TOKENS (see _lib/DESIGN.md for the full spec):
 * - Navy sidebar #0A1B3D, white content #FFFFFF on #F4F5F7
 * - Brand orange #F85606, pink #F51957, purple #7C3AED, teal #008B74
 * - Cards: rounded-2xl, 1px #EAEAEA border, soft shadow
 * - Type: Plus Jakarta Sans headings, Inter body
 * - Lucide icons ONLY — never emojis in the UI.
 */
import type { ReactNode } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  ExternalLink,
  Gift,
  Home,
  Info,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  Link2,
  MessageCircle,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Truck,
  User,
  UserRound,
  Users,
  X,
} from "lucide-react";
import type { OrderStatus } from "./types";
import { cn } from "../../../lib/utils/cn";

export const TOKENS = {
  navy: "#0A1B3D",
  navyDeep: "#071228",
  navyHover: "rgba(255,255,255,0.08)",
  pageBg: "#F4F5F7",
  cardBorder: "#EAEAEA",
  brand: "#F85606",
  brandDark: "#D94804",
  pink: "#F51957",
  purple: "#7C3AED",
  teal: "#008B74",
  ink: "#111827",
} as const;

/* ------------------------------------------------------------------ */
/* Navigation — one entry per sidebar item. Labels are EXACT (Md).     */
/* Existing names kept verbatim; new pages use the features-file names.*/
/* ------------------------------------------------------------------ */

export type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
  /** My Store: link straight to /<store_slug> (Md 2026-12-12). */
  directStore?: boolean;
  /** Provider key for the count badge, if any. */
  countKey?: "orders" | "locked" | "leads" | "products" | "resellers" | "messages";
};

export const NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Dashboard", href: "/dashboard", icon: <LayoutDashboard size={18} /> },
  { key: "orders", label: "Orders", href: "/dashboard/orders", icon: <ShoppingCart size={18} />, countKey: "orders" },
  { key: "messages", label: "Messages", href: "/dashboard/messages", icon: <MessageCircle size={18} />, countKey: "messages" },
  { key: "leads", label: "Incomplete Leads", href: "/dashboard/leads", icon: <Clock size={18} />, countKey: "leads" },
  { key: "products", label: "Products", href: "/dashboard/products", icon: <Package size={18} />, countKey: "products" },
  // Md 2026-12-12: Store Customizer option REMOVED from the menu
  // (page kept dormant, backend untouched). My Store opens the
  // seller's own public store directly — no intermediate page.
  { key: "store", label: "My Store", href: "/dashboard/store", icon: <Store size={18} />, directStore: true },
  { key: "categories", label: "Categories", href: "/dashboard/categories", icon: <LayoutGrid size={18} /> },
  { key: "customers", label: "Customers", href: "/dashboard/customers", icon: <UserRound size={18} /> },
  { key: "inventory", label: "Inventory", href: "/dashboard/inventory", icon: <Box size={18} /> },
  { key: "shipping", label: "Shipping & Courier", href: "/dashboard/shipping", icon: <Truck size={18} /> },
  { key: "reviews", label: "Reviews", href: "/dashboard/reviews", icon: <Star size={18} /> },
  { key: "payments", label: "Payments & Earnings", href: "/dashboard/payments", icon: <CircleDollarSign size={18} /> },
  { key: "coupons", label: "Coupons", href: "/dashboard/resellers", icon: <Gift size={18} /> },
  { key: "refer", label: "Refer & Earn", href: "/dashboard/refer", icon: <Gift size={18} /> },
  { key: "analytics", label: "Analytics & Reports", href: "/dashboard/analytics", icon: <BarChart3 size={18} /> },
  { key: "links", label: "Store Links", href: "/dashboard/links", icon: <Link2 size={18} /> },
  { key: "notifications", label: "Notifications", href: "/dashboard/notifications", icon: <Bell size={18} />, countKey: "locked" },
  { key: "support", label: "Support Center", href: "/dashboard/support", icon: <LifeBuoy size={18} /> },
  { key: "settings", label: "Settings", href: "/dashboard/settings", icon: <Settings size={18} /> },
];

export const NAV_FOOTER_ITEMS = [
  { key: "live-store", label: "View Live Store", href: "", icon: <ExternalLink size={18} /> },
  { key: "shop-home", label: "Shop Home", href: "/", icon: <Home size={18} /> },
  { key: "account", label: "My Account", href: "/account", icon: <User size={18} /> },
];

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-shadow [@media(hover:hover)]:hover:shadow-[0_4px_12px_rgba(16,24,40,0.08)]",
        className
      )}
      style={{ border: `1px solid ${TOKENS.cardBorder}` }}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* M7 (§15/D11): shared skeleton primitives — neutral grey pulse       */
/* blocks for loading states. No fake numbers or text, ever: pass     */
/* your own height/width/rounding via className (cn is a plain        */
/* joiner, so Skeleton sets no border-radius of its own — a caller    */
/* passing rounded-* would otherwise emit two conflicting classes).   */
/* Other pages can reuse these instead of building one-off spinners.  */
/* ------------------------------------------------------------------ */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse bg-gray-200", className)} />;
}

/** KPI-shaped skeleton card (icon row + value bar + sub-line) — the
 * shape StatCard renders, for the dashboard loading shell. StatCard
 * itself needs no separate hover: it renders Card, so it inherits
 * the subtle hover above. */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-8 rounded-xl" />
        <Skeleton className="h-3 w-20 rounded" />
      </div>
      <Skeleton className="mt-3 h-6 w-24 rounded" />
      <Skeleton className="mt-2.5 h-3 w-32 rounded" />
    </Card>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1
          className="text-[20px] font-extrabold leading-tight tracking-tight text-gray-900 sm:text-[22px]"
          style={{ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" }}
        >
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-[13px] leading-relaxed text-gray-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function BtnPrimary({
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F85606] px-4 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-[#D94804] active:scale-[0.98] disabled:opacity-60",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function BtnOutline({
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 py-2.5 text-[13px] font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98] disabled:opacity-60",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function StatCard({
  icon,
  iconBg,
  iconColor,
  label,
  value,
  comparison,
  sub,
  footer,
  className,
}: {
  icon: ReactNode;
  iconBg: string;
  iconColor: string;
  label: string;
  value: ReactNode;
  /** M2 (Dashboard upgrade, §05): optional previous-period comparison
     line (e.g. a growth % pill + "vs last month"), rendered between
     the value and the sub-line. Pass nothing when a card has no honest
     comparison (e.g. Active Products has no growth %). */
  comparison?: ReactNode;
  sub?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <p className="flex items-center gap-2 text-[12px] font-bold text-gray-500">
        <span
          className="flex h-8 w-8 items-center justify-center rounded-xl"
          style={{ backgroundColor: iconBg, color: iconColor }}
        >
          {icon}
        </span>
        {label}
      </p>
      <p className="mt-2.5 text-[24px] font-extrabold leading-none tracking-tight text-gray-900">
        {value}
      </p>
      {comparison && <div className="mt-2.5">{comparison}</div>}
      {sub && <div className="mt-2 text-[12px] leading-relaxed text-gray-500">{sub}</div>}
      {footer && <div className="mt-3">{footer}</div>}
    </Card>
  );
}

/** Honest empty state — used whenever real data is absent. Never fake rows. */
export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center px-6 py-10 text-center sm:py-14">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#F85606]">
        {icon}
      </span>
      <p className="mt-4 text-[15px] font-extrabold text-gray-900">{title}</p>
      <p className="mt-1.5 max-w-[420px] text-[13px] leading-relaxed text-gray-500">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

/** Small amber note shown when a feature needs migration 0007 in Supabase. */
export function SetupNote({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] leading-relaxed text-amber-800">
      <Info size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-3 sm:items-center sm:p-6">
      <div
        className={cn(
          "max-h-[92vh] w-full overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6",
          wide ? "max-w-3xl" : "max-w-lg"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-extrabold tracking-tight text-gray-900">{title}</h2>
            {subtitle && <p className="mt-1 text-[12.5px] leading-relaxed text-gray-500">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition hover:bg-gray-200"
          >
            <X size={18} />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ?? "Toggle"}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition",
        checked ? "bg-[#008B74]" : "bg-gray-300"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all",
          checked ? "left-[22px]" : "left-0.5"
        )}
      />
    </button>
  );
}

export function Field({
  label,
  children,
  hint,
  action,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  /** M5 (Store Builder V2): an optional control at the right of the
   * label row — used for the per-field Reset buttons in Brand
   * Identity. A button here is interactive content, so clicking it
   * does not trigger the label's focus behaviour. */
  action?: ReactNode;
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold text-gray-600">{label}</span>
        {action}
      </span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-[11px] leading-relaxed text-gray-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "h-11 w-full rounded-xl border border-gray-200 px-3 text-[13px] outline-none transition focus:border-[#F85606] focus:ring-2 focus:ring-[#F85606]/15";

/* ------------------------------------------------------------------ */
/* Order badges (fraud / success + status) — lucide icons, no emoji.   */
/* ------------------------------------------------------------------ */

export function FraudBadge({ rate }: { rate: number | null }) {
  if (rate === null)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-500">
        Not checked yet
      </span>
    );
  if (rate >= 70)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-[#008B74]">
        <ShieldCheck size={12} /> {rate}% Delivery Success
      </span>
    );
  if (rate >= 50)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
        <AlertTriangle size={12} /> {rate}% Delivery Success
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">
      {/* rate is the DELIVERY-SUCCESS rate, so the return rate is
          100 − rate: 30% success means 70% return, not 30%. */}
      <AlertTriangle size={12} /> High Risk: {100 - rate}% Return
    </span>
  );
}

export function StatusPill({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, { bg: string; fg: string; label: string }> = {
    pending: { bg: "#FFF7ED", fg: "#D97706", label: "Pending" },
    confirmed: { bg: "#EFF6FF", fg: "#2563EB", label: "Confirmed" },
    processing: { bg: "#F3E8FF", fg: "#7C3AED", label: "Processing" },
    ready_to_ship: { bg: "#ECFEFF", fg: "#0891B2", label: "Ready to Ship" },
    shipped: { bg: "#EFF6FF", fg: "#2563EB", label: "Shipped" },
    delivered: { bg: "#E6F7F3", fg: "#008B74", label: "Delivered" },
    cancelled: { bg: "#FEF2F2", fg: "#DC2626", label: "Cancelled" },
    failed_delivery: { bg: "#FFF1F2", fg: "#E11D48", label: "Failed Delivery" },
    return_requested: { bg: "#FFFBEB", fg: "#B45309", label: "Return Requested" },
    returned: { bg: "#FEF2F2", fg: "#DC2626", label: "Returned" },
    refunded: { bg: "#F3F4F6", fg: "#4B5563", label: "Refunded" },
  };
  // Unknown statuses (e.g. a value added later) fall back to a neutral
  // gray pill showing the raw status text instead of crashing on
  // undefined bg/fg.
  const s = map[status] ?? {
    bg: "#F3F4F6",
    fg: "#4B5563",
    label: String(status),
  };
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize"
      style={{ backgroundColor: s.bg, color: s.fg }}
    >
      {status === "delivered" && <CheckCircle2 size={12} />}
      {s.label}
    </span>
  );
}
