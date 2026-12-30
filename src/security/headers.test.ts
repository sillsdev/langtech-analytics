import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./headers";

describe("contentSecurityPolicy", () => {
  it("allows only our own files, and scripts and styles with this request's nonce", () => {
    // The whole policy, so that no part of it can be loosened or lost unnoticed.
    expect(contentSecurityPolicy("abc", false).split("; ")).toEqual([
      "default-src 'none'",
      "script-src 'self' 'nonce-abc' 'strict-dynamic'",
      "style-src 'self' 'nonce-abc'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "manifest-src 'self'",
      "form-action 'self'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ]);
  });

  it("also allows eval and inline styles for the development server", () => {
    const policy = contentSecurityPolicy("abc", true);

    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
  });
});
