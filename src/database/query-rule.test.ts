import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, it } from "vitest";

// Only linting stops a query that holds input in its text, so this checks that it does.

// Without the rules that need types: loading all types can take longer than a test may.
const eslint = new ESLint({ overrideConfig: tseslint.configs.disableTypeChecked });
// The first run loads all rules, which takes seconds. Here, that doesn't count as time of a test.
await eslint.lintText("", { filePath: "src/database/database.ts" });

async function refused(call: string): Promise<boolean> {
  const code = `import type { Pool } from "pg";
export const run = (pool: Pool, input: string) => ${call};
`;
  const [result] = await eslint.lintText(code, { filePath: "src/database/database.ts" });
  return result?.messages.some(({ ruleId }) => ruleId === "no-restricted-syntax") ?? false;
}

it.each([
  "pool.query(`select ${input}`)",
  'pool.query("select " + input)',
  "pool.query(input)",
  "pool.query({ text: input })",
  'pool["query"](`select ${input}`)',
])("linting refuses %s", async (call) => {
  expect(await refused(call)).toBe(true);
});

it.each(['pool.query("select $1", [input])', "pool.query(`select $1`, [input])"])(
  "linting accepts %s",
  async (call) => {
    expect(await refused(call)).toBe(false);
  },
);
