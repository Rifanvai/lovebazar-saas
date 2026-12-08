/** @type {import('next').NextConfig} */
const nextConfig = {
  // Product / review images are vendor-supplied URLs, so allow any
  // remote image host. Tighten this list once image uploads are
  // standardised on Supabase Storage.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
