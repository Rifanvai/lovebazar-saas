import { BANNER_IMAGES } from "@/lib/banner-images";

/* Serves the embedded homepage promo banners (see lib/banner-images.ts).
 * /banners/1 .. /banners/3 -> WebP image, cached for a year. */
export function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const idx = Number(params.id) - 1;
  const data = BANNER_IMAGES[idx];
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(data, "base64"), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
