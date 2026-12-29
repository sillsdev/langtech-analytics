import next from "eslint-config-next/core-web-vitals";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  ...next,
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      // Input that ends up in the text of a query could change what the query does.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression:matches([callee.property.name='query'], [callee.property.value='query']):not([arguments.0.type='Literal'], [arguments.0.type='TemplateLiteral'][arguments.0.expressions.length=0])",
          message: "Write the query as fixed text with $1, and pass the values apart from it.",
        },
      ],
    },
  },
]);
