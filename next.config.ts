import type { NextConfig } from "next";
import { API_CSP, COMMON_HEADERS } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  async headers() {
    // A CSP das paginas tem nonce e sai do `src/proxy.ts`.
    return [
      { source: "/:path*", headers: COMMON_HEADERS },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
      { source: "/.well-known/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
    ];
  },
  turbopack: {
    resolveAlias: {
      // O validador padrao do SDK gera codigo em tempo de execucao, o que o Workers proibe.
      "@modelcontextprotocol/server/_shims":
        "./node_modules/@modelcontextprotocol/server/dist/shimsWorkerd.mjs",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
