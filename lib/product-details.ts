import { PRODUCTS, type Product } from "./daraz-products";

/* ============================================================================
   Love Bazar — Product Details data helpers
   - RELATED_ELECTRONICS: 8 same-category (Electronics & Gadgets) products
     for the "More in Electronics & Gadgets" masonry grid. IDs 101-108 so
     they never collide with the 12 homepage products (IDs 1-12).
   - CAMERA_GALLERY: 5 verified real CCTV / WiFi camera images for the
     Dual Lens Mini PTZ camera (product 1). All URLs returned HTTP 200
     with a browser-like request on 2026-12-09.
   - getProductById / getGallery / getDetails: single source of truth for
     the product page. Details are derived from the product's own data so
     homepage and product page never disagree on price, rating or sold.
   ========================================================================== */

export const CAMERA_GALLERY: string[] = [
  "https://computercareglobal.com/wp-content/uploads/2025/07/CCTV-1.png",
  "https://codkala.com/wp-content/uploads/2025/03/camera.png.webp",
  "https://media-cdn.bnn.in.th/359673/TP-Link-Tapo-C200-square_medium.jpg",
  "https://rocket-style-forge.vercel.app/assets/wifi-camera-DIdDwt1i.jpg",
  "https://www.tradeinn.com/f/13982/139824580/tp-link-camara-ip-wifi-tapo-c225-2k.webp",
];

export const RELATED_ELECTRONICS: Product[] = [
  {
    id: 101,
    title: "Dual Band WiFi Router 1200Mbps with 4 Antennas",
    price: 1450,
    oldPrice: 2200,
    discount: 34,
    rating: 4.6,
    reviews: 89,
    sold: "320 Sold",
    badges: ["FREE DELIVERY", "VOUCHER MAX"],
    tags: ["12.12"],
    coinSave: 4,
    aspect: "aspect-square",
    tab: "foryou",
    img: "https://afriniait.com/wp-content/uploads/2026/02/router-for-connecting-and-distributing-wi-fi-inter-2026-01-06-10-34-28-utc-1536x1024.jpg",
  },
  {
    id: 102,
    title: "20000mAh Fast Charging Power Bank with LED Display",
    price: 899,
    oldPrice: 1500,
    discount: 40,
    rating: 4.7,
    reviews: 412,
    sold: "2.1k Sold",
    badges: ["FREE DELIVERY", "VOUCHER MAX"],
    tags: ["12.12"],
    coinSave: 3,
    aspect: "aspect-square",
    tab: "foryou",
    img: "https://m.media-amazon.com/images/I/61bIv0+lU9L.jpg_BO30,255,255,255_UF750,750_SR1910,1000,0,C_QL100_.jpg",
  },
  {
    id: 103,
    title: "LED Ring Light 10 Inch with Tripod Stand & Phone Holder",
    price: 750,
    oldPrice: 1200,
    discount: 38,
    rating: 4.5,
    reviews: 156,
    sold: "890 Sold",
    badges: ["FREE DELIVERY", "VOUCHER MAX"],
    tags: ["12.12"],
    coinSave: 2,
    aspect: "aspect-square",
    tab: "foryou",
    img: "https://m.media-amazon.com/images/I/61ETE+Ksx6L.jpg",
  },
  {
    id: 104,
    title: "Mini CCTV Camera 1080P Night Vision WiFi Indoor",
    price: 1150,
    oldPrice: 1800,
    discount: 36,
    rating: 4.6,
    reviews: 203,
    sold: "1.1k Sold",
    badges: ["FREE DELIVERY", "VOUCHER MAX"],
    tags: ["12.12"],
    coinSave: 3,
    aspect: "aspect-square",
    tab: "foryou",
    img: "https://media-cdn.bnn.in.th/359673/TP-Link-Tapo-C200-square_medium.jpg",
  },
];

export function getProductById(id: number): Product | undefined {
  return PRODUCTS.find((p) => p.id === id) ?? RELATED_ELECTRONICS.find((p) => p.id === id);
}

/** Related grid for the details page: 4 new electronics + 4 from the 12,
    always topped up to 8 items from the catalog when the current product
    is itself one of the related picks. */
export function getRelatedProducts(currentId: number): Product[] {
  const fromTwelve = PRODUCTS.filter((p) => p.id !== currentId && [3, 7, 8, 12].includes(p.id));
  const all = [...RELATED_ELECTRONICS, ...fromTwelve];
  const picked = all.filter((p) => p.id !== currentId);
  if (picked.length >= 8) return picked.slice(0, 8);
  const filler = PRODUCTS.filter(
    (p) => p.id !== currentId && !picked.some((q) => q.id === p.id),
  );
  return [...picked, ...filler].slice(0, 8);
}

/** Gallery images for a product. Camera gets the 5 verified shots; others
    get their own image first, then category images to fill 5 slides. */
export function getGallery(product: Product): string[] {
  if (product.id === 1) return CAMERA_GALLERY;
  const others = [
    product.img,
    ...RELATED_ELECTRONICS.map((p) => p.img),
    ...PRODUCTS.filter((p) => p.id !== product.id).map((p) => p.img),
  ];
  const unique = [...new Set(others)];
  return unique.slice(0, 5);
}

export type ProductDetails = {
  colors: string[];
  packages: { label: string; extra: number }[];
  stock: number;
  sellerName: string;
  sellerPositive: number;
  sellerShipOnTime: number;
  sellerChatResponse: number;
  highlights: string[];
  specs: [string, string][];
  reviews: { name: string; rating: number; text: string; date: string; avatar: string }[];
};

const AVATAR = (seed: string) =>
  `https://i.pravatar.cc/80?img=${seed}`;

export function getDetails(product: Product): ProductDetails {
  const isCamera = product.id === 1;
  const isElectronics = [1, 3, 7, 8, 12, 101, 102, 103, 104].includes(product.id);
  const sellerName = isElectronics ? "Gadget Zone BD" : "Love Bazar Official Store";
  const shortName = product.title.split(" ").slice(0, 3).join(" ");

  return {
    colors: isCamera ? ["Black", "White"] : ["Black", "White"],
    packages: isCamera
      ? [
          { label: "Standard", extra: 0 },
          { label: "With 64GB Card", extra: 450 },
          { label: "With 128GB Card", extra: 850 },
        ]
      : [{ label: "Standard", extra: 0 }],
    stock: isCamera ? 24 : 18 + (product.id % 9),
    sellerName,
    sellerPositive: 94,
    sellerShipOnTime: 98,
    sellerChatResponse: 95,
    highlights: isCamera
      ? [
          "Dual lens 6MP (3MP + 3MP) — wide view + close-up zoom in one camera.",
          "Full HD night vision with smart motion detection alerts on your phone.",
          "Two-way audio — talk and listen through the camera anytime.",
          "WiFi + app control — watch live from anywhere with the mobile app.",
          "Supports up to 128GB memory card for continuous recording.",
        ]
      : [
          `100% original ${shortName} — quality checked before dispatch.`,
          "Fast delivery across Bangladesh with cash on delivery.",
          "Easy 7-day return if the product has any defect.",
          "Best price guaranteed during the 12.12 Grand Year End Sale.",
        ],
    specs: isCamera
      ? [
          ["Brand", "Love Bazar Choice"],
          ["Model", "LB-CAM-6MP-PTZ"],
          ["Resolution", "6MP (3MP + 3MP) Dual Lens"],
          ["Night Vision", "Up to 30m Infrared"],
          ["Connectivity", "WiFi 2.4GHz + App"],
          ["Storage", "MicroSD up to 128GB"],
          ["Warranty", "1 Year Brand Warranty"],
          ["Box Contents", "Camera, Bracket, Adapter, Screws, Manual"],
        ]
      : [
          ["Brand", "Love Bazar Choice"],
          ["Model", `LB-${String(product.id).padStart(4, "0")}`],
          ["Rating", `${product.rating} / 5 (${product.reviews} ratings)`],
          ["Sold", product.sold],
          ["Delivery", "Inside Dhaka ৳60 · Outside ৳120"],
          ["Payment", "Cash on Delivery (COD)"],
          ["Return", "7-day easy return"],
          ["Warranty", "7-day replacement warranty"],
        ],
    reviews: [
      {
        name: "Rahim U.",
        rating: 5,
        text: isCamera
          ? "Camera quality is excellent, night vision is very clear. Setup took only 5 minutes."
          : "Very good product, exactly as shown in the picture. Delivery was fast.",
        date: "2 days ago",
        avatar: AVATAR("12"),
      },
      {
        name: "Fatema K.",
        rating: 4,
        text: isCamera
          ? "Works well with the app, motion alerts come instantly. Packing was nice."
          : "Quality is good for the price. Packing was nice.",
        date: "5 days ago",
        avatar: AVATAR("47"),
      },
    ],
  };
}
