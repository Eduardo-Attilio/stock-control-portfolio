import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { isIPv4 } from "node:net";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { localPatterns: [], remotePatterns: [] },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }];
  },
  experimental: {
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
};

export default function config(phase: string): NextConfig {
  const lanHost = process.env.LAN_DEV_HOST;
  if (phase !== PHASE_DEVELOPMENT_SERVER || !lanHost) return nextConfig;
  if (!isIPv4(lanHost)) throw new Error("LAN_DEV_HOST must be a single IPv4 address without a port.");
  return { ...nextConfig, allowedDevOrigins: [lanHost] };
}
