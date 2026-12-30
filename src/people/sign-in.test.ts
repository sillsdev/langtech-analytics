import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { testDatabase } from "@/database/testing";
import nextConfig from "../../next.config";
import { addPerson, giveRole, takeRole } from "./people";
import { requirePerson, signInAs, signOut } from "./sign-in";

const database = await testDatabase();
await addPerson(database, { by: "test", email: "ann@example.org", name: "Ann" });
await giveRole(database, {
  by: "test",
  email: "ann@example.org",
  role: { role: "approver" },
});

await addPerson(database, { by: "test", email: "sam@example.org", name: "Sam" });

const browser = vi.hoisted(() => new Map<string, string>());

// Next.js only offers these while it handles a request.
vi.mock("next/headers", () => ({
  cookies: () => ({
    get: (name: string) => (browser.has(name) ? { value: browser.get(name) } : undefined),
    set: (name: string, value: string) => browser.set(name, value),
    delete: (name: string) => browser.delete(name),
  }),
}));

const toSignIn = "NEXT_REDIRECT;replace;/sign-in";
const toNoAccess = "NEXT_REDIRECT;replace;/no-access";
const notFound = "NEXT_HTTP_ERROR_FALLBACK;404";

beforeEach(() => {
  browser.clear();
  vi.unstubAllEnvs();
});

describe("while developing", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
  });

  it("knows the person that was picked, with the roles they have now", async () => {
    await signInAs(database, "ann@example.org");

    expect(await requirePerson(database)).toEqual({
      email: "ann@example.org",
      name: "Ann",
      roles: [{ role: "approver" }],
    });
  });

  it("sends someone who isn't signed in to the sign-in page", async () => {
    await expect(requirePerson(database)).rejects.toMatchObject({
      digest: expect.stringContaining(toSignIn) as string,
    });
  });

  it("lets nobody in without a role, also when they just lost it", async () => {
    await signInAs(database, "sam@example.org");
    const refused = { digest: expect.stringContaining(toNoAccess) as string };
    await expect(requirePerson(database)).rejects.toMatchObject(refused);

    const change = { by: "test", email: "sam@example.org", role: { role: "approver" } } as const;
    await giveRole(database, change);
    expect(await requirePerson(database)).toMatchObject({ name: "Sam" });

    await takeRole(database, change);
    await expect(requirePerson(database)).rejects.toMatchObject(refused);
  });

  it("refuses someone who isn't in the database", async () => {
    await expect(signInAs(database, "bob@example.org")).rejects.toMatchObject({ digest: notFound });
    expect(browser.size).toBe(0);
  });

  it("forgets the person after signing out", async () => {
    await signInAs(database, "ann@example.org");
    await signOut();

    await expect(requirePerson(database)).rejects.toMatchObject({
      digest: expect.stringContaining(toSignIn) as string,
    });
  });
});

describe("everywhere else", () => {
  it("lets nobody pick a person", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await expect(signInAs(database, "ann@example.org")).rejects.toMatchObject({ digest: notFound });
    expect(browser.size).toBe(0);
  });

  it("can't be built with this switched on, which a build for debugging would do", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(() => nextConfig(PHASE_PRODUCTION_BUILD)).toThrow("sign in as anyone");
    expect(() => nextConfig(PHASE_DEVELOPMENT_SERVER)).not.toThrow();

    vi.stubEnv("NODE_ENV", "production");
    expect(() => nextConfig(PHASE_PRODUCTION_BUILD)).not.toThrow();
  });

  it("does not believe a cookie from a development server", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await signInAs(database, "ann@example.org");
    vi.stubEnv("NODE_ENV", "production");

    await expect(requirePerson(database)).rejects.toMatchObject({
      digest: expect.stringContaining(toSignIn) as string,
    });
  });
});
