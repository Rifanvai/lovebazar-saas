/**
 * Business constants — single source of truth for the money rules.
 * Keep in sync with the Part 1 database defaults and CHECK constraints.
 */

// 1 Credit = ৳5 (NEW MODEL, decided 2026-12-10; was ৳1)
export const CREDIT_TO_BDT = 5;

// Credits a new vendor receives automatically on signup (DB default + trigger).
export const SIGNUP_BONUS_CREDITS = 25;

// Credits deducted to unlock one order (unlock_vendor_order RPC).
export const UNLOCK_COST_CREDITS = 1;

// Lifetime Referral Credit System (Md, 2026-12-12; migration 0026):
// every 2 order UNLOCKS by a referred seller earn the referrer +1 free
// credit, automatically, for life. Direct referral only, no expiry.
// The DB award lives in unlock_vendor_order (v_unlocks_per_credit) —
// keep these two values in sync with that function.
export const REFERRAL_UNLOCKS_PER_CREDIT = 2;
export const REFERRAL_CREDIT_REWARD = 1;

// Credit packages offered in the recharge modal (Part 4).
export const CREDIT_PACKAGES = [
  { credits: 20, bonus: 0, priceBdt: 100, label: "Starter" },
  { credits: 100, bonus: 5, priceBdt: 500, label: "Growth" },
  { credits: 200, bonus: 20, priceBdt: 1000, label: "Pro" },
] as const;

export const DELIVERY_ZONES = ["inside_dhaka", "outside_dhaka"] as const;
export type DeliveryZone = (typeof DELIVERY_ZONES)[number];

// M6 (checkout build): max units a customer can order in ONE order.
// Enforced server-side in POST /api/orders/create and mirrored by the
// product-page quantity stepper, which imports this same constant.
export const MAX_ORDER_QUANTITY = 10;

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ["COD"] as const;

export const TRANSACTION_TYPES = [
  "signup_bonus",
  "recharge",
  "order_unlock",
  "adjustment",
  "referral_bonus",
] as const;

export const TRANSACTION_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "completed",
] as const;
