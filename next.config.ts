import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Server hanya untuk loopback (P1). Tidak ada gambar remote, tidak ada telemetry header.
  poweredByHeader: false,
  turbopack: { root: path.join(__dirname) },
};

export default nextConfig;
