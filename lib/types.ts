/**
 * App-level types matching the Part 1 PostgreSQL schema.
 * Keep in sync with supabase/migrations/0001_init_schema.sql.
 */

export type DeliveryZone = "inside_dhaka" | "outside_dhaka";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled";

export type TransactionType = "signup_bonus" | "recharge" | "order_unlock";

export type TransactionStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export interface Vendor {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  store_name: string;
  store_slug: string;
  logo_url: string | null;
  credit_balance: number;
  fb_pixel_id: string | null;
  fb_capi_token: string | null;
  tiktok_pixel_id: string | null;
  whatsapp_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  vendor_id: string;
  title: string;
  slug: string;
  regular_price: number;
  offer_price: number | null;
  stock_quantity: number;
  images: string[];
  video_url: string | null;
  description: string | null;
  bullet_benefits: string[];
  review_images: string[];
  delivery_inside_dhaka: number;
  delivery_outside_dhaka: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: number;
  vendor_id: string;
  product_id: string;
  quantity: number;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  delivery_zone: DeliveryZone;
  delivery_charge: number;
  total_amount: number;
  payment_method: string;
  customer_success_rate: number | null;
  order_status: OrderStatus;
  is_unlocked: boolean;
  courier_tracking_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreditTransaction {
  id: string;
  vendor_id: string;
  amount: number;
  transaction_type: TransactionType;
  payment_method: "bkash" | "nagad" | "system";
  sender_number: string | null;
  trx_id: string | null;
  status: TransactionStatus;
  created_at: string;
}
