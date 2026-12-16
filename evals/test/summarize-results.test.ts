import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const plannedTier = {
  EVAL_EXPERIMENTS_DIR: "matrix/experiments",
  EVAL_MODELS: "claude-opus-5-5 gpt-6-luna",
  EVAL_REPETITIONS: "3",
};

const envs: Record<string, Record<string, string>> = {
  "planned-run-complete-with-a-failing-scenario": plannedTier,
  "planned-run-leaves-out-arms-without-scheduled-models": {
    ...plannedTier,
    EVAL_MODELS: "claude-opus-5-5",
  },
  "planned-run-short-of-a-model-and-a-repetition": {
    ...plannedTier,
    EVAL_MODELS: "claude-opus-5-5 claude-sonnet-5-5",
  },
};

const cases: Record<string, string[]> = {
  "gate-missing-controls": [
    "--gate",
    "test/fixtures/single-model-results",
    "codex-all-skills",
    "codex-no-skills",
    "claude-no-skills",
  ],
  "gate-missing-skill": [
    "--gate",
    "test/fixtures/single-model-results",
    "codex-ampersand",
    "codex-no-skills",
  ],
  "latest-run-per-model": ["test/fixtures/results", "claude-ampersand", "codex-ampersand"],
  "arm-without-results": ["test/fixtures/results", "claude-ampersand", "codex-no-skills"],
  "model-without-results": ["test/fixtures/results", "claude-no-skills"],
  "time-tokens-and-tool-calls": ["test/fixtures/results", "measured"],
  "single-model-run": ["test/fixtures/results", "single-model"],
  "complete-single-model-run-of-an-arm": ["test/fixtures/single-model-results", "codex-all-skills"],
  "single-model-run-missing-a-scenario": ["test/fixtures/single-model-results", "codex-no-skills"],
  "planned-run-complete-with-a-failing-scenario": [
    "test/fixtures/tier-results",
    "claude-all-skills",
  ],
  "planned-run-leaves-out-arms-without-scheduled-models": [
    "test/fixtures/tier-results",
    "claude-all-skills",
    "codex-all-skills",
  ],
  "planned-run-short-of-a-model-and-a-repetition": [
    "test/fixtures/tier-results",
    "claude-no-skills",
  ],
};

test.each(Object.keys(cases))("%s", async (name) => {
  const args = cases[name] ?? [];
  const run = spawnSync("node", ["scripts/summarize-results.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
    env: { ...process.env, EVAL_SCENARIOS_DIR: "test/fixtures/scenarios", ...envs[name] },
  });
  const recording = [
    `$ node scripts/summarize-results.ts ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/summarize-results/${name}.txt`);
});
