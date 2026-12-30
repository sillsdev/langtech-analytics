import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const statusFor = (host: string) =>
  proxy(new NextRequest("http://localhost:3000/sign-in", { headers: { host } })).status;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the development server", () => {
  it.each(["localhost", "localhost:3000", "localhost:3001"])("answers to %s", (host) => {
    vi.stubEnv("NODE_ENV", "development");
    expect(statusFor(host)).toBe(200);
  });

  // Another website can let its own name lead to this computer, and then read what we answer.
  it.each(["example.org:3000", "localhost.example.org", "example.org/localhost", ""])(
    "refuses the name '%s'",
    (host) => {
      vi.stubEnv("NODE_ENV", "development");
      expect(statusFor(host)).toBe(403);
    },
  );
});

it("the built site answers to its own name", () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(statusFor("analytics.example.org")).toBe(200);
});
