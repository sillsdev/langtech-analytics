import type { NextConfig } from "next";
import { apiSecurityPolicy, fixedSecurityHeaders } from "./src/security/headers";

const config: NextConfig = {
  poweredByHeader: false,
  // Next.js would otherwise add its own text to our AGENTS.md when the development server starts.
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: () =>
    Promise.resolve([
      { source: "/:path*", headers: fixedSecurityHeaders },
      { source: "/v1/:path*", headers: [apiSecurityPolicy] },
    ]),
};

export default config;
