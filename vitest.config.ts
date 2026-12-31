import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["{src,scripts}/**/*.test.ts"] } },
      // These tests start the built site, so run `pnpm build` first.
      { extends: true, test: { name: "site", include: ["tests/**/*.test.ts"] } },
    ],
  },
});
