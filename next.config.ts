import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // A resident's video may be 40 MB (lib/world/media.ts). Without this, Next keeps only the first 10 MB of anything sent
  // through the sign-in check, and the video arrives cut off.
  experimental: { proxyClientMaxBodySize: "41mb" },
  async redirects() {
    return [{ source: "/", destination: "/world", permanent: false }];
  },
  // The team's deploy is not for search engines: every page, the demo included, stays out of their results.
  // No other site may show World inside its own page, so nobody can trick a tap on World's buttons.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
