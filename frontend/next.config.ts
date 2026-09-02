import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Allow the dev server to serve client chunks when accessed over the LAN —
  // Next.js 16 blocks non-localhost origins by default, which makes the app
  // hang on "Loading..." from other devices. Use subnet wildcards (each "*"
  // matches one address segment) so it keeps working when DHCP reassigns the
  // host's IP, instead of pinning a single address. Covers the common private
  // ranges (192.168.x.x home/office, 10.x.x.x corporate/VPN).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  turbopack: {
    root: path.join(__dirname),
  },
  // Proxy API calls (and, importantly, uploaded images at /api/uploads/:id)
  // through the frontend's own origin to the backend. This lets stored image
  // URLs be host-relative ("/api/uploads/:id") instead of baking in a
  // specific host:port at upload time — so a screenshot uploaded from
  // localhost still renders when the app is opened over the Wi-Fi/LAN IP, and
  // survives DHCP IP changes. The proxy runs server-side in the Next process,
  // which shares a host with the backend, so localhost is correct here.
  async rewrites() {
    const backend = process.env.BACKEND_ORIGIN ?? "http://localhost:5001";
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
