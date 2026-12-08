import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
  serverExternalPackages: [
    "@agent-custody/receipts",
    "@cedar-policy/cedar-wasm",
    "@open-policy-agent/opa-wasm",
    "@modelcontextprotocol/sdk",
  ],
};

export default nextConfig;
