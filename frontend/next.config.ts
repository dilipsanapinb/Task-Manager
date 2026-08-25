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
};

export default nextConfig;
