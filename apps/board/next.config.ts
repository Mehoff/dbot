import { join } from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Workspace packages ship TypeScript source, not built JS.
  transpilePackages: ["@hovorylka/shared", "@hovorylka/db"],
  // The Docker image runs the traced server; the trace has to reach the workspace root's node_modules.
  output: "standalone",
  outputFileTracingRoot: join(import.meta.dirname, "../.."),
};

export default nextConfig;
