import type { NextConfig } from "next";

/** Domaines de GitHub Codespaces : l'app y est servie derrière un proxy. */
const CODESPACES = ["*.app.github.dev"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client"],
  allowedDevOrigins: CODESPACES,
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000", ...CODESPACES] },
  },
  // Les migrations sont appliquées au démarrage : leurs fichiers doivent être déployés.
  outputFileTracingIncludes: {
    "/": ["./drizzle/**/*"],
    "/**": ["./drizzle/**/*"],
  },
};

export default nextConfig;
