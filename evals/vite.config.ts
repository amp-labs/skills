import { readFileSync } from "node:fs";
import { defineConfig } from "vite-plus";

const scenarioWorkspaces = readFileSync(
  new URL("scenario-workspaces.txt", import.meta.url),
  "utf-8",
)
  .split("\n")
  .filter((glob) => glob !== "");
const generatedScenarios = "matrix/evals/**";
const ruleTestInputs = "test/fixtures/no-hand-copied-output/**";

export default defineConfig({
  lint: {
    ignorePatterns: [...scenarioWorkspaces, ruleTestInputs],
    jsPlugins: [
      { name: "evals", specifier: "./lint-plugin.ts" },
      { name: "test-output", specifier: "./no-hand-copied-output.js" },
    ],
    rules: {
      "evals/no-comments": "error",
      "test-output/no-hand-copied-output": "error",
      "typescript/no-explicit-any": "error",
      "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "typescript/no-non-null-assertion": "error",
      "typescript/no-unsafe-argument": "error",
      "typescript/no-unsafe-assignment": "error",
      "typescript/no-unsafe-call": "error",
      "typescript/no-unsafe-member-access": "error",
      "typescript/no-unsafe-return": "error",
      "typescript/no-floating-promises": "error",
      "typescript/no-misused-promises": "error",
      "typescript/switch-exhaustiveness-check": "error",
      "no-console": "error",
    },
    overrides: [
      {
        files: [
          "journeys/evals/add-install-ui/EVAL.ts",
          "journeys/evals/not-for-broken-sync/EVAL.ts",
          "journeys/evals/returning-add-provider/EVAL.ts",
        ],
        rules: { "test-output/no-hand-copied-output": "off" },
      },
      {
        files: ["no-hand-copied-output.js"],
        rules: {
          "typescript/no-unsafe-argument": "off",
          "typescript/no-unsafe-assignment": "off",
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-member-access": "off",
          "typescript/no-unsafe-return": "off",
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
      denyWarnings: true,
    },
  },
  fmt: {
    ignorePatterns: [...scenarioWorkspaces, generatedScenarios],
  },
  staged: {
    "*": "vp check --fix",
  },
});
