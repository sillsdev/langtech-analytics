import { spawn, type ChildProcess } from "node:child_process";
import { request } from "node:http";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fixedSecurityHeaders } from "@/security/headers";

let site: ChildProcess;
let address: string;

beforeAll(async () => {
  const port = await freePort();
  address = `http://127.0.0.1:${String(port)}`;
  site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    stdio: "inherit",
    // No test here gets as far as the database, so there is none at this address. NODE_ENV is wrong on
    // purpose: signing in as anyone must stay impossible.
    env: { ...process.env, NODE_ENV: "development", DATABASE_URL: "postgres://localhost:1/none" },
  });
  await vi.waitFor(() => fetch(address), { timeout: 30_000, interval: 200 });
}, 35_000);

afterAll(() => {
  site.kill();
});

describe("the built site", () => {
  it.each(["/", "/sign-in", "/no-access", "/no-such-page"])(
    "sends every security header for %s",
    async (path) => {
      const response = await fetch(address + path, { redirect: "manual" });

      for (const { key, value } of fixedSecurityHeaders) {
        expect(response.headers.get(key), key).toBe(value);
      }
      expect(response.headers.has("X-Powered-By")).toBe(false);
    },
  );

  it("gives every script in the page the nonce from the policy", async () => {
    const response = await fetch(address);
    const nonce = nonceOf(response);
    const scripts = (await response.text()).match(/<script\b[^>]*>/gi) ?? [];

    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`);
  });

  it("uses a new nonce for every request", async () => {
    const [first, second] = await Promise.all([fetch(address), fetch(address)]);

    expect(nonceOf(first)).not.toBe(nonceOf(second));
  });

  it.each(["/", "/dashboard/maple", "/products/maple"])(
    "does not let %s be stored",
    async (path) => {
      const response = await fetch(address + path, { redirect: "manual" });

      expect(response.headers.get("Cache-Control")).toContain("no-store");
    },
  );
});

describe("signing in to the built site", () => {
  it.each([{}, { Cookie: "development-person=ann@example.org" }])(
    "is needed for the start page, with %j too",
    async (headers) => {
      const response = await fetch(address, { headers, redirect: "manual" });

      expect(response.status).toBe(307);
      expect(response.headers.get("Location")).toBe("/sign-in");
    },
  );

  it.each([
    "/review/FY27Q1",
    "/review/FY27Q1/maple",
    "/dashboard",
    "/dashboard/maple",
    "/metric-definitions",
    "/metric-definitions/11",
    "/products",
    "/products/maple",
  ])("is needed for %s", async (path) => {
    const response = await fetch(`${address}${path}`, { redirect: "manual" });

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/sign-in");
  });

  it("does not offer a choice of people", async () => {
    const page = await (await fetch(`${address}/sign-in`)).text();

    expect(page).toContain("Nobody can sign in yet");
    expect(page).not.toContain("<button");
  });
});

describe("the API in the built site", () => {
  const path = "/v1/products/maple/figures/month/2026-10";

  it.each(["GET", "PUT", "PATCH"])("refuses a %s request without a token", async (method) => {
    const response = await fetch(address + path, { method });

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("refuses a sender without a token before the body has arrived", async () => {
    const status = await new Promise((resolve, reject) => {
      const sending = request(address + path, {
        method: "PUT",
        headers: { "Content-Length": 9_000_000 },
      });
      sending.on("response", (response) => {
        resolve(response.statusCode);
        sending.destroy();
      });
      sending.on("error", reject);
      sending.write("{");
    });

    expect(status).toBe(401);
  });

  it("allows a browser to load nothing for an answer of the API", async () => {
    const policy = (await fetch(address + path)).headers.get("Content-Security-Policy");

    expect(policy).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it.each(["POST", "DELETE"])("has no %s request", async (method) => {
    expect((await fetch(address + path, { method })).status).toBe(405);
  });
});

function nonceOf(response: Response): string {
  const nonce = /'nonce-([^']+)'/.exec(response.headers.get("Content-Security-Policy") ?? "")?.[1];
  if (!nonce) throw new Error("The response has no content security policy with a nonce.");
  return nonce;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const found = server.address();
      server.close(() => {
        if (found && typeof found === "object") resolve(found.port);
        else reject(new Error("No free port found."));
      });
    });
  });
}
