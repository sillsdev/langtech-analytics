import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./headers";

const directive = (policy: string, name: string) =>
  policy.split("; ").find((part) => part.startsWith(`${name} `));

describe("contentSecurityPolicy", () => {
  it("allows only scripts with this request's nonce in production", () => {
    const scripts = directive(contentSecurityPolicy("abc", false), "script-src");

    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).not.toContain("unsafe");
  });

  it("allows only styles with this request's nonce in production", () => {
    const styles = directive(contentSecurityPolicy("abc", false), "style-src");

    expect(styles).toContain("'nonce-abc'");
    expect(styles).not.toContain("unsafe");
  });

  it("allows eval only for the development server", () => {
    expect(contentSecurityPolicy("abc", true)).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy("abc", false)).not.toContain("'unsafe-eval'");
  });
});
