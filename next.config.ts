import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Security headers (incl. CSP with per-request nonce) live in src/middleware.ts.
};

export default nextConfig;
