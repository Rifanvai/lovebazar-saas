"use client";

import { useState } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  PINK,
  ORANGE,
  GREEN,
  YELLOW,
  CREAM,
  COIN_TEXT,
  CANVAS,
  GOLD,
  PURPLE_DM,
  PRODUCTS,
  formatTaka,
} from "@/lib/daraz-products";

export default function ProductDetailPage({ params }: { params: { id: string } }) {
  const product = PRODUCTS.find((p) => p.id === Number(params.id));
  const [qty, setQty] = useState(1);
  const [zone, setZone] = useState<"inside" | "outside">("inside");
  const [toast, setToast] = useState("");
  const [ordered, setOrdered] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");

  if (!product) return notFound();

  const deliveryCharge = zone === "inside" ? 60 : 120;
  const freeDelivery = product.price * qty >= 500 && zone === "inside";
  const total = product.price * qty + (freeDelivery ? 0 : deliveryCharge);
  const related = PRODUCTS.filter((p) => p.id !== product.id).slice(0, 4);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const placeOrder = () => {
    if (!name.trim()) return showToast("Please enter your full name.");
    if (!/^01[3-9]\d{8}$/.test(phone.trim())) return showToast("Please enter a valid Bangladesh mobile number.");
    if (!address.trim()) return showToast("Please enter your full delivery address.");
    setOrdered(true);
  };

  const highlights = [
    `100% original ${product.title.split(" ").slice(0, 3).join(" ")} — quality checked before dispatch.`,
    "Fast delivery across Bangladesh with cash on delivery.",
    "Easy 7-day return if the product has any defect.",
    "Best price guaranteed during the 12.12 Grand Year End Sale.",
  ];

  const specs: [string, string][] = [
    ["Brand", "Love Bazar Choice"],
    ["Model", `LB-${String(product.id).padStart(4, "0")}`],
    ["Discount", `-${product.discount}%`],
    ["Rating", `${product.rating} / 5 (${product.reviews} reviews)`],
    ["Sold", product.sold],
    ["Delivery Inside Dhaka", "৳60 · 24–48 hours"],
    ["Delivery Outside Dhaka", "৳120 · 48–72 hours"],
    ["Payment", "Cash on Delivery (COD)"],
    ["Return", "7-day easy return"],
    ["Warranty", "7-day replacement warranty"],
  ];

  const reviews = [
    { name: "Rahim U.", rating: 5, text: "Very good product, exactly as shown in the picture. Delivery was fast.", date: "2 days ago" },
    { name: "Fatema K.", rating: 4, text: "Quality is good for the price. Packing was nice.", date: "5 days ago" },
    { name: "Tanvir H.", rating: 5, text: "Ordered twice, both times satisfied. Highly recommended.", date: "1 week ago" },
  ];

  return (
    <div className="min-h-screen" style={{ backgroundColor: CANVAS }}>
      <div className="mx-auto min-h-screen max-w-[480px] bg-white pb-28 shadow-[0_0_40px_rgba(0,0,0,0.12)]">
        {/* Header */}
        <header className="sticky top-0 z-50 flex items-center gap-2 bg-white px-3 py-2 shadow-sm">
          <Link href="/" className="text-xl leading-none text-gray-700" aria-label="Back">
            ←
          </Link>
          <p className="min-w-0 flex-1 truncate text-[14px] font-bold text-gray-900">{product.title}</p>
          <Link href="/account" className="text-lg leading-none" aria-label="Cart">
            🛒
          </Link>
        </header>

        {/* Image */}
        <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={product.img} alt={product.title} className="h-full w-full object-cover" />
          <div className="absolute bottom-0 left-0 flex">
            {product.badges.includes("FREE DELIVERY") && (
              <span className="px-2 py-1 text-[11px] font-bold text-white" style={{ backgroundColor: GREEN }}>
                FREE DELIVERY
              </span>
            )}
            {product.badges.includes("VOUCHER MAX") && (
              <span className="border px-2 py-1 text-[11px] font-bold" style={{ backgroundColor: "#fff", color: PINK, borderColor: PINK }}>
                VOUCHER MAX
              </span>
            )}
          </div>
          <span className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[12px] font-bold text-white" style={{ backgroundColor: ORANGE }}>
            -{product.discount}%
          </span>
        </div>

        {/* Title + price */}
        <div className="bg-white p-3">
          <h1 className="text-[15px] font-bold leading-snug text-[#212121]">
            {product.tags.includes("12.12") && (
              <span className="mr-1 rounded px-1 text-[10px] font-extrabold text-black" style={{ backgroundColor: YELLOW }}>
                12.12
              </span>
            )}
            {product.tags.includes("dM") && (
              <span className="mr-1 rounded px-1 text-[10px] font-bold text-white" style={{ backgroundColor: PURPLE_DM }}>
                dM
              </span>
            )}
            {product.title}
          </h1>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="text-[22px] font-extrabold" style={{ color: ORANGE }}>
              {formatTaka(product.price)}
            </span>
            <span className="text-[13px] text-gray-400 line-through">{formatTaka(product.oldPrice)}</span>
            <span className="rounded px-1.5 py-0.5 text-[11px] font-extrabold text-[#111]" style={{ backgroundColor: YELLOW }}>
              -{product.discount}%
            </span>
          </p>
          <p className="mt-1 flex items-center text-[12px] text-[#757575]">
            <span style={{ color: GOLD }}>★</span>&nbsp;{product.rating} ({product.reviews} ratings)&nbsp;·&nbsp;{product.sold}
          </p>
          {product.coinSave !== undefined && (
            <span className="mt-2 inline-block rounded px-2 py-1 text-[11px]" style={{ backgroundColor: CREAM, color: COIN_TEXT }}>
              🪙 Coins save {formatTaka(product.coinSave)}
            </span>
          )}
        </div>

        {/* Voucher */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3" style={{ border: "1.5px solid #FF85A1" }}>
          <p className="text-[13px] font-bold">Collect Voucher — 5% OFF this product</p>
          <p className="mt-1 text-[11px] text-gray-500">Use code PROD5-{product.id} at checkout. Free delivery on orders over ৳500 inside Dhaka.</p>
          <button
            onClick={() => showToast("Voucher PROD5-" + product.id + " collected!")}
            className="mt-2 rounded-full px-4 py-1.5 text-[12px] font-bold text-white"
            style={{ background: `linear-gradient(90deg, ${ORANGE}, ${PINK})` }}
          >
            Collect Voucher
          </button>
        </section>

        {/* Delivery */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">Delivery Information</p>
          <div className="mt-2 space-y-1 text-[12px] text-gray-700">
            <p>🚚 Inside Dhaka — ৳60 · 24–48 hours {freeDelivery && <span className="font-bold" style={{ color: GREEN }}>(FREE over ৳500)</span>}</p>
            <p>🚚 Outside Dhaka — ৳120 · 48–72 hours</p>
            <p>💵 Cash on Delivery available</p>
            <p>↩️ 7-day easy return</p>
            <p>🛡️ Safe payment · Genuine product guarantee</p>
          </div>
        </section>

        {/* Description */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">Product Description</p>
          <p className="mt-2 text-[13px] leading-relaxed text-gray-700">
            {product.title} — premium quality at the best price in Bangladesh. Carefully checked before dispatch,
            packed safely, and delivered fast to your doorstep with cash on delivery. Order now during the 12.12
            Grand Year End Sale and save {product.discount}%!
          </p>
        </section>

        {/* Highlights */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">Highlights</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-gray-700">
            {highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </section>

        {/* Specifications */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">Specifications</p>
          <table className="mt-2 w-full text-[12px]">
            <tbody>
              {specs.map(([k, v]) => (
                <tr key={k} className="border-b border-gray-100">
                  <td className="py-1.5 pr-2 font-bold text-gray-500">{k}</td>
                  <td className="py-1.5 text-gray-800">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Reviews */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">Reviews ({product.reviews})</p>
          <div className="mt-2 space-y-3">
            {reviews.map((r) => (
              <div key={r.name} className="border-b border-gray-100 pb-2">
                <p className="flex items-center gap-2 text-[12px] font-bold">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gray-200 text-[11px]">{r.name[0]}</span>
                  {r.name}
                  <span style={{ color: GOLD }}>{"★".repeat(r.rating)}</span>
                  <span className="font-normal text-gray-400">{r.date}</span>
                </p>
                <p className="mt-1 text-[13px] text-gray-700">{r.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Order form */}
        <section id="order-form" className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">Order Now — Cash on Delivery</p>
          {ordered ? (
            <div className="mt-3 rounded-lg bg-green-50 p-4 text-center">
              <p className="text-[16px] font-bold" style={{ color: GREEN }}>
                ✅ Order Confirmed!
              </p>
              <p className="mt-1 text-[13px] text-gray-700">
                Thank you, {name}! Your order of {qty} × {product.title} (total {formatTaka(total)}) is confirmed.
                We will call {phone} to confirm delivery.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-3 flex items-center gap-3">
                <span className="text-[13px] font-bold">Quantity</span>
                <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-8 w-8 rounded-full border text-lg leading-none">
                  −
                </button>
                <span className="w-6 text-center text-[14px] font-bold">{qty}</span>
                <button onClick={() => setQty((q) => Math.min(10, q + 1))} className="h-8 w-8 rounded-full border text-lg leading-none">
                  +
                </button>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => setZone("inside")}
                  className={`flex-1 rounded-full border py-2 text-[12px] font-bold ${zone === "inside" ? "text-white" : "text-gray-600"}`}
                  style={zone === "inside" ? { backgroundColor: ORANGE, borderColor: ORANGE } : undefined}
                >
                  Inside Dhaka ৳60
                </button>
                <button
                  onClick={() => setZone("outside")}
                  className={`flex-1 rounded-full border py-2 text-[12px] font-bold ${zone === "outside" ? "text-white" : "text-gray-600"}`}
                  style={zone === "outside" ? { backgroundColor: ORANGE, borderColor: ORANGE } : undefined}
                >
                  Outside Dhaka ৳120
                </button>
              </div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className="mt-3 w-full rounded-lg border px-3 py-2 text-[13px] outline-none"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile Number (01XXXXXXXXX)"
                inputMode="tel"
                className="mt-2 w-full rounded-lg border px-3 py-2 text-[13px] outline-none"
              />
              <textarea
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Full Delivery Address"
                rows={2}
                className="mt-2 w-full rounded-lg border px-3 py-2 text-[13px] outline-none"
              />
              <div className="mt-3 space-y-1 border-t pt-3 text-[13px]">
                <p className="flex justify-between">
                  <span>Subtotal ({qty} × {formatTaka(product.price)})</span>
                  <span>{formatTaka(product.price * qty)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Delivery charge</span>
                  <span>{freeDelivery ? "FREE" : formatTaka(deliveryCharge)}</span>
                </p>
                <p className="flex justify-between text-[15px] font-extrabold">
                  <span>Grand Total</span>
                  <span style={{ color: ORANGE }}>{formatTaka(total)}</span>
                </p>
              </div>
              <button
                onClick={placeOrder}
                className="mt-3 w-full rounded-full py-2.5 text-[14px] font-bold text-white"
                style={{ backgroundColor: ORANGE }}
              >
                Confirm Order (COD)
              </button>
            </>
          )}
        </section>

        {/* Related products */}
        <section className="mx-3 my-2 rounded-[10px] bg-white p-3">
          <p className="text-[14px] font-bold">You May Also Like</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {related.map((r) => (
              <Link key={r.id} href={`/product/${r.id}`} className="overflow-hidden rounded-lg border border-gray-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.img} alt={r.title} className="aspect-square w-full object-cover" loading="lazy" />
                <div className="p-2">
                  <p className="line-clamp-2 text-[12px] leading-snug">{r.title}</p>
                  <p className="mt-1 text-[14px] font-bold" style={{ color: ORANGE }}>
                    {formatTaka(r.price)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Sticky bottom buy bar */}
        <div className="fixed bottom-0 left-1/2 z-50 flex w-[min(480px,100%)] -translate-x-1/2 gap-2 border-t border-gray-200 bg-white px-3 py-2">
          <button
            onClick={() => showToast(`Added to cart: ${product.title.slice(0, 28)}…`)}
            className="flex-1 rounded-full border py-2.5 text-[13px] font-bold"
            style={{ color: ORANGE, borderColor: ORANGE }}
          >
            Add to Cart
          </button>
          <a
            href="#order-form"
            className="flex flex-[2] items-center justify-center rounded-full py-2.5 text-[13px] font-bold text-white"
            style={{ backgroundColor: ORANGE }}
          >
            Buy Now — {formatTaka(product.price)}
          </a>
        </div>

        {toast && (
          <div className="fixed bottom-[120px] left-1/2 z-[80] w-[min(440px,calc(100%-32px))] -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2.5 text-center text-[12px] text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
