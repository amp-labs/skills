import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const evalsDir = fileURLToPath(new URL("../", import.meta.url));
const results = ["test/fixtures/results", "test/fixtures/main-results"];

const cases: Record<string, string[]> = {
  "lower-but-not-significant": [...results, "claude-ampersand"],
  "exactly-at-cutoff": [...results, "at-cutoff"],
  "significant-drop": [...results, "claude-ampersand", "codex-ampersand"],
  "arm-missing-on-one-side": [...results, "claude-no-skills", "codex-no-skills"],
  "scenario-only-on-this-branch": [...results, "added-scenario"],
  "time-tokens-and-tool-calls": [...results, "measured"],
};

test.each(Object.keys(cases))("%s", async (name) => {
  const args = cases[name] ?? [];
  const run = spawnSync("node", ["scripts/compare-results.ts", ...args], {
    cwd: evalsDir,
    encoding: "utf-8",
  });
  const recording = [
    `$ node scripts/compare-results.ts ${args.join(" ")}`,
    `exit code: ${run.status}`,
    "stdout:",
    run.stdout,
    "stderr:",
    run.stderr,
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/compare-results/${name}.txt`);
});
