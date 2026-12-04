import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import globals from "globals";

export default defineConfig(
  { ignores: ["dist", "coverage"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: globals.node },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/*.model", "**/*.model.js"],
              message: "Models privados só podem ser importados pelo respectivo repositório.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/**/*.repository.ts", "src/**/*.model.ts", "tests/**/*.ts"],
    rules: { "no-restricted-imports": "off" },
  },
);
