import type { NextConfig } from "next";
import { fixedSecurityHeaders } from "./src/security/headers";

const config: NextConfig = {
  poweredByHeader: false,
  headers: () => Promise.resolve([{ source: "/:path*", headers: fixedSecurityHeaders }]),
};

export default config;
