import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next 16 blocks its /_next/* dev assets — including client-component
  // chunks, so nothing hydrates — for origins it considers cross-origin. To
  // test the dev server from another machine (a LAN or Tailscale address),
  // list those hosts in DEV_ALLOWED_ORIGINS, comma-separated, in your own
  // .env.local. Dev-only; ignored in production builds.
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export default nextConfig;
