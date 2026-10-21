import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Workspace packages ship TypeScript source, not built JS.
  transpilePackages: ["@hovorylka/shared", "@hovorylka/db"],
};

export default nextConfig;
