import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Content and uploads live in /data and are read at request time,
  // so edits made in the dashboard show up immediately.
  poweredByHeader: false,
};

export default nextConfig;
