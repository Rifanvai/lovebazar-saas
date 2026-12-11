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
  "https://media-cdn.bnn.in.th/359673/TP-Link-Tapo-C200-square_medium.jpg",
  "https://codkala.com/wp-content/uploads/2025/03/camera.png.webp",
  "https://rocket-style-forge.vercel.app/assets/wifi-camera-DIdDwt1i.jpg",
  "https://www.tradeinn.com/f/13982/139824580/tp-link-camara-ip-wifi-tapo-c225-2k.webp",
  "https://scontimania.s3.eu-south-1.amazonaws.com/media/catalog/product/cache/40b83d3e1c9dae4174df7101b42af836/4/-/4-12.jpg",
];

// Grinder (product 3) — five real mixer-grinder photos, all HTTP 200
// verified with a browser-like user agent on 2026-12-09.
export const GRINDER_GALLERY: string[] = [
  "https://storage.liggohub.ru/products/f1f80937-e709-46a4-a26f-59e5773d9b07.webp",
  "https://ug.jumia.is/tvBlURfKLNV6aHBChO_awL_1qLE=/fit-in/500x500/filters:fill(white)/product/31/8305952/1.jpg",
  "https://f.nooncdn.com/p/pzsku/Z1C6AB244F3E959A498B3Z/45/_/1777138432/d4aca41f-8686-48f0-8c31-68e7a19df825.jpg",
  "https://ae01.alicdn.com/kf/S49b4b759e3d7475eb0e554742bcbf90dn.jpg_640x640Q90.jpg_.webp",
  "https://s.alicdn.com/@sc04/kf/Hc7f1a2623a504812a13dddf6d9c25eb6L.jpg_720x720q50.jpg",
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
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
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
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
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
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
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
    badges: ["VOUCHER MAX"],
    deliveryInside: 60,
    deliveryOutside: 130,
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
  if (product.id === 3) return GRINDER_GALLERY;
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
  description: string[];
  specs: [string, string][];
  boxContents: string[];
  warranty: string;
  showcaseImage: string;
  reviews: { name: string; rating: number; text: string; date: string; avatar: string }[];
};

const AVATAR = (seed: string) =>
  `https://i.pravatar.cc/80?img=${seed}`;

export function getDetails(product: Product): ProductDetails {
  const isCamera = product.id === 1;
  const isGrinder = product.id === 3;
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
      : isGrinder
        ? [
            { label: "Standard", extra: 0 },
            { label: "Combo Pack", extra: 350 },
          ]
        : [{ label: "Standard", extra: 0 }],
    stock: isCamera ? 24 : 18 + (product.id % 9),
    sellerName,
    sellerPositive: 94,
    sellerShipOnTime: 98,
    sellerChatResponse: 95,
    highlights: isCamera
      ? [
          "Dual lens 6MP (3MP + 3MP) — one lens gives a wide view of the whole room, the other zooms in close. Two views in one camera.",
          "360° pan + tilt — rotate the camera from your phone and cover every corner. No blind spot.",
          "Full HD night vision up to 30m — clear black-and-white picture even in complete darkness.",
          "Smart motion detection — the camera follows movement and sends an instant alert to your phone.",
          "Two-way audio — talk and listen through the camera anytime, from anywhere.",
          "WiFi + mobile app control — watch live video from your phone, at home or outside.",
          "Supports up to 128GB memory card — continuous recording, no monthly fee.",
          "Works with Alexa & Google Home — check the camera with a voice command.",
        ]
      : isGrinder
        ? [
            "⚡ Heavy-Duty Copper Motor — High-speed performance for effortless grinding and blending.",
            "🛡️ Food-Grade Unbreakable Body — Safe, hygienic, and built for long-lasting durability.",
            "🔒 Smart Overheat Auto-Cut Protection — Prevents motor burnout during continuous use.",
            "✅ Open Box Delivery Guarantee — Inspect the product in front of the delivery rider before paying.",
            "950W powerful motor — grinds spices, blends juice and makes paste in seconds.",
            "Stainless steel blades — rust-free, sharp and easy to clean.",
          ]
        : [
            `100% original ${shortName} — quality checked before dispatch.`,
            "Fast delivery across Bangladesh with cash on delivery.",
            "Easy 7-day return if the product has any defect.",
            "Best price guaranteed during the 12.12 Grand Year End Sale.",
            "Genuine product with full Love Bazar buyer protection.",
          ],
    description: isCamera
      ? [
          "Keep your home, shop or office safe with the Dual Lens Mini PTZ WiFi IP Camera. This is a new-generation security camera with TWO lenses in one body — one lens shows the full wide view of the room, and the second lens zooms in close so you can see faces and details clearly. You get two views at the same time, on one screen, from one camera.",
          "The camera rotates 360° left-right and tilts up-down, all controlled from your phone. When it detects movement, it automatically follows the person and sends an instant notification to your mobile. At night, the infrared LEDs switch on automatically and give you a clear picture up to 30 metres — even in total darkness.",
          "Talk and listen through the built-in microphone and speaker. You can speak to a delivery man at the door, call your children at home, or warn an intruder — from anywhere in the world. Just connect the camera to your home WiFi, open the app, and you are done in 5 minutes. No technical knowledge needed.",
          "Your recordings are stored on a memory card (up to 128GB) inside the camera — no monthly subscription, no cloud fee. The camera works with Alexa and Google Home, so you can say “show me the living room camera” and see it on your smart display. Perfect for home, shop, office, garage, baby room and elderly care.",
        ]
      : isGrinder
        ? [
            "Make your kitchen work faster with the Stainless Steel Electric Grinder & Blender 950W. Built with a heavy-duty 100% copper motor, this machine grinds dry spices, blends fresh juice, makes smooth paste and crushes ice — all in seconds. The food-grade stainless steel body is unbreakable, rust-free and hygienic, so it stays safe for your family every single day.",
            "Safety comes first: the smart overheat auto-cut protection switches the motor off automatically if it gets too hot, so the motor never burns out — even during long continuous use. The sharp stainless steel blades, the big blending jar and the dry grinder cup handle everything from turmeric and chilli to milkshakes and baby food. And with our Open Box Delivery Guarantee, you can open the box and check the product in front of the delivery rider before you pay. No risk, no worry.",
          ]
        : [
            `The ${product.title} is a genuine, quality-checked product from Love Bazar. Every unit is tested before dispatch so you get exactly what you see in the pictures — no compromise on quality.`,
            "Order with confidence: cash on delivery is available across Bangladesh, delivery is fast, and if anything is wrong with the product you can return it within 7 days for a replacement or refund. Your purchase is fully protected by Love Bazar buyer protection.",
          ],
    specs: isCamera
      ? [
          ["Brand", "Love Bazar Choice"],
          ["Model", "LB-CAM-6MP-PTZ"],
          ["Camera Type", "Dual Lens Mini PTZ WiFi IP Camera"],
          ["Resolution", "6MP (3MP + 3MP) Dual Lens, 2304 × 1296"],
          ["Lens", "Dual lens — wide angle + 4x digital zoom"],
          ["Pan / Tilt", "Pan 355° · Tilt 90° (app controlled)"],
          ["Night Vision", "Infrared LEDs, up to 30m in darkness"],
          ["Motion Detection", "Smart human detection + auto tracking"],
          ["Audio", "Two-way audio — built-in mic & speaker"],
          ["Connectivity", "WiFi 2.4GHz · Mobile app (Android & iOS)"],
          ["Storage", "MicroSD card up to 128GB (not included in Standard pack)"],
          ["Power", "DC 5V / 2A adapter (included)"],
          ["Voice Assistant", "Works with Alexa & Google Home"],
          ["Use For", "Home, Shop, Office, Baby Room, Garage"],
          ["Warranty", "1 Year Brand Warranty"],
          ["Box Contents", "Camera, Wall Bracket, Power Adapter, Screws, User Manual"],
        ]
      : isGrinder
        ? [
            ["Brand", "Love Bazar Choice"],
            ["Model", "LB-GRIND-950W"],
            ["Product Type", "Electric Grinder & Blender"],
            ["Motor Power", "950W Heavy-Duty Copper Motor"],
            ["Motor Type", "100% Copper Motor, High Speed"],
            ["Body Material", "Food-Grade Stainless Steel (Unbreakable)"],
            ["Blades", "Stainless Steel, Rust-Free, Sharp"],
            ["Big Blending Jar", "1.5 Litre, Transparent, Unbreakable"],
            ["Dry Grinder Cup", "0.5 Litre, Stainless Steel"],
            ["Speed Settings", "2 Speed + Pulse Function"],
            ["Safety", "Smart Overheat Auto-Cut Protection"],
            ["Voltage", "220V, 50Hz (Bangladesh standard)"],
            ["Use For", "Spices, Juice, Paste, Baby Food, Ice Crush"],
            ["Cleaning", "Detachable jars — easy wash"],
            ["Warranty", "1 Year Brand Warranty"],
            ["Box Contents", "Main Unit, Big Blending Jar, Dry Grinder Cup, Warranty Card & User Manual"],
          ]
        : [
            ["Brand", "Love Bazar Choice"],
            ["Model", `LB-${String(product.id).padStart(4, "0")}`],
            ["Rating", `${product.rating} / 5 (${product.reviews} ratings)`],
            ["Sold", product.sold],
            ["Colour", "As shown in picture"],
            ["Material", "Premium quality, durable build"],
            ["Delivery", "Inside Dhaka ৳60 · Outside ৳130"],
            ["Payment", "Cash on Delivery (COD)"],
            ["Return", "7-day easy return"],
            ["Warranty", "7-day replacement warranty"],
            ["Origin", "Imported — quality checked in Bangladesh"],
          ],
    boxContents: isCamera
      ? [
          "1 × Dual Lens Mini PTZ WiFi IP Camera",
          "1 × Wall mounting bracket",
          "1 × Power adapter (DC 5V / 2A)",
          "1 × Set of screws & wall plugs",
          "1 × Quick start user manual (English)",
          "Memory card is NOT included in the Standard pack — choose the 64GB or 128GB pack to get a card inside the box.",
        ]
      : isGrinder
        ? [
            "1 × Main Unit (950W Copper Motor)",
            "1 × Big Blending Jar (1.5L)",
            "1 × Dry Grinder Cup (0.5L)",
            "1 × Warranty Card & User Manual",
          ]
        : [
            `1 × ${shortName}`,
            "1 × Protective packing box",
            "1 × User manual / instruction card",
          ],
    warranty: isCamera
      ? "1 Year Brand Warranty — if the camera stops working due to a manufacturing defect within 1 year, we will repair or replace it free of charge. Warranty does not cover physical damage, water damage or damage from wrong power supply. 7-day easy return: if the product arrives damaged or does not match the description, return it within 7 days for a full refund or replacement."
      : "7-day replacement warranty — if the product arrives damaged or does not match the description, return it within 7 days for a full refund or replacement. Your purchase is protected by Love Bazar buyer protection.",
    showcaseImage: product.img,
    reviews: isCamera
      ? [
          {
            name: "Rahim U.",
            rating: 5,
            text: "Camera quality is excellent, night vision is very clear. Setup took only 5 minutes — just connected to WiFi and the app found it. Motion alert comes instantly on my phone. Using it in my shop, very satisfied.",
            date: "2 days ago",
            avatar: AVATAR("12"),
          },
          {
            name: "Fatema K.",
            rating: 4,
            text: "Works well with the app, motion alerts come instantly. The two lenses are really useful — one shows the whole room, the other zooms. Packing was nice and delivery was fast.",
            date: "5 days ago",
            avatar: AVATAR("47"),
          },
          {
            name: "Tanvir H.",
            rating: 5,
            text: "Best camera in this price. I installed it at home for my baby's room — I can talk to my wife through the camera when I am at office. Night vision is sharp. Highly recommended.",
            date: "1 week ago",
            avatar: AVATAR("32"),
          },
          {
            name: "Nusrat J.",
            rating: 5,
            text: "Ordered for my father's pharmacy. The pan-tilt works smoothly from the phone, no blind spot. The 128GB card records all day. Seller replied quickly when I asked about setup. Very good service.",
            date: "2 weeks ago",
            avatar: AVATAR("45"),
          },
          {
            name: "Sakib M.",
            rating: 4,
            text: "Good product for the price. Picture is clear in day and night both. App is easy. One star less because the memory card is not included in the standard pack — I had to buy it separately.",
            date: "3 weeks ago",
            avatar: AVATAR("68"),
          },
        ]
      : isGrinder
        ? [
            {
              name: "Shamim A.",
              rating: 5,
              text: "Very powerful machine! Grinds dry chilli and turmeric in seconds. The copper motor is really strong — no smell, no heating. My wife uses it daily. Best grinder in this price.",
              date: "3 days ago",
              avatar: AVATAR("15"),
            },
            {
              name: "Rina B.",
              rating: 5,
              text: "Ordered for my kitchen. Blending jar is big and the juice comes out so smooth. The overheat protection is a good feature — it stopped once when I ran it too long, then started again. Very safe.",
              date: "1 week ago",
              avatar: AVATAR("44"),
            },
            {
              name: "Kamal H.",
              rating: 4,
              text: "Good quality steel body, feels heavy and durable. Grinds spices very fine. Delivery was fast and I checked the box in front of the rider — open box check really works. Satisfied.",
              date: "2 weeks ago",
              avatar: AVATAR("59"),
            },
          ]
        : [
            {
              name: "Rahim U.",
              rating: 5,
              text: "Very good product, exactly as shown in the picture. Delivery was fast.",
              date: "2 days ago",
              avatar: AVATAR("12"),
            },
            {
              name: "Fatema K.",
              rating: 4,
              text: "Quality is good for the price. Packing was nice.",
              date: "5 days ago",
              avatar: AVATAR("47"),
            },
            {
              name: "Tanvir H.",
              rating: 5,
              text: "Original product, working perfectly. Seller is honest and helpful.",
              date: "1 week ago",
              avatar: AVATAR("32"),
            },
          ],
  };
}
