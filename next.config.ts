import path from "node:path";
import type { NextConfig } from "next";

import pkg from "./package.json";

const nextConfig: NextConfig = {
  // Server hanya untuk loopback (P1). Tidak ada gambar remote, tidak ada telemetry header.
  poweredByHeader: false,
  // Versi harness untuk ditampilkan di panel (header). Sumbernya package.json.
  env: { NEXT_PUBLIC_HARNESS_VERSION: pkg.version },
  turbopack: { root: path.join(__dirname) },
};

export default nextConfig;
