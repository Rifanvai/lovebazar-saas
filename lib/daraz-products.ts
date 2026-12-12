
// ---------- Design tokens ----------
const PINK = "#F51957";
const ORANGE = "#F85606";
const GREEN = "#008B74";
const YELLOW = "#FFE66D";
const CREAM = "#FFF8E6";
const COIN_TEXT = "#D48806";
const CANVAS = "#F4F4F6";
const GOLD = "#FACA51";
const PURPLE_DM = "#6C2BD9";

export type Product = {
  id: number;
  title: string;
  price: number;
  oldPrice: number;
  discount: number;
  rating: number;
  reviews: number;
  sold: string;
  img: string;
  aspect: string;
  badges: ("FREE DELIVERY" | "VOUCHER MAX")[];
  /* Seller's delivery charges for this sample product (the charges a
   * seller writes in Add Product — ৳60 inside / ৳130 outside).
   * The checkout fee comes from these fields, never from the badge.
   * freeDeliveryAbove: order total at/above which delivery is FREE
   * (null/undefined = no free-delivery threshold). */
  deliveryInside: number;
  deliveryOutside: number;
  freeDeliveryAbove?: number | null;
  tags: ("12.12" | "dM" | "COINS")[];
  coinSave?: number;
  tab: "foryou" | "voucher" | "fast" | "daily";
};

const PLACEHOLDERS = [
  "dual lens ip camera",
  "stainless steel blender",
  "smart watch",
  "wifi router",
];

const PRODUCTS: Product[] = [
  {
    id: 1,
    title: "Dual Lens Mini PTZ WiFi IP Camera 6MP (3MP+3MP)",
    price: 2462,
    oldPrice: 4476,
    discount: 45,
    rating: 4.8,
    reviews: 118,
    sold: "524 Sold",
    img: "https://media-cdn.bnn.in.th/359673/TP-Link-Tapo-C200-square_medium.jpg",
    aspect: "aspect-[4/5]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    coinSave: 3,
    tab: "foryou",
  },
  {
    id: 2,
    title: "Casual Comfort Leather Loafers for Men",
    price: 1725,
    oldPrice: 2537,
    discount: 32,
    rating: 4.6,
    reviews: 5,
    sold: "27 Sold",
    img: "https://img.joomcdn.net/573ea5ba06191802dad95f1029626a43d0c49dbc_original.jpeg",
    aspect: "aspect-square",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["dM"],
    tab: "foryou",
  },
  {
    id: 3,
    title: "Stainless Steel Electric Grinder & Blender 950W",
    price: 636,
    oldPrice: 1413,
    discount: 55,
    rating: 4.7,
    reviews: 269,
    sold: "1.7k Sold",
    img: "https://storage.liggohub.ru/products/f1f80937-e709-46a4-a26f-59e5773d9b07.webp",
    aspect: "aspect-[3/4]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    coinSave: 5,
    tab: "foryou",
  },
  {
    id: 4,
    title: "22Pcs/set Boho Women Gold Knuckle Rings Set",
    price: 178,
    oldPrice: 302,
    discount: 41,
    rating: 4.5,
    reviews: 49,
    sold: "394 Sold",
    img: "https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-square",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    tab: "foryou",
  },
  {
    id: 5,
    title: "14 Pcs Set Baby Girls Cute Rainbow Hair Clips",
    price: 99,
    oldPrice: 202,
    discount: 51,
    rating: 4.4,
    reviews: 133,
    sold: "991 Sold",
    img: "https://i5.walmartimages.com/seo/Hair-Clips-Baby-Hair-Pins-Barrettes-for-Girls-Hair-Accessories-for-Baby-Girl_dfd3eaaf-ff88-4332-a546-7da232a56892.ecb414d344a92c07b7ba4e83ccdb6749.png",
    aspect: "aspect-[4/5]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    tab: "voucher",
  },
  {
    id: 6,
    title: "Lee Cooper Comfortable Summer Sandals for Men",
    price: 662,
    oldPrice: 1068,
    discount: 38,
    rating: 4.7,
    reviews: 578,
    sold: "2.2k Sold",
    img: "https://images.unsplash.com/photo-1603487742131-4160ec999306?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-[3/4]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12", "dM"],
    tab: "fast",
  },
  {
    id: 7,
    title: "Silicone New Fashion Digital LED Sports Watch",
    price: 85,
    oldPrice: 218,
    discount: 61,
    rating: 4.5,
    reviews: 566,
    sold: "3.2k Sold",
    img: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-square",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: [],
    coinSave: 1,
    tab: "daily",
  },
  {
    id: 8,
    title: "EPSON 057 Original Ink Bottle Full Set (6 Colors)",
    price: 4132,
    oldPrice: 4861,
    discount: 15,
    rating: 4.9,
    reviews: 84,
    sold: "310 Sold",
    img: "https://m.media-amazon.com/images/I/711sgVwHjVL.SS700.jpg",
    aspect: "aspect-[4/5]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    tab: "voucher",
  },
  {
    id: 9,
    title: "Premium Sports Trouser for Men (Stretchable)",
    price: 300,
    oldPrice: 500,
    discount: 40,
    rating: 4.1,
    reviews: 152,
    sold: "818 Sold",
    img: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-[3/4]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    coinSave: 3,
    tab: "fast",
  },
  {
    id: 10,
    title: "Winter Velvet Fur Long Cardigan Jacket for Women",
    price: 299,
    oldPrice: 650,
    discount: 54,
    rating: 4.6,
    reviews: 92,
    sold: "412 Sold",
    img: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-[4/5]",
    badges: [],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["COINS"],
    tab: "foryou",
  },
  {
    id: 11,
    title: "Victor-1 Pair (2 Pieces) Cotton Ankle Socks",
    price: 35,
    oldPrice: 70,
    discount: 50,
    rating: 4.4,
    reviews: 879,
    sold: "8k Sold",
    img: "https://images.unsplash.com/photo-1586350977771-b3b0abd50c82?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-square",
    badges: [],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    tab: "daily",
  },
  {
    id: 12,
    title: "TWS Wireless Bluetooth 5.3 Earbuds with LED Display",
    price: 549,
    oldPrice: 1569,
    discount: 65,
    rating: 4.7,
    reviews: 1200,
    sold: "5.4k Sold",
    img: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=640&q=80",
    aspect: "aspect-[4/5]",
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
    tags: ["12.12"],
    tab: "voucher",
  },
];

const DAILY_DEALS = [
  { id: 12, price: 475, off: 27, img: "https://images.unsplash.com/photo-1522771930-78848d9293e8?auto=format&fit=crop&w=400&q=80" },
  { id: 13, price: 269, off: 36, img: "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=400&q=80" },
  { id: 14, price: 145, off: 66, img: "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=400&q=80" },
];

const FLASH_ITEMS = [
  { id: 10, price: 899, off: 59, img: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=400&q=80" },
  { id: 3, price: 636, off: 64, img: "https://storage.liggohub.ru/products/f1f80937-e709-46a4-a26f-59e5773d9b07.webp" },
  { id: 11, price: 749, off: 51, img: "https://images.unsplash.com/photo-1594213114663-d94db9b17125?auto=format&fit=crop&w=400&q=80" },
];

const RANKINGS = [
  { cat: "Sports", img: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=300&q=80" },
  { cat: "Fashion", img: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=300&q=80" },
  { cat: "Smartwatch Screen Prot", img: "https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=300&q=80" },
  { cat: "Home", img: "https://storage.liggohub.ru/products/f1f80937-e709-46a4-a26f-59e5773d9b07.webp" },
];

/* Quick-action strip (homepage Section C). Love Bazar branding
 * only (full-site check 2026-12-12): no Daraz names, no Coins
 * (removed 2026-12-08) — same slots/design, renamed labels. */
const QUICK_ACTIONS = [
  { icon: "🎁", label: "Mega Deals", sub: "Shop Now >" },
  { icon: "12.12", label: "12.12", sub: "Add To Cart Now" },
  { icon: "BEST", label: "Best Choice", sub: "Everyday Low Price" },
  { icon: "📱", label: "Official Mobile", sub: "Official Mobile" },
  { icon: "👕", label: "Fashion", sub: "Fashion Deals" },
  { icon: "💄", label: "Beauty", sub: "Beauty Deals" },
];

const TABS = [
  { key: "foryou", label: "🔥 For You" },
  { key: "voucher", label: "🎟️ Voucher Max" },
  { key: "fast", label: "🚚 Fast Delivery" },
  { key: "daily", label: "⚡ Daily Deals" },
] as const;

export type TabKey = (typeof TABS)[number]["key"];

function formatTaka(n: number) {
  return "৳" + n.toLocaleString("en-US");
}

export {
  PINK,
  ORANGE,
  GREEN,
  YELLOW,
  CREAM,
  COIN_TEXT,
  CANVAS,
  GOLD,
  PURPLE_DM,
  PLACEHOLDERS,
  PRODUCTS,
  DAILY_DEALS,
  FLASH_ITEMS,
  RANKINGS,
  QUICK_ACTIONS,
  TABS,
  formatTaka,
};
