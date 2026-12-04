import { defineConfig } from "vite-plus";

const scenarioSources = "evals/*/src/**";
const skillDesigns = "designs/**";
const generatedScenarios = [
  "matrix/evals/**",
  "routing/evals/**",
  "test/fixtures/matrix-runs/*/files/**",
];
const generatedScenarioWorkspaces = [
  "matrix/evals/*/src/**",
  "matrix/evals/*/README.md",
  "matrix/evals/*/eslint.config.js",
  "matrix/evals/*/tsconfig*.json",
  "matrix/evals/*/vite.config.ts",
  "routing/evals/**",
  "test/fixtures/matrix-runs/*/files/**",
];
const copiedFromStarterProject = [
  "evals/new-user-starter/README.md",
  "evals/new-user-starter/eslint.config.js",
  "evals/new-user-starter/tsconfig*.json",
  "evals/new-user-starter/vite.config.ts",
];

export default defineConfig({
  lint: {
    ignorePatterns: [scenarioSources, ...copiedFromStarterProject, ...generatedScenarioWorkspaces],
    jsPlugins: [{ name: "evals", specifier: "./lint-plugin.ts" }],
    rules: {
      "evals/no-comments": "error",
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
    options: {
      typeAware: true,
      typeCheck: true,
      denyWarnings: true,
    },
  },
  fmt: {
    ignorePatterns: [
      scenarioSources,
      skillDesigns,
      ...copiedFromStarterProject,
      ...generatedScenarios,
    ],
  },
  staged: {
    "*": "vp check --fix",
  },
});
