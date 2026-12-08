/**
 * Business constants — single source of truth for the money rules.
 * Keep in sync with the Part 1 database defaults and CHECK constraints.
 */

// 1 Credit = ৳1
export const CREDIT_TO_BDT = 1;

// Credits a new vendor receives automatically on signup (DB default + trigger).
export const SIGNUP_BONUS_CREDITS = 25;

// Credits deducted to unlock one order (unlock_vendor_order RPC).
export const UNLOCK_COST_CREDITS = 5;

// Credit packages offered in the recharge modal (Part 4).
export const CREDIT_PACKAGES = [
  { credits: 100, bonus: 0, priceBdt: 100, label: "Starter" },
  { credits: 500, bonus: 25, priceBdt: 500, label: "Growth" },
  { credits: 1000, bonus: 100, priceBdt: 1000, label: "Pro" },
] as const;

export const DELIVERY_ZONES = ["inside_dhaka", "outside_dhaka"] as const;
export type DeliveryZone = (typeof DELIVERY_ZONES)[number];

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
] as const;

export const TRANSACTION_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "completed",
] as const;
