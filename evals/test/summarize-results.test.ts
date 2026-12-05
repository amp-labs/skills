import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));

const cases: Record<string, string[]> = {
  "latest-run-per-model": ["test/fixtures/results", "claude-ampersand", "codex-ampersand"],
  "arm-without-results": ["test/fixtures/results", "claude-ampersand", "codex-no-skills"],
  "model-without-results": ["test/fixtures/results", "claude-no-skills"],
  "time-tokens-and-tool-calls": ["test/fixtures/results", "measured"],
  "single-model-run": ["test/fixtures/results", "single-model"],
  "complete-single-model-run-of-an-arm": ["test/fixtures/single-model-results", "codex-all-skills"],
  "single-model-run-missing-a-scenario": ["test/fixtures/single-model-results", "codex-no-skills"],
};

test.each(Object.keys(cases))("%s", async (name) => {
  const args = cases[name] ?? [];
  const run = spawnSync("node", ["scripts/summarize-results.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
    env: { ...process.env, EVAL_SCENARIOS_DIR: "test/fixtures/scenarios" },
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
