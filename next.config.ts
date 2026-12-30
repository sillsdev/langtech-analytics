import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { apiSecurityPolicy, fixedSecurityHeaders } from "./src/security/headers";

export default function config(phase: string): NextConfig {
  // Such as `next build --debug-prerender`. See maySignInAsAnyone.
  if (phase === PHASE_PRODUCTION_BUILD && process.env.NODE_ENV === "development") {
    throw new Error("A development build would let everyone sign in as anyone.");
  }
  return {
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
}
